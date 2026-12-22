import { ActionForm } from './action-form';
import { Field } from './ui';
import { cancelRecord } from '@/lib/actions';
import type { Json } from '@/lib/database.types';
import { clock, day } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';

// FR-USR-16: nothing is deleted. A wrong entry is cancelled with a reason; it stops counting in the totals and
// stock, and Who did what keeps it with the figures, the reason, the person and the time.
const REASONS = ['Typed by mistake', 'Wrong room or date', 'Entered twice', 'Wrong figure'];

export type CancelRow = { table: string; id: number; what: string; who?: string; at?: string; sort?: string };

function CancelEntry({ row }: { row: CancelRow }) {
  return (
    <details className="cancel">
      <summary>Cancel…</summary>
      <ActionForm
        action={cancelRecord}
        button="Cancel this entry"
        tone="danger"
        confirm={`Cancel “${row.what}”? It will stop counting. Who did what keeps it with your reason.`}
      >
        <input type="hidden" name="table" value={row.table} />
        <input type="hidden" name="id" value={row.id} />
        <fieldset className="reasons">
          <legend>Why? (needed)</legend>
          {REASONS.map((r, i) => (
            <label key={r} className="check">
              <input type="radio" name="why" value={r} defaultChecked={i === 0} /> {r}
            </label>
          ))}
        </fieldset>
        <Field label="Or say why in your own words">
          <input name="reason" maxLength={200} />
        </Field>
      </ActionForm>
    </details>
  );
}

type Rec = Record<string, Json | undefined>;

/**
 * The day's entries that this person may cancel (their own today, or any for the admin), and below them what was
 * cancelled already, with the reason, so the person sees it went through.
 */
export async function CancelList({
  rows,
  admin,
  tables,
  date,
  match,
  describe,
}: {
  rows: CancelRow[];
  admin: boolean;
  tables: string[];
  date?: string;
  match?: Record<string, Json>;
  describe: (table: string, record: Rec) => string;
}) {
  const db = await createClient();
  let q = db
    .from('cancelled_records')
    .select('id, table_name, record, reason, cancelled_by, cancelled_at')
    .in('table_name', tables)
    .order('cancelled_at', { ascending: false })
    .limit(20);
  if (date) q = q.eq('record_date', date);
  if (match) q = q.contains('record', match);
  const [{ data: done }, { data: people }] = await Promise.all([q, db.from('profiles').select('id, full_name')]);
  const name = new Map(people?.map((p) => [p.id, p.full_name]));
  if (!rows.length && !done?.length) return null;
  return (
    <details className="card no-print cancels" open={done?.length ? true : undefined}>
      <summary>Cancel a wrong entry ({rows.length})</summary>
      <p className="empty">
        {admin
          ? 'You can cancel any entry. For a past day, give the reason.'
          : 'You can cancel your own entries on the day you made them. For anything older, ask the admin.'}{' '}
        To fix a figure instead, type the right one in the form above.
      </p>
      {!!rows.length && (
        <table>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.table}-${r.id}`}>
                <td>{r.what}</td>
                {admin && <td className="empty">{r.who}</td>}
                <td className="empty n">{r.at}</td>
                <td>
                  <CancelEntry row={r} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!!done?.length && (
        <>
          <h3>Cancelled{date ? ' on this day' : ''}</h3>
          <p className="empty">These no longer count in the totals or stock. Who did what keeps them.</p>
          <table className="done">
            <tbody>
              {done.map((c) => (
                <tr key={c.id}>
                  <td>
                    <s>{describe(c.table_name, c.record as Rec)}</s> <span className="tag no">cancelled</span>
                  </td>
                  <td>Reason: {c.reason}</td>
                  <td className="empty">
                    {name.get(c.cancelled_by ?? '') ?? ''},{' '}
                    {date ? clock(c.cancelled_at) : `${day(c.cancelled_at)} ${clock(c.cancelled_at)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </details>
  );
}
