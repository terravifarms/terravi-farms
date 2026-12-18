'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { clock, cratesText, num, pct } from '@/lib/format';
import { safeRefresh } from '@/lib/refresh';

export type Room = {
  room_id: number;
  room_code: string;
  block_code: string;
  birds: number;
  stage: string;
  production: number | null;
  avg7: number | null;
};
export type Slot = { id: number; label: string };
export type Entry = {
  id: number;
  room_id: number;
  slot_id: number;
  eggs: number;
  broken: number;
  recorded_by?: string | null;
  updated_by?: string | null;
  created_at?: string;
  updated_at?: string;
};
type Cell = { eggs: string; broken: string };
type Queued = {
  room_id: number;
  slot_id: number;
  date: string;
  eggs: number;
  broken: number;
  id?: number;
  reason?: string;
  label: string;
  error?: string;
};

const key = (room: number, slot: number) => `${room}:${slot}`;
const lost = (e: { message: string } | null) =>
  !!e && (!navigator.onLine || /fetch|network|load failed/i.test(e.message));

/** The egg collection book. Each room is a column with its bird count in brackets, as on paper. */
export function EggBook({
  userId,
  date,
  isToday,
  rooms,
  slots,
  entries,
  canWrite,
  names,
}: {
  userId: string;
  date: string;
  isToday: boolean;
  rooms: Room[];
  slots: Slot[];
  entries: Entry[];
  canWrite: boolean;
  /** Given only to the admin: shows who entered and who changed each count. */
  names?: Record<string, string>;
}) {
  const router = useRouter();
  const store = `terravi-unsent-${userId}`;
  const blocks = useMemo(() => [...new Set(rooms.map((r) => r.block_code))], [rooms]);
  const [block, setBlock] = useState(blocks[0] ?? '');
  const [draft, setDraft] = useState<Record<string, Cell>>({});
  const [queue, setQueue] = useState<Queued[]>([]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const sending = useRef(false); // never send the same entry twice at once
  const saved = useMemo(() => new Map(entries.map((e) => [key(e.room_id, e.slot_id), e])), [entries]);

  const keep = useCallback(
    (q: Queued[]) => {
      setQueue(q);
      try {
        localStorage.setItem(store, JSON.stringify(q));
      } catch {
        /* private window */
      }
    },
    [store],
  );
  const read = useCallback((): Queued[] => {
    try {
      return JSON.parse(localStorage.getItem(store) ?? '[]');
    } catch {
      return [];
    }
  }, [store]);

  const send = useCallback(async (list: Queued[]) => {
    const db = createClient();
    const left: Queued[] = [];
    let done = 0;
    let offline = false;
    for (const q of list) {
      if (offline) {
        left.push(q);
        continue;
      }
      const row = { eggs: q.eggs, broken: q.broken, change_reason: q.reason || null };
      const { data, error } = q.id
        ? await db.from('egg_collections').update(row).eq('id', q.id).select('id')
        : await db
            .from('egg_collections')
            .insert({ room_id: q.room_id, slot_id: q.slot_id, collect_date: q.date, ...row })
            .select('id');
      if (lost(error)) {
        offline = true;
        left.push(q);
      } else if (error?.code === '23505')
        left.push({ ...q, error: 'Someone already entered this. Check the figure, then remove this one.' });
      else if (error || !data?.length)
        left.push({ ...q, error: error?.message ?? 'You are not allowed to change this entry.' });
      else done++;
    }
    return { left, done, offline };
  }, []);

  const retry = useCallback(async () => {
    if (sending.current) return;
    const list = read();
    if (!list.some((q) => !q.error)) {
      setQueue(list);
      return;
    }
    sending.current = true;
    const r = await send(list.filter((q) => !q.error));
    sending.current = false;
    keep([...list.filter((q) => q.error), ...r.left]);
    if (r.done) void safeRefresh(router);
  }, [read, send, keep, router]);
  useEffect(() => {
    void retry();
    window.addEventListener('online', retry);
    const t = setInterval(retry, 20_000);
    return () => {
      window.removeEventListener('online', retry);
      clearInterval(t);
    };
  }, [retry]);

  const value = (room: number, slot: number): Cell => {
    const k = key(room, slot);
    const s = saved.get(k);
    return draft[k] ?? { eggs: s ? String(s.eggs) : '', broken: s ? String(s.broken || '') : '' };
  };
  const set = (room: number, slot: number, part: keyof Cell, v: string) => {
    setNote(null);
    setDraft((d) => ({ ...d, [key(room, slot)]: { ...value(room, slot), [part]: v.replace(/\D/g, '').slice(0, 5) } }));
  };
  const sum = (room: number, part: keyof Cell) => slots.reduce((t, s) => t + Number(value(room, s.id)[part] || 0), 0);
  const changes = Object.entries(draft).filter(([k, c]) => {
    const s = saved.get(k);
    return s ? c.eggs !== '' && (Number(c.eggs) !== s.eggs || Number(c.broken || 0) !== s.broken) : c.eggs !== '';
  });
  const needsReason = !isToday && changes.some(([k]) => saved.has(k));
  const high = rooms
    .filter((r) => r.stage === 'laying' && sum(r.room_id, 'eggs') + sum(r.room_id, 'broken') > r.birds)
    .map((r) => r.room_code);

  async function save() {
    if (needsReason && !reason.trim()) {
      setNote({ ok: false, text: 'Give a reason for changing a past record.' });
      return;
    }
    if (sending.current) {
      setNote({ ok: false, text: 'Still sending earlier entries. Try again in a moment.' });
      return;
    }
    setBusy(true);
    const list: Queued[] = changes.map(([k, c]) => {
      const [room_id, slot_id] = k.split(':').map(Number);
      const s = saved.get(k);
      return {
        room_id,
        slot_id,
        date,
        eggs: Number(c.eggs),
        broken: Number(c.broken || 0),
        id: s?.id,
        reason: s ? reason.trim() : undefined,
        label: `${rooms.find((r) => r.room_id === room_id)?.room_code}, ${slots.find((x) => x.id === slot_id)?.label}`,
      };
    });
    const before = read();
    keep([...before, ...list]); // on the phone first, so nothing is lost
    sending.current = true;
    const r = await send(list);
    sending.current = false;
    keep([...before, ...r.left]);
    setDraft({});
    setReason('');
    setBusy(false);
    setNote(
      r.offline
        ? { ok: false, text: 'No network. Saved on this phone and will be sent when the network returns.' }
        : r.left.length
          ? { ok: false, text: `${r.done} saved, ${r.left.length} not accepted. See the list above.` }
          : { ok: true, text: `${r.done} ${r.done === 1 ? 'entry' : 'entries'} saved` },
    );
    if (r.done) void safeRefresh(router);
  }

  const shown = rooms.filter((r) => r.block_code === block);
  const blockEggs = shown.reduce((t, r) => t + sum(r.room_id, 'eggs'), 0);
  const all = rooms.reduce((t, r) => t + sum(r.room_id, 'eggs'), 0);
  return (
    <>
      {queue.length > 0 && (
        <section className="unsent">
          <b>Not yet sent ({queue.length})</b>
          <ul>
            {queue.map((q, i) => (
              <li key={i}>
                {q.label}: {q.eggs} eggs, {q.broken} broken {q.error && <em>{q.error}</em>}{' '}
                {q.error && (
                  <button className="link" onClick={() => keep(queue.filter((_, j) => j !== i))}>
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="tabs" role="tablist" aria-label="Block">
        {blocks.map((b) => (
          <button key={b} role="tab" aria-selected={b === block} onClick={() => setBlock(b)}>
            Block {b}
          </button>
        ))}
      </div>
      <div className="book">
        {shown.map((r) => {
          const live = r.birds ? (100 * (sum(r.room_id, 'eggs') + sum(r.room_id, 'broken'))) / r.birds : null;
          return (
            <table key={r.room_id} className="page">
              <caption>
                Room {r.room_code} <span>({num(r.birds)})</span>
                {r.stage !== 'laying' && <em> {r.stage}</em>}
              </caption>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>No. of eggs</th>
                  <th>Broken</th>
                </tr>
              </thead>
              <tbody>
                {slots.map((s) => {
                  const v = value(r.room_id, s.id);
                  const k = key(r.room_id, s.id);
                  const on = changes.some(([c]) => c === k);
                  return (
                    <tr key={s.id} className={on ? 'edited' : ''}>
                      <th scope="row">{s.label}</th>
                      {(['eggs', 'broken'] as const).map((p) => (
                        <td key={p}>
                          <input
                            inputMode="numeric"
                            pattern="[0-9]*"
                            value={v[p]}
                            disabled={!canWrite}
                            onChange={(e) => set(r.room_id, s.id, p, e.target.value)}
                            aria-label={`${r.room_code} ${s.label} ${p}`}
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  <td>{num(sum(r.room_id, 'eggs'))}</td>
                  <td>{num(sum(r.room_id, 'broken'))}</td>
                </tr>
                <tr className="rate">
                  <td colSpan={3}>
                    Production {sum(r.room_id, 'eggs') ? pct(live) : '–'}
                    {r.avg7 != null && <> · usually {pct(r.avg7)}</>}
                  </td>
                </tr>
                {names && (
                  <tr className="by">
                    <td colSpan={3}>
                      {slots.map((sl) => {
                        const e = saved.get(key(r.room_id, sl.id));
                        if (!e) return null;
                        return (
                          <span key={sl.id}>
                            {sl.label}: {names[e.recorded_by ?? ''] ?? 'System'} {clock(e.created_at!)}
                            {e.updated_by && (
                              <>
                                {' '}
                                · changed by {names[e.updated_by] ?? 'System'} {clock(e.updated_at!)}
                              </>
                            )}
                          </span>
                        );
                      })}
                    </td>
                  </tr>
                )}
              </tfoot>
            </table>
          );
        })}
      </div>
      <p className="sumline">
        Block {block}: <b>{num(blockEggs)} eggs</b> = {cratesText(blockEggs)}
        <br />
        All blocks: <b>{num(all)} eggs</b> = {cratesText(all)}
      </p>
      {high.length > 0 && (
        <p className="warnline">More eggs than birds in {high.join(', ')}. Check the figures before saving.</p>
      )}
      {canWrite && (
        <div className="savebar">
          {needsReason && (
            <input
              placeholder="Reason for the change"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-label="Reason for the change"
            />
          )}
          <button className="btn" disabled={busy || changes.length === 0} onClick={save}>
            {busy
              ? 'Saving…'
              : changes.length
                ? `Save ${changes.length} ${changes.length === 1 ? 'entry' : 'entries'}`
                : 'Nothing to save'}
          </button>
          <span role="status" className={note ? (note.ok ? 'good' : 'bad') : ''}>
            {note?.text}
          </span>
        </div>
      )}
    </>
  );
}
