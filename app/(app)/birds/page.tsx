import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { CancelList } from '@/components/cancel-entry';
import { QueuedForm } from '@/components/queued-form';
import { Unsent } from '@/components/unsent';
import { DateBar, Field, Head, Stat } from '@/components/ui';
import { moveBirds } from '@/lib/actions';
import { isBoss, pageFor } from '@/lib/auth';
import { clock, day, num, pickDate, today } from '@/lib/format';

export default async function Birds({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { db, me } = await pageFor('/birds');
  const date = pickDate((await searchParams).date);
  const write = true;
  const move = true;
  const [{ data }, { data: recs }, { data: people }, { data: given }] = await Promise.all([
    db.rpc('room_day', { p_date: date }),
    db.from('daily_bird_records').select('*').eq('record_date', date),
    db.from('profiles').select('id, full_name'),
    db.from('treatments').select('id, flock_id, product_name, recorded_by, created_at').eq('treatment_date', date),
  ]);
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
  ];
  return (
    <>
      <Head title="Daily bird record">
        <DateBar date={date} />
      </Head>
      <div className="stats">
        <Stat label="Birds at the start of the day">{num(rooms.reduce((a, r) => a + r.birds, 0))}</Stat>
        <Stat label="Deaths">{num(t('mortality'))}</Stat>
        <Stat label="Culled">{num(t('culls'))}</Stat>
        <Stat label="Rooms recorded">
          {recs?.length ?? 0} of {rooms.length}
        </Stat>
      </div>
      <Unsent user={me.id} kinds={['birds']} />
      <p className="empty">
        Enter deaths only. The system takes them off tomorrow&apos;s count by itself. Save 0 when no bird died, so the
        manager knows the room was checked.
      </p>
      <section className="card scroll">
        <table>
          <thead>
            <tr>
              <th>Room</th>
              <th className="n">Birds</th>
              <th>Record for the day</th>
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
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <CancelList
        rows={cancellable}
        admin={isBoss(me)}
        tables={['daily_bird_records', 'treatments']}
        date={date}
        describe={(t, r) =>
          t === 'treatments'
            ? `Room ${roomOf.get(Number(r.flock_id)) ?? ''}: ${r.product_name} given`
            : `Room ${roomOf.get(Number(r.flock_id)) ?? ''}: ${r.mortality} dead, ${r.culls} culled`
        }
      />
      {move && (
        <section className="card">
          <h2>Move birds between rooms</h2>
          <ActionForm action={moveBirds} button="Move birds">
            <div className="cols">
              <input type="hidden" name="date" value={date} />
              {(['from', 'to'] as const).map((n) => (
                <Field key={n} label={n === 'from' ? 'From room' : 'To room'}>
                  <select name={n}>
                    {rooms.map((r) => (
                      <option key={r.flock_id} value={r.flock_id}>
                        {r.room_code}
                      </option>
                    ))}
                  </select>
                </Field>
              ))}
              <Field label="Number of birds">
                <input name="birds" inputMode="numeric" required />
              </Field>
              <Field label="Note">
                <input name="note" />
              </Field>
            </div>
          </ActionForm>
        </section>
      )}
    </>
  );
}
