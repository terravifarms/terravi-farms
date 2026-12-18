import test from 'node:test';
import assert from 'node:assert/strict';
import { birdFromForm, readingFromForm } from './entries.ts';

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

test('bird record: 8 deaths in room B2, nothing else typed', () => {
  assert.deepEqual(birdFromForm(form({ flock_id: '12', date: '2026-12-18', mortality: '8', culls: '', feed_kg: '' })), {
    flock_id: 12,
    date: '2026-12-18',
    mortality: 8,
    culls: 0,
    feed_kg: null,
    mortality_cause: null,
    change_reason: null,
  });
});

test('bird record: 0 deaths must be typed, so the manager knows the room was checked', () => {
  assert.match(String(birdFromForm(form({ flock_id: '1', date: '2026-12-18', mortality: '' }))), /Enter 0/);
  assert.match(String(birdFromForm(form({ flock_id: '1', date: '2026-12-18', mortality: '2.5' }))), /whole/);
  assert.equal(
    (birdFromForm(form({ flock_id: '1', date: 'x', mortality: '0', feed_kg: '12.5' })) as { feed_kg: number }).feed_kg,
    12.5,
  );
});

test('tank reading is timed when typed, not when sent', () => {
  const at = new Date('2026-12-18T07:15:00Z');
  assert.deepEqual(readingFromForm(form({ tank_id: '3', level_litres: '1000', refill_litres: '500' }), at), {
    tank_id: 3,
    read_at: '2026-12-18T07:15:00.000Z',
    level_litres: 1000,
    refill_litres: 500,
  });
  assert.match(String(readingFromForm(form({ tank_id: '3', level_litres: '' }), at)), /litres in the tank/);
});
