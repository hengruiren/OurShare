import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { openDatabase } from './db.mjs';
import { createApp } from './app.mjs';
import { DEMO_PASSWORD } from './seed.mjs';
import { salePayouts } from '../src/logic.ts';

let db;
let server;
let base;
let directory;
let owner;
let roommate;
let outsider;
let householdId;
let recordId;
let paymentId;
let transferId;
let inviteCode;

async function call(path, { method = 'GET', token, body } = {}) {
  const response = await fetch(`${base}/api${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = response.status === 204 ? null : await response.json();
  return { status: response.status, data };
}

async function start() {
  const app = await createApp(db);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
}

async function stop() {
  const done = new Promise((resolve) => server.close(resolve));
  server.closeAllConnections();
  await done;
}

async function register(name, email) {
  const result = await call('/auth/register', { method: 'POST', body: { name, email, password: 'test-password-2026' } });
  assert.equal(result.status, 201);
  return result.data;
}

function purchase(overrides = {}) {
  return { kind: 'item', title: 'Lamp', category: 'Furniture', amount: 10000, payerId: owner.state.currentUserId, date: '2026-11-16', splitMode: 'equal', splits: { [owner.state.currentUserId]: 5000, [roommate.state.currentUserId]: 5000 }, ...overrides };
}

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'ourshare-api-'));
  db = await openDatabase({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: join(directory, 'postgres') });
  await start();
});

after(async () => {
  if (server?.listening) await stop();
  if (db) await db.close();
  if (directory) await rm(directory, { recursive: true, force: true });
});

test('health checks the database and unauthenticated data requests fail', async () => {
  assert.equal((await call('/health')).status, 200);
  assert.equal((await call('/records')).status, 401);
  assert.equal((await call('/session', { token: 'not-a-session' })).status, 401);
  assert.equal((await call('/auth/register', { method: 'POST' })).status, 400);
});

test('demo accounts use real passwords and do not expose password hashes', async () => {
  const wrong = await call('/auth/login', { method: 'POST', body: { email: 'alex@example.com', password: 'anything' } });
  assert.equal(wrong.status, 401);
  const right = await call('/auth/login', { method: 'POST', body: { email: 'alex@example.com', password: DEMO_PASSWORD } });
  assert.equal(right.status, 200);
  assert.equal(right.data.state.records.length, 6);
  assert.equal(right.data.state.activity[0].text, 'Alex added Internet – November ($60.00)');
  assert(!JSON.stringify(right.data).includes('scrypt$'));
});

test('registration validates credentials and rejects duplicate emails globally', async () => {
  assert.equal((await call('/auth/register', { method: 'POST', body: { name: 'Invalid', email: 'bad', password: 'long-password' } })).status, 400);
  owner = await register('Wang', 'wang-test@example.com');
  assert.equal(owner.state.currentUserId, null);
  assert.equal(owner.state.pendingAccount.name, 'Wang');
  assert.equal((await call('/auth/register', { method: 'POST', body: { name: 'Duplicate', email: 'WANG-TEST@example.com', password: 'test-password-2026' } })).status, 409);
  const user = (await db.query('SELECT password_hash FROM users WHERE email = $1', ['wang-test@example.com'])).rows[0];
  assert(user.password_hash.startsWith('scrypt$'));
  assert(!user.password_hash.includes('test-password-2026'));
});

test('creating and joining a household preserves other households', async () => {
  const result = await call('/households', { method: 'POST', token: owner.token, body: { name: 'Test household' } });
  assert.equal(result.status, 201);
  owner = { ...result.data, token: owner.token };
  householdId = owner.state.household.id;
  inviteCode = owner.state.household.inviteCode;
  const registration = await register('Zhao', 'zhao-test@example.com');
  assert.equal((await call('/household-memberships', { method: 'POST', token: registration.token, body: { inviteCode: 'INVALID' } })).status, 400);
  const joined = await call('/household-memberships', { method: 'POST', token: registration.token, body: { inviteCode } });
  assert.equal(joined.status, 201);
  roommate = { ...joined.data, token: registration.token };
  assert.equal(joined.data.state.members.length, 2);
  assert.notEqual(joined.data.state.members[0].color, joined.data.state.members[1].color);
  const extra = await register('Other', 'other-test@example.com');
  const isolated = await call('/households', { method: 'POST', token: extra.token, body: { name: 'Other household' } });
  outsider = { ...isolated.data, token: extra.token };
  assert.notEqual(outsider.state.household.id, householdId);
  assert.equal((await call('/session', { token: owner.token })).data.state.household.id, householdId);
});

test('invitations are persisted, deduplicated and consumed on joining', async () => {
  const email = 'invitee-test@example.com';
  assert.equal((await call('/household/invitations', { method: 'POST', token: owner.token, body: { email } })).status, 201);
  assert.equal((await call('/household/invitations', { method: 'POST', token: owner.token, body: { email } })).status, 409);
  const invitee = await register('Invitee', email);
  const result = await call('/household-memberships', { method: 'POST', token: invitee.token, body: { inviteCode } });
  assert.equal(result.status, 201);
  assert(!result.data.state.household.invites.includes(email));
});

test('purchase creation rejects invalid splits and derives ownership and debts on the server', async () => {
  assert.equal((await call('/records', { method: 'POST', token: owner.token, body: purchase({ splits: { [owner.state.currentUserId]: 1 } }) })).status, 400);
  assert.equal((await call('/records', { method: 'POST', token: owner.token, body: purchase({ payerId: outsider.state.currentUserId }) })).status, 400);
  assert.equal((await call('/records', { method: 'POST', token: owner.token, body: purchase({ date: '2026-02-30' }) })).status, 400);
  const result = await call('/records', { method: 'POST', token: owner.token, body: purchase({ shares: { [owner.state.currentUserId]: 1 }, status: 'sold', history: [{ text: 'forged' }] }) });
  assert.equal(result.status, 201);
  recordId = result.data.recordId;
  const record = result.data.state.records.find((r) => r.id === recordId);
  assert.equal(record.shares[owner.state.currentUserId], 0.5);
  assert.equal(record.shares[roommate.state.currentUserId], 0.5);
  assert.equal(record.status, 'owned');
  const payment = result.data.state.obligations.find((o) => o.recordId === recordId);
  paymentId = payment.id;
  assert.equal(payment.amount, 5000);
  assert.equal(payment.fromId, roommate.state.currentUserId);
  assert.equal(payment.toId, owner.state.currentUserId);
});

test('household access controls apply to reads and writes', async () => {
  assert.equal((await call(`/records/${recordId}`, { token: outsider.token })).status, 404);
  assert.equal((await call(`/records/${recordId}`, { method: 'PATCH', token: outsider.token, body: { status: 'cancelled' } })).status, 404);
  assert.equal((await call(`/payments/${paymentId}`, { method: 'PATCH', token: outsider.token, body: { status: 'confirmed' } })).status, 404);
  assert.equal((await call('/records', { token: outsider.token })).data.length, 0);
});

test('only the payer can mark sent and only the receiver can confirm', async () => {
  assert.equal((await call(`/payments/${paymentId}`, { method: 'PATCH', token: owner.token, body: { status: 'sent' } })).status, 403);
  assert.equal((await call(`/payments/${paymentId}`, { method: 'PATCH', token: owner.token, body: { status: 'confirmed' } })).status, 409);
  assert.equal((await call(`/payments/${paymentId}`, { method: 'PATCH', token: roommate.token, body: { status: 'sent' } })).status, 200);
  const state = (await call('/session', { token: owner.token })).data.state;
  assert.equal(state.obligations.find((o) => o.id === paymentId).status, 'sent');
  assert.equal((await call(`/payments/${paymentId}`, { method: 'PATCH', token: roommate.token, body: { status: 'confirmed' } })).status, 403);
  assert.equal((await call(`/records/${recordId}`, { method: 'PATCH', token: owner.token, body: { status: 'cancelled' } })).status, 409);
  const confirmations = await Promise.all([1, 2].map(() => call(`/payments/${paymentId}`, { method: 'PATCH', token: owner.token, body: { status: 'confirmed' } })));
  assert(confirmations.every((r) => r.status === 200));
  const current = (await call('/session', { token: owner.token })).data.state;
  assert.equal(current.obligations.find((o) => o.id === paymentId).status, 'confirmed');
  assert.equal(current.records.find((r) => r.id === recordId).shares[roommate.state.currentUserId], 0.5);
  assert.equal(current.activity.filter((a) => a.text.includes('confirmed receiving $50.00')).length, 1);
});

test('cancellation removes only unpaid obligations and keeps history', async () => {
  const added = await call('/records', { method: 'POST', token: owner.token, body: purchase({ title: 'Cancelled lamp' }) });
  const id = added.data.recordId;
  assert.equal((await call(`/records/${id}`, { method: 'PATCH', token: roommate.token, body: { status: 'cancelled' } })).status, 409);
  const cancelled = await call(`/records/${id}`, { method: 'PATCH', token: owner.token, body: { status: 'cancelled' } });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.data.state.records.find((r) => r.id === id).status, 'cancelled');
  assert(!cancelled.data.state.obligations.some((o) => o.recordId === id));
  assert(cancelled.data.state.obligations.some((o) => o.recordId === recordId));
  assert.equal((await call(`/records/${id}`, { method: 'PATCH', token: owner.token, body: { status: 'cancelled' } })).status, 200);
  assert.equal((await call('/transfers', { method: 'POST', token: owner.token, body: { itemId: id, type: 'sale', value: 8000, receiverId: owner.state.currentUserId } })).status, 409);
});

test('buyout proposals ignore client payout and approval claims', async () => {
  const transfer = await call('/transfers', { method: 'POST', token: owner.token, body: { itemId: recordId, type: 'buyout', value: 8000, sellerId: roommate.state.currentUserId, buyerId: owner.state.currentUserId, payouts: [], approvals: { [roommate.state.currentUserId]: true }, status: 'completed' } });
  assert.equal(transfer.status, 201);
  const pending = transfer.data.state.transfers.find((t) => t.itemId === recordId);
  transferId = pending.id;
  assert.equal(pending.status, 'pending');
  assert.equal(pending.payouts[0].amount, 4000);
  assert(!pending.approvals[roommate.state.currentUserId]);
  assert.equal((await call('/transfers', { method: 'POST', token: owner.token, body: { itemId: recordId, type: 'sale', value: 100, receiverId: owner.state.currentUserId } })).status, 409);
});

test('concurrent confirmations apply ownership and compensation exactly once', async () => {
  const results = await Promise.all([1, 2].map(() => call(`/transfers/${transferId}/approval`, { method: 'PUT', token: roommate.token, body: { approved: true } })));
  assert(results.every((r) => r.status === 200));
  const state = (await call('/session', { token: owner.token })).data.state;
  assert.equal(state.records.find((r) => r.id === recordId).shares[owner.state.currentUserId], 1);
  assert.equal(state.obligations.filter((o) => o.recordId === recordId && o.source === 'transfer').length, 1);
  assert.equal(state.transfers.find((t) => t.id === transferId).status, 'completed');
});

test('declining a transfer keeps ownership and creates no compensation', async () => {
  const record = await call('/records', { method: 'POST', token: owner.token, body: purchase({ title: 'Declined sale' }) });
  const proposal = await call('/transfers', { method: 'POST', token: owner.token, body: { itemId: record.data.recordId, type: 'sale', value: 8000, receiverId: owner.state.currentUserId } });
  const transfer = proposal.data.state.transfers.find((t) => t.itemId === record.data.recordId);
  const declined = await call(`/transfers/${transfer.id}/approval`, { method: 'PUT', token: roommate.token, body: { approved: false } });
  assert.equal(declined.status, 200);
  assert.equal(declined.data.state.records.find((r) => r.id === record.data.recordId).status, 'owned');
  assert(!declined.data.state.obligations.some((o) => o.recordId === record.data.recordId && o.source === 'transfer'));
});

test('sale proceeds use integer cents without creating more than the sale price', async () => {
  const ids = [owner.state.currentUserId, roommate.state.currentUserId];
  const record = await call('/records', { method: 'POST', token: owner.token, body: purchase({ title: 'Sale', amount: 3, splits: { [ids[0]]: 2, [ids[1]]: 1 } }) });
  assert.equal(record.status, 201);
  const proposal = await call('/transfers', { method: 'POST', token: owner.token, body: { itemId: record.data.recordId, type: 'sale', value: 1, receiverId: ids[0] } });
  const transfer = proposal.data.state.transfers.find((t) => t.itemId === record.data.recordId);
  const done = await call(`/transfers/${transfer.id}/approval`, { method: 'PUT', token: roommate.token, body: { approved: true } });
  assert.equal(done.status, 200);
  assert.equal(done.data.state.records.find((r) => r.id === record.data.recordId).status, 'sold');
  const thirds = { shares: { a: 1 / 3, b: 1 / 3, c: 1 / 3 } };
  assert.equal(salePayouts(thirds, 'a', 1).reduce((sum, p) => sum + p.amount, 0), 0);
});

test('real households cannot reset demo data', async () => {
  assert.equal((await call('/demo/reset', { method: 'POST', token: owner.token })).status, 403);
});

test('demo reset cannot erase real household records', async () => {
  const login = await call('/auth/login', { method: 'POST', body: { email: 'alex@example.com', password: DEMO_PASSWORD } });
  const result = await call('/demo/reset', { method: 'POST', token: login.data.token });
  assert.equal(result.status, 200);
  assert.equal(result.data.state.records.length, 6);
  const realState = (await call('/session', { token: owner.token })).data.state;
  assert(realState.records.some((record) => record.id === recordId));
});

test('production configuration disables demo login without disabling real authentication', async () => {
  const app = await createApp(db, { demoEnabled: false });
  const production = app.listen(0, '127.0.0.1');
  await once(production, 'listening');
  try {
    const url = `http://127.0.0.1:${production.address().port}/api`;
    const config = await (await fetch(`${url}/config`)).json();
    assert.equal(config.demoEnabled, false);
    const response = await fetch(`${url}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'alex@example.com', password: DEMO_PASSWORD }) });
    assert.equal(response.status, 403);
    const real = await fetch(`${url}/session`, { headers: { Authorization: `Bearer ${owner.token}` } });
    assert.equal(real.status, 200);
  } finally {
    const stopped = new Promise((resolve) => production.close(resolve));
    production.closeAllConnections();
    await stopped;
  }
});

test('independent sessions stay authenticated as their own users', async () => {
  assert.equal((await call('/session', { token: owner.token })).data.state.currentUserId, owner.state.currentUserId);
  assert.equal((await call('/session', { token: roommate.token })).data.state.currentUserId, roommate.state.currentUserId);
  const tokens = (await db.query('SELECT token_hash FROM sessions')).rows.map((r) => r.token_hash);
  assert(!tokens.includes(owner.token));
});

test('a restored or duplicated tab gets its own revocable session', async () => {
  const fork = await call('/auth/session', { method: 'POST', token: owner.token });
  assert.equal(fork.status, 201);
  assert.notEqual(fork.data.token, owner.token);
  assert.equal(fork.data.state.currentUserId, owner.state.currentUserId);
  assert.equal((await call('/auth/session', { method: 'DELETE', token: fork.data.token })).status, 204);
  assert.equal((await call('/session', { token: owner.token })).status, 200);
});

test('data and sessions survive closing and reopening the database', async () => {
  await stop();
  await db.close();
  db = await openDatabase({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: join(directory, 'postgres') });
  await start();
  const state = (await call('/session', { token: owner.token })).data.state;
  assert.equal(state.household.id, householdId);
  assert.equal(state.records.find((r) => r.id === recordId).shares[owner.state.currentUserId], 1);
  assert.equal(state.obligations.find((o) => o.id === paymentId).status, 'confirmed');
});

test('logout revokes only that session', async () => {
  assert.equal((await call('/auth/session', { method: 'DELETE', token: owner.token })).status, 204);
  assert.equal((await call('/session', { token: owner.token })).status, 401);
  assert.equal((await call('/session', { token: roommate.token })).status, 200);
  const login = await call('/auth/login', { method: 'POST', body: { email: 'wang-test@example.com', password: 'test-password-2026' } });
  assert.equal(login.status, 200);
  assert.equal(login.data.state.household.id, householdId);
});
