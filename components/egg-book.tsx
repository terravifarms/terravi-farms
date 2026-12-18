'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Unsent } from '@/components/unsent';
import { clock, cratesText, num, pct } from '@/lib/format';
import type { EggEntry } from '@/lib/offline/entries';
import { SIGNED_OUT_TEXT, WAITING_TEXT, useUnsent } from '@/lib/offline/use-unsent';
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
const key = (room: number, slot: number) => `${room}:${slot}`;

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
  const { save: keepAndSend } = useUnsent(userId);
  const blocks = useMemo(() => [...new Set(rooms.map((r) => r.block_code))], [rooms]);
  const [block, setBlock] = useState(blocks[0] ?? '');
  const [draft, setDraft] = useState<Record<string, Cell>>({});
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const saved = useMemo(() => new Map(entries.map((e) => [key(e.room_id, e.slot_id), e])), [entries]);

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
    setBusy(true);
    const list = changes.map(([k, c]) => {
      const [room_id, slot_id] = k.split(':').map(Number);
      const s = saved.get(k);
      const payload: EggEntry = {
        room_id,
        slot_id,
        date,
        eggs: Number(c.eggs),
        broken: Number(c.broken || 0),
        id: s?.id,
        reason: s ? reason.trim() : undefined,
      };
      const where = `${rooms.find((r) => r.room_id === room_id)?.room_code}, ${slots.find((x) => x.id === slot_id)?.label}`;
      return { kind: 'eggs' as const, label: `${where}: ${payload.eggs} eggs, ${payload.broken} broken`, payload };
    });
    try {
      // Kept on this device first, so nothing is lost, then sent.
      const r = await keepAndSend(list);
      setDraft({});
      setReason('');
      setNote(
        r.status === 'sent'
          ? { ok: true, text: `${list.length} ${list.length === 1 ? 'entry' : 'entries'} saved` }
          : r.status === 'refused'
            ? { ok: false, text: `${r.sent} saved, ${r.errors.length} not accepted. See the list above.` }
            : { ok: false, text: r.signedOut ? SIGNED_OUT_TEXT : WAITING_TEXT },
      );
      if (r.status !== 'waiting' || r.sent) void safeRefresh(router);
    } catch {
      setNote({ ok: false, text: 'This device could not keep the entries. Nothing was saved. Try again.' });
    } finally {
      setBusy(false);
    }
  }

  const shown = rooms.filter((r) => r.block_code === block);
  const blockEggs = shown.reduce((t, r) => t + sum(r.room_id, 'eggs'), 0);
  const all = rooms.reduce((t, r) => t + sum(r.room_id, 'eggs'), 0);
  return (
    <>
      <Unsent user={userId} kinds={['eggs']} />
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
