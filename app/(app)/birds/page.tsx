import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { CancelList } from '@/components/cancel-entry';
import { QueuedForm } from '@/components/queued-form';
import { Unsent } from '@/components/unsent';
import { BirdChangeFields } from '@/components/bird-change';
import { DateBar, Field, Head, PastNote, Stat } from '@/components/ui';
import { recordBirdChange } from '@/lib/actions';
import { isBoss, pageFor } from '@/lib/auth';
import { clock, day, num, pickDate, today } from '@/lib/format';

export default async function Birds({ searchParams }: { searchParams: Promise<{ date?: string; room?: string }> }) {
  const { db, me } = await pageFor('/birds');
  const q = await searchParams;
  const date = pickDate(q.date);
  const next = new Date(Date.parse(date) + 864e5).toISOString().slice(0, 10);
  const write = true;
  const [{ data }, { data: recs }, { data: people }, { data: given }, { data: after }, { data: changes }, { data: s }] =
    await Promise.all([
      db.rpc('room_day', { p_date: date }),
      db.from('daily_bird_records').select('*').eq('record_date', date),
      db.from('profiles').select('id, full_name'),
      db.from('treatments').select('id, flock_id, product_name, recorded_by, created_at').eq('treatment_date', date),
      // Birds at the start of the next day = birds now, after every entry of this day (FR-BRD-09)
      db.rpc('room_day', { p_date: next }),
      db.from('bird_changes').select('*').eq('change_date', date).order('created_at'),
      db.from('settings').select('late_entry_days').single(),
    ]);
  const nowIn = new Map(((after ?? []) as { flock_id: number; birds: number }[]).map((r) => [r.flock_id, r.birds]));
  const name = new Map<string | null, string>(people?.map((p) => [p.id, p.full_name]));
  const rooms = (data ?? []) as {
    room_id: number;
    room_code: string;
    flock_id: number;
    stage: string;
    birds: number;
  }[];
  const rec = new Map(recs?.map((r) => [r.flock_id, r]));
  const t = (k: 'mortality' | 'culls') => (recs ?? []).reduce((a, r) => a + r[k], 0);
  const roomOf = new Map(rooms.map((r) => [r.flock_id, r.room_code]));
  const birdsNow = (f: number) => nowIn.get(f) ?? rooms.find((r) => r.flock_id === f)?.birds ?? 0;
  const changeText = (c: {
    kind: string;
    flock_id: number;
    to_flock_id: number | null;
    birds: number;
    difference: number;
    buyer: string | null;
    amount: number | null;
    change_reason: string | null;
    note: string | null;
  }) => {
    const room = roomOf.get(c.flock_id) ?? '';
    if (c.kind === 'placed') return `Room ${room}: ${num(c.birds)} new birds placed${c.note ? ` (${c.note})` : ''}`;
    if (c.kind === 'sold')
      return `Room ${room}: ${num(c.birds)} birds sold${c.buyer ? ` to ${c.buyer}` : ''}${c.amount ? ` for GH₵ ${num(Number(c.amount))}` : ''}`;
    if (c.kind === 'moved')
      return `${num(c.birds)} birds moved from room ${room} to room ${roomOf.get(c.to_flock_id ?? 0) ?? ''}`;
    return `Room ${room} counted again: ${num(c.birds)} birds (${c.difference > 0 ? '+' : '−'}${num(Math.abs(c.difference))}). ${c.change_reason ?? ''}`;
  };
  const changed = (f: number) =>
    (changes ?? []).reduce(
      (t, c) =>
        t +
        (c.flock_id === f ? (c.kind === 'placed' ? c.birds : c.kind === 'recount' ? c.difference : -c.birds) : 0) +
        (c.to_flock_id === f ? c.birds : 0),
      0,
    );
  const mayCancel = (by: string | null) => isBoss(me) || (by === me.id && date === today());
  const cancellable = [
    ...(recs ?? [])
      .filter((r) => mayCancel(r.recorded_by) && !r.birds_in && !r.birds_out)
      .map((r) => ({
        table: 'daily_bird_records',
        id: r.id,
        what: `Room ${roomOf.get(r.flock_id) ?? ''}: ${r.mortality} dead, ${r.culls} culled`,
        who: name.get(r.recorded_by) ?? '',
        at: clock(r.created_at),
      })),
    ...(given ?? [])
      .filter((x) => mayCancel(x.recorded_by))
      .map((x) => ({
        table: 'treatments',
        id: x.id,
        what: `Room ${roomOf.get(x.flock_id) ?? ''}: ${x.product_name} given`,
        who: name.get(x.recorded_by) ?? '',
        at: clock(x.created_at),
      })),
    ...(changes ?? [])
      .filter((c) => mayCancel(c.recorded_by))
      .map((c) => ({
        table: 'bird_changes',
        id: c.id,
        what: changeText(c),
        who: name.get(c.recorded_by) ?? '',
        at: clock(c.created_at),
      })),
  ];
  return (
    <>
      <Head title="Daily bird record">
        <DateBar date={date} />
      </Head>
      <div className="stats">
        <Stat label="Birds at the start of the day">{num(rooms.reduce((a, r) => a + r.birds, 0))}</Stat>
        <Stat label="Birds now" note="Changes with every entry">
          {num(rooms.reduce((a, r) => a + birdsNow(r.flock_id), 0))}
        </Stat>
        <Stat label="Deaths">{num(t('mortality'))}</Stat>
        <Stat label="Culled">{num(t('culls'))}</Stat>
        <Stat label="Rooms recorded">
          {recs?.length ?? 0} of {rooms.length}
        </Stat>
      </div>
      <PastNote date={date} admin={isBoss(me)} lateDays={s?.late_entry_days} />
      <Unsent user={me.id} kinds={['birds']} />
      <section className="card" id="change">
        <h2>Change the number of birds in a room</h2>
        <ActionForm action={recordBirdChange} button="Save">
          <BirdChangeFields
            key={q.room ?? 'all'}
            date={date}
            room={Number(q.room) || undefined}
            rooms={rooms.map((r) => ({ flock_id: r.flock_id, room_code: r.room_code, birds: birdsNow(r.flock_id) }))}
          />
        </ActionForm>
        {!!changes?.length && (
          <table style={{ marginTop: 12 }}>
            <thead>
              <tr>
                <th>Time</th>
                <th>Change</th>
                <th>By</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((c) => (
                <tr key={c.id}>
                  <td className="empty">{clock(c.created_at)}</td>
                  <td>{changeText(c)}</td>
                  <td className="empty">{name.get(c.recorded_by) ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <p className="empty">
        Enter deaths and culled birds. The number of birds in the room goes down as soon as you save. Save 0 when no
        bird died, so the manager knows the room was checked.
      </p>
      <section className="card scroll">
        <table>
          <thead>
            <tr>
              <th>Room</th>
              <th className="n">At the start</th>
              <th>Record for the day</th>
              <th className="n">Birds now</th>
            </tr>
          </thead>
          <tbody>
            {rooms.map((r) => {
              const x = rec.get(r.flock_id);
              return (
                <tr key={r.flock_id}>
                  <td>
                    <Link href={`/birds/${r.flock_id}`}>
                      <b>{r.room_code}</b>
                    </Link>
                    <br />
                    <span className="empty">{r.stage}</span>
                    {isBoss(me) && x && (
                      <span className="by">
                        <br />
                        by {name.get(x.recorded_by) ?? 'System'}
                        {x.updated_by && <>, changed by {name.get(x.updated_by)}</>}
                      </span>
                    )}
                  </td>
                  <td className="n">{num(r.birds)}</td>
                  <td>
                    {write ? (
                      <QueuedForm
                        key={x?.updated_at ?? 'new'}
                        user={me.id}
                        kind="birds"
                        label={`Birds, room ${r.room_code}, ${day(date)}`}
                        done={x ? 'Updated' : 'Saved'}
                        button={x ? 'Update' : 'Save'}
                        className="inline"
                        reset={false}
                        tone="quiet"
                      >
                        <input type="hidden" name="flock_id" value={r.flock_id} />
                        <input type="hidden" name="date" value={date} />
                        <Field label="Deaths">
                          <input
                            name="mortality"
                            inputMode="numeric"
                            size={4}
                            defaultValue={x?.mortality ?? ''}
                            required
                            pattern="[0-9]+"
                          />
                        </Field>
                        <Field label="Culled">
                          <input name="culls" inputMode="numeric" size={4} defaultValue={x?.culls || ''} />
                        </Field>
                        <Field label="Feed (kg)">
                          <input name="feed_kg" inputMode="decimal" size={5} defaultValue={x?.feed_kg ?? ''} />
                        </Field>
                        <Field label="Cause">
                          <select name="mortality_cause" defaultValue={x?.mortality_cause ?? ''}>
                            <option value="">Not known</option>
                            <option>Disease</option>
                            <option>Heat</option>
                            <option>Injury</option>
                            <option>Predator</option>
                          </select>
                        </Field>
                        {x && date !== today() && (
                          <Field label="Reason for change">
                            <input name="change_reason" required />
                          </Field>
                        )}
                      </QueuedForm>
                    ) : x ? (
                      `${x.mortality} dead, ${x.culls} culled`
                    ) : (
                      'Not recorded'
                    )}
                  </td>
                  <td className="n">
                    <b>{num(birdsNow(r.flock_id))}</b>
                    {!!changed(r.flock_id) && (
                      <>
                        <br />
                        <small className="empty">
                          {changed(r.flock_id) > 0 ? '+' : '−'}
                          {num(Math.abs(changed(r.flock_id)))} added, moved or sold
                        </small>
                      </>
                    )}
                    <br />
                    <Link className="link" href={`?date=${date}&room=${r.flock_id}#change`}>
                      Change number
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <CancelList
        rows={cancellable}
        admin={isBoss(me)}
        tables={['daily_bird_records', 'treatments', 'bird_changes']}
        date={date}
        describe={(t, r) =>
          t === 'treatments'
            ? `Room ${roomOf.get(Number(r.flock_id)) ?? ''}: ${r.product_name} given`
            : t === 'bird_changes'
              ? changeText(r as unknown as Parameters<typeof changeText>[0])
              : `Room ${roomOf.get(Number(r.flock_id)) ?? ''}: ${r.mortality} dead, ${r.culls} culled`
        }
      />
    </>
  );
}
