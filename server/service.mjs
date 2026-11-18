import { randomUUID } from 'node:crypto';
import { fmt, equalSplit, obligationsForPurchase, sharesFromSplits, buyoutPayouts, salePayouts, sharesAfterBuyout, transferParticipants, itemCancellationError, settlementCandidates, today } from '../src/logic.ts';
import { seedState, DEMO_PASSWORD } from './seed.mjs';
import { hashPassword } from './auth.mjs';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function ensure(condition, message, status = 400) {
  if (!condition) throw new HttpError(status, message);
}

export function text(value, label, max = 120) {
  ensure(typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max, `Enter a valid ${label}.`);
  return value.trim();
}

export function emailAddress(value) {
  const email = text(value, 'email address', 254).toLowerCase();
  ensure(/^\S+@\S+\.\S+$/.test(email), 'Enter a valid email address.');
  return email;
}

export function amount(value, allowZero = false) {
  ensure(Number.isSafeInteger(value) && value >= (allowZero ? 0 : 1) && value <= 1000000000, 'Enter a valid amount with at most two decimal places.');
  return value;
}

export async function householdFor(db, userId, lock = false) {
  const result = await db.query(`SELECT h.* FROM households h JOIN memberships m ON m.household_id = h.id WHERE m.user_id = $1${lock ? ' FOR UPDATE OF h' : ' FOR SHARE OF h'}`, [userId]);
  return result.rows[0];
}

export async function snapshot(db, user) {
  const household = await householdFor(db, user.id);
  if (!household) return {
    revision: 0,
    state: { household: { name: '', inviteCode: '' }, members: [], currentUserId: null, pendingAccount: { name: user.name, email: user.email }, records: [], obligations: [], transfers: [], activity: [] },
  };
  const householdId = household.id;
  const members = (await db.query('SELECT u.id, u.name, u.email, u.color FROM users u JOIN memberships m ON m.user_id = u.id WHERE m.household_id = $1 ORDER BY m.joined_at, u.id', [householdId])).rows;
  const read = async (table, order = 'id') => (await db.query(`SELECT data FROM ${table} WHERE household_id = $1 ORDER BY ${order}`, [householdId])).rows.map((r) => r.data);
  const records = await read('purchases', 'created_at DESC, id');
  const obligations = await read('obligations');
  const transfers = await read('transfers');
  const activity = (await db.query('SELECT id, date, text FROM activity WHERE household_id = $1 ORDER BY entry_order DESC LIMIT 30', [householdId])).rows;
  return { revision: household.revision, state: { household: { id: householdId, name: household.name, inviteCode: household.invite_code, isDemo: household.is_demo }, members, currentUserId: user.id, pendingAccount: null, records, obligations, transfers, activity } };
}

export async function log(db, householdId, message) {
  await db.query('INSERT INTO activity (id, household_id, date, text) VALUES ($1, $2, $3, $4)', [randomUUID(), householdId, today(), message]);
}

export async function insertPurchase(db, householdId, record) {
  await db.query('INSERT INTO purchases (id, household_id, data) VALUES ($1, $2, $3::jsonb)', [record.id, householdId, JSON.stringify(record)]);
}

export async function insertObligation(db, householdId, obligation) {
  await db.query('INSERT INTO obligations (id, household_id, record_id, data) VALUES ($1, $2, $3, $4::jsonb)', [obligation.id, householdId, obligation.recordId, JSON.stringify(obligation)]);
}

export async function updateData(db, table, id, data) {
  await db.query(`UPDATE ${table} SET data = $2::jsonb WHERE id = $1`, [id, JSON.stringify(data)]);
}

async function seedRecords(db, householdId) {
  const state = seedState();
  for (const record of state.records) await insertPurchase(db, householdId, record);
  for (const obligation of state.obligations) await insertObligation(db, householdId, obligation);
  for (const entry of [...state.activity].reverse()) await db.query('INSERT INTO activity (id, household_id, date, text) VALUES ($1, $2, $3, $4)', [randomUUID(), householdId, entry.date, entry.text]);
}

