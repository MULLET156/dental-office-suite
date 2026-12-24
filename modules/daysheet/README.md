<p><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal-dark.svg"><img src="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal.svg" alt="Dental Office Suite" height="56"></picture></p>

# TDC Dental Daysheet

The day at a glance for a dental office, built for Toledo Dental Care but meant to suit most practices that use Open Dental.

- **Three views** (Ryan, 2026-12-17): **Day**, **Week** and **Huddle** are the only page buttons. On Day, **List / Chairs** switches to the appointment book; on the Huddle, **Huddle / To do** switches to the to-do lists. The date is the page title. ‹ Prev, the date and Next › are one row; **List / Chairs** and **Mine / All** sit in the search row with Group by, and on a phone they fold behind **Filters** (Ryan, 2026-12-24, #628) so the first patient comes up sooner. Month-level numbers (the Month goal, what each clinic day must produce) moved to **Practice Numbers**. Unscheduled treatment is in the Treatment Finder (side rail).
- **Provider colours:** each provider's colour from **Dashboard → Settings → Providers** shows as a dot or name chip on rows, goal cards and the appointment book (blocks get a light tint). The stripe on the left still shows the status. Two providers on the same day never share a colour if it can be avoided. No colours set: plain chips.
- **To goal:** on Day, one line in the banner (Ryan, 2026-12-24, #628): "$1,240 to goal ($8,135)" and a link to the first open production or filling block. The Morning huddle shows the full version with the bar and **Fill it** (who here could fit that block).
- **Summary cards** (on the Morning huddle only, 2026-12-17):
  - **Goal:** yesterday and the next clinic day, one line each.
  - **Planned, not scheduled:** doctor treatment on that day's patients, split *to schedule* (planned before their last visit) and *to discuss* (planned since), declined apart. **Show them** filters the list.
  - **Next openings:** the next open PRODUCTION block, FILLS/EXT block and hygiene hour; tap one for the appointment book that day.
  - **Wins** from the last clinic day: produced, treatment scheduled from plans, same-day treatment, new patients.
  - **Tight spots:** a chair double-booked, a lab case not back for its seat, patients not confirmed, a new patient with no insurance on file, a visit of 90 minutes or more that runs right up to lunch or the end of the day, and patients leaving without their next visit booked (needs gateway 0.38.3 or later). Lunch is the first break of 45 minutes or more between 11:00 and 1:30 with appointments after it.
  Each card shows only when the gateway has its report, so an older gateway shows fewer cards.
  Then a goal card for each provider on the schedule.
- **My day** (Ryan, 2026-12-16): when the person signed in is a provider (Dashboard → Settings → People → *This is a provider*), Today and any day open on **their own** patients (as doctor or hygienist) and **their own** goal in the "to goal" number. **Mine / All** next to the date switches; All stays chosen while you move between days. A provider with nobody that day sees everyone. The tiles and the huddle stay office-wide.
- **Day:** every appointment grouped Morning / Afternoon (or by provider or chair: **Group by** sits in the filter row). Each row is short (Ryan, 2026-12-11):
  - the time, the name as first initial + last name, and what's being done, on one line;
  - small **status marks** at the end of the line (DESIGN §5, approved 2026-12-12), at most 4, in this order: lab case out / back, insurance to verify / verified, x-rays due, not confirmed, new patient, unscheduled treatment (with its amount). Hover or long-press a mark for its word; a key above the list names every mark on the page, and printouts show the words. Red states keep a word chip: **Lab late**, **No ins max**. Under the line: provider, chair, **Broken** or **Done**;
  - the production and length on the right. Patient number, age, carrier and "verified" are in the panel; search still finds them.
  - **Chairs** (List / Chairs next to the date) switches to the appointment book.

  Small tiles beside the search box filter the list (DESIGN compact tiles, #453): *Patients* (always), and *X-rays to add*, *Unsched Tx* (the red corner badge counts those with insurance left), *Lab not back* and *Verify ins* only when there is at least one. On a phone they stay on the page as one row that scrolls sideways (DESIGN, 2026-12-20), and the dropdowns and Group by fold behind **Filters**. On a day the office is closed, Today shows the next clinic day.
- **Tap a patient** for a calm panel (Ryan, 2026-12-17: succinct, no scrolling): the name, time · chair · providers · length · fee, and what is being done; the buttons; then one line each for **Planned**, **Insurance**, **X-rays** and **Lab** (only when there are lab cases), each with its one fact ("$1,490 · 2 items", "$932 of $2,000 left", "add FMX") and a chip when it needs someone (*Verify*, *Due*, *Late at the lab*). Tap a line to open its details. **Plan FMX / BWX** sits with the buttons, so nothing has to open to do it. The details:
  - Tooth numbers follow the office's Open Dental numbering (`TDC_TEETH` from the Dashboard): Universal (#3) or FDI (#16). Nothing to set in the Daysheet.
  - **Start note** (Smart Notes) and **Plan treatment** (Treatment Planner) for this patient, then **Open in Flex**: Flex's small mark, opening the patient in Flex in a new tab. It shows only when Dashboard → Settings → Connections → Flex has the practice's Flex address (`FLEX_URL`); the patient number is the only detail in the link. Each button hides when that app is off or the person can't open it;
  - planned treatment that isn't scheduled (hygiene left out; a crown and its buildup, or an implant crown and its abutment, show as one item), sorted by priority then fee;
  - insurance left this year ("$932 of $2,000 left");
  - x-rays due with the last FMX and BWX dates, plus the plan's frequency limits and next covered dates;
  - lab cases for the visit, each with **Open in Lab Tracker** (the Lab module, `/m/lab/case/…`; needs the Lab Tracker switched on).
- **Appointment book:** the day by chair, like Open Dental's. Each block shows the name, procedure and production, with the same status marks as the list (and a key above the book). Gaps of 30 minutes or more in a chair (lunch left out) show as dashed **Open · 60 min** boxes that open the huddle's *Room to add treatment*. Each open box also says **who could fit** it: the patient here that day with planned production or filling treatment closest in time (the open production or filling block's own list when the schedule has one there); hover for up to three. Tapping a block opens that patient; **List** goes back. On phones the chairs scroll sideways.
- **To do:** one action list per role for the day. **Front desk:** confirm, verify insurance, ask a new patient about insurance, book the next visit, schedule treatment. **Hygiene:** x-rays to take. **Doctor:** treatment to discuss, lab cases not back, open blocks to fill. Each person sees their role's list first (owner: all); the buttons on top switch lists. Things fixed in Open Dental drop off by themselves; **Done** ticks the rest. Ticks are shared by the office and last the day. They never change Open Dental; in the suite the Daysheet keeps them in a small file in its own folder (`todo-ticks.json`: dates, appointment numbers and who ticked, no patient details), so a restart or the 3 am update doesn't lose them.
- **This week:** patients coming in this week who have insurance left *and* unscheduled treatment, grouped by day with totals.
- **Morning huddle:** one printable page for the team meeting: the date, a **Yesterday** line (the last clinic day: produced against goal, new patients, same-day treatment and treatment scheduled from plans), the "to goal" number, the summary cards, then *Tight spots*, *Room to add treatment* (each open PRODUCTION or FILLS/EXT block that day, with **Could fit**: patients here that day whose planned treatment suits it (fillings for a filling block; crowns, inlays, endo, implants or surgery for a production block), closest in time first), *Treatment to schedule* and *Treatment to discuss* (doctor treatment only), *X-rays due* and *Lab cases not back* (each with **Open in Lab Tracker**), in appointment order. Open it with **Morning huddle** in the top row of buttons (next to Today, on every Daysheet page), or the app menu. **Print** gives a plain black-on-white page.
- **Dashboard tiles** (the "calm home", Ryan 2026-12-12): each shows one number and a few words, most important lines first, one fact per tile, and **no patient names** unless an owner turned *Show patient names on Home* on in Dashboard → Settings → Office (then "J. Smith").
  - **Today's schedule:** "3 · patients · $1,820" and the next appointments by time and procedure. Always green: it's information. It also gives the Home page its first line ("Monday: 4 patients · $3,110").
  - **Lab cases due before seat:** cases not back with a seat in the next 7 days. Red only when one is late for a seat today or tomorrow; otherwise amber.
  - **Morning huddle:** the day's tight spots, x-rays to take, open blocks with what could fit, and planned treatment. Lab cases are left to the lab tile. Today's clinic day until 2 pm, then the next one. Red only for something wrong today, such as a double-booked chair.
- **Plan BWX / FMX** (the Daysheet's only change to Open Dental, approved by Ryan, TDC-Office-Plan #285): where an x-ray is due, the patient panel and the huddle show **Plan BWX** (pick 4 or 2 films) or **Plan FMX**. After you confirm, it goes on the chart as treatment planned and attached to that appointment. The gateway checks the code is on the office's x-ray list, the appointment is that patient's and not in the past, and it isn't already planned. It needs a gateway with the `plan_xray` action (0.37 or later). It works for **any patient** (Ryan, 2026-12-04), like Voice Charting and Insurance. To limit it while testing, set `WRITE_PATNUMS` to a list of patient numbers (e.g. `"8133"`) for the `daysheet` part in `tdc-office.yaml`.

It is part of **TDC Office** ([the plan](https://github.com/MULLET156/dental-office-suite/tree/main/plan)). Staff open it through the Dental Dashboard; it never shows up on its own. It **only reads** from Open Dental, and only through the office gateway.


## What you need

- **Node.js 20 or newer.** Check in a Command Prompt: `node -v`. If it's missing or older, install the "LTS" version from [nodejs.org](https://nodejs.org).
- The **Dental Dashboard** running (it handles logins).
- An **Open Dental gateway**: on a laptop, the shared **demo Open Dental** with the real gateway (`npm run demo` in opendental-claude, invented patients); in the office, the gateway running in Docker (on the TrueNAS box at TDC), connected to the practice's Open Dental or the demo.

Nothing to install with npm: this module uses Node.js only.

## Try it on your Windows computer (invented patients)

This runs everything on your own computer with the shared **demo Open Dental** (one invented practice) and the real gateway.

1. **Start the demo Open Dental.** Download [opendental-claude](https://github.com/MULLET156/opendental-claude) (**Code → Download ZIP**, then right-click → **Extract All**) and double-click **start-demo.cmd** in it (or run `npm run demo` in that folder). Leave that window open. It prints a test key for `daysheet` (it starts with `odg_test_daysheet`).
2. **Start the Dashboard** as its README says, and log in as the owner.
3. **Add the Daysheet to the Dashboard.** In the Dashboard: **Settings → Modules → Add a module**:
   - id: `daysheet`
   - address: `http://127.0.0.1:3101`
   - leave **Secret** empty and click **Add module**. The Dashboard shows a new secret once. Keep that page open.
4. **Download this repository** (**Code → Download ZIP**, then **Extract All**).
5. In the extracted folder, copy **`.env.example`** and rename the copy to **`.env`**. Open `.env` in Notepad and fill in:
   - `MODULE_SECRET=` the secret from step 3
   - `GATEWAY_KEY=` the `daysheet` test key from step 1
   - leave the rest as it is (`TDC_DEMO_ONLY=on` keeps this copy away from real patients). Save.
6. Double-click **`start.cmd`**. You should see `Dental Daysheet … (demo only) listening on http://127.0.0.1:3101/`. Leave it open.
7. In the browser, open the Dashboard. The home page now shows **Today's schedule** and **Lab cases due before seat**, the **Apps** menu has **Dental Daysheet**, and every page shows the **Demo data** badge.

To stop it, close the `start.cmd` and demo windows (or press Ctrl+C in them). The demo's schedule follows today's date, so Today is never empty. `npm run demo -- --fresh` starts the demo data over.

## How to test

With the steps above running:

1. **Home page tiles.** On the Dashboard home, the first line reads like "Today: 3 patients · $1,820". *Today's schedule* shows the number of patients and the next appointments, without names; *Lab cases due before seat* lists cases not back with a seat in the next 7 days. Tap a line: it opens that patient. Turn on *Show patient names on Home* in Settings → Office and the lines show "J. Smith".
2. **Today.** Open **Apps → Dental Daysheet**. Check the five coloured tiles, the blue banner (patients · production), the goal cards (office, then each provider, with a dark tick at the goal), and the rows under MORNING and AFTERNOON with a total on the right of each heading.
   - Tap **X-rays to add**: only rows with an amber *Add FMX* / *Add BWX* chip stay. Tap **Patients** to see everyone again.
   - Search for a name or a code like `D2740`. Try **Group by → Provider** and **Chair** (remembered on this device).
3. **Patient panel.** Tap a patient with an *Unsched Tx* chip. Check:
   - crowns with a buildup appear as one line "Crown + buildup #n" with both codes, sorted by priority;
   - **Insurance this year** shows "$… of $… left" (amber under $500), or *No ins max on file*, and when the benefits were last verified (shield with a check if within 30 days);
   - **X-rays** shows *Add* or *on appt* chips, the last FMX and BWX dates, and the plan's limits;
   - *Close*, tapping outside, or Esc closes it.
4. **Appointment book.** Tap **Chairs** next to the date. Chairs run across in Open Dental's order with the provider under each; times run down. Tap a block: Today opens on that patient. On a phone, swipe the chairs sideways.
5. **This week.** Tap **This week**. Only patients with insurance left and unscheduled treatment are listed, by day, with "$… ins left" (red under $100). Use **Next ›** for next week.
6. **Unscheduled.** Gone from the Daysheet: open the Treatment Finder from the side rail.
7. **Summary cards and Morning huddle.** On Today, the cards on top show Goal, the month goal and projection, Planned not scheduled (tap **Show them**), Next openings, Wins and Tight spots. Tap **Morning huddle** in the top row (on a phone it may be under **More**): the date, the same cards, then *Tight spots*, *Room to add treatment*, *Treatment to schedule*, *Treatment to discuss*, *X-rays due* and *Lab cases not back*. Tap **Print** (or Ctrl+P): the buttons and date picker drop away.
8. **Plan BWX / FMX** (needs a gateway with the `plan_xray` action, opendental-claude 0.37 or later). On Today, open a patient with *Add BWX* or *Add FMX*, tap **Plan BWX** (pick 4 or 2) and confirm. A green *Planned D0274* note shows and the chip turns to *BWX on appt*. In Open Dental, the procedure is treatment planned on that appointment.
9. **Phone and dark mode.** Open the pages on a phone (tiles become the bottom tab bar; goal cards sit two to a row), and try the moon button.
10. **Safety check.** Close the gateway window and reload: a red message replaces the patient data. Start it again and reload after a minute.

For developers: `npm test` runs the automated tests (invented data only; GitHub also runs the Daysheet against the demo Open Dental on every pull request), and from the Dashboard folder `node scripts\check-module.js http://127.0.0.1:3101 --env C:\path\to\dental-office-suite\modules\daysheet\.env` checks the module against the contract.

## Run it with Docker

The Dental Daysheet is published as a **Docker image**: **`ghcr.io/mullet156/dental-office-suite/daysheet`**. It's public, tagged `latest` and with each version (for example `:1.2.3`). It runs on any machine with Docker:
- a Linux server;
- a NAS (TrueNAS SCALE, Synology, Unraid and others);
- Docker Desktop on Windows or Mac, for trying it out.

> **For a practice, use the one-file install.** `tdc-office.yaml` in [`installer/`](https://github.com/MULLET156/dental-office-suite/tree/main/installer) runs the gateway, the Dental Dashboard and every module together, with an on/off switch for each module in the Dashboard. The steps below run the Dental Daysheet on its own, in the same folders, so it can join the one-file install later without moving anything.

### What it needs

| | |
|---|---|
| Image | `ghcr.io/mullet156/dental-office-suite/daysheet:latest` |
| Network | `network_mode: host`. It listens only on `127.0.0.1:3101`; staff reach it through the Dental Dashboard. |
| User | `568:568`, which must own its folders |

**Folders** (`${TDC_DATA}` is the one data folder for the whole suite):

| On the host | In the container | What's in it |
|---|---|---|
| `${TDC_DATA}/daysheet` | `/config` | Its own files (no Open Dental data is ever stored) |
| `${TDC_DATA}/module-settings/daysheet` | `/config/shared` | Its keys (`module.env`, written by the Dashboard), `update.json`, `version.json` |

**Settings** (environment variables):

| Variable | |
|---|---|
| `TZ` | Time zone, for example `America/Los_Angeles` |
| `TDC_DEMO_ONLY` | Leave it out in the office (demo or real both work). `on` only for a test copy. |
| `PORT` | `3101` |
| `GATEWAY_URL` | The gateway, `http://127.0.0.1:8787` |

### With Docker Compose (any machine)

1. Pick the data folder for the suite, for example `/srv/dental-office-suite`. Create the Dental Daysheet's folders and give them to user 568:
   ```bash
   sudo mkdir -p /srv/dental-office-suite/daysheet /srv/dental-office-suite/module-settings/daysheet
   sudo chown -R 568:568 /srv/dental-office-suite
   ```
2. Save this as `compose.yaml`. It's the same as [`truenas/compose.yaml`](truenas/compose.yaml), with a different folder:
   ```yaml
   services:
     tdc-daysheet:
       image: ghcr.io/mullet156/dental-office-suite/daysheet:latest
       restart: unless-stopped
       network_mode: host
       user: "568:568"
       environment:
         TZ: America/Los_Angeles
         PORT: "3101"
         GATEWAY_URL: http://127.0.0.1:8787
       volumes:
         - /srv/dental-office-suite/daysheet:/config
         - /srv/dental-office-suite/module-settings/daysheet:/config/shared
   ```
3. Start it: `docker compose up -d`.
4. Check it: `curl http://127.0.0.1:3101/health` should answer `{"ok":true,…}`. If it doesn't, `docker compose logs` shows why.
5. In the Dental Dashboard, go to **Settings → Modules** and switch the Daysheet on (address `http://127.0.0.1:3101`). The Dashboard writes its keys, and the Daysheet picks them up within 30 seconds. Nobody edits a settings file.

**Docker Desktop (Windows or Mac):** turn on host networking first (**Settings → Resources → Network → Enable host networking**), and use a folder like `C:\dental-office-suite` instead of `/srv/dental-office-suite`. This is good for trying it out. For the office, use a Linux Docker host or NAS, or wait for the Windows install.

### On TrueNAS SCALE

1. **Once for the whole suite:** create a dataset named `dental-office-suite` with preset **Apps** and **Encryption: Key** (Datasets → Add Dataset). Its path is `/mnt/<pool>/dental-office-suite`.
   Then, in **System → Shell**, create this part's folders and give them to the apps user: the same `mkdir` and `chown` lines as in step 1 of the Docker Compose steps, with `/mnt/<pool>/dental-office-suite` in place of `/srv/dental-office-suite`. If you skip this, Docker creates the folders owned by the wrong user and the app can't save anything.
2. **Apps → Discover Apps → ⋮ → Install via YAML.** Name the app, then paste [`truenas/compose.yaml`](truenas/compose.yaml) with `<pool>` replaced by your pool's name. Click **Save**.
3. **Check it:** **Apps →** your app **→ Logs** shows it starting. In **System → Shell**, `curl http://127.0.0.1:3101/health` answers `{"ok":true,…}`.
4. In the Dental Dashboard, go to **Settings → Modules** and switch the Daysheet on (address `http://127.0.0.1:3101`). The Dashboard writes its keys, and the Daysheet picks them up within 30 seconds. Nobody edits a settings file.

Every step, with screenshots: **[docs/truenas.md](docs/truenas.md)**.

### Updates

Each container checks GitHub for a new release every night (`UPDATE_HOUR`, default 3 am). It checks the download, switches to it, and goes back to the last good version by itself if the new one doesn't start. In the suite, **Dashboard → Settings → Updates** can switch automatic updates off, pin a version, update now or roll back. To pin by hand, change `:latest` to a version, for example `:1.2.3`.

It never runs on Hostinger. Outside the office it only ever sees invented patients: the shared demo Open Dental.

**Releases.** Every merge into `main` runs the tests and pushes the image `ghcr.io/mullet156/dental-office-suite/daysheet:main`. When `main` has a new version in `package.json`, it also publishes release `daysheet-v<version>` (the download plus its checksum) and the image as `:<version>` and `:latest`. The office copy installs only releases, so raise the version in any PR that should reach the office.

## Settings (`.env`)

| Setting | What it is |
|---|---|
| `TDC_DEMO_ONLY` | `on` on a laptop, in tests and CI: the Daysheet then refuses anything but the demo Open Dental. Leave it out in the office. (The old `TDC_STAGE` still works: `design` = on, `live` = off.) |
| `PORT` | `3101`. |
| `MODULE_SECRET` | From Dashboard → Settings → Modules. 64 characters. |
| `GATEWAY_URL` | The gateway's address. |
| `GATEWAY_KEY` | This module's own gateway key (`node gateway/cli.js new-key daysheet` in opendental-claude). |
| `OFFICE_TZ` | Time zone for "today" **if the Dashboard doesn't send one**. Default `America/Los_Angeles`. |
| `CLINIC_DAYS` | Days the office sees patients (0 = Sunday … 6 = Saturday), **only if the Dashboard doesn't send them**. Default `1,2,3,4,5`. |
| `XRAY_FMX_MONTHS` | FMX is due this many months after the last one. Default `60` (5 years). |
| `XRAY_BWX_MONTHS` | Bitewings are due this many months after the last bitewings or FMX. Default `12`. |
| `INSURANCE_LOW` | Insurance left below this shows amber. Default `500`. |

**Clinic days, closed dates and the time zone are set once for every app in Dashboard → Settings → Office** (CONTRACT §3, `X-TDC-Office`). The Daysheet uses those; the two settings above are only a fallback for an older Dashboard. On a day the office is closed, Today shows the next clinic day, and opening a closed date shows *Office closed*.

`.env` is never committed to GitHub. Never paste the secret or keys into GitHub, email or chat.

## How it keeps patient data safe

- **Read only.** It never writes to Open Dental, and refuses anything but GET.
- **Gateway only**, with its own key that can only read the schedule, x-rays, planned treatment and lab cases.
- **Demo or real check.** At startup and every 5 minutes it asks the gateway whether it's connected to the demo Open Dental or a real one (the gateway detects it; nobody types it). A test copy (`TDC_DEMO_ONLY=on`) stops showing patient pages by itself if it ever sees a real one, and forgets what it had. In the office both work, and the Dashboard shows a **Demo data** badge on every page when it's the demo. Switching between them clears what the Daysheet had in memory.
- **Nothing on disk.** Open Dental answers are kept in memory for one minute at most, never saved to a file.
- **Logs** list only who opened which page, never patient names or numbers.
- **Every request is signed** by the Dashboard; anything else gets "Unauthorized".

## Files

| Path | What |
|---|---|
| `server.js` | Starts the module |
| `lib/app.js` | Pages, tiles, manifest, signatures, logs |
| `lib/data.js` | Reads the gateway reports and shapes them for the pages |
| `lib/render.js` | The HTML, using the shared TDC look |
| `public/daysheet.js` | The page script (tiles, search, group by, patient panel) |
| `scripts/runner.js` | Runs the Daysheet in its Docker container and installs new releases (checked, with automatic rollback); follows the Dashboard's `update.json`, writes `version.json` |
| `lib/settings.js` | Reads the Dashboard's `module.env` (secret, gateway key, Flex address, tooth numbers `TDC_TEETH`) and re-reads it every 30 seconds |
| `scripts/init.js` | Makes the office settings file (`.env`) with a new secret |
| `scripts/build.js` | Builds the release download (`npm run build`) |
| `Dockerfile`, `truenas/compose.yaml` | The Docker image and its compose file (also pasted into TrueNAS's Install via YAML) |
| `docs/truenas.md` | Installing it on TrueNAS, step by step (see "Run it with Docker" for any Docker host) |
| `docs/REPORT-REQUESTS.md` | What the Daysheet has asked the Connector agent to add |
| `vendor/opendental-core/` | The shared Open Dental code, copied from opendental-claude 0.13.0. Never edit; update with `node scripts/sync-core.js <version>` |
| `test/` | Automated tests with invented patients |

## License

Copyright © 2026 Ryan A. Millet. **All rights reserved.** The code is public so it can be read, but it may not be copied, changed, sold or used without written permission. See [LICENSE](LICENSE).
