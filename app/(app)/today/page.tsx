import Link from 'next/link';
import { Crates, Head } from '@/components/ui';
import { pageFor } from '@/lib/auth';
import { num, today } from '@/lib/format';

type Room = { room_id: number; stage: string; bird_record: boolean };

/** The staff member's home: what is done today, what is still to do, and big buttons to start. */
export default async function Today() {
  const { db, me } = await pageFor('/today');
  const date = today();
  const [
    { data: rooms },
    { data: slots },
    { data: eggs },
    { data: tanks },
    { data: reads },
    { data: sales },
    { data: stock },
    { data: waiting },
    { data: doses },
  ] = await Promise.all([
    db.rpc('room_day', { p_date: date }),
    db.from('collection_slots').select('id, label, slot_time').eq('active', true).order('slot_time'),
    db.from('egg_collections').select('room_id, slot_id').eq('collect_date', date),
    db.from('water_tanks').select('id').eq('active', true),
    db.from('v_tank_use').select('tank_id, read_at').eq('read_on', date),
    db.from('v_sales').select('crates, status').eq('sale_date', date).neq('status', 'void'),
    db.rpc('eggs_in_stock'),
    db.from('payments').select('id').eq('status', 'reported').neq('method', 'cash'),
    db.rpc('vaccines_due', { p_date: date, p_days: 0 }),
  ]);
  // Doses due today or late, and those given today (FR-BRD-07)
  const dueToday = ((doses ?? []) as { status: string; given_on: string | null }[]).filter(
    (d) => d.status === 'overdue' || d.status === 'today' || d.given_on === date,
  );
  const list = (rooms ?? []) as Room[];
  const laying = list.filter((r) => r.stage === 'laying');
  const now = new Date().toISOString().slice(11, 16);
  const am = new Set((reads ?? []).filter((r) => r.read_at.slice(11, 13) < '12').map((r) => r.tank_id));
  const pm = new Set((reads ?? []).filter((r) => r.read_at.slice(11, 13) >= '12').map((r) => r.tank_id));
  const tasks = [
    ...(slots ?? []).map((s) => {
      const done = new Set((eggs ?? []).filter((e) => e.slot_id === s.id).map((e) => e.room_id)).size;
      return {
        label: `${s.label} egg collection`,
        done,
        of: laying.length,
        href: '/eggs',
        due: s.slot_time.slice(0, 5) <= now,
      };
    }),
    {
      label: 'Deaths and bird record',
      done: list.filter((r) => r.bird_record).length,
      of: list.length,
      href: '/birds',
      due: now >= '16:00',
    },
    ...(dueToday.length
      ? [
          {
            label: 'Vaccines and medicine due',
            done: dueToday.filter((d) => d.status === 'given').length,
            of: dueToday.length,
            href: '/vaccines',
            due: true,
          },
        ]
      : []),
    ...(tanks?.length
      ? [
          { label: 'Water, morning reading', done: am.size, of: tanks.length, href: '/water', due: now >= '06:00' },
          { label: 'Water, afternoon reading', done: pm.size, of: tanks.length, href: '/water', due: now >= '15:00' },
        ]
      : []),
  ];
  const open = (sales ?? []).filter((s) => s.status === 'awaiting_payment').length;
  return (
    <>
      <Head
        title={`Good ${now < '12:00' ? 'morning' : now < '17:00' ? 'afternoon' : 'evening'}, ${me.full_name.split(' ')[0]}`}
      />
      <div className="actions">
        <Link className="big" href="/eggs">
          Record eggs
        </Link>
        <Link className="big" href="/sales/new">
          New sale
        </Link>
        <Link className="big" href="/birds">
          Deaths and birds
        </Link>
        <Link className="big" href="/water">
          Water reading
        </Link>
        <Link className="big" href="/supplies">
          Supplies in or out
        </Link>
      </div>
      <section className="card">
        <h2>Today&apos;s jobs</h2>
        <ul className="tasks">
          {tasks.map((t) => {
            const state = t.of > 0 && t.done >= t.of ? 'done' : t.due ? 'late' : 'later';
            return (
              <li key={t.label} className={state}>
                <Link href={t.href}>
                  <span className="tick" aria-hidden="true">
                    {state === 'done' ? '✓' : state === 'late' ? '!' : '·'}
                  </span>
                  <span>{t.label}</span>
                  <b>
                    {t.done} of {t.of}
                  </b>
                  <span className="state">{state === 'done' ? 'Done' : state === 'late' ? 'Due now' : 'Later'}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <div className="stats">
        <div className="stat">
          <span className="label">Crates in the store</span>
          <div className="value">
            <Crates eggs={stock ?? 0} />
          </div>
        </div>
        <div className="stat">
          <span className="label">Sales today</span>
          <div className="value">{num(sales?.length)}</div>
          <span className="note">{num((sales ?? []).reduce((t, s) => t + s.crates, 0))} crates</span>
        </div>
        <div className={`stat ${open ? 'warn' : ''}`}>
          <span className="label">Sales waiting for payment</span>
          <div className="value">{open}</div>
          {waiting?.length ? <span className="note">{waiting.length} payment(s) for the admin to confirm</span> : null}
        </div>
      </div>
    </>
  );
}
