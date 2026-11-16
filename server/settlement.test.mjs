import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedState } from './seed.mjs';
import { groupRecordsBySettlement, paymentSummary, recordSettlement } from '../src/logic.ts';

test('shared items are grouped by settlement while preserving their order', () => {
  const state = seedState();
  const items = state.records.filter((record) => record.kind === 'item');
  const groups = groupRecordsBySettlement(state, items);
  assert.deepEqual(groups.unsettled.map((record) => record.id), ['r1', 'r3', 'r4']);
  assert.deepEqual(groups.settled.map((record) => record.id), ['r2']);
  assert.equal(groups.cancelled.length, 0);
  assert.equal(state.records.length, 6);
});

test('sent payments remain unsettled until the receiver confirms', () => {
  const state = seedState();
  const sofa = state.records.find((record) => record.id === 'r1');
  assert.equal(recordSettlement(state, sofa), 'unsettled');
  assert.equal(paymentSummary(state, sofa.id).tone, 'wait');
  state.obligations = state.obligations.map((payment) => payment.recordId === sofa.id ? { ...payment, status: 'confirmed' } : payment);
  assert.equal(recordSettlement(state, sofa), 'settled');
  assert.equal(paymentSummary(state, sofa.id).label, 'Fully repaid');
});

test('expenses use the same grouping without including shared items', () => {
  const state = seedState();
  state.obligations = state.obligations.map((payment) => payment.recordId === 'r5' ? { ...payment, status: 'confirmed' } : payment);
  const groups = groupRecordsBySettlement(state, state.records.filter((record) => record.kind === 'expense'));
  assert.deepEqual(groups.unsettled.map((record) => record.id), ['r6']);
  assert.deepEqual(groups.settled.map((record) => record.id), ['r5']);
});

test('cancelled records are separate from both settled and unsettled records', () => {
  const state = seedState();
  state.records = state.records.map((record) => record.id === 'r3' ? { ...record, status: 'cancelled' } : record);
  const groups = groupRecordsBySettlement(state, state.records);
  assert.deepEqual(groups.cancelled.map((record) => record.id), ['r3']);
  assert(!groups.settled.some((record) => record.id === 'r3'));
  assert(!groups.unsettled.some((record) => record.id === 'r3'));
});

test('a pending transfer keeps an otherwise repaid item unsettled', () => {
  const state = seedState();
  const table = state.records.find((record) => record.id === 'r2');
  state.transfers = [{ id: 'pending', itemId: table.id, status: 'pending' }];
  assert.equal(recordSettlement(state, table), 'unsettled');
  assert.equal(paymentSummary(state, table.id).label, 'Change awaiting confirmation');
  state.transfers[0].status = 'declined';
  assert.equal(recordSettlement(state, table), 'settled');
});

test('buyout or sale debts prevent a Fully repaid label until they are confirmed', () => {
  for (const status of ['unpaid', 'sent', 'confirmed']) {
    const state = seedState();
    const table = state.records.find((record) => record.id === 'r2');
    table.status = 'sold';
    state.obligations.push({ id: 'sale-payment', recordId: table.id, source: 'transfer', status });
    assert.equal(recordSettlement(state, table), status === 'confirmed' ? 'settled' : 'unsettled');
    assert.equal(paymentSummary(state, table.id).tone, status === 'confirmed' ? 'ok' : status === 'sent' ? 'wait' : 'due');
  }
});

test('a record requiring no repayments belongs to the settled section', () => {
  const state = seedState();
  const record = state.records[0];
  state.obligations = state.obligations.filter((payment) => payment.recordId !== record.id);
  assert.equal(recordSettlement(state, record), 'settled');
  assert.equal(paymentSummary(state, record.id).label, 'No repayments needed');
  const groups = groupRecordsBySettlement(state, []);
  assert.deepEqual(groups, { unsettled: [], settled: [], cancelled: [] });
});
