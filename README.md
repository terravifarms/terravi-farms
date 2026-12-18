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
   4. `supabase/seed.sql` (blocks, rooms, bird counts, egg sizes and prices from the farm's books)
   5. `supabase/sample_day.sql` (optional, **test project only**: loads the real pages of 29/11/2026)
3. **Turn off public sign-up.** Authentication > Sign In / Providers > switch off "Allow new users to sign up". Do this before step 4.
4. **Create the main admin.** Authentication > Users > Add user. Use the manager's email, a strong password, and tick "Auto confirm". The first user always becomes the main admin.
5. **Connect the app.** Copy `.env.example` to `.env.local` and fill in the URL and keys from your project.
6. **Run it.**

   ```bash
   npm install
   npm run dev
   ```

   Open http://localhost:3000 and sign in with the manager's email. Add the staff login under Settings > People. Staff sign in with a username only, and must choose their own password the first time. Anyone can change their own login under My account.

To put it online, push the folder to GitHub, import it in Vercel, and add the four values from `.env.local` as environment variables.

7. **Install it on each device.** Open the online address, then:
   - **Farm PC (Chrome or Edge):** the install icon at the right of the address bar.
   - **Android tablet or phone (Chrome):** menu ⋮ > Install app.
   - **iPad or iPhone (Safari):** Share > Add to Home Screen.

**If the admin is locked out:** `node --env-file=.env.local scripts/reset-password.mjs <username> <new password>`. The person then chooses their own password.

## Check that it works

```bash
npm test            # crate and price formulas
npm run typecheck
npm run format      # lay out all code the same way (Prettier)
npm run test:db     # the 49 database checks on plain PostgreSQL (needs psql)
```

The same checks run on GitHub for every push (`.github/workflows/ci.yml`).

On a **test project**, after `seed.sql` and `sample_day.sql`, run `supabase/tests/books_test.sql` in the SQL Editor. It makes 49 checks against the farm's own figures, the summaries, who did what, and what staff may and may not do, then undoes everything. With the sample day loaded, the dashboard for 29/11/2026 must show **497 crates + 10 eggs**, the same as the handwritten book.

## Where things are

| Folder | What is in it |
|---|---|
| `app/(app)/` | One folder per screen. Admin: dashboard, summary, activity (who did what), reports, settings. Staff: today. Both: eggs, birds, stock, sales, payments, customers, supplies, water, account |
| `components/` | The egg book, sale form, live updates, chart and forms |
| `lib/actions.ts` | Everything the screens can save, apart from the records below |
| `lib/database.types.ts` | Table and function types, written by `npm run db:types` after every migration. Never edit by hand |
| `lib/database.ts` | The types the app uses: the generated ones, with null allowed in function arguments and the shapes of the dashboard and summary |
| `lib/offline/` | Egg counts, bird records, tank readings and new sales. Kept on the device (IndexedDB) and sent when the network returns |
| `lib/auth.ts` | The two jobs, and which screens each one sees |
| `supabase/migrations/` | Tables, farm rules, and access rules |
| `public/` | Service worker, offline page and home-screen icons |
| `scripts/` | `test-db.sh` runs the database checks without Supabase. `reset-password.mjs` unlocks a login |
| `docs/` | The SRS and the project structure guide |

The farm's rules (stock, bird counts, payment checks, who may change what) are in the database, not in the screens. Change them in a **new** migration file. Do not edit one that has already been run.

## Before the farm uses it

- Put in a fresh bird count for every room. The seed uses the counts written on 29/11/2026.
- Enter the opening egg stock under Egg stock > Adjust the stock > Opening stock.
- Settle the open questions in section 13 of the SRS. These settings depend on the answers: broken eggs, plus crates, prices.
- Add the water tanks with their real sizes.
- Add the staff login, and have them choose their own password on the tablet they will use.
- Install the app on the farm PC, each tablet and the manager's phone.
- Ask the vet how many days eggs must not be sold after each medicine, and enter it on the item.

## Not built yet

- **Working without network** covers the egg book only, and the page must already be open. Birds, sales and water need a connection.
- Vaccination timetable and reminders, printed receipts, SMS or WhatsApp alerts, import of the old ledgers, feed conversion, taking medicine off the stock card when a treatment is saved.
- A screen to change the collection times. The database already supports it.
- Summaries sent by WhatsApp or email. For now the manager opens the Summary page.
- Live updates were tested against a local stand-in for Supabase Realtime, not a hosted project. Check this first after setup: save an egg count on a tablet and watch the dashboard on the manager's phone. If the live link fails, screens still refresh every 30 seconds.
