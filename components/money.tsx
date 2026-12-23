import { ActionForm } from './action-form';
import { Field } from './ui';
import { cancelMoney } from '@/lib/actions';

const REASONS = ['Typed by mistake', 'Entered twice', 'Wrong amount', 'Wrong account'];

/** Cancel a money record with a reason. It stays in the day book, marked cancelled (FR-ACC-01). */
export function CancelMoney({ table, id, what }: { table: string; id: number; what: string }) {
  return (
    <details className="cancel">
      <summary>Cancel…</summary>
      <ActionForm
        action={cancelMoney}
        button="Cancel this entry"
        tone="danger"
        confirm={`Cancel “${what}”? It stays in the day book, marked cancelled, and stops counting.`}
      >
        <input type="hidden" name="table" value={table} />
        <input type="hidden" name="id" value={id} />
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

/** Day, week, month or year, and the date, without JavaScript. */
export function PeriodBar({ kind, at, extra }: { kind: string; at: string; extra?: Record<string, string> }) {
  return (
    <form className="datebar no-print">
      {Object.entries(extra ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <select name="period" defaultValue={kind === 'range' ? 'month' : kind} aria-label="Period">
        <option value="day">Day</option>
        <option value="week">Week</option>
        <option value="month">Month</option>
        <option value="year">Year</option>
      </select>
      <input type="date" name="date" defaultValue={at} key={at} aria-label="Date in the period" />
      <button className="btn quiet">Show</button>
    </form>
  );
}
