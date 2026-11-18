import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { openDatabase } from './db.mjs';
import { createApp } from './app.mjs';
import { DEMO_PASSWORD } from './seed.mjs';
import { isOpenPayment, netBalances, recordSettlement, paymentSummary, settlementCandidates } from '../src/logic.ts';

let db, server, base, directory;
const tokens = {};
let fourth, outsider;

async function call(path, token = tokens.m1, method = 'GET', body) {
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, ...await response.json() };
}
const snapshot = async (id = 'm1') => (await call('/session', tokens[id])).state;

async function debt(fromId, toId, amount) {
  const result = await call('/records', tokens.m1, 'POST', {
    kind: 'item', title: `${fromId} to ${toId}`, category: 'Furniture', amount,
    payerId: toId, date: '2026-11-17', splitMode: 'amount', splits: { [fromId]: amount },
  });
  assert.equal(result.status, 201);
  return result.state.obligations.find((o) => o.recordId === result.recordId);
}

async function settle(mode, id = 'm1', memberId = id === 'm1' ? 'm2' : 'm1', expectedIds) {
  const state = await snapshot(id);
  const ids = expectedIds ?? settlementCandidates(state, id, mode, memberId).flatMap((b) => b.payments.map((o) => o.id));
  return call('/settlements', tokens[id], 'POST', { mode, memberId, expectedIds: ids });
}

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'ourshare-netting-'));
  db = await openDatabase({ databaseUrl: '', dataDir: join(directory, 'postgres') });
  server = (await createApp(db)).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
  for (const [id, email] of [['m1', 'alex@example.com'], ['m2', 'jordan@example.com'], ['m3', 'sam@example.com']]) {
    const login = await call('/auth/login', '', 'POST', { email, password: DEMO_PASSWORD });
    assert.equal(login.status, 200);
    tokens[id] = login.token;
  }
  const registration = await call('/auth/register', '', 'POST', { name: 'Fourth', email: 'fourth@example.com', password: DEMO_PASSWORD });
  const joined = await call('/household-memberships', registration.token, 'POST', { inviteCode: 'APT4B-7Q2' });
  fourth = joined.state.currentUserId;
  tokens[fourth] = registration.token;
  outsider = await call('/auth/register', '', 'POST', { name: 'Outside', email: 'outside@example.com', password: DEMO_PASSWORD });
  await call('/households', outsider.token, 'POST', { name: 'Other household' });
});

beforeEach(async () => {
  await db.query("DELETE FROM purchases WHERE household_id = 'demo-household'");
  await db.query("DELETE FROM activity WHERE household_id = 'demo-household'");
});

after(async () => {
  if (server) {
    const stopped = new Promise((resolve) => server.close(resolve));
    server.closeAllConnections();
    await stopped;
  }
  if (db) await db.close();
  if (directory) await rm(directory, { recursive: true, force: true });
});

test('four-member balances net each pair without rerouting other members debts', async () => {
  await debt('m1', 'm2', 10000);
  await debt('m2', 'm1', 3000);
  await debt('m1', 'm3', 2000);
  await debt('m3', 'm1', 6000);
  await debt('m1', fourth, 5000);
  await debt(fourth, 'm1', 5000);
  const unrelated = await debt('m2', 'm3', 900);
  const initial = await snapshot();
  assert.deepEqual(netBalances(initial, 'm1').map((b) => b.net).sort((a, b) => a - b), [-4000, 0, 7000]);
  const transfer = await settle('transfer');
  assert.equal(transfer.status, 201);
  const net = transfer.state.obligations.find((o) => o.source === 'settlement');
  assert.equal(net.amount, 7000);
  assert.equal(net.toId, 'm2');
  assert.equal(net.status, 'sent');
  assert.equal(transfer.state.obligations.filter((o) => o.status === 'offset').length, 0);
  assert(transfer.state.obligations.filter((o) => o.fromId === fourth || o.toId === fourth).every((o) => o.status === 'unpaid'));
  assert.equal(transfer.state.obligations.find((o) => o.id === unrelated.id).status, 'unpaid');
  const request = await settle('request', 'm1', 'm3');
  assert.equal(request.status, 201);
  const incoming = request.state.obligations.find((o) => o.source === 'settlement' && o.fromId === 'm3');
  assert.equal(incoming.amount, 4000);
  assert.equal(incoming.status, 'unpaid');
  assert.equal(incoming.requestedBy, 'm1');
  assert.equal(request.state.obligations.filter((o) => isOpenPayment(o) && (o.fromId === 'm1' || o.toId === 'm1')).length, 4);
  const offset = await settle('transfer', 'm1', fourth);
  assert.equal(offset.status, 201);
  assert.equal(offset.state.obligations.filter((o) => isOpenPayment(o) && (o.fromId === 'm1' || o.toId === 'm1')).length, 2);
  for (const record of initial.records) assert.deepEqual(request.state.records.find((r) => r.id === record.id).shares, record.shares);
});

