import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { Empty, Field, Head, Stat } from '@/components/ui';
import { giveDose, saveVaccinePlan } from '@/lib/actions';
import { isBoss, pageFor } from '@/lib/auth';
import { day, today } from '@/lib/format';

type Due = {
  flock_id: number;
  room_code: string;
  block_code: string;
  plan_id: number;
  name: string;
  kind: string;
  route: string | null;
  due_date: string;
  given_on: string | null;
  given_by: string | null;
  status: 'given' | 'overdue' | 'today' | 'soon' | 'later';
};
const KIND: Record<string, string> = {
  vaccine: 'Vaccine',
  medication: 'Medicine',
  vitamin: 'Vitamin',
  plain_water: 'Plain water',
};
const TAG = {
  overdue: ['no', 'Late'],
  today: ['wait', 'Today'],
  soon: ['', 'Coming'],
  later: ['', 'Later'],
  given: ['ok', 'Given'],
} as const;
const age = (d: number) =>
  d % 7 === 0 ? `${d / 7} weeks` : d < 14 ? `${d} days` : `${Math.floor(d / 7)} weeks ${d % 7} days`;

/** The vaccination timetable and what is due in each room (FR-BRD-07). */
export default async function Vaccines() {
  const { db, me } = await pageFor('/vaccines');
  const boss = isBoss(me);
  const [{ data: due }, { data: plan }, { data: items }, { data: people }] = await Promise.all([
    db.rpc('vaccines_due', { p_date: today(), p_days: 14 }),
    db.from('vaccine_plan').select('*').order('age_days'),
    db
      .from('items')
      .select('id, name')
      .in('category', ['medicine', 'vaccine', 'vitamin'])
      .eq('active', true)
      .order('name'),
    db.from('profiles').select('id, full_name'),
  ]);
  const name = new Map<string | null, string>(people?.map((p) => [p.id, p.full_name]));
  const rows = (due ?? []) as Due[];
  const open = rows.filter((r) => r.status !== 'given');
  const given = rows
    .filter((r) => r.status === 'given')
    .sort((a, b) => (b.given_on ?? '').localeCompare(a.given_on ?? ''));
  const count = (s: Due['status']) => open.filter((r) => r.status === s).length;
  // One row per dose and due day: rooms of the same age get the dose together.
  const ORDER = { overdue: 0, today: 1, soon: 2, later: 3, given: 4 };
  const groups = [
    ...open
      .reduce((m, r) => {
        const key = `${r.plan_id}|${r.due_date}`;
        const g = m.get(key) ?? { ...r, key, rooms: [] as Due[] };
        g.rooms.push(r);
        return m.set(key, g);
      }, new Map<string, Due & { key: string; rooms: Due[] }>())
      .values(),
  ]
    .map((g) => ({
      ...g,
      rooms: g.rooms.toSorted((a, b) => a.room_code.localeCompare(b.room_code, 'en', { numeric: true })),
    }))
    .toSorted(
      (a, b) =>
        ORDER[a.status] - ORDER[b.status] || a.due_date.localeCompare(b.due_date) || a.name.localeCompare(b.name),
    );
  const givenGroups = [
    ...given
      .reduce((m, r) => {
        const key = `${r.plan_id}|${r.given_on}|${r.given_by}`;
        const g = m.get(key) ?? { ...r, key, rooms: [] as string[] };
        g.rooms.push(r.room_code);
        return m.set(key, g);
      }, new Map<string, Due & { key: string; rooms: string[] }>())
      .values(),
  ];
  return (
    <>
      <Head title="Vaccines" />
      <div className="stats">
        <Stat label="Late" tone={count('overdue') ? 'bad' : undefined}>
          {count('overdue')}
        </Stat>
        <Stat label="Due today" tone={count('today') ? 'warn' : undefined}>
          {count('today')}
        </Stat>
        <Stat label="In the next 14 days">{count('soon')}</Stat>
        <Stat label="Lines on the timetable">{(plan ?? []).filter((p) => p.active).length}</Stat>
      </div>
      <section className="card scroll">
        <h2>Due in the rooms</h2>
        <p className="empty">
          Each dose is due when the birds reach the age on the timetable. When it is given, tick the rooms that had it
          and press Given. It is then saved on the room&apos;s card, with the egg wait if the product has one.
        </p>
        {groups.length ? (
          <table>
            <thead>
              <tr>
                <th>Dose</th>
                <th>Due</th>
                <th>Rooms</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.key}>
                  <td>
                    <b>{g.name}</b>
                    <small className="empty" style={{ display: 'block' }}>
                      {KIND[g.kind]}
                      {g.route ? `, ${g.route}` : ''}
                    </small>
                  </td>
                  <td>
                    <span className={`tag ${TAG[g.status][0]}`}>{TAG[g.status][1]}</span> {day(g.due_date)}
                  </td>
                  <td>
                    {g.status === 'later' ? (
                      <span>
                        {g.rooms.map((r, i) => (
                          <span key={r.flock_id}>
                            {i ? ', ' : ''}
                            <Link href={`/birds/${r.flock_id}`}>{r.room_code}</Link>
                          </span>
                        ))}
                      </span>
                    ) : (
                      <ActionForm
                        action={giveDose}
                        button={g.rooms.length > 1 ? `Given in the rooms ticked` : `Given in ${g.rooms[0].room_code}`}
                        className="form"
                        tone="quiet"
                      >
                        <input type="hidden" name="plan_id" value={g.plan_id} />
                        <input type="hidden" name="date" value={today()} />
                        <div className="choices">
                          {g.rooms.map((r) => (
                            <label key={r.flock_id} className="check">
                              <input type="checkbox" name="flock_id" value={r.flock_id} defaultChecked /> {r.room_code}
                            </label>
                          ))}
                        </div>
                      </ActionForm>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>
            {plan?.length
              ? 'Nothing is due in the next 14 days.'
              : boss
                ? 'The timetable is empty. Add the doses the vet gives below.'
                : 'The timetable is empty. Ask the admin to add it.'}
          </Empty>
        )}
        <p className="empty">
          Given on another day, or something not on the timetable? Record it on the room&apos;s card under Birds. A dose
          marked by mistake can be cancelled there.
        </p>
      </section>
      {!!given.length && (
        <section className="card scroll">
          <h2>Given</h2>
          <table>
            <tbody>
              {givenGroups.map((r) => (
                <tr key={r.key}>
                  <td>{r.name}</td>
                  <td>{r.rooms.join(', ')}</td>
                  <td>{r.given_on ? day(r.given_on) : ''}</td>
                  <td className="empty">{name.get(r.given_by) ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <section className="card scroll">
        <h2>Timetable</h2>
        <p className="empty">
          Write it as the vet gives it, by the age of the birds. Doses that were due before a room came into the system,
          or before the line was added, are not shown as late.
        </p>
        {plan?.length ? (
          <table>
            <thead>
              <tr>
                <th>Age</th>
                <th>Dose</th>
                <th>How</th>
                <th>Note</th>
                {boss && <th />}
              </tr>
            </thead>
            <tbody>
              {plan.map((p) => (
                <tr key={p.id} className={p.active ? '' : 'empty'}>
                  <td>{age(p.age_days)}</td>
                  <td>
                    {p.name} <small className="empty">{KIND[p.kind]}</small>
                    {!p.active && <span className="tag no">Off</span>}
                  </td>
                  <td>{p.route ?? ''}</td>
                  <td>{p.note ?? ''}</td>
                  {boss && (
                    <td>
                      <ActionForm
                        action={saveVaccinePlan}
                        button={p.active ? 'Switch off' : 'Switch on'}
                        className="inline"
                        tone="quiet"
                        reset={false}
                      >
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="name" value={p.name} />
                        <input type="hidden" name="kind" value={p.kind} />
                        <input type="hidden" name="age_days" value={p.age_days} />
                        <input type="hidden" name="route" value={p.route ?? ''} />
                        <input type="hidden" name="item_id" value={p.item_id ?? ''} />
                        <input type="hidden" name="note" value={p.note ?? ''} />
                        <input type="hidden" name="active" value={p.active ? 'no' : 'yes'} />
                      </ActionForm>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>No doses yet.</Empty>
        )}
      </section>
      {boss && (
        <section className="card">
          <h2>Add to the timetable</h2>
          <ActionForm action={saveVaccinePlan} button="Add">
            <div className="cols">
              <Field label="Vaccine or medicine" hint="e.g. Newcastle (Lasota)">
                <input name="name" required />
              </Field>
              <Field label="Type">
                <select name="kind" defaultValue="vaccine">
                  {Object.entries(KIND).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Age of the birds (weeks)">
                <input name="age_weeks" inputMode="decimal" />
              </Field>
              <Field label="or (days)">
                <input name="age_days" inputMode="numeric" />
              </Field>
              <Field label="How it is given" hint="e.g. drinking water, eye drop">
                <input name="route" />
              </Field>
              <Field label="Product on the stock card" hint="Optional">
                <select name="item_id">
                  <option value="">Not in the list</option>
                  {items?.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </select>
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
