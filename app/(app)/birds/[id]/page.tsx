import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/action-form';
import { PrintButton } from '@/components/live';
import { Day, Empty, Field, Head, Stat } from '@/components/ui';
import { addTreatment } from '@/lib/actions';
import { pageFor } from '@/lib/auth';
import { num, pct, toCrates, today } from '@/lib/format';

type Row = {
  day: string;
  week: number;
  total_flock: number;
  mortality: number | null;
  culls: number | null;
  medication: string | null;
  eggs: number | null;
  broken: number | null;
  production: number | null;
};
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Same columns as the printed "Daily Records for Layers" sheet. */
export default async function Flock({ params }: { params: Promise<{ id: string }> }) {
  const { db, me } = await pageFor('/birds');
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [{ data: f }, { data }, { data: items }, { data: now }] = await Promise.all([
    db.from('flocks').select('*, rooms(code)').eq('id', id).maybeSingle(),
    db.rpc('flock_card', { p_flock: id }),
    db
      .from('items')
      .select('id, name')
      .in('category', ['medicine', 'vaccine', 'vitamin'])
      .eq('active', true)
      .order('name'),
    db.rpc('birds_at', { p_flock: id, p_date: new Date(Date.now() + 864e5).toISOString().slice(0, 10) }),
  ]);
  if (!f) notFound();
  const rows = (data ?? []) as Row[];
  const weeks = [...new Set(rows.map((r) => r.week))];
  const dead = rows.reduce((t, r) => t + (r.mortality ?? 0), 0);
  const age = Math.floor((Date.parse(today()) - Date.parse(f.date_placed)) / 864e5) + f.age_days_at_placement;
  const code = (f.rooms as { code: string }).code;
  return (
    <>
      <Head title={`Room ${code}: daily records for layers`}>
        <PrintButton />
      </Head>
      <div className="stats">
        <Stat label="Batch" note={f.breed ?? 'Breed not recorded'}>
          {f.batch_code}
        </Stat>
        <Stat label="Birds now" note={`Started with ${num(f.starting_birds)}`}>
          {num(now)}
        </Stat>
        <Stat label="Deaths so far" note={f.starting_birds ? pct((100 * dead) / f.starting_birds) : ''}>
          {num(dead)}
        </Stat>
        <Stat
          label="Stage"
          note={
            f.batch_code === 'TO CONFIRM'
              ? 'Placement date to be confirmed'
              : `${Math.floor(age / 7)} weeks since placement`
          }
        >
          {f.stage}
        </Stat>
      </div>
      <section className="card scroll">
        {rows.length ? (
          <table>
            <thead>
              <tr>
                <th>Week</th>
                <th>Day</th>
                <th>Date</th>
                <th className="n">Total flock</th>
                <th className="n">Mortality</th>
                <th>Medication</th>
                <th className="n">Total eggs</th>
                <th className="n">Crates</th>
                <th className="n">Broken</th>
                <th className="n">% Production</th>
              </tr>
            </thead>
            {weeks.map((w) => {
              const x = rows.filter((r) => r.week === w);
              const eggs = x.reduce((t, r) => t + (r.eggs ?? 0), 0);
              return (
                <tbody key={w}>
                  {x.map((r, i) => (
                    <tr key={r.day}>
                      <td>{i ? '' : w}</td>
                      <td>{WD[new Date(r.day).getUTCDay()]}</td>
                      <td>
                        <Day d={r.day} />
                      </td>
                      <td className="n">{num(r.total_flock)}</td>
                      <td className="n">{r.mortality == null ? '' : r.mortality || '–'}</td>
                      <td>{r.medication}</td>
                      <td className="n">{r.eggs == null ? '' : num(r.eggs)}</td>
                      <td className="n">
                        {r.eggs == null ? '' : `${toCrates(r.eggs).crates} + ${toCrates(r.eggs).loose}`}
                      </td>
                      <td className="n">{r.broken ?? ''}</td>
                      <td className="n">{r.production == null ? '' : pct(r.production)}</td>
                    </tr>
                  ))}
                  <tr className="total">
                    <td colSpan={4}>Total, week {w}</td>
                    <td className="n">{num(x.reduce((t, r) => t + (r.mortality ?? 0), 0))}</td>
                    <td />
                    <td className="n">{eggs ? num(eggs) : ''}</td>
                    <td className="n">{eggs ? `${toCrates(eggs).crates} + ${toCrates(eggs).loose}` : ''}</td>
                    <td className="n">{eggs ? num(x.reduce((t, r) => t + (r.broken ?? 0), 0)) : ''}</td>
                    <td />
                  </tr>
                </tbody>
              );
            })}
          </table>
        ) : (
          <Empty>Nothing recorded for this flock yet.</Empty>
        )}
      </section>
      {!f.closed_on && (
        <section className="card no-print">
          <h2>Record medicine, vaccine or vitamin</h2>
          <ActionForm action={addTreatment} button="Save treatment">
            <input type="hidden" name="flock_id" value={id} />
            <div className="cols">
              <Field label="Date">
                <input type="date" name="date" defaultValue={today()} max={today()} />
              </Field>
              <Field label="Type">
                <select name="kind">
                  <option value="medication">Medicine</option>
                  <option value="vaccine">Vaccine</option>
                  <option value="vitamin">Vitamin</option>
                  <option value="plain_water">Plain water</option>
                </select>
              </Field>
              <Field label="Product">
                <select name="item_id">
                  <option value="">Not in the list</option>
                  {items?.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Or type its name">
                <input name="product_name" />
              </Field>
              <Field label="Dose">
                <input name="dose" />
              </Field>
              <Field label="Given by">
                <select name="route">
                  <option>Drinking water</option>
                  <option>Feed</option>
                  <option>Injection</option>
                  <option>Eye drop</option>
                  <option>Spray</option>
                </select>
              </Field>
            </div>
          </ActionForm>
        </section>
      )}
    </>
  );
}
