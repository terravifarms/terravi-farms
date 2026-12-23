import Link from 'next/link';
import { day, num, toCrates } from '@/lib/format';

/** Eggs written the farm's way: big crates, small loose eggs. */
export function Crates({ eggs, big }: { eggs: number; big?: boolean }) {
  const { crates, loose } = toCrates(eggs);
  return (
    <span className={big ? 'crates big' : 'crates'}>
      <b>
        {eggs < 0 ? '−' : ''}
        {num(crates)}
      </b>{' '}
      crates <i>+ {loose} eggs</i>
    </span>
  );
}
export function Stat({
  label,
  children,
  note,
  tone,
}: {
  label: string;
  children: React.ReactNode;
  note?: React.ReactNode;
  tone?: 'bad' | 'warn';
}) {
  return (
    <div className={`stat ${tone ?? ''}`}>
      <span className="label">{label}</span>
      <div className="value">{children}</div>
      {note && <span className="note">{note}</span>}
    </div>
  );
}
export function Head({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="head">
      <h1>{title}</h1>
      <div className="tools">{children}</div>
    </header>
  );
}
export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
/** Date box that works without JavaScript. Extra values are kept in the address. */
export function DateBar({ date, keep }: { date: string; keep?: Record<string, string> }) {
  const shift = (n: number) => new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10);
  const url = (d: string) => '?' + new URLSearchParams({ ...keep, date: d });
  const isToday = date >= new Date().toISOString().slice(0, 10);
  return (
    <form className="datebar">
      {Object.entries(keep ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <Link className="btn quiet" href={url(shift(-1))} aria-label="Day before">
        ‹
      </Link>
      <input
        type="date"
        name="date"
        defaultValue={date}
        key={date}
        max={new Date().toISOString().slice(0, 10)}
        aria-label="Date"
      />
      <button className="btn quiet">Go</button>
      {!isToday && (
        <Link className="btn quiet" href={url(shift(1))} aria-label="Day after">
          ›
        </Link>
      )}
      {!isToday && (
        <Link className="btn quiet" href="?">
          Today
        </Link>
      )}
    </form>
  );
}
export const Empty = ({ children }: { children: React.ReactNode }) => <p className="empty">{children}</p>;
export const Day = ({ d }: { d: string | null }) => <time dateTime={d ?? undefined}>{day(d)}</time>;

/** Shown on a page that is looking at an earlier day (FR-RPT-06). */
export function PastNote({ date, admin, lateDays }: { date: string; admin: boolean; lateDays?: number }) {
  if (date >= new Date().toISOString().slice(0, 10)) return null;
  const d = date.split('-').reverse().join('/');
  return (
    <p className="pastnote" role="note">
      You are looking at the records of <b>{d}</b>.{' '}
      {admin
        ? 'To correct an entry, change it and give the reason, or cancel it with a reason. Who did what keeps both.'
        : `Old records cannot be typed over. ${lateDays ? `A missed entry can still be added up to ${lateDays} day${lateDays === 1 ? '' : 's'} back. ` : ''}If one is wrong, tell the admin.`}
    </p>
  );
}
