import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, createQueue, memoryStore, type Job, type Outcome } from './queue.ts';

const A = 'user-a';
const job = (label: string, user = A) => ({ user, kind: 'eggs' as const, label, payload: { label } });

test('a record waits on the device while there is no network, then goes', async () => {
  const q = createQueue(memoryStore());
  await q.add(job('B2, 8 am'));
  let online = false;
  const send = async (): Promise<Outcome> => (online ? { status: 'sent' } : { status: 'offline' });
  let r = await q.flush(A, send);
  assert.deepEqual([r.sent, r.waiting, r.offline], [0, 1, true]);
  assert.equal((await q.list(A)).length, 1);
  online = true;
  r = await q.flush(A, send);
  assert.deepEqual([r.sent, r.waiting], [1, 0]);
  assert.equal((await q.list(A)).length, 0);
});

test('stops at the first sign of no network, and keeps the order', async () => {
  const q = createQueue(memoryStore());
  for (const l of ['first', 'second', 'third']) await q.add(job(l));
  const tried: string[] = [];
  const r = await q.flush(A, async (j: Job) => {
    tried.push(j.label);
    return { status: 'offline' };
  });
  assert.deepEqual(tried, ['first']);
  assert.equal(r.waiting, 3);
  assert.deepEqual(
    (await q.list(A)).map((j) => j.label),
    ['first', 'second', 'third'],
  );
});

test('a refused record stays, with the reason, and is not sent again', async () => {
  const q = createQueue(memoryStore());
  await q.add(job('bad'));
  await q.add(job('good'));
  let calls = 0;
  const send = async (j: Job): Promise<Outcome> => {
    calls++;
    return j.label === 'bad' ? { status: 'refused', error: 'That day is closed.' } : { status: 'sent' };
  };
  const r = await q.flush(A, send);
  assert.deepEqual([r.sent, r.refused], [1, 1]);
  const left = await q.list(A);
  assert.deepEqual(
    left.map((j) => [j.label, j.error]),
    [['bad', 'That day is closed.']],
  );
  await q.flush(A, send);
  assert.equal(calls, 2);
  await q.remove(left[0].id!);
  assert.equal((await q.list(A)).length, 0);
});

test('a record is never sent twice at once, and one added meanwhile is still tried', async () => {
  const q = createQueue(memoryStore());
  await q.add(job('one'));
  const sent: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((ok) => (release = ok));
  const send = async (j: Job): Promise<Outcome> => {
    sent.push(j.label);
    if (j.label === 'one') await gate;
    return { status: 'sent' };
  };
  const first = q.flush(A, send);
  await q.add(job('two'));
  const second = q.flush(A, send);
  release();
  await Promise.all([first, second]);
  assert.deepEqual(sent, ['one', 'two']);
});

test('each login only sends its own records', async () => {
  const q = createQueue(memoryStore());
  await q.add(job('admin entry', 'admin'));
  await q.add(job('staff entry', 'staff'));
  const sent: string[] = [];
  await q.flush('staff', async (j) => (sent.push(j.label), { status: 'sent' }));
  assert.deepEqual(sent, ['staff entry']);
  assert.equal((await q.list('admin')).length, 1);
});

test('a thrown network error waits; other errors are shown', async () => {
  const q = createQueue(memoryStore());
  await q.add(job('x'));
  let r = await q.flush(A, async () => {
    throw new TypeError('Failed to fetch');
  });
  assert.equal(r.offline, true);
  r = await q.flush(A, async () => {
    throw new Error('Something odd');
  });
  assert.equal((await q.list(A))[0].error, 'Something odd');
});

test('errors are sorted into wait or refuse', () => {
  assert.equal(classify(null), 'sent');
  assert.equal(classify({ message: 'TypeError: Failed to fetch' }), 'offline');
  assert.equal(classify({ message: 'Load failed' }), 'offline');
  assert.equal(classify({ message: 'anything' }, false), 'offline');
  assert.equal(classify({ message: 'JWT expired', code: 'PGRST301' }), 'signed-out');
  assert.equal(classify({ message: 'Bad gateway', status: 502 }), 'offline');
  assert.equal(
    classify({ message: 'That day is closed. Ask the admin to make the change.', code: 'P0001' }),
    'refused',
  );
});
