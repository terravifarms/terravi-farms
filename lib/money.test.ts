import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categoryLabel, period } from './money.ts';

test('a month runs from the 1st to the last day, or to today', () => {
  assert.deepEqual(period({ period: 'month', date: '2026-02-10' }, '2026-12-23'), {
    kind: 'month',
    at: '2026-02-10',
    from: '2026-02-01',
    to: '2026-02-28',
  });
  assert.equal(period({}, '2026-12-23').from, '2026-12-01');
  assert.equal(period({}, '2026-12-23').to, '2026-12-23');
});
test('a week starts on Monday', () => {
  const p = period({ period: 'week', date: '2026-12-23' }, '2026-12-31'); // a Wednesday
  assert.equal(p.from, '2026-12-21');
  assert.equal(p.to, '2026-12-27');
});
test('dates that are not dates are ignored', () => {
  assert.equal(period({ from: 'x', date: '2026-13' }, '2026-12-23').from, '2026-12-01');
  assert.deepEqual(
    [period({ from: '2026-11-01', to: '2026-11-15' }, '2026-12-23').kind, period({ period: 'day' }, '2026-12-23').from],
    ['range', '2026-12-23'],
  );
});
test('the words for each kind of spending', () => {
  assert.equal(categoryLabel('advance'), 'Staff advance');
  assert.equal(categoryLabel('utilities'), 'Electricity and water');
});
