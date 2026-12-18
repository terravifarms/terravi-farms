import test from 'node:test';
import assert from 'node:assert/strict';
import { cratesText, cratesFor, suggestBonus, toCrates, day } from './format.ts';

// Every example below is written in the farm's own books.
test('eggs to crates, as in the egg book', () => {
  assert.deepEqual(toCrates(1445), { crates: 48, loose: 5 });
  assert.deepEqual(toCrates(1661), { crates: 55, loose: 11 });
  assert.deepEqual(toCrates(3238), { crates: 107, loose: 28 });
  assert.equal(cratesText(14920), '497 crates + 10 eggs');
});
test('plus crates on large sales', () => {
  assert.equal(suggestBonus(500, 1, 100), 5);
  assert.equal(suggestBonus(650, 1, 100), 6);
  assert.equal(suggestBonus(20, 1, 100), 0);
});
test('crates for an amount paid', () => assert.equal(cratesFor(22500, 45), 500));
test('dates are day first', () => assert.equal(day('2026-11-29'), '29/11/2026'));