export async function initializeDemo(db) {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  await db.transaction(async (tx) => {
    await tx.query("INSERT INTO households (id, name, invite_code, is_demo) VALUES ('demo-household', 'Apt 4B', 'APT4B-7Q2', TRUE) ON CONFLICT (id) DO NOTHING");
    await tx.query("SELECT id FROM households WHERE id = 'demo-household' FOR UPDATE");
    for (const member of seedState().members) {
      await tx.query('INSERT INTO users (id, name, email, password_hash, color) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING', [member.id, member.name, member.email, passwordHash, member.color]);
      await tx.query("INSERT INTO memberships (user_id, household_id) VALUES ($1, 'demo-household') ON CONFLICT (user_id) DO NOTHING", [member.id]);
    }
    const count = await tx.query("SELECT id FROM purchases WHERE household_id = 'demo-household' LIMIT 1");
    const activity = await tx.query("SELECT id FROM activity WHERE household_id = 'demo-household' LIMIT 1");
    if (count.rows.length === 0 && activity.rows.length === 0) await seedRecords(tx, 'demo-household');
  });
}

export async function resetDemo(db, state, user) {
  ensure(state.household.isDemo && ['m1', 'm2', 'm3'].includes(user.id), 'Only a demo account can reset the demo household.', 403);
  const id = state.household.id;
  await db.query('DELETE FROM purchases WHERE household_id = $1', [id]);
  await db.query('DELETE FROM activity WHERE household_id = $1', [id]);
  await seedRecords(db, id);
}

export async function addRecord(db, state, user, input) {
  const householdId = state.household.id;
  const kind = input.kind;
  ensure(kind === 'item' || kind === 'expense', 'Choose a shared item or daily expense.');
  const title = text(input.title, 'purchase name');
  const category = text(input.category, 'category', 60);
  const total = amount(input.amount);
  const date = text(input.date, 'date', 10);
  ensure(/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(`${date}T12:00:00Z`)) && new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) === date, 'Enter a valid date.');
  const memberIds = state.members.map((m) => m.id);
  ensure(memberIds.includes(input.payerId), 'Choose a payer in this household.');
  ensure(['equal', 'amount', 'percent'].includes(input.splitMode), 'Choose a valid split method.');
  ensure(input.splits && typeof input.splits === 'object' && !Array.isArray(input.splits), 'Enter a valid cost split.');
  const ids = Object.keys(input.splits);
  ensure(ids.length > 0 && ids.every((id) => memberIds.includes(id)), 'Choose household members who share the cost.');
  let splits = Object.fromEntries(ids.map((id) => [id, amount(input.splits[id], true)]));
  ensure(Object.values(splits).reduce((sum, value) => sum + value, 0) === total, 'The cost split must equal the total amount.');
  if (input.splitMode === 'equal') splits = equalSplit(total, ids);
  const record = { id: randomUUID(), kind, title, category, amount: total, payerId: input.payerId, date, splitMode: input.splitMode, splits, shares: kind === 'item' ? sharesFromSplits(splits, total) : {}, status: 'owned', history: [{ date: today(), text: `Added by ${user.name}; ${state.members.find((m) => m.id === input.payerId).name} paid ${fmt(total)}` }] };
  await insertPurchase(db, householdId, record);
  for (const payout of obligationsForPurchase(record)) await insertObligation(db, householdId, { id: randomUUID(), ...payout, recordId: record.id, source: 'purchase', reason: title, status: 'unpaid', createdAt: date });
  await log(db, householdId, `${user.name} added ${title} (${fmt(total)})`);
  return { recordId: record.id };
}

export async function cancelItem(db, state, user, id) {
  const record = state.records.find((r) => r.id === id);
  ensure(record, 'Item not found.', 404);
  if (record.status === 'cancelled' && record.payerId === user.id) return;
  const error = itemCancellationError(state, id);
  ensure(!error, error || 'This item cannot be cancelled.', 409);
  const message = `${user.name} cancelled ${record.title}`;
  await updateData(db, 'purchases', id, { ...record, status: 'cancelled', shares: {}, history: [...record.history, { date: today(), text: message }] });
  await db.query('DELETE FROM obligations WHERE household_id = $1 AND record_id = $2', [state.household.id, id]);
  await log(db, state.household.id, message);
}

