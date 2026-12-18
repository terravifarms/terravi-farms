import { saveCustomer } from '@/lib/actions';
import { ActionForm } from './action-form';
import { Field } from './ui';

type C = {
  id: number;
  name: string;
  phone: string | null;
  type: string;
  credit_allowed: boolean;
  credit_limit: number | null;
  opening_balance: number;
  note: string | null;
};
export function CustomerForm({ c, boss }: { c?: C; boss: boolean }) {
  return (
    <ActionForm action={saveCustomer} button="Save customer" reset={!c}>
      {c && <input type="hidden" name="id" value={c.id} />}
      <div className="cols">
        <Field label="Name">
          <input name="name" required defaultValue={c?.name} />
        </Field>
        <Field label="Phone">
          <input name="phone" type="tel" defaultValue={c?.phone ?? ''} />
        </Field>
        <Field label="Type">
          <select name="type" defaultValue={c?.type ?? 'retailer'}>
            <option value="wholesaler">Wholesaler</option>
            <option value="distributor">Distributor</option>
            <option value="retailer">Retailer</option>
            <option value="household">Household</option>
            <option value="staff">Staff</option>
          </select>
        </Field>
        {boss && (
          <>
            <Field label="Owes from the old books (GH₵)">
              <input name="opening_balance" inputMode="decimal" defaultValue={c?.opening_balance ?? 0} />
            </Field>
            <Field label="Credit limit (GH₵)" hint="Empty means no limit">
              <input name="credit_limit" inputMode="decimal" defaultValue={c?.credit_limit ?? ''} />
            </Field>
            <label className="check">
              <input type="checkbox" name="credit_allowed" defaultChecked={c?.credit_allowed} /> May take eggs and pay
              later
            </label>
          </>
        )}
        <Field label="Note">
          <input name="note" defaultValue={c?.note ?? ''} />
        </Field>
      </div>
    </ActionForm>
  );
}
