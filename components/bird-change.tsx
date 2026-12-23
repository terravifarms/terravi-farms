'use client';
import { useState } from 'react';

export type BirdRoom = { flock_id: number; room_code: string; birds: number };
const KINDS = [
  ['placed', 'New birds placed'],
  ['sold', 'Birds sold'],
  ['moved', 'Moved to another room'],
  ['recount', 'Counted again'],
] as const;
const HELP = {
  placed: 'Adds the birds to the room. Pay for bought birds as an expense once money accounts are in.',
  sold: 'Takes the birds off the room. Old layers sold at the end of laying go here.',
  moved: 'Takes the birds off one room and adds them to the other, in one step.',
  recount: 'Sets the room to the number counted. Say why: the difference and the reason show in Who did what.',
};

/** The fields of the "change the number of birds" form. They change with what happened. */
export function BirdChangeFields({ rooms, room, date }: { rooms: BirdRoom[]; room?: number; date: string }) {
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>('placed');
  const [from, setFrom] = useState(String(room ?? rooms[0]?.flock_id ?? ''));
  const now = rooms.find((r) => String(r.flock_id) === from)?.birds;
  return (
    <>
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="kind" value={kind} />
      <div className="choices" role="group" aria-label="What happened">
        {KINDS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={`btn ${kind === k ? '' : 'quiet'}`}
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="cols">
        <label className="field">
          <span>{kind === 'moved' ? 'From room' : 'Room'}</span>
          <select name="flock_id" value={from} onChange={(e) => setFrom(e.target.value)}>
            {rooms.map((r) => (
              <option key={r.flock_id} value={r.flock_id}>
                {r.room_code}
              </option>
            ))}
          </select>
          {now != null && <small>{now.toLocaleString('en-GB')} birds there now</small>}
        </label>
        {kind === 'moved' && (
          <label className="field">
            <span>To room</span>
            <select name="to" key={from}>
              {rooms
                .filter((r) => String(r.flock_id) !== from)
                .map((r) => (
                  <option key={r.flock_id} value={r.flock_id}>
                    {r.room_code}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label className="field">
          <span>{kind === 'recount' ? 'Birds counted in the room' : 'How many birds'}</span>
          <input name="birds" inputMode="numeric" pattern="[0-9]+" required />
        </label>
        {kind === 'sold' && (
          <>
            <label className="field">
              <span>Sold to</span>
              <input name="buyer" placeholder="e.g. Market buyer" />
            </label>
            <label className="field">
              <span>Amount received (GH₵)</span>
              <input name="amount" inputMode="decimal" />
            </label>
          </>
        )}
        {kind === 'recount' ? (
          <label className="field">
            <span>Why the count changed</span>
            <input name="reason" required placeholder="e.g. Birds missing, count was wrong" />
          </label>
        ) : (
          <label className="field">
            <span>{kind === 'placed' ? 'Where from' : 'Note'}</span>
            <input name="note" placeholder={kind === 'placed' ? 'e.g. From the hatchery' : ''} />
          </label>
        )}
      </div>
      <p className="empty">{HELP[kind]}</p>
    </>
  );
}