export async function updatePayment(db, state, user, id, status) {
  const payment = state.obligations.find((o) => o.id === id);
  ensure(payment, 'Payment not found.', 404);
  const receiverAction = status === 'confirmed' || status === 'unpaid';
  ensure(['sent', 'confirmed', 'unpaid'].includes(status), 'Choose a valid payment status.');
  ensure(user.id === (receiverAction ? payment.toId : payment.fromId), 'Only the payer can mark a payment as sent; only the receiver can confirm or reject it.', 403);
  if (payment.status === status) return;
  ensure(status === 'sent' ? payment.status === 'unpaid' : payment.status === 'sent', 'This payment has already changed. Refresh and check its status.', 409);
  await updateData(db, 'obligations', id, { ...payment, status });
  const memberName = (memberId) => state.members.find((m) => m.id === memberId).name;
  const message = status === 'sent' ? `${user.name} marked ${fmt(payment.amount)} to ${memberName(payment.toId)} as sent` : status === 'confirmed' ? `${user.name} confirmed receiving ${fmt(payment.amount)} from ${memberName(payment.fromId)}` : `${user.name} has not received ${fmt(payment.amount)} from ${memberName(payment.fromId)}`;
  await log(db, state.household.id, message);
}

export async function settleBalances(db, state, user, input) {
  ensure(input.mode === 'transfer' || input.mode === 'request', 'Choose transfer or request.');
  ensure(Array.isArray(input.expectedIds) && input.expectedIds.every((id) => typeof id === 'string'), 'Provide the payments shown in your settlement preview.');
  ensure(typeof input.memberId === 'string' && input.memberId !== user.id && state.members.some((m) => m.id === input.memberId), 'Choose another roommate in your household.');
  const plans = settlementCandidates(state, user.id, input.mode, input.memberId);
  const ids = plans.flatMap((plan) => plan.payments.map((o) => o.id)).sort();
  const expected = [...input.expectedIds].sort();
  ensure(ids.length > 0 && ids.length === expected.length && ids.every((id, index) => id === expected[index]), 'Your balances have changed. Refresh and review them before trying again.', 409);
  for (const plan of plans) {
    const recordIds = [...new Set(plan.payments.flatMap((o) => o.recordIds ?? [o.recordId]))];
    const net = Math.abs(plan.net);
    let message;
    if (net === 0) {
      for (const payment of plan.payments) await updateData(db, 'obligations', payment.id, { ...payment, status: 'offset' });
      message = `${user.name} offset equal balances with ${plan.member.name}; no payment needed`;
    } else {
      const fromId = plan.net > 0 ? user.id : plan.member.id;
      const toId = plan.net > 0 ? plan.member.id : user.id;
      const status = input.mode === 'transfer' ? 'sent' : 'unpaid';
      const existing = plan.payments.length === 1 && plan.payments[0].source === 'settlement' ? plan.payments[0] : null;
      if (existing) {
        await updateData(db, 'obligations', existing.id, { ...existing, status, ...(input.mode === 'request' ? { requestedBy: user.id } : {}) });
      } else {
        const settlement = { id: randomUUID(), fromId, toId, amount: net, recordId: recordIds[0], recordIds, source: 'settlement', reason: `Net settlement · ${recordIds.length} purchase${recordIds.length === 1 ? '' : 's'}`, status, createdAt: today(), mergedPaymentIds: plan.payments.map((o) => o.id), ...(input.mode === 'request' ? { requestedBy: user.id } : {}) };
        await insertObligation(db, state.household.id, settlement);
        for (const payment of plan.payments) await updateData(db, 'obligations', payment.id, { ...payment, status: 'merged', mergedIntoId: settlement.id });
      }
      message = input.mode === 'transfer' ? `${user.name} marked a net transfer of ${fmt(net)} to ${plan.member.name} as sent; awaiting confirmation` : `${user.name} requested a net payment of ${fmt(net)} from ${plan.member.name}`;
    }
    for (const recordId of recordIds) {
      const record = state.records.find((r) => r.id === recordId);
      record.history = [...record.history, { date: today(), text: message }];
      await updateData(db, 'purchases', recordId, record);
    }
    await log(db, state.household.id, message);
  }
}