test('linked original items stay unsettled until the net receiver confirms receipt', async () => {
  const a = await debt('m1', 'm2', 10000);
  const b = await debt('m2', 'm1', 3000);
  const result = await settle('transfer');
  const net = result.state.obligations.find((o) => o.source === 'settlement');
  assert.deepEqual(new Set(net.recordIds), new Set([a.recordId, b.recordId]));
  for (const record of result.state.records) {
    assert.equal(recordSettlement(result.state, record), 'unsettled');
    assert.match(paymentSummary(result.state, record.id).label, /awaiting confirmation/);
  }
  assert.equal((await call(`/payments/${net.id}`, tokens.m1, 'PATCH', { status: 'confirmed' })).status, 403);
  const confirmed = await call(`/payments/${net.id}`, tokens.m2, 'PATCH', { status: 'confirmed' });
  assert.equal(confirmed.status, 200);
  assert(confirmed.state.records.every((r) => recordSettlement(confirmed.state, r) === 'settled'));
  assert(confirmed.state.obligations.filter((o) => o.id !== net.id).every((o) => o.status === 'merged'));
});

test('request creates one remaining payment and cannot be repeatedly duplicated', async () => {
  await debt('m1', 'm2', 3000);
  await debt('m2', 'm1', 10000);
  const requested = await settle('request');
  const net = requested.state.obligations.find((o) => o.source === 'settlement');
  assert.equal(net.amount, 7000);
  assert.equal(recordSettlement(requested.state, requested.state.records[0]), 'unsettled');
  assert.equal((await settle('request')).status, 409);
  const sent = await settle('transfer', 'm2');
  assert.equal(sent.status, 201);
  assert.equal(sent.state.obligations.filter((o) => o.source === 'settlement').length, 1);
  assert.equal(sent.state.obligations.find((o) => o.id === net.id).status, 'sent');
  const confirmed = await call(`/payments/${net.id}`, tokens.m1, 'PATCH', { status: 'confirmed' });
  assert(confirmed.state.records.every((r) => recordSettlement(confirmed.state, r) === 'settled'));
});

test('equal debts offset immediately with no invented cash payment', async () => {
  await debt('m1', 'm2', 1234);
  await debt('m2', 'm1', 1234);
  const result = await settle('request');
  assert.equal(result.status, 201);
  assert(result.state.obligations.every((o) => o.status === 'offset'));
  assert(result.state.records.every((r) => recordSettlement(result.state, r) === 'settled'));
  assert.equal(result.state.obligations.filter((o) => o.source === 'settlement').length, 0);
});

test('sent payments are excluded from netting and still need their own confirmation', async () => {
  const pending = await debt('m1', 'm2', 3000);
  await call(`/payments/${pending.id}`, tokens.m1, 'PATCH', { status: 'sent' });
  await debt('m2', 'm1', 1000);
  const state = await snapshot();
  const balance = netBalances(state, 'm1').find((b) => b.member.id === 'm2');
  assert.equal(balance.net, -1000);
  assert.equal(balance.pending.length, 1);
  const result = await settle('request');
  assert.equal(result.state.obligations.find((o) => o.id === pending.id).status, 'sent');
  assert.equal(result.state.obligations.find((o) => o.source === 'settlement').amount, 1000);
});

test('new debts can re-net an unpaid request while all original items track the newest balance', async () => {
  await debt('m2', 'm1', 5000);
  await settle('request');
  await debt('m1', 'm2', 7000);
  const result = await settle('transfer');
  const open = result.state.obligations.filter(isOpenPayment);
  assert.equal(open.length, 1);
  assert.equal(open[0].amount, 2000);
  assert.equal(open[0].fromId, 'm1');
  assert.equal(open[0].recordIds.length, 2);
  assert(result.state.records.every((r) => recordSettlement(result.state, r) === 'unsettled'));
  const done = await call(`/payments/${open[0].id}`, tokens.m2, 'PATCH', { status: 'confirmed' });
  assert(done.state.records.every((r) => recordSettlement(done.state, r) === 'settled'));
});

test('stale previews and concurrent double clicks cannot lose or duplicate debts', async () => {
  const a = await debt('m1', 'm2', 5000);
  await debt('m2', 'm1', 1000);
  assert.equal((await settle('transfer', 'm1', 'm2', [a.id])).status, 409);
  assert((await snapshot()).obligations.every((o) => o.status === 'unpaid'));
  const ids = (await snapshot()).obligations.map((o) => o.id);
  const results = await Promise.all([settle('transfer', 'm1', 'm2', ids), settle('transfer', 'm1', 'm2', ids)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await snapshot()).obligations.filter((o) => o.source === 'settlement').length, 1);
});

test('archived bills cannot be sent again or cancelled after netting', async () => {
  const a = await debt('m1', 'm2', 5000);
  await debt('m2', 'm1', 2000);
  await settle('transfer');
  assert.equal((await call(`/payments/${a.id}`, tokens.m1, 'PATCH', { status: 'sent' })).status, 409);
  assert.equal((await call(`/records/${a.recordId}`, tokens.m2, 'PATCH', { status: 'cancelled' })).status, 409);
});

