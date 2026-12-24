# Terravi Farms Management System

A live record system for a layer farm. It replaces the egg collection book, the sales ledger, the "Daily Records for Layers" sheets and the yellow stock cards. Read it together with `docs/Terravi_Farms_SRS.docx` (what to build) and `docs/Terravi_Project_Structure.docx` (where every file goes, naming and code format, and how to add a feature).

Built with Next.js, TypeScript and Supabase (database, login, live updates). The records live online. The farm PC, the tablets and the manager's phone each install it from the browser as an app, so they all show the same figures.

## Two jobs

- **Main admin (the manager).** Everything, plus the Dashboard, **Summary** (day, week, month, with points for decision), **Who did what**, Reports and Settings.
- **Staff.** Every daily task: eggs, deaths, medicine, sales, payments received, customers, supplies and water. Starts on the **Today** screen. One staff login is enough. Add more only if someone else joins.

Every record keeps who added it and who last changed it. Only the admin sees that.

## Set it up

You need Node.js 20.9 or newer and a free account at supabase.com.

1. **Create a Supabase project.** Pick a region close to Ghana.
2. **Create the database.** In the SQL Editor, run these files one after the other:
   1. `supabase/migrations/20261216000001_tables.sql`
   2. `supabase/migrations/20261216000002_logic.sql`
   3. `supabase/migrations/20261216000003_security.sql`
   4. `supabase/migrations/20261218090000_offline_sales.sql`
   5. `supabase/migrations/20261222090000_sign_in_and_cancel.sql`
   6. `supabase/migrations/20261223090000_birds_rooms_records.sql`
   7. `supabase/migrations/20261224090000_vaccines_water_summaries.sql`
   8. `supabase/migrations/20261225090000_money_and_books.sql`
   9. `supabase/seed.sql` (blocks, rooms, bird counts, egg sizes and prices from the farm's books)
   10. `supabase/sample_day.sql` (optional, **test project only**: loads the real pages of 29/11/2026)
3. **Turn off public sign-up.** Authentication > Sign In / Providers > switch off "Allow new users to sign up". Do this before step 4.
   Then **switch on the phone code**: Authentication > Multi-Factor > TOTP (App Authenticator) > Enabled. It is free on every plan. Without it, admins cannot sign in.
4. **Create the main admin.** Authentication > Users > Add user. Use the manager's email, a strong password, and tick "Auto confirm". The first user always becomes the main admin.
5. **Connect the app.** Copy `.env.example` to `.env.local` and fill in the URL and keys from your project.
6. **Run it.**

   ```bash
   npm install
   npm run dev
   ```

   Open http://localhost:3000 and sign in with the manager's email. The first time, the app asks you to set up the 6-digit code with Google Authenticator (or Microsoft Authenticator) on your phone, and shows 8 backup codes once. Write them down and keep them away from the phone. Add the staff login under Settings > People. Staff sign in with a username only, and must choose their own password the first time. Anyone can change their own login under My account.

To put it online, push the folder to GitHub, import it in Vercel, and add the four values from `.env.local` as environment variables.

7. **Install it on each device.** Open the online address, then:
   - **Farm PC (Chrome or Edge):** the install icon at the right of the address bar.
   - **Android tablet or phone (Chrome):** menu ⋮ > Install app.
   - **iPad or iPhone (Safari):** Share > Add to Home Screen.

### Signing in: the rules (SRS FR-USR-10 to 16)

- **Admins** type a 6-digit code from their phone after the password, every time. **Staff** choose for themselves under My account whether to use it.
- **5 wrong passwords or codes in a row** lock that login for 15 minutes. Who did what lists each try.
- **A device not used for 1 hour** signs out by itself. Entries not yet sent stay on the device and send after the next sign-in.
- **Nothing is deleted.** A wrong egg count, bird record, treatment, stock card line, sorted eggs, stock adjustment or tank reading is cancelled with a reason, under "Cancel a wrong entry" on its screen. It stops counting in the totals and stock and stays in Who did what. Staff cancel only their own entries, on the same day. Sales and payments keep their own cancel.

**Lost phone:**
- Sign in with one of the backup codes. That removes the old code, and the app asks for a new one to be set up.
- For staff, the admin can also reset the code under Settings > People.
- For an admin without the phone and the backup codes, the developer runs `node --env-file=.env.local scripts/reset-code.mjs <username>`.

**If the admin forgot the password:** `node --env-file=.env.local scripts/reset-password.mjs <username> <new password>`. The person then chooses their own password.

## Check that it works

```bash
npm test            # crate and price formulas, device names, backup codes
npm run typecheck
npm run format      # lay out all code the same way (Prettier)
npm run test:db     # the 155 database checks on plain PostgreSQL (needs psql)
```

The same checks run on GitHub for every push (`.github/workflows/ci.yml`).

On a **test project**, after `seed.sql` and `sample_day.sql`, run `supabase/tests/books_test.sql` in the SQL Editor. It makes 155 checks against the farm's own figures, the summaries, the money and the books, who did what, and what staff may and may not do, then undoes everything. With the sample day loaded, the dashboard for 29/11/2026 must show **497 crates + 10 eggs**, the same as the handwritten book.

## Where things are

| Folder | What is in it |
|---|---|
| `app/(app)/` | One folder per screen. Admin: dashboard, summary, activity (who did what), money, books, costs (farm costs), payroll (with payslips), tax, reports, rooms, settings. Staff: today. Both: eggs, birds, vaccines, stock, sales (with receipts), payments, customers, supplies, expenses (and suppliers), water, records (old records), account |
| `components/` | The egg book, sale form, live updates, chart and forms |
| `lib/actions.ts` | Everything the screens can save, apart from the records below |
| `lib/database.types.ts` | Table and function types, written by `npm run db:types` after every migration. Never edit by hand |
| `lib/database.ts` | The types the app uses: the generated ones, with null allowed in function arguments and the shapes of the dashboard and summary |
| `lib/offline/` | Egg counts, bird records, tank readings and new sales. Kept on the device (IndexedDB) and sent when the network returns |
| `lib/auth.ts` | The two jobs, and which screens each one sees |
| `lib/sign-in.ts`, `proxy.ts` | Signing in and out, the phone code, backup codes, the lock after 5 wrong tries, and what must be done before any screen opens |
| `components/idle-guard.tsx` | Signs a device out after 1 hour without use |
| `components/bird-change.tsx` | "Change the number of birds": new birds, birds sold, moved, counted again |
| `lib/money.ts`, `components/money.tsx` | Words for the kinds of spending, the day / week / month / year picker, and "Cancel" for money entries |
| `lib/tally.ts` | The Tally import file made from the day book |
| `lib/share.ts` | The "Send by WhatsApp" and "Send by email" links for receipts and summaries |
| `components/cancel-entry.tsx` | "Cancel a wrong entry" with a reason, and what was cancelled |
| `supabase/migrations/` | Tables, farm rules, and access rules |
| `public/` | Service worker, offline page and home-screen icons |
| `scripts/` | `test-db.sh` runs the database checks without Supabase. `reset-password.mjs` unlocks a login. `reset-code.mjs` takes the phone code off an admin's login |
| `docs/` | The SRS and the project structure guide |

The farm's rules (stock, bird counts, payment checks, who may change what) are in the database, not in the screens.

### Money and the books

Nobody types a balance or a book entry. The view `ledger_lines` in `20261225090000_money_and_books.sql` turns every sale, payment, birds sold, expense, supplier payment, transfer, pay run and supply used into numbered double entries (debit and credit). The balances on Money, the day book, profit and loss, the balance sheet, cash flow, farm costs and the Excel and Tally files all read it. A cancelled entry keeps its lines, marked cancelled, and stops counting.

- Feed, medicine and crates bought through Expenses go onto the stock card with their cost for each unit. They count as spending when they leave the store, at the cost they had that day.
- Cash payments go into the first cash box, MoMo into the first MoMo wallet, bank and cheques into the first bank account. Birds sold go into the cash box.
- Staff may record expenses paid from the cash box, or bought on credit. Only the main admin pays suppliers, pays from MoMo or the bank, moves money, pays wages and sees the balances and books.
- The dashboard's Money card shows each account's money in and out on the chosen day and its balance that evening, this month's profit or loss so far, and what the farm owes suppliers, SSNIT, PAYE and VAT.
- Tax is off at the start. When it is switched on (Tax page), the rate is added to each new sale and printed on the receipt. Change them in a **new** migration file. Do not edit one that has already been run.

## Browser protection

`next.config.ts` sends safety rules with every page. The browser may load scripts, styles and pictures only from the app itself, and may talk only to the app and the farm's Supabase project (set by `NEXT_PUBLIC_SUPABASE_URL`). The app cannot be shown inside another site, and camera, microphone and location are switched off. On the live HTTPS site the browser is also told to use HTTPS only, for two years. Downloads under `/api` are never cached. If a new outside service is added later, its address must be added to these rules.

## Before the farm uses it

- Put in a fresh bird count for every room (Birds > Change the number of birds > Counted again). The seed uses the counts written on 29/11/2026.
- Check each room's breed, date placed and age on the Rooms page and in Settings. The seed only knows the counts.
- Enter the opening egg stock under Egg stock > Adjust the stock > Opening stock.
- Settle the open questions in section 13 of the SRS. These settings depend on the answers: broken eggs, plus crates, prices.
- Add the water tanks with their real sizes.
- Add the staff login, and have them choose their own password on the tablet they will use.
- Set up the admin's phone code, and keep the backup codes somewhere safe, away from the phone.
- Install the app on the farm PC, each tablet and the manager's phone.
- Ask the vet how many days eggs must not be sold after each medicine, and enter it on the item.
- Ask the vet for the vaccination timetable and enter it on the Vaccines page, by the age of the birds. Rooms of the same age are listed together under each dose: untick any room that did not get it, then press Given once.
- In Settings, check the collection times, and fill in the farm phone for receipts and where summaries are sent.
- On Money, choose the books start day and type what was in the cash box, the MoMo wallet and the bank on that day. Add the suppliers with what the farm owed them that day.
- Put the cost for each unit on every supply (or buy it through Expenses), so farm costs have no "No cost yet".
- With the accountant: confirm the SSNIT rates and any PAYE (Payroll), whether the farm is registered for VAT and its rate (Tax), the value and years of use of the buildings, cages and vehicles (Books > Balance sheet), and import one month's Tally file to check it (Q17, Q19, Q22).

## Not built yet

- Summaries sent by themselves each evening and Monday. For now the Summary page has "Send by WhatsApp" and "Send by email", which open the message ready to send. Sending without a person needs a WhatsApp Business or email sending account, and a timer.
- SMS alerts, import of the old ledgers, feed conversion, taking medicine off the stock card when a treatment is saved, standing orders, MoMo checks with the provider, tank sensors.