async function applyTransfer(db, state, transfer) {
  const record = state.records.find((r) => r.id === transfer.itemId);
  ensure(record?.status === 'owned', 'The item is no longer available for this change.', 409);
  const name = (id) => state.members.find((m) => m.id === id).name;
  const message = transfer.type === 'buyout' ? `${name(transfer.buyerId)} bought ${name(transfer.sellerId)}'s share of ${record.title}` : `${record.title} was sold for ${fmt(transfer.value)}`;
  const updated = { ...record, ...(transfer.type === 'buyout' ? { shares: sharesAfterBuyout(record, transfer.sellerId, transfer.buyerId) } : { status: 'sold' }), history: [...record.history, { date: today(), text: message }] };
  await updateData(db, 'purchases', record.id, updated);
  for (const payout of transfer.payouts.filter((p) => p.amount > 0)) await insertObligation(db, state.household.id, { id: randomUUID(), ...payout, recordId: record.id, source: 'transfer', reason: `${record.title}: ${transfer.type === 'buyout' ? 'share buyout' : 'sale proceeds'}`, status: 'unpaid', createdAt: today() });
  await updateData(db, 'transfers', transfer.id, { ...transfer, status: 'completed' });
  await log(db, state.household.id, message);
}

export async function proposeTransfer(db, state, user, input) {
  const record = state.records.find((r) => r.id === input.itemId);
  ensure(record?.kind === 'item', 'Item not found.', 404);
  ensure(record.status === 'owned', 'Only an active item can be transferred.', 409);
  ensure(!state.transfers.some((t) => t.itemId === record.id && t.status === 'pending'), 'A change to this item is already awaiting confirmation.', 409);
  ensure(input.type === 'buyout' || input.type === 'sale', 'Choose a buyout or sale.');
  const value = amount(input.value, input.type === 'buyout');
  const memberIds = state.members.map((m) => m.id);
  const transfer = { id: randomUUID(), itemId: record.id, type: input.type, value, createdBy: user.id, createdAt: today(), approvals: {}, status: 'pending' };
  if (input.type === 'buyout') {
    ensure((record.shares[input.sellerId] ?? 0) > 0, 'Choose an owner whose share is being sold.');
    ensure(memberIds.includes(input.buyerId) && input.buyerId !== input.sellerId, 'Choose a different household member as buyer.');
    Object.assign(transfer, { sellerId: input.sellerId, buyerId: input.buyerId, payouts: buyoutPayouts(record, input.sellerId, input.buyerId, value) });
  } else {
    ensure((record.shares[input.receiverId] ?? 0) > 0, 'Choose an owner to receive the sale proceeds.');
    Object.assign(transfer, { receiverId: input.receiverId, payouts: salePayouts(record, input.receiverId, value) });
  }
  const participants = transferParticipants(transfer, record);
  if (participants.includes(user.id)) transfer.approvals[user.id] = true;
  await db.query('INSERT INTO transfers (id, household_id, item_id, data) VALUES ($1, $2, $3, $4::jsonb)', [transfer.id, state.household.id, record.id, JSON.stringify(transfer)]);
  await log(db, state.household.id, `${user.name} proposed ${input.type === 'buyout' ? 'a share buyout' : 'selling'} for ${record.title}`);
  if (participants.every((id) => transfer.approvals[id])) await applyTransfer(db, state, transfer);
  return { transferId: transfer.id };
}

export async function approveTransfer(db, state, user, id, approved) {
  const transfer = state.transfers.find((t) => t.id === id);
  ensure(transfer, 'Transfer not found.', 404);
  const record = state.records.find((r) => r.id === transfer.itemId);
  const participants = transferParticipants(transfer, record);
  ensure(participants.includes(user.id) || transfer.status === 'completed' && Object.hasOwn(transfer.approvals, user.id), 'Only the roommates involved can confirm or decline.', 403);
  ensure(typeof approved === 'boolean', 'Choose confirm or decline.');
  if (transfer.status === 'completed' && approved && transfer.approvals[user.id]) return;
  if (transfer.status === 'declined' && !approved) return;
  ensure(transfer.status === 'pending', 'This change has already been completed or declined.', 409);
  if (approved && transfer.approvals[user.id]) return;
  if (!approved) {
    await updateData(db, 'transfers', id, { ...transfer, status: 'declined' });
    await log(db, state.household.id, `${user.name} declined the change to ${record.title}`);
    return;
  }
  const updated = { ...transfer, approvals: { ...transfer.approvals, [user.id]: true } };
  await updateData(db, 'transfers', id, updated);
  await log(db, state.household.id, `${user.name} confirmed the change to ${record.title}`);
  if (participants.every((memberId) => updated.approvals[memberId])) await applyTransfer(db, state, updated);
}
