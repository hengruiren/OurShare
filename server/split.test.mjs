import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completeSplitInputs, parseSplitInput, percentSplit } from '../src/logic.ts';

test('two people automatically split the remaining amount to the cent', () => {
  const split = completeSplitInputs(['a', 'b'], { a: '20', b: '50' }, null, 'amount', 10000);
  assert.equal(split.values.a, '20');
  assert.equal(split.values.b, '80.00');
  assert.equal(split.automaticId, 'b');
  assert.equal(completeSplitInputs(['a', 'b'], { a: '20.01' }, null, 'amount', 10001).values.b, '80.00');
});

test('three people calculate the last amount from the first two', () => {
  const split = completeSplitInputs(['a', 'b', 'c'], { a: '20', b: '30' }, null, 'amount', 10000);
  assert.equal(split.values.c, '50.00');
  assert.equal(completeSplitInputs(['a', 'b', 'c'], { a: '20', b: '' }, null, 'amount', 10000).remaining, null);
});

test('two and three people calculate percentages from 100 percent', () => {
  assert.equal(completeSplitInputs(['a', 'b'], { a: '20' }, null, 'percent', 10000).values.b, '80');
  assert.equal(completeSplitInputs(['a', 'b', 'c'], { a: '20', b: '30' }, null, 'percent', 10000).values.c, '50');
  assert.equal(completeSplitInputs(['a', 'b', 'c'], { a: '33.33', b: '33.33' }, null, 'percent', 1).values.c, '33.34');
});

test('either person can become the automatically calculated person', () => {
  const before = completeSplitInputs(['a', 'b'], { a: '20' }, null, 'amount', 10000);
  const after = completeSplitInputs(['a', 'b'], { ...before.values, b: '25' }, 'a', 'amount', 10000);
  assert.equal(after.values.a, '75.00');
  assert.equal(after.values.b, '25');
});

test('changing totals or selected people recalculates the remaining share', () => {
  assert.equal(completeSplitInputs(['a', 'b'], { a: '20' }, 'b', 'amount', 12000).values.b, '100.00');
  const removed = completeSplitInputs(['a', 'b'], { a: '20', b: '30', c: '50' }, 'c', 'amount', 10000);
  assert.equal(removed.automaticId, 'b');
  assert.equal(removed.values.b, '80.00');
  assert.equal(Object.hasOwn(removed.values, 'c'), false);
});

test('over-allocation is reported without showing a negative automatic share', () => {
  const amount = completeSplitInputs(['a', 'b'], { a: '120' }, null, 'amount', 10000);
  assert.equal(amount.remaining, -2000);
  assert.equal(amount.values.b, '');
  const percent = completeSplitInputs(['a', 'b', 'c'], { a: '80', b: '30' }, null, 'percent', 10000);
  assert.equal(percent.remaining, -1000);
  assert.equal(percent.values.c, '');
});

test('blank, invalid and incomplete inputs do not silently become zero', () => {
  for (const input of ['', '.', '-1', 'abc', '1.001']) {
    assert.equal(completeSplitInputs(['a', 'b'], { a: input }, null, 'amount', 10000).remaining, null);
    assert.equal(completeSplitInputs(['a', 'b'], { a: input }, null, 'percent', 10000).remaining, null);
  }
  assert.equal(completeSplitInputs(['a', 'b'], { a: '0' }, null, 'amount', 10000).values.b, '100.00');
  assert.equal(completeSplitInputs(['a', 'b'], { a: '100' }, null, 'percent', 10000).values.b, '0');
});

test('one person gets the full amount or 100 percent', () => {
  assert.equal(completeSplitInputs(['a'], {}, null, 'amount', 2345).values.a, '23.45');
  assert.equal(completeSplitInputs(['a'], {}, null, 'percent', NaN).values.a, '100');
  assert.equal(completeSplitInputs([], {}, null, 'amount', 10000).automaticId, undefined);
});

test('automatically calculated percentages produce splits that sum exactly to the price', () => {
  const split = completeSplitInputs(['a', 'b', 'c'], { a: '33.33', b: '33.33' }, null, 'percent', 10001);
  const percentages = Object.fromEntries(Object.entries(split.values).map(([id, value]) => [id, parseSplitInput(value, 'percent') / 100]));
  const cents = percentSplit(10001, percentages);
  assert.equal(Object.values(cents).reduce((total, value) => total + value, 0), 10001);
});

test('leftover cents from a percentage split go to the largest fractions, not the first person', () => {
  assert.deepEqual(percentSplit(1000, { a: 33.33, b: 33.33, c: 33.34 }), { a: 333, b: 333, c: 334 });
  assert.deepEqual(percentSplit(101, { a: 10, b: 90 }), { a: 10, b: 91 });
  assert.deepEqual(percentSplit(9000, { a: 60, b: 40 }), { a: 5400, b: 3600 });
});
