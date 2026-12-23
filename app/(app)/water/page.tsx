import { ActionForm } from '@/components/action-form';
import { CancelList } from '@/components/cancel-entry';
import { QueuedForm } from '@/components/queued-form';
import { Unsent } from '@/components/unsent';
import { DateBar, Empty, Field, Head, PastNote, Stat } from '@/components/ui';
import { saveTank } from '@/lib/actions';
import { isBoss, pageFor } from '@/lib/auth';
import { day, num, pickDate, stamp, today } from '@/lib/format';

export default async function Water({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { db, me } = await pageFor('/water');
  const date = pickDate((await searchParams).date);
  const past = date < today();
  const [{ data: tanks }, { data: use }, { data: rooms }, { data: s }, { data: people }] = await Promise.all([
    db.from('water_tanks').select('*').eq('active', true).order('name'),
    past
      ? db.from('v_tank_use').select('*').eq('read_on', date).order('read_at', { ascending: false })
      : db.from('v_tank_use').select('*').order('read_at', { ascending: false }).limit(60),
    db.rpc('room_day', { p_date: date }),
    db.from('settings').select('water_litres_per_1000').single(),
    db.from('profiles').select('id, full_name'),
  ]);
  const birds = (rooms ?? []).reduce((t: number, r: { birds: number }) => t + r.birds, 0);
  const name = new Map<string | null, string>(people?.map((p) => [p.id, p.full_name]));
  const cancellable = (use ?? [])
    .filter((u) => u.id != null && (isBoss(me) || (u.recorded_by === me.id && u.read_on === today())))
    .filter((u) => !past || u.read_on === date)
    .map((u) => ({
      table: 'tank_readings',
      id: u.id!,
      what: `${u.tank}: ${num(u.level_litres)} L at ${stamp(u.read_at)}`,
      who: name.get(u.recorded_by) ?? '',
    }));
  const used = (use ?? []).filter((u) => u.read_on === date).reduce((t, u) => t + (u.used_litres ?? 0), 0);
  return (
    <>
      <Head title={past ? `Water, ${day(date)}` : 'Water'}>
        <DateBar date={date} />
      </Head>
      <PastNote date={date} admin={isBoss(me)} />
      <Unsent user={me.id} kinds={['water']} />
      <div className="stats">
        <Stat label={past ? 'Used that day' : 'Used today'} note="Between the readings taken">
          {num(used)} L
        </Stat>
        <Stat
          label="Planning figure for a day"
          note={`${num(birds)} birds at ${num(Number(s?.water_litres_per_1000))} L per 1,000`}
        >
          {num(Math.round((birds * Number(s?.water_litres_per_1000 ?? 0)) / 1000))} L
        </Stat>
      </div>
      <div className="two">
        {tanks?.map((t) => {
          // On an earlier day: the last reading of that day
          const last = use?.find((u) => u.tank_id === t.id);
          const low = last?.level_pct != null && last.level_pct <= t.low_pct;
          return (
            <section className="card" key={t.id}>
              <h2>
                {t.name} {low && <span className="tag no">Low: refill now</span>}
              </h2>
              <div className={`meter ${low ? 'low' : ''}`}>
                <div style={{ width: `${last?.level_pct ?? 0}%` }} />
              </div>
              <p>
                {last
                  ? `${num(last.level_litres)} of ${num(t.capacity_litres)} L (${last.level_pct}%) at ${stamp(last.read_at)}`
                  : past
                    ? 'No reading that day'
                    : 'No reading yet'}
                {t.serves && <span className="empty"> · serves {t.serves}</span>}
              </p>
              {!past && (
                <QueuedForm
                  user={me.id}
                  kind="water"
                  label={`Water, ${t.name}`}
                  done="Reading saved"
                  button="Save reading"
                >
                  <input type="hidden" name="tank_id" value={t.id} />
                  <div className="cols">
                    <Field label="Water in the tank now (L)">
                      <input name="level_litres" inputMode="numeric" required />
                    </Field>
                    <Field label="Added since last reading (L)">
                      <input name="refill_litres" inputMode="numeric" defaultValue="0" />
                    </Field>
                  </div>
                </QueuedForm>
              )}
            </section>
          );
        })}
      </div>
      {!tanks?.length && (
        <Empty>
          No tanks yet.
          {isBoss(me) ? ' Add each tank below with how many litres it holds.' : ' Ask the admin to add them.'}
        </Empty>
      )}
      {!!use?.length && (
        <section className="card scroll">
          <h2>Readings</h2>
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>Tank</th>
                <th className="n">Level</th>
                <th className="n">Added</th>
                <th className="n">Used since last</th>
                <th>By</th>
              </tr>
            </thead>
            <tbody>
              {use.map((u) => (
                <tr key={u.id}>
                  <td>{stamp(u.read_at)}</td>
                  <td>{u.tank}</td>
                  <td className="n">{num(u.level_litres)} L</td>
                  <td className="n">{num(u.refill_litres)} L</td>
                  <td className="n">{u.used_litres == null ? '–' : `${num(u.used_litres)} L`}</td>
                  <td>{name.get(u.recorded_by)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <CancelList
        rows={cancellable}
        admin={isBoss(me)}
        tables={['tank_readings']}
        describe={(_, r) =>
          `${tanks?.find((x) => x.id === Number(r.tank_id))?.name ?? 'Tank'}: ${num(Number(r.level_litres))} L at ${stamp(String(r.read_at))}`
        }
      />
      {isBoss(me) && (
        <section className="card">
          <h2>Add a tank</h2>
          <ActionForm action={saveTank} button="Add tank">
            <div className="cols">
              <Field label="Name">
                <input name="name" required />
              </Field>
              <Field label="Holds (litres)">
                <input name="capacity_litres" inputMode="numeric" required />
              </Field>
              <Field label="Warn me at (%)">
                <input name="low_pct" inputMode="numeric" defaultValue="25" />
              </Field>
              <Field label="Serves">
                <input name="serves" placeholder="e.g. Block A" />
              </Field>
            </div>
          </ActionForm>
        </section>
      )}
    </>
  );
}
