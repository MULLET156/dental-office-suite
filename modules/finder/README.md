<p><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal-dark.svg"><img src="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal.svg" alt="Dental Office Suite" height="56"></picture></p>

# Treatment Finder

Part of the TDC Office suite (Dental Office Suite). The Treatment Finder helps the front desk find patients with work to schedule, then keep track of the calls.

- **Find patients** with any mix of filters (every filter that's on must match):
  - planned treatment that isn't scheduled (by category, procedure codes, or a minimum $)
  - no future appointment (optionally including patients never seen), last visit before or after a date
  - insurance carrier, benefits left at least $
  - x-rays due (bitewings, full mouth or panoramic: due by the office's interval and covered by the plan today)
  - recall overdue
  - provider, age range
- **Results table** you can sort: patient, planned $, benefits left, last visit, next appointment. Tap a row (or its **Phone** button) to see that patient's phone number. Numbers are never shown in the list itself.
- **Open in Flex**: when the Flex address is set in Dashboard → Settings → Connections, each result row and call list row has Flex's small button, which opens that patient in Flex in a new tab. Without the address there is no button.
- **Saved searches**: keep a set of filters under a name (for example "Crowns $500+, not booked") and open it again any day. It always finds who matches **today**, so the list stays up to date by itself. They show as buttons above the filters and on the Saved searches page, with how many patients match now.
- **Common searches**, ready-made for everyone: Full mouth clearance (6+ extractions), Crowns planned, A few extractions, A few fillings, Back on hygiene (steady with hygiene before, not on the schedule now), Implants planned, Scaling and root planing, Use benefits before they reset, Large cases ($5,000+), Night guards, Due for a checkup with treatment waiting. Implants to restore (placed 3+ months ago, crown not done; each implant shows as a chip, amber when the crown isn't planned yet). From October 1 to December 31, **Benefits end Dec 31** comes first: treatment planned, $100+ of insurance left and nothing booked (most plans reset January 1). Planned treatment counts only if it was **planned in the last 12 months** (older plans are often out of date). They're buttons above the filters (4 on a phone, then "All") and a list on the Saved searches page.
- **New filters**: how many procedures (for example 1 to 3 extractions), **Also planned** (another kind of treatment the patient must also have planned), **Planned within** (the last 3, 6, 12 or 24 months), and **Back on hygiene**. New categories: Fillings, Crowns, Extractions.
- **Call lists**: keep today's patients from a search, then mark each one **Called**, **Scheduled** or **Declined**. Everyone sees the same lists. A patient who books an appointment after the list was made is marked **Scheduled by Open Dental** by itself. Once someone is reached, a **Results** line shows how many were reached and scheduled (and what share), the planned treatment now booked for them, and the call notes.
- **Tap a name** on the results or a call list to open what's planned for that patient: one line per procedure, by tooth (Universal or FDI, as Open Dental is set; "#14 MO · Resin-based composite - two surfaces, posterior · D2392 · $240"), with the total. Treatment planned over a year ago is marked with its date. Tap the name again to close it. It's loaded fresh each time and never saved.
- **Call again**: marking a patient **Called** sets a call-again date a week out, and **Declined** sets one three months out. On that date they come back to the top of **To call**, marked "Call again · was Declined". Change the date with the row's **Call again…** menu (1 week, 1 month, 3 months, 6 months) or pick **Don't call again**.
- **Call notes** on a call list: tap **Call notes** under a patient to see their latest notes from Open Dental, type a note (or tap a quick phrase like "Left voicemail"), tap **Add to Open Dental**, check it, then **Confirm**. It's saved in the patient's commlog as "Treatment Finder call (by <your login>): …", and read back to make sure it's there.
- **Export CSV** of a search or a call list (owner, admin and front desk only). The CSV has no phone numbers.
- Dashboard tile **Unscheduled treatment**: the $ total, and on Home one line "in N patients · largest $…"; then the largest amounts (with procedure codes; patient names only if the office shows names on Home).
- Patient names show as "J. Smith"; the full name only on the call-note page for one patient.

It **reads** Open Dental through the office's Open Dental gateway. The one thing it adds is **call notes**: on a call list, a note you confirm goes into the patient's communication log (commlog) in Open Dental as a phone call. It never edits or deletes anything there.

Who can open it: owner, admin, doctor, hygienist, front desk (not assistants).

## Installing it in the office

Use the suite's one-file install: **[INSTALL.md](https://github.com/MULLET156/dental-office-suite/blob/main/installer/INSTALL.md)**. Then in the Dashboard go to **Settings → Modules** and switch **Treatment Finder** on. The keys are set for you. Details for whoever looks after the server: [docs/truenas.md](docs/truenas.md).

## Trying it on a Windows PC (demo data, no real patients)

You need **Node.js 20 or newer** (nodejs.org, the "LTS" button) and **Git for Windows**.

1. **Start the demo Open Dental and the gateway.** In a Command Prompt:
   ```
   git clone https://github.com/MULLET156/opendental-claude
   cd opendental-claude
   npm run demo
   ```
   Leave that window open. It prints test keys; the one for this module starts with `odg_test_finder`.
2. **Get the Treatment Finder.** In a second Command Prompt:
   ```
   git clone https://github.com/MULLET156/dental-office-suite
   cd dental-office-suite\modules\finder
   copy .env.example .env
   notepad .env
   ```
3. In Notepad fill in:
   - `GATEWAY_KEY=` the `finder` test key from step 1.
   - `MODULE_SECRET=` 64 random characters. Easiest: in the Dashboard, **Settings → Modules → Add a module**, id `finder`, address `http://127.0.0.1:3102`, and copy the secret it shows. (Without a Dashboard, run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and paste the result.)
   - Leave `TDC_DEMO_ONLY=on`. With it, this copy refuses to show anything if it's ever pointed at a real Open Dental.
   Save and close.
4. Double-click **start.cmd** (or run `npm start`). It says `listening on http://127.0.0.1:3102/`.
5. Open the Dashboard and click **Treatment Finder** in the Apps menu. (The Treatment Finder only answers pages the Dashboard has signed, so opening 127.0.0.1:3102 directly just says "Unauthorized". That's correct.)

## How to test

With the demo running (steps above), logged in to the Dashboard as an owner:

1. Open **Treatment Finder**. Four quick picks show at the top with counts: Unscheduled treatment, No future appointment, Recall overdue, Benefits left.
2. Tap **Unscheduled treatment**. You see a table of invented patients, biggest planned $ first, and the banner shows the patient count and $ total.
3. Tap the **Planned** or **Patient** column heading. The table sorts; tap again to reverse.
4. Tap a patient's row. Their (invented) phone number appears in place of the **Phone** button. On a phone or tablet, tap it to call.
5. In **Filters**, tick **No future appointment** too and tap **Find patients**. The list gets shorter: only people with planned treatment **and** nothing booked.
6. Pick **X-rays due → Bitewings or full mouth** and Find. Each patient left has a "BWX due" or "FMX due" chip.
7. Clear the filters, type **Age from** 18 **to** 40 and tick **No future appointment**, then Find. Each patient shows an "age" chip in that range, and **Next appt** shows "None". Tick off No future appointment and Find again: patients with a booking show its date.
8. Type a name like "Crowns, not booked" in the box under the filters and tap **Save search**. The banner now shows that name and a **Saved:** button for it appears above the filters. Open **Saved searches**: it's there with its filters in words and how many patients match now. Tap **Open** and you get the same search with today's patients.
9. Back on a search, tap **Save as call list**. You land on the list. Tap **Call notes** under the first patient, tap **Left voicemail**, then **Add to Open Dental** and **Confirm**: "Note added to Open Dental" shows, and the note appears under "Latest in Open Dental". (Needs opendental-claude with the Finder allowed to add commlogs.) Mark one patient **Called** and another **Scheduled**: the stripe on the left changes colour and a message says "saved". Tap the **Called** tile at the top to see just those.
10. Tap **Export CSV**. A spreadsheet downloads with names, amounts and statuses, and no phone numbers.
11. Go to **Call lists**: your list shows "2/… done". Open it and tap **Delete list**.
12. Log in as a staff member with only the **assistant** role: the Treatment Finder says "Not allowed". As **doctor**, there's no Export CSV button.
13. Open the Dashboard home: the **Unscheduled treatment** tile shows the $ total and patient count.
14. On Find patients tap **Full mouth clearance** under "Common": the title changes to Full mouth clearance and the filters show Extractions, 6 or more, Planned within the last 12 months. Try **A few extractions** and **Back on hygiene** too. (Back on hygiene, "planned within" and the automatic Scheduled need gateway reports from opendental-claude #122; with an older gateway the page says so.)
15. Open **Saved searches**: the Common searches list is under your own saved searches, each with an Open button.
16. On a call list, mark one patient **Scheduled** and one **Called**: a Results line appears ("2 patients reached · 1 scheduled (50%) …").

On real data in the office, check only totals (for example, that the Unscheduled treatment total looks like Open Dental's own report), or look up the test patient **Ryan A. Millet (PatNum 8133)**.

## Age, provider and next appointment

These use the `finder_patients` report (opendental-claude 0.28.0 or newer, in the gateway's `finder` key). With an older gateway the module still works: the age boxes are greyed out, provider needs "Has planned treatment" or "No future appointment" with it, last visit finds only patients with no future appointment, and Next appt says "Scheduled" or "None".

## Settings

Everything is set in the Dashboard. On a test PC, `.env` holds (see `.env.example`): `PORT` (3102), `MODULE_SECRET`, `GATEWAY_URL`, `GATEWAY_KEY`, `TDC_DEMO_ONLY`, and when x-rays count as due: `XRAY_BWX_MONTHS` (12), `XRAY_FMX_MONTHS` (60), `XRAY_PANO_MONTHS` (60), and `INSURANCE_LOW` (500): benefits left below it show amber, at or above it green, same as the Daysheet. The office time zone comes from the Dashboard (Settings → Office). Hygiene codes are set once in the gateway and never counted in planned treatment.

## What it keeps

- Open Dental answers stay in memory for up to a minute, never on disk. Phone numbers aren't kept at all.
- `data/searches.json` (on the server: `/config/data`): each saved search's name, who saved it and when, and its filters. No patients at all.
- Call notes are **not** kept here: they're in Open Dental. The list only remembers that a note was added, by whom and when.
- `data/lists.json`: each call list's name, who made it and when, the filters, and per patient only the patient number and call status. No names, phones or treatment.
- Logs: one line per request (time, user, page, result). No patient names, numbers or phone numbers.

## For developers

- `npm test` runs the tests (invented data, no network). CI also runs the module against the shared demo Open Dental and the Dashboard's contract checker (`.github/workflows/test.yml`).
- Before a pull request, with the demo running: `node <Dashboard repo>\scripts\check-module.js http://127.0.0.1:3102 --env .env`.
- Layout: `server.js` starts it; `lib/app.js` pages and routes; `lib/finder.js` filters; `lib/data.js` gateway reads; `lib/searches.js` saved searches; `lib/lists.js` call lists; `lib/render.js` HTML and CSV; `public/` page script and layout CSS; `scripts/runner.js` the self-updater in the Docker image.
- Agents: read [CLAUDE.md](CLAUDE.md).

## License

Copyright © 2026 Ryan A. Millet. **All rights reserved.** The code is public so it can be read, but it may not be copied, changed, sold or used without written permission. See [LICENSE](LICENSE).