test('a different household cannot net these debts or impersonate their payer', async () => {
  const a = await debt('m1', 'm2', 5000);
  const result = await call('/settlements', outsider.token, 'POST', { mode: 'transfer', memberId: 'm2', expectedIds: [a.id], userId: 'm1' });
  assert.equal(result.status, 400);
  assert.equal((await snapshot()).obligations[0].status, 'unpaid');
  assert.equal((await call('/settlements', tokens.m1, 'POST', { mode: 'invalid', expectedIds: [a.id] })).status, 400);
  assert.equal((await call('/settlements', tokens.m1, 'POST', { mode: 'transfer' })).status, 400);
});

test('netting multiple roommates preserves every history entry on a shared purchase', async () => {
  const created = await call('/records', tokens.m1, 'POST', { kind: 'item', title: 'Shared lamp', category: 'Furniture', amount: 6000, payerId: 'm1', date: '2026-11-17', splitMode: 'equal', splits: { m1: 2000, m2: 2000, m3: 2000 } });
  const first = await settle('request');
  assert.equal(first.state.records.find((r) => r.id === created.recordId).history.length, 2);
  assert.equal(first.state.obligations.find((o) => o.fromId === 'm3').status, 'unpaid');
  const result = await settle('request', 'm1', 'm3');
  const record = result.state.records.find((r) => r.id === created.recordId);
  assert.equal(record.history.length, 3);
  assert(record.history.some((h) => h.text.includes('Jordan')));
  assert(record.history.some((h) => h.text.includes('Sam')));
  assert.deepEqual(record.shares, created.state.records[0].shares);
});


test('an unpaid net request can later offset to zero and settle its entire history', async () => {
  await debt('m2', 'm1', 5000);
  await settle('request');
  await debt('m1', 'm2', 5000);
  const result = await settle('transfer');
  assert.equal(result.status, 201);
  assert(!result.state.obligations.some(isOpenPayment));
  assert(result.state.records.every((r) => recordSettlement(result.state, r) === 'settled'));
});

test('confirmed settlements never get charged again when new debts are created', async () => {
  await debt('m1', 'm2', 10000);
  const first = await settle('transfer');
  const net = first.state.obligations.find((o) => o.source === 'settlement');
  await call(`/payments/${net.id}`, tokens.m2, 'PATCH', { status: 'confirmed' });
  await debt('m1', 'm2', 3000);
  const next = await settle('transfer');
  const active = next.state.obligations.filter(isOpenPayment);
  assert.equal(active.length, 1);
  assert.equal(active[0].amount, 3000);
  assert.equal(next.state.obligations.find((o) => o.id === net.id).status, 'confirmed');
});

test('net settlement links and archived originals survive reopening the database', async () => {
  await debt('m1', 'm2', 10000);
  await debt('m2', 'm1', 3000);
  const original = await settle('transfer');
  const stopped = new Promise((resolve) => server.close(resolve));
  server.closeAllConnections();
  await stopped;
  await db.close();
  db = await openDatabase({ databaseUrl: '', dataDir: join(directory, 'postgres') });
  server = (await createApp(db)).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
  const restored = await snapshot();
  assert.deepEqual(restored.obligations, original.state.obligations);
  assert(restored.records.every((r) => recordSettlement(restored, r) === 'unsettled'));
});


test('transfer targets one roommate even when another roommate also needs a transfer', async () => {
  const selected = await debt('m1', 'm2', 10000);
  await debt('m2', 'm1', 3000);
  const other = await debt('m1', 'm3', 8000);
  const result = await settle('transfer', 'm1', 'm2');
  assert.equal(result.status, 201);
  assert.equal(result.state.obligations.find((o) => o.id === other.id).status, 'unpaid');
  assert.equal(result.state.obligations.find((o) => o.id === selected.id).status, 'merged');
  assert.equal(result.state.obligations.filter((o) => o.source === 'settlement').length, 1);
  assert.equal(recordSettlement(result.state, result.state.records.find((r) => r.id === other.recordId)), 'unsettled');
});

test('request targets one roommate even when multiple roommates owe the current user', async () => {
  await debt('m2', 'm1', 5000);
  const other = await debt('m3', 'm1', 9000);
  const result = await settle('request', 'm1', 'm2');
  assert.equal(result.status, 201);
  assert.equal(result.state.obligations.find((o) => o.id === other.id).status, 'unpaid');
  assert.equal(result.state.obligations.filter((o) => o.requestedBy === 'm1').length, 1);
  const net = result.state.obligations.find((o) => o.source === 'settlement');
  assert.equal(net.fromId, 'm2');
  assert.equal(net.amount, 5000);
});

test('settlement requires one valid counterpart and rejects mixed-pair previews', async () => {
  const a = await debt('m1', 'm2', 5000);
  const b = await debt('m1', 'm3', 2000);
  for (const memberId of [undefined, 'm1', 'unknown']) {
    const result = await call('/settlements', tokens.m1, 'POST', { mode: 'transfer', memberId, expectedIds: [a.id] });
    assert.equal(result.status, 400);
  }
  assert.equal((await settle('transfer', 'm1', 'm2', [a.id, b.id])).status, 409);
  assert.equal((await settle('request', 'm1', 'm2')).status, 409);
  assert((await snapshot()).obligations.every((o) => o.status === 'unpaid'));
});
