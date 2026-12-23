import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { Field, Head } from '@/components/ui';
import {
  addRoom,
  addUser,
  placeFlock,
  saveContacts,
  savePrice,
  saveSettings,
  saveSlot,
  updateFlock,
  updateUser,
} from '@/lib/actions';
import { ROLE_NAME, pageFor } from '@/lib/auth';
import { resetCode } from '@/lib/sign-in';
import { day, num, today } from '@/lib/format';

const STAGES = ['brooding', 'growing', 'laying'];
const Jobs = ({ v }: { v?: string }) => (
  <select name="role" defaultValue={v ?? 'staff'} aria-label="Job">
    {Object.entries(ROLE_NAME).map(([k, n]) => (
      <option key={k} value={k}>
        {n}
      </option>
    ))}
  </select>
);

export default async function Settings() {
  const { db, me } = await pageFor('/settings');
  const [
    { data: s },
    { data: sizes },
    { data: prices },
    { data: rooms },
    { data: flocks },
    { data: users },
    { data: codes },
    { data: slots },
  ] = await Promise.all([
    db.from('settings').select('*').single(),
    db.from('egg_sizes').select('*').order('sort'),
    db.from('egg_prices').select('*').lte('effective_from', today()).order('effective_from', { ascending: false }),
    db.from('rooms').select('id, code').order('block_id').order('sort'),
    db.from('flocks').select('*').is('closed_on', null),
    db.from('profiles').select('*').order('created_at'),
    db.rpc('login_codes'),
    db.from('collection_slots').select('*').order('slot_time'),
  ]);
  const hasCode = new Set((codes ?? []).filter((c) => c.has_code).map((c) => c.user_id));
  const inRoom = new Map(flocks?.map((f) => [f.room_id, f]));
  const n = (name: string, label: string, v: unknown, hint?: string) => (
    <Field label={label} hint={hint}>
      <input name={name} inputMode="decimal" defaultValue={String(v ?? '')} required />
    </Field>
  );
  return (
    <>
      <Head title="Settings" />
      <section className="card">
        <h2>People who can sign in</h2>
        <p className="empty">
          One staff login is enough to do every task. Add more staff only if someone else joins. Every record shows who
          added or changed it.
        </p>
        {users?.map((u) => (
          <details key={u.id} className="person" open={u.id !== me.id && !u.active ? true : undefined}>
            <summary>
              <b>{u.full_name}</b> <span className="empty">{u.username}</span>{' '}
              <span className="tag">{ROLE_NAME[u.role as keyof typeof ROLE_NAME]}</span>
              {!u.active && <span className="tag no">switched off</span>}
              {u.must_change_password && <span className="tag wait">new password pending</span>}
              <span className={`tag ${hasCode.has(u.id) ? 'ok' : ''}`}>
                phone code {hasCode.has(u.id) ? 'on' : 'off'}
              </span>
              {u.id === me.id && <span className="empty"> (you)</span>}
            </summary>
            {u.id === me.id ? (
              <p>
                Change your own name, username and password on <a href="/account">My account</a>.
              </p>
            ) : (
              <ActionForm action={updateUser} button="Save changes" reset={false}>
                <input type="hidden" name="id" value={u.id} />
                <div className="cols">
                  <Field label="Full name">
                    <input name="full_name" defaultValue={u.full_name} required />
                  </Field>
                  <Field label="Username">
                    <input name="username" defaultValue={u.username ?? ''} autoCapitalize="none" required />
                  </Field>
                  <Field label="Job">
                    <Jobs v={u.role} />
                  </Field>
                  <Field label="New password" hint="Leave empty to keep. They choose their own at next sign-in.">
                    <input name="password" type="password" autoComplete="new-password" minLength={8} />
                  </Field>
                </div>
                <label className="check">
                  <input type="checkbox" name="active" defaultChecked={u.active} /> Can sign in
                </label>
                <label className="check">
                  <input type="checkbox" name="can_confirm_payments" defaultChecked={u.can_confirm_payments} /> Confirms
                  MoMo and bank payments (only if this person receives the money)
                </label>
              </ActionForm>
            )}
            {u.id !== me.id && u.role === 'staff' && hasCode.has(u.id) && (
              <ActionForm
                action={resetCode}
                button="Reset their phone code"
                tone="quiet"
                confirm={`Take the phone code off ${u.full_name}'s login? They can then sign in with the password alone and set up the code again.`}
              >
                <input type="hidden" name="id" value={u.id} />
                <p className="empty">
                  For a lost or changed phone. Staff choose for themselves whether to use the code.
                </p>
              </ActionForm>
            )}
          </details>
        ))}
        <h2 style={{ marginTop: '1.2rem' }}>Add a person</h2>
        <ActionForm action={addUser} button="Add person">
          <div className="cols">
            <Field label="Full name">
              <input name="full_name" required />
            </Field>
            <Field label="Username">
              <input name="username" autoCapitalize="none" required />
            </Field>
            <Field label="Phone">
              <input name="phone" type="tel" />
            </Field>
            <Field label="Job">
              <Jobs />
            </Field>
            <Field label="First password" hint="They will be asked to change it">
              <input name="password" type="password" minLength={8} autoComplete="new-password" required />
            </Field>
          </div>
        </ActionForm>
      </section>
      <section className="card">
        <h2>Egg prices per crate</h2>
        <p className="empty">A new price starts today. Old sales keep their old price.</p>
        <table>
          <tbody>
            {sizes?.map((z) => {
              const p = prices?.find((x) => x.size_id === z.id);
              return (
                <tr key={z.id}>
                  <td>
                    <b>{z.name}</b>
                    <br />
                    <span className="empty">since {day(p?.effective_from)}</span>
                  </td>
                  <td>
                    <ActionForm action={savePrice} button="Save" className="inline" tone="quiet" reset={false}>
                      <input type="hidden" name="size_id" value={z.id} />
                      <Field label="Lower price">
                        <input name="low_price" inputMode="decimal" defaultValue={p?.low_price} required />
                      </Field>
                      <Field label="Higher price">
                        <input name="high_price" inputMode="decimal" defaultValue={p?.high_price} required />
                      </Field>
                    </ActionForm>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <section className="card">
        <h2>Rooms and flocks</h2>
        <p className="empty">
          To add a room with its birds, a new block, or mark a flock as laying, use the{' '}
          <Link href="/rooms">Rooms page</Link>. Here you can change a flock&apos;s details or close it.
        </p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Room</th>
                <th>Flock</th>
              </tr>
            </thead>
            <tbody>
              {rooms?.map((r) => {
                const f = inRoom.get(r.id);
                return (
                  <tr key={r.id}>
                    <td>
                      <b>{r.code}</b>
                    </td>
                    <td>
                      {f ? (
                        <ActionForm action={updateFlock} button="Save" className="inline" tone="quiet" reset={false}>
                          <input type="hidden" name="id" value={f.id} />
                          <Field label="Batch">
                            <input name="batch_code" defaultValue={f.batch_code} />
                          </Field>
                          <Field label="Breed">
                            <input name="breed" defaultValue={f.breed ?? ''} />
                          </Field>
                          <Field label="Source">
                            <input name="source" defaultValue={f.source ?? ''} />
                          </Field>
                          <Field label="Stage">
                            <select name="stage" defaultValue={f.stage}>
                              {STAGES.map((x) => (
                                <option key={x}>{x}</option>
                              ))}
                            </select>
                          </Field>
                          <Field label="Room emptied?">
                            <select name="close">
                              <option value="">No</option>
                              <option value="yes">Yes, close flock</option>
                            </select>
                          </Field>
                        </ActionForm>
                      ) : (
                        <ActionForm action={placeFlock} button="Place flock" className="inline">
                          <input type="hidden" name="room_id" value={r.id} />
                          <Field label="Batch">
                            <input name="batch_code" required />
                          </Field>
                          <Field label="Breed">
                            <input name="breed" />
                          </Field>
                          <Field label="Date placed">
                            <input type="date" name="date_placed" defaultValue={today()} max={today()} />
                          </Field>
                          <Field label="Age (days)">
                            <input name="age_days" inputMode="numeric" defaultValue="0" />
                          </Field>
                          <Field label="Birds">
                            <input name="birds" inputMode="numeric" required />
                          </Field>
                          <Field label="Stage">
                            <select name="stage">
                              {STAGES.map((x) => (
                                <option key={x}>{x}</option>
                              ))}
                            </select>
                          </Field>
                        </ActionForm>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <h2 style={{ marginTop: '1rem' }}>Add a room</h2>
        <ActionForm action={addRoom} button="Add room">
          <div className="cols">
            <Field label="Room code">
              <input name="code" placeholder="A4" required />
            </Field>
            <Field label="Birds it can hold">
              <input name="capacity" inputMode="numeric" />
            </Field>
          </div>
        </ActionForm>
      </section>
      <section className="card">
        <h2>Farm rules</h2>
        <ActionForm action={saveSettings} button="Save rules" reset={false}>
          <div className="cols">
            {n('bird_capacity', 'Farm capacity (birds)', s?.bird_capacity)}
            <Field label="Does 'No. of eggs' include broken eggs?">
              <select name="broken_in_total" defaultValue={s?.broken_in_total ? 'yes' : 'no'}>
                <option value="no">No, broken are extra</option>
                <option value="yes">Yes, take them off</option>
              </select>
            </Field>
            {n('bonus_pct', 'Plus crates (%)', s?.bonus_pct, 'Suggested on big sales')}
            {n('bonus_min_crates', 'Plus crates from (crates)', s?.bonus_min_crates)}
            {n('mortality_alert_pct', 'Warn when deaths pass (% of room)', s?.mortality_alert_pct)}
            {n('production_drop_points', 'Warn when production drops (points)', s?.production_drop_points)}
            {n('late_entry_days', 'Days back staff can enter', s?.late_entry_days)}
            {n('unpaid_alert_days', 'Warn when unpaid for (days)', s?.unpaid_alert_days)}
            {n('water_litres_per_1000', 'Water per 1,000 birds (L a day)', s?.water_litres_per_1000)}
            {n('water_drop_pct', 'Warn when a tank uses less water than usual by (%)', s?.water_drop_pct)}
          </div>
        </ActionForm>
        <p className="empty">1 crate = {num(s?.crate_size)} eggs.</p>
      </section>
      <section className="card scroll">
        <h2>Collection times</h2>
        <p className="empty">
          The egg book has one column for each collection that is on. A time that is no longer used can be switched off.
          Its old counts stay.
        </p>
        <table>
          <thead>
            <tr>
              <th>Name in the egg book</th>
              <th>Time</th>
              <th>On</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(slots ?? []).map((c) => (
              <tr key={c.id}>
                <td colSpan={4}>
                  <ActionForm action={saveSlot} button="Save" className="inline" tone="quiet" reset={false}>
                    <input type="hidden" name="id" value={c.id} />
                    <input name="label" defaultValue={c.label} aria-label="Name" required />
                    <input
                      name="slot_time"
                      type="time"
                      defaultValue={c.slot_time.slice(0, 5)}
                      aria-label="Time"
                      required
                    />
                    <select name="active" defaultValue={c.active ? 'yes' : 'no'} aria-label="On">
                      <option value="yes">On</option>
                      <option value="no">Off</option>
                    </select>
                  </ActionForm>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <ActionForm action={saveSlot} button="Add collection time" className="inline">
          <input name="label" placeholder="e.g. 3 pm" aria-label="Name" required />
          <input name="slot_time" type="time" aria-label="Time" required />
        </ActionForm>
      </section>
      <section className="card">
        <h2>Receipts and summaries</h2>
        <ActionForm action={saveContacts} button="Save" reset={false}>
          <div className="cols">
            <Field label="Farm name on receipts">
              <input name="farm_name" defaultValue={s?.farm_name ?? ''} />
            </Field>
            <Field label="Farm phone on receipts">
              <input name="farm_phone" defaultValue={s?.farm_phone ?? ''} inputMode="tel" />
            </Field>
            <Field label="Send summaries to WhatsApp number" hint="With the country code, e.g. +233 24 123 4567">
              <input name="summary_whatsapp" defaultValue={s?.summary_whatsapp ?? ''} inputMode="tel" />
            </Field>
            <Field label="Send summaries to email">
              <input name="summary_email" type="email" defaultValue={s?.summary_email ?? ''} />
            </Field>
          </div>
        </ActionForm>
        <p className="empty">
          The Summary page then has &quot;Send by WhatsApp&quot; and &quot;Send by email&quot; buttons with the summary
          written out. The phone or computer opens the message; press send.
        </p>
      </section>
    </>
  );
}
