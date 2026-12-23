import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { Field, Head, Stat } from '@/components/ui';
import { addBlock, addRoomWithBirds, startLaying } from '@/lib/actions';
import { pageFor } from '@/lib/auth';
import { day, num, today } from '@/lib/format';

const STAGE = { laying: 'Laying', growing: 'Growing', brooding: 'Brooding' } as const;

/** Rooms and blocks (FR-SET-08 to 10). Changing a flock or closing it stays in Settings. */
export default async function Rooms() {
  const { db } = await pageFor('/rooms');
  const tomorrow = new Date(Date.parse(today()) + 864e5).toISOString().slice(0, 10);
  const [{ data: blocks }, { data: rooms }, { data: flocks }, { data: now }] = await Promise.all([
    db.from('blocks').select('id, code, name').order('code'),
    db.from('rooms').select('id, code, block_id, capacity, status').order('sort'),
    db.from('flocks').select('*').is('closed_on', null),
    db.rpc('room_day', { p_date: tomorrow }),
  ]);
  const birds = new Map(((now ?? []) as { room_id: number; birds: number }[]).map((r) => [r.room_id, r.birds]));
  const flockOf = new Map((flocks ?? []).map((f) => [f.room_id, f]));
  const weeks = (f: { date_placed: string | null; age_days_at_placement: number }) =>
    f.date_placed
      ? Math.floor(((Date.parse(today()) - Date.parse(f.date_placed)) / 864e5 + f.age_days_at_placement) / 7)
      : null;
  const all = rooms ?? [];
  const total = all.reduce((t, r) => t + (birds.get(r.id) ?? 0), 0);
  return (
    <>
      <Head title="Rooms" />
      <div className="stats">
        <Stat label="Rooms">{num(all.length)}</Stat>
        <Stat label="Blocks">{num(blocks?.length ?? 0)}</Stat>
        <Stat label="Birds now">{num(total)}</Stat>
        <Stat label="Laying rooms">{num((flocks ?? []).filter((f) => f.stage === 'laying').length)}</Stat>
      </div>
      {(blocks ?? []).map((b) => {
        const list = all.filter((r) => r.block_id === b.id);
        return (
          <section className="card scroll" key={b.id}>
            <h2>
              {b.name ?? `Block ${b.code}`}{' '}
              <span className="empty">
                · {list.length} room{list.length === 1 ? '' : 's'} ·{' '}
                {num(list.reduce((t, r) => t + (birds.get(r.id) ?? 0), 0))} birds
              </span>
            </h2>
            {list.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Room</th>
                    <th>Stage</th>
                    <th>Breed</th>
                    <th>Placed</th>
                    <th className="n">Age</th>
                    <th className="n">Birds now</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {list.map((r) => {
                    const f = flockOf.get(r.id);
                    const w = f ? weeks(f) : null;
                    return (
                      <tr key={r.id}>
                        <td>
                          <b>{r.code}</b>
                          {r.capacity ? <small className="empty"> holds {num(r.capacity)}</small> : null}
                        </td>
                        <td>{f ? STAGE[f.stage] : <span className="empty">Empty ({r.status})</span>}</td>
                        <td>{f?.breed ?? ''}</td>
                        <td>
                          {f?.date_placed ? day(f.date_placed) : ''}
                          {f?.source ? <small className="empty"> from {f.source}</small> : null}
                        </td>
                        <td className="n">{w == null ? '' : `${w} weeks`}</td>
                        <td className="n">{f ? num(birds.get(r.id) ?? 0) : ''}</td>
                        <td>
                          {f && f.stage !== 'laying' && (
                            <ActionForm
                              action={startLaying}
                              button="Started laying"
                              tone="quiet"
                              className="inline"
                              confirm={`Mark room ${r.code} as laying? It will get rows in the egg book.`}
                            >
                              <input type="hidden" name="id" value={f.id} />
                            </ActionForm>
                          )}
                          {f && (
                            <Link className="link" href={`/birds?room=${f.id}#change`}>
                              Change number
                            </Link>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className="empty">No rooms in this block yet. Add one below.</p>
            )}
          </section>
        );
      })}
      <section className="card">
        <h2>Add a room with its birds</h2>
        <p className="empty">
          The room is saved with its flock, so it shows in the egg book (when laying) and the bird record at once. Empty
          rooms and closing a flock are in <Link href="/settings">Settings</Link>.
        </p>
        <ActionForm action={addRoomWithBirds} button="Add room">
          <div className="cols">
            <Field label="Block">
              <select name="block_id" required>
                {(blocks ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name ?? `Block ${b.code}`}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Room name" hint="e.g. B11 or E1">
              <input name="code" required pattern="[A-Za-z]{1,3}[0-9]{1,3}" />
            </Field>
            <Field label="Stage">
              <select name="stage" defaultValue="laying">
                <option value="laying">Laying</option>
                <option value="growing">Growing</option>
                <option value="brooding">Brooding (chicks)</option>
              </select>
            </Field>
            <Field label="Number of birds" hint="Type 0 if they will be moved in">
              <input name="birds" inputMode="numeric" pattern="[0-9]+" required />
            </Field>
            <Field label="Breed">
              <input name="breed" placeholder="e.g. Isa Brown" />
            </Field>
            <Field label="Date the birds came">
              <input name="date_placed" type="date" defaultValue={today()} max={today()} required />
            </Field>
            <Field label="Age when they came (weeks)">
              <input name="age_weeks" inputMode="decimal" defaultValue="0" />
            </Field>
            <Field label="Where from">
              <input name="source" placeholder="e.g. Hatchery, or moved from B2" />
            </Field>
            <Field label="Room holds (birds)" hint="Optional">
              <input name="capacity" inputMode="numeric" />
            </Field>
          </div>
        </ActionForm>
      </section>
      <section className="card">
        <h2>Add a block</h2>
        <ActionForm action={addBlock} button="Add block">
          <div className="cols">
            <Field label="Letter" hint="e.g. E">
              <input name="code" required pattern="[A-Za-z]{1,3}" />
            </Field>
            <Field label="Name" hint="Optional, e.g. New pen house">
              <input name="name" />
            </Field>
          </div>
        </ActionForm>
      </section>
    </>
  );
}
