# TDC Office — the big plan

## Goal

One office website for Toledo Dental Care (Toledo, Oregon), running on the office server, that staff open from operatory PCs, front-desk PCs and Android tablets. It's made of separate **modules**, each in its own GitHub repo and built by its own agent, that plug into a shared **Dashboard**. Staff log in once and see one site.

The practice runs **Open Dental 26.2.40**. Every module reaches Open Dental only through the **gateway** in `MULLET156/opendental-claude`.

## The pieces

| Module | Repo | What it does | Open Dental access |
|---|---|---|---|
| Dental Dashboard | `dashboard/` | Front door: login, staff and roles, the shared header and look, home screen tiles, links to other apps. Passes requests to the modules. | **None.** It never calls Open Dental. |
| Dental Daysheet | `modules/daysheet/` | Today's patients, with planned treatment that isn't scheduled, x-ray history and frequency limits, and lab cases due before their seat date. | Read only |
| Treatment Finder | `modules/finder/` | Filter patients to find work to schedule: planned treatment, no future appointment, insurance benefits remaining, x-rays due, and so on. Save or export lists, and note calls. | Read; **adds commlogs** for call notes after Confirm (never edits or deletes) |
| Treatment Planner | `modules/planner/` | Large treatment plans at comprehensive and new-patient exams: findings by voice, a diagnosis on every planned line, the office's procedure buttons and code bundles, AI-suggested order, phases and visits, Option A / B plans, and the reasoning and options discussed, all written to Open Dental for Smart Notes to use. | **Read and write** (planned procedures, conditions, plans; never signs) |
| Smart Notes | `modules/notes/` | Every visit's clinical note: today's patients first, a note drafted from the day's planned and completed work, the office's templates and usual wording, blanks filled by voice or clicks, board and insurance completeness checks, then Confirm writes the visit's group note; a to-do of unsigned notes, signed on the provider's own tap. **Added 2026-12-12.** | **Read and write** (the visit's group note; signs only on its provider's tap) |
| Practice Numbers | `modules/numbers/` | Production, collections, A/R, new patients, trends. Owner and admin only. | Read only |
| Insurance | `modules/insurance/` (to create) | Reads insurance cards, explains benefit booklets and EOBs in plain words, shows benefit breakdowns, saves them to Open Dental after Confirm, and prints a plain-language sheet for the patient. **Added 2026-12-01, starts later.** | **Read and write** (insurance plans, benefits, patient coverage, commlogs; never signs) |
| Connector and Gateway | `MULLET156/opendental-claude` (exists) | Shared Open Dental code (`core/`), the gateway, and **all reports**. | Owns it |
| Shared Design | `plan/` (DESIGN.md, `brand/`) | Keeps every page in one look: DESIGN.md, logos, fonts, reference pictures; keeps Lab Tracker, Supply Room and Office Tasks in line; reviews the Dashboard's shared look and module pages. | None |
| Lab Tracker | `modules/lab/` (old app: MULLET156/lab-tracker, retired) | Lab cases: sent, due back, received, checked, seated. A suite module since 2026-12-12; the old PHP app on Hostinger is retired (Ryan). | Read and write lab cases (once it's a module) |
| Supply Room | `MULLET156/TDC-Supply-Room` | Supply inventory, order list, suppliers, price history, and its Claude connector. PHP app on Hostinger now; becomes a module **later**. | **None** |
| Office Tasks | `MULLET156/TDC-Office-Tasks` | Recurring office tasks: daily to yearly checklists, subtasks, the Downtime list and a completion log (renamed from Maintenance Tracker, 2026-12-12). **Equipment and the sterilization log go into the Office Tasks module** (Ryan, 2026-12-24; not a separate app): see "Equipment and sterilization (Office Tasks)". PHP app on Hostinger now; becomes a module **later**. | **None** |
| Install | `installer/` | `tdc-office.yaml`, the one file that installs the gateway, the Dashboard and every module with Docker, plus INSTALL/UPDATE/BACKUP docs. Later, the Windows installer. | — |

The Supply Room works well on Hostinger today and **stays as it is for now** (Office Tasks moved into the suite on 2026-12-24; its Hostinger app is deleted) (the Lab Tracker's Hostinger app is retired: it is the `lab` module, Ryan 2026-12-12). They become modules **in a later stage** (Ryan, 2026-11-29): see "Standalone apps become modules (later)" below. Until then, the Dashboard links to them and shows their tiles.


## Equipment and sterilization (Office Tasks)

Ryan, 2026-12-24: equipment care and the sterilization log are part of the **Office Tasks module** (`modules/tasks/`), not a new app, because their due dates are just more office tasks. Built in the **suite module only**, not the Hostinger app. No Open Dental, no patient data.

**Equipment** (a new tab):
- **The list**, by op or room: chairs, delivery units, handpieces, suction and compressor, sterilizers (Statim, Lexa), ultrasonic, CEREC mill, ProMax, x-ray units, anything the office adds. Each item has a make and model, serial number, where it is, install date, warranty end, the service company and its phone number, photos and the manual (PDF).
- **Report a problem:** anyone picks the op and the item, says what's wrong and adds a photo. It stays open until someone marks it fixed with what was done. A Home tile shows open problems (owner, admin; everyone sees their own reports).
- **Service history:** every valve, O-ring, filter, lubrication or repair: date, who, parts, cost (owner/admin only), notes, photos.
- **Service schedules are Office Tasks tasks** tied to the item (for example "Op 3 delivery unit: O-rings every 6 months"). They show in Today and Overdue like any task; finishing one writes the service record and schedules the next.
- Later: a part can link to its Supply Room item (when Supply becomes a module).

**Sterilization log** (a new tab), one per sterilizer:
- **Every load:** date and time, sterilizer, cycle type, load number, what was in it (instruments, handpieces, packs), the chemical indicator or integrator result (pass/fail), who ran it, and a photo of the printout or the integrator if wanted. A failed load says what was done (re-run, items re-processed).
- **Spore (biological) tests:** the weekly test per sterilizer (in-office incubator or mail-in), the lot, date sent, result and date. A failed test flags the sterilizer, lists the loads since the last good test, and asks for a retest; it stays red until a passing retest.
- **Reminders and a Home tile:** a spore test not done this week, a result still pending, a failed test (red), a failed load.
- **Printable log** for any date range (inspections). Records are never edited: a correction is a new entry pointing to the old one. Kept forever by default.
- Later, if the sterilizers can export their cycle records (USB or network), import them instead of typing each load.
- The Office Tasks agent confirms the Oregon Board of Dentistry's rules for spore-test frequency and record keeping and writes them in a plain note for Ryan to check; it doesn't decide them.

Waterline tests (the dental unit water lines) use the same pattern: scheduled test, result, a failed one flags the op.

## Where it runs (Ryan, 2026-11-27 and 2026-11-29)

In the office, the suite uses the practice's **real Open Dental, with full patient details**, and everything that touches it runs **inside the office**, in **Docker**. (The Open Dental first thought to be a demo database turned out to be the real one.) For everything else there's one shared **demo Open Dental** (below).

| | Building and testing | In the office |
|---|---|---|
| Where | The agent's own machine | Any **Docker host** in the office. At Toledo Dental Care that's the **TrueNAS** box. The gateway, the Dental Dashboard and every module are containers. |
| Data | The shared **demo Open Dental** (Docker image `opendental-demo`), through the same real gateway; modules run with `TDC_DEMO_ONLY=on` | The practice's **real Open Dental** through the gateway (`"opendental": "real"`), one key per module |
| Who uses it | Agents and automated tests | Staff on the office network. Later, from outside: see "Outside use" below |
| Updates | — | Merging to `main` publishes a new image. The containers update themselves (nightly, like the gateway) or are pinned to a version |

## Installing it (Docker, one file)

**Docker is the way this suite is installed** (Ryan, 2026-11-29). The goal, once the modules are built, is that a practice installs everything with **one YAML file**:

1. Paste **`tdc-office.yaml`** (from `installer/`) into the Docker host: on TrueNAS **Apps → Discover Apps → ⋮ → Install via YAML**; anywhere else `docker compose -f tdc-office.yaml up -d`. At the top of the file, set one data folder and the Dashboard's port.
2. Open the Dental Dashboard in a browser. A **setup wizard** walks through:
   - creating the owner account;
   - entering the **Open Dental API keys**, which the wizard tests;
   - the practice's name, logo, clinic days and time zone;
   - **which modules to turn on**.
3. Done. Nothing else to edit, no keys to copy between files.

**All modules come in the one install. The Dashboard's Settings → Modules has an on/off switch for each.**
- **On:** the module shows in the header and on the home screen, gets its gateway key, and runs.
- **Off:** the module is hidden, its gateway key is switched off, and its container sits idle. It's turned on again with one click.

**Keys are automatic** in the one-file install. The gateway creates each module's key and the Dashboard creates each module secret, and they're passed through the shared data folder (CONTRACT §8, §10). The "paste a gateway key" box in Settings stays for setups where the gateway runs somewhere else.

### Setup in the Dashboard: the suite's control panel (Ryan, 2026-11-29)

**Every setting for the whole suite is entered in the Dental Dashboard.** After pasting the YAML, nobody edits a `.env` or text file, and that includes the Open Dental developer and customer keys. Details: CONTRACT §8 and §10 (approved by Ryan 2026-11-29, [issue #70](https://github.com/MULLET156/TDC-Office-Plan/issues/70)).

- **Settings → Connections:** one page for every key the suite uses:
  - the Open Dental developer and customer keys;
  - the Anthropic key for the AI modules (Treatment Planner, Smart Notes, Insurance);
  - the Cloudflare tokens for the certificate and, later, outside use;
  - the tile tokens for the standalone apps;
  - gateway keys, only when the gateway runs somewhere else.

  Each has a **Test** button where that makes sense.
- **Keys are write-only.** Once saved, a key shows only as "Set ✓ · last tested 3:42 pm". It's never sent back to a browser or written to a log. Changing a key needs the owner role and the password typed again.
- **Open Dental keys go only to the gateway.** The Dashboard hands them over and keeps no copy. The Dashboard is the one part on the office network (and later reachable from outside), so it never holds what unlocks Open Dental. The gateway runs the connection test; the Dashboard still never calls Open Dental.
- **The setup wizard** is required only for the owner account; **every later step can be skipped** and finished later, and **Settings has a "Restart the setup wizard" button** (Ryan, 2026-11-29). It also gets these steps:
  - a first screen: **Start fresh** or **Restore from a backup**;
  - the connections;
  - HTTPS, with a QR code so phones can be set up quickly.
- **Status page:** a green or red light for each part (gateway, Dashboard, each module), whether Open Dental is reachable, versions, certificate expiry and the last update.
- **Updates page:** for each part, an auto-update switch and **Update now** / **Roll back** buttons. Versions pinned in the YAML still win. **Only an owner** can update, roll back or switch auto-update off; admins can see versions and results (Ryan, 2026-11-29).
- **Backup and restore:** **Settings → Backup** makes one passphrase-encrypted file of all settings, keys and switches, never Open Dental data. The wizard can restore it, so a rebuilt server or a second office is set up in minutes.
- **Settings history:** who changed which setting, and when (never the value).
- **Practice profile, entered once:** name, logo, clinic days, time zone, providers, hygiene codes and **locations** (so a second office such as Canyon Way Dental fits later). Modules get it from the Dashboard (CONTRACT §3, `X-TDC-Office`) instead of asking for it again.

**The data folder (designated 2026-11-29).** Every install uses the same folder names inside one data folder, `${TDC_DATA}`, whether it's set up by hand now or with `tdc-office.yaml` later. Then switching to the one-file install means pointing it at the same folder, and nothing moves.

| Folder | What's in it | Used by |
|---|---|---|
| `${TDC_DATA}/gateway` | Gateway settings and Open Dental keys | gateway (`/config`) |
| `${TDC_DATA}/dashboard` | Staff logins, settings, certificates | Dental Dashboard (`/config`) |
| `${TDC_DATA}/module-settings` | Shared settings folder (the Dashboard hands settings to everything else here): `enabled.json`, `inbox/`, and one subfolder per module id | Dashboard and gateway (`/module-settings`) |
| `${TDC_DATA}/module-settings/<id>` | That module's `module.env` (keys), `update.json`, `version.json` | that module (`/config/shared`) |
| `${TDC_DATA}/<id>` | That module's own data | that module (`/config`) |

Module ids, used for both folder names: `daysheet`, `finder` (Treatment Finder), `planner` (Treatment Planner, was `voice`), `notes` (Smart Notes), `speech` (the shared office mic), `numbers` (Practice Numbers), `lab`, `supply`, `tasks` (Office Tasks, was `maintenance`).

**At Toledo Dental Care**, `${TDC_DATA}` is **`/mnt/<pool>/dental-office-suite`**: its own TrueNAS dataset named `dental-office-suite`, preset **Apps**, with **Encryption: Key** (see issue #70). For example, the Daysheet's own data is `/mnt/<pool>/dental-office-suite/daysheet` and its keys are in `/mnt/<pool>/dental-office-suite/module-settings/daysheet/module.env`. A gateway installed earlier in another folder moves its `/config` into `dental-office-suite/gateway` once. The Connector's guide gives the steps.

**The default data folder is `dental-office-suite`** (Ryan, 2026-12-01), the suite's future name, so it never has to move. It used to be `tdc-office`. Every guide, example and compose file uses it, for example `/mnt/<pool>/dental-office-suite` on TrueNAS and `/srv/dental-office-suite` with plain Docker. The TrueNAS app is named `dental-office-suite` too. A practice can still choose any folder (`TDC_DATA` at the top of the YAML). The file name `tdc-office.yaml`, the variable `TDC_DATA` and the image names stay until the 1.0 rename.

**One folder to back up.** Everything the suite keeps (gateway settings, Dashboard users and settings, module data) lives under the one data folder set at the top of the YAML. Open Dental data is never stored there.

**TDC's office backups** (Ryan, 2026-12-15/16; for other practices this is an example, not part of the install):
- **On the NAS:** TrueNAS snapshots of the whole pool, hourly (kept 2 days) and daily at 1:30 am (kept 30 days). They cover the suite's data folder and the Windows VMs' disks.
- **Off site, encrypted:** TrueNAS Cloud Sync to Backblaze B2 (bucket `TDC-TrueNas`, BAA signed), contents and file names encrypted by TrueNAS before upload: `POOL/BACKUP` nightly at 1:00 am and `POOL/DATA` at 1:30 am, each from a fresh snapshot. A restore from Backblaze was proven on 2026-12-15 (Open Dental's backup folder, every file and byte matched). The old unencrypted task is off and its files at the bucket root were deleted (2026-12-18); the bucket keeps prior versions of `tdcpool/` for 30 days.
- **The programs on the VMs** save nightly backups into `\\192.168.1.200\backup\<PROGRAM>\nightly` with Windows scheduled tasks (done 2026-12-18 by the VM Backups agent, each with a passed restore test): **Open Dental** 12:15 am (full database dump + images), **Romexis** 12:20 am (SQL Server database + CBCT studies; never backed up before), **DEXIS** 12:25 am (SQL Server database + x-rays). Each writes `LAST-SUCCESS.txt` or `LAST-FAILURE.txt`. The steps, and the Windows 11 rebuild checklist, are in the skill **tdc-vm-backups**. The first night (2026-12-19) uploaded 123 GB to Backblaze.
- **The VMs run Windows 11** (W11_OPENDENTAL, W11_ROMEXIS, W11_DEXIS; Ryan, done by 2026-12-24), each with its old data drive attached (`TDCPOOL/VM/DATA_*`: the live databases and images, never to be deleted as "old"). Daily snapshots of the pool are kept 14 days (was 30, 2026-12-23); hourly ones 2 days. Backblaze also uploads `DOCTOR` nightly at 1:45 am (2026-12-23).
- **Later:** ZFS replication of the whole pool, VM disks included, to Ryan's home TrueNAS once it runs TrueNAS 27.

**Documentation** lives in `installer/`:
- `INSTALL.md`: install on TrueNAS, and with Docker on any other machine. Step by step, with pictures, written for someone who isn't a developer.
- `UPDATE.md`: how updates work and how to roll back.
- `BACKUP.md`: how to back up and restore the data folder.
- `TROUBLESHOOTING.md`: common problems and fixes.

Each repo's own README stays for developers. Its install section points to INSTALL.md.

**Built for other practices too.** Most dental offices could run this, so nothing practice-specific is hard-coded: the practice name, logo, clinic days, hygiene codes, providers and links are all settings.

**Windows install: later.** Most dental offices don't have a Docker host. Once the modules are mostly done, a Windows installer will run the same apps on an ordinary Windows server (phase 7 below). Until then, keep every image a plain Node.js app with no Linux-only tricks, so it runs on Windows unchanged.

## The demo Open Dental (Ryan, 2026-11-30)

There's **one shared demo database** for the whole suite: a Docker image, **`ghcr.io/mullet156/opendental-demo`**, built by the Connector. It answers exactly like Open Dental's API Service, with one invented practice: patients, appointments, treatment plans, insurance and benefits, x-ray history, lab cases, providers, and about two years of production and payments. **The real gateway connects to it instead of a real Open Dental.** Nothing else in the suite knows the difference.

- **Who uses it:** every agent, every automated test and CI run, screenshots for the docs, and any practice that wants to **try the suite** before connecting its own Open Dental.
- **In the one-file install** it's included. The setup wizard asks **"Try it with the demo database"** or **"Connect to my Open Dental"**; Settings → Connections switches later. **Reset demo data** puts it back to the start.
- **Writes work on demo data**, so Treatment Planner, Smart Notes, Insurance and the Lab Tracker can be tried end to end. Nothing ever reaches a real chart.
- **Demo or real is detected, never typed.** The gateway reports `"opendental": "demo"` or `"real"`. Staff see a **Demo data** badge in the header on every page when it's the demo. On laptops and in tests, modules run with `TDC_DEMO_ONLY=on` and stop showing patient pages if they ever see real data.
- **It replaces** the old demo gateway and the modules' own pretend gateways, so there's one set of invented data, and the demo runs the same code as the office.
- **The hard part** (Connector): reports reach Open Dental as SQL queries. The demo answers them by a report label carried in each query, which real Open Dental ignores.

**Outside use:** **Tailscale** to the **Dental Dashboard only** (Ryan, 2026-12-08; replaces the planned Cloudflare Tunnel, since Cloudflare signs a BAA only on Enterprise plans and a Tunnel decrypts traffic on its servers). Tailscale is end-to-end encrypted and can't read the traffic. It runs as its own TrueNAS app (host network) with **no subnet route**: the server is reached on its own Tailscale address (100.120.223.8), and Tailscale's access rules allow only that address and port 3443, the Dashboard: never the gateway, a module port, Open Dental or other office machines. Away from the office the Dashboard has its own name, **https://remote.toledodentalcare.app:3443** (Ryan, 2026-12-11; Settings → Office address → Away address, Dashboard 0.26.0), an A record to the Tailscale address on the same certificate. A separate name is needed because home networks often use 192.168.1.x too (Ryan's does, with its own NAS at .200). Each home device signs in to the practice's Tailscale account, opens the remote address, then the Dashboard's own login. Cloudflare keeps only the DNS for **toledodentalcare.app** (the office address and its certificate); toledodentalcare.com (GoDaddy) is untouched.

**Office address (live 2026-12-07):** `https://office.toledodentalcare.app:3443`, a Let's Encrypt certificate through Cloudflare DNS (Dashboard → Settings → Office address, renews by itself). The name points to the NAS's office address, so it works inside the office only. No device has to trust the office certificate any more.

**Hostinger** keeps only the Supply Room until it becomes a module (below; Lab Tracker moved 2026-12-12, Office Tasks 2026-12-24). No Open Dental module runs there. (The Hostinger Dashboard preview and the Hostinger demo gateway are retired.)

**Keep patient data where it belongs:**
- The gateway sends each module **only what that module needs**: its own key, its own allow list, and reports that return only the columns a page shows.
- Modules keep Open Dental data in memory only, briefly. `data/` holds only the module's own records (saved lists as PatNums plus a call status, drafts while they wait for Confirm).
- No patient data in logs, code, tests, issues, PRs or screenshots, ever.
- **Agents never pull real patient details into their chat.** Build and test against the demo Open Dental. When something must be checked against the office system, use test patient **PatNum 8133** (Ryan A. Millet), or totals and counts, or ask Ryan to look.
- **Writes** always go through a review screen and a **Confirm** tap, then a read-back. Plans are never signed; a note is signed only by Smart Notes, on its own provider's tap. A new write is live-tested on PatNum 8133 first, then works for any patient.
- Claude and Wispr Flow see real dictations only once Ryan has the Anthropic and Wispr Flow BAAs in place.

## Standalone apps become modules (Ryan, 2026-11-29: kickoffs ready, agents start later)

The **Supply Room** and **Office Tasks** are working PHP apps on Hostinger, already on the shared design (DESIGN.md); the **Lab Tracker** was the first to move (`modules/lab/`, its Hostinger app retired 2026-12-12). They become TDC Office modules in the one-file install, like the Daysheet: one login, one look, an on/off switch, and nothing on Hostinger. The contract details are in **[issue #72](https://github.com/MULLET156/TDC-Office-Plan/issues/72)**, approved by Ryan on 2026-11-29. **The Hostinger apps keep running, and staff keep using them, until each module is ready and the data has moved.**

| Module | id | Port | Open Dental |
|---|---|---|---|
| Lab Tracker | `lab` | 3105 | Lab cases through the gateway |
| Supply Room | `supply` | 3106 | None |
| Office Tasks | `tasks` | 3107 | None |

- **Rebuilt as Node.js modules** (built-ins only, like every module) by each app's own agent (`prompts/9`, `10`, `11`), **in its existing repo**. Staff keep using the Hostinger site until the module is ready. The PHP apps are not packaged as they are, because that would add PHP and MySQL to the install and to the later Windows install.
- **No second login:** the module trusts the Dashboard's signed identity (CONTRACT §3) and uses the Dashboard's roles.
- **Tiles** become regular module tiles (CONTRACT §5). The standalone-app tiles (§5b) stay in the contract for any future outside app.
- **Data moves once.** The PHP app gets an export (JSON or CSV) and the module an import. Then staff switch over, and the Hostinger site is retired. Nothing ever connects to Hostinger's database directly.
- **Lab Tracker goes first** (Ryan started it on 2026-12-05, kickoff `prompts/10-lab-tracker.md`), once the Daysheet is working in the office (they share the lab reports), because it holds patient information on Hostinger, which has no BAA. Its case data comes from Open Dental through the gateway (the lab sync already exists), so only its own extra fields move. **Until then** it adds no new patient fields and shows the minimum.
- **Supply Room and Office Tasks** hold no patient data and don't use Open Dental (no gateway key, manifest `"opendental": "none"`).
- **When:** the kickoffs (`prompts/9`, `10`, `11`) are ready, but Ryan starts these agents when the one-file install (phase 5) is further along.
- **Supply Room's Claude connector** (its MCP tools) stays on the Hostinger Supply Room, which stays a standalone app through 2026 (Ryan, 2026-12-13). If the Supply Room ever moves into the office, Claude's connector servers can't reach the office (Tailscale admits only signed-in devices, CONTRACT §1), so how Claude reaches it must be worked out first.

## Insurance module (Ryan, 2026-12-01: kickoff ready, agent starts later)

Module id `insurance`, port **3108**, repo `modules/insurance/` (Ryan creates it, public). It reads and **writes** Open Dental, so it follows Treatment Planner's safety design (it was Voice Charting): Claude only drafts, staff check every field, **Confirm** writes, every write is read back, nothing is signed, and on real data writes go to PatNum 8133 only until Ryan says otherwise. Claude is reached with the practice's Anthropic key (BAA in place).

**Phase 1: no outside service**
- **Card reader:** a photo (tablet or phone camera) or scan of the insurance card. Claude pulls out carrier, subscriber, member ID, group number, payer ID, phone and claims address; staff check them beside the photo; Confirm adds or updates the patient's coverage (and the plan, if it's new). **The photo is never stored.**
- **Booklet and EOB explainer:** paste text or upload a PDF.
  - Booklets and plan summaries: deductible, annual maximum, coverage % by category, frequency limits, waiting periods, missing-tooth clause, downgrades, all in plain words. It is compared with what Open Dental has for the plan, and differences are flagged; Confirm updates the plan's benefits.
  - EOBs: what was paid, what the patient owes, and each denial or reason code in plain words. Confirm adds a commlog. Payment posting is a later idea.
  - **Documents are never stored**; only what was confirmed is kept (in Open Dental).
- **Benefit breakdown** from Open Dental: active plans, annual maximum and used/remaining, deductible met, coverage %, frequency limits with last dates (x-rays, cleanings, exams), waiting periods, and an estimated patient portion for planned treatment (by CDT code).
- **Where it saves (after Confirm):** the **insurance plan** (carrier, group, maximums, deductibles, benefit table), the **patient's coverage** (subscriber, member ID, relationship), and the **chart** as a commlog ("Benefits verified 12/1 by …"). A plan is often shared by many patients: the Confirm screen shows "this plan is used by N patients" and every change before and after.
- **Printable patient sheet:** one page in plain words for the patient: their plan and coverage, what's left this year, deductible, what the planned treatment may cost them, and frequency limits that matter ("cleanings: 2 a year, next one covered after March 3"). It carries the practice's name and logo (Settings → Office) and always ends with this notice: **"This sheet is for reference only. It is an estimate based on the information we have, not a guarantee of payment. Please contact your insurance company to confirm your benefits."** Printed from the browser, never stored.
- **Who:** front, admin and owner draft and confirm; doctors and hygienists can view breakdowns and print the sheet.

**Phase 2: live checks with the insurance company (open decision, see Open questions)**
- Active coverage, remaining maximum and deductible, history, frequencies, waiting periods and CDT-level detail straight from the insurer, through **one eligibility service** (a clearinghouse or a dental eligibility API). Results show in the same breakdown and save with the same Confirm.
- Its key is entered in Dashboard → Settings → Connections (CONTRACT §8) and placed in `module-settings/insurance/module.env`. The service must sign a BAA.

## Flex is an add-on app (Ryan, 2026-12-15)

TDC uses **Flex** (Flex Dental Solutions) next to Open Dental for patient texting, forms and paperwork, and insurance verification (FlexVerification). The suite **builds on Flex, it doesn't copy it**:
- **No module rebuilds what Flex already does** (sending forms and paperwork, reminders and texting, online insurance verification). When staff need that, the suite gets them to the patient in Flex in one tap: the **Open in Flex** control on every open patient and patient row (CONTRACT §8 `FLEX_URL`, DESIGN §5; #335).
- **Modules fill the gaps around Flex.** Insurance works on what Flex leaves unverified: plans that can't be checked online (call the insurer), no insurance on file, and prepay or reimbursement plans such as Devoted; plus reading cards, booklets and EOBs and keeping Open Dental's plan and benefit tables right (Insurance v0.7.x).
- **Use what Flex leaves in Open Dental.** Where Flex writes results back to Open Dental (for example the insurance verification date or a commlog), modules read them through the gateway like any other Open Dental data and may show them ("verified 12/14"). The Insurance agent finds out what Flex writes back; anything new to read is a `Report request:` to the Connector.
- **No Flex API** as far as we know. If Flex offers one later, reading from it is a contract change (a key in Settings → Connections, BAA if it carries patient data).
- **Flex in the suite's menus:** when `FLEX_URL` is set, the Dashboard adds **Flex** to *Go to* (Ctrl/⌘ + K) and the phone *Switch to…* sheet as an outside link (new tab, `external` icon). No home tile: Home stays a quiet list of things that need someone, and Flex has nothing of the suite's to report (Ryan can ask for one).

## How it fits together

```
 office PCs and tablets
        │  https://<office server>:3443  (just a link and a password; later office.toledodentalcare.com)
        ▼
 ┌─────────────────────────┐
 │ Dashboard  :3443        │  login, roles, header, tiles
 └──┬──────┬──────┬──────┬──────┬──────┬──────┬─┘  passes /m/<module>/... (signed, see CONTRACT.md)
    ▼      ▼      ▼      ▼      ▼      ▼      ▼
 Daysheet Finder Voice  Numbers  Lab  Supply Maint.   each on 127.0.0.1 only
  :3101   :3102  :3103   :3104  :3105 :3106  :3107
    └──────┴──────┴──────┴──────┘   (Supply and Office Tasks: no Open Dental)
        │  own Bearer key per module
        ▼
 Gateway 127.0.0.1:8787 ──► the practice's Open Dental API Service :30223
                           or the demo Open Dental (opendental-demo) 127.0.0.1:30223
```

All of it runs on the office server. **No patient data goes on Hostinger or on any host without a BAA.**

## After 1.0: one repo (Ryan, 2026-11-30)

While the suite is being built, each part keeps its own repo, so several agents can work at the same time. **Once version 1.0 is finished, the suite moves into one repo, `dental-office-suite`**, with each part in its own folder and still published as its own Docker image:
- the plan (this repo), the Dental Dashboard, every module and the Installer;
- the **Lab Tracker, Supply Room and Office Tasks**, as modules.

Why: one place for issues, docs and releases; a suite-wide change becomes one pull request instead of six; one suite version ("TDC Office 1.0"); and one obvious place for another practice to start.

**Lab Tracker, Supply Room and Office Tasks can also stay separate apps.** A practice that wants just one of them can keep running it on its own, outside the suite. Each keeps a way to run standalone: its own login and its own Docker image or web install. Inside the suite it's simply a module with an on/off switch.

### When is it 1.0? (Ryan, 2026-12-02)

All three must be true. The planning agent checks them on each sync and tells Ryan when they are.

1. **The open fixes are done:**
   - [x] Settings and Connections redesign, with the AI and Web page services groups (Dashboard #52, #54; contract #273) — Dashboard 0.20–0.21
   - [x] **Update all** on Settings → Updates (Dashboard #55) — Dashboard 0.23.0
   - [x] Claude drafts and reading in about 5–8 s (Voice Charting, now Treatment Planner, #18 in 0.4.0; Insurance #12 in 0.5.0)
   - [x] Treatment Finder per-patient searches, under 5 s on TDC's data (Treatment Finder #13; opendental-claude #73) — timed live on 0.4.2
   - [x] Insurance: basic/major compared, no duplicate commlog on retry (Insurance #10) — Insurance 0.4.0/0.4.1
   - [x] No open bug issues in any suite repo (2026-12-05 night sweep: 5 bugs found and fixed; only feature issues open)
2. **About two weeks in the office with no urgent bugs:** staff use it every clinic day. (Treatment Planner, Insurance and the Daysheet already write to every patient: Ryan widened `WRITE_PATNUMS` on 2026-12-02/04.)
3. **The contract has stopped changing:** no new contract change for one to two weeks.

**Then the switch-over** (one agent, in a fresh session):
1. Move every repo into `dental-office-suite`, one folder each, keeping its git history.
2. One CLAUDE.md, one CI and one release, still one Docker image per part.
3. Point `tdc-office.yaml` at the combined releases. Images keep their names, so the office notices nothing.
4. Bring in the Lab Tracker, Supply Room and Office Tasks as modules (phase 6), still runnable standalone.
5. Archive the old repos with a link to the new one.

After that Ryan talks to **one agent** for everything; it can still split big jobs into parallel helpers.

**The name (Ryan, 2026-11-30): Dental Office Suite**, repo `dental-office-suite`. It says what it is to anyone who finds it.
- **GitHub description:** *"Self-hosted office tools for dental practices on Open Dental: dashboard, daysheet, treatment finder, practice numbers, voice charting, lab, supply and office task tracking. Runs in Docker."*
- **Topics:** `open-dental`, `dental-practice`, `self-hosted`, `docker`.
- **No "Open Dental" in the product name.** It's Open Dental Software's trademark, so it appears only as "for Open Dental" or "on Open Dental" in descriptions. Check with someone who knows trademarks before publishing widely.
- **TDC stays as history.** The README opens with "Started at Toledo Dental Care (TDC) in Toledo, Oregon", and Toledo Dental Care's own install can still be called "TDC Office". The old `TDC-…` repos redirect.

**Stays separate:** `opendental-claude`, which holds the Open Dental connector, the gateway and the demo Open Dental. It's also a product on its own (the Claude connector for Open Dental), and the suite uses its published images.

How and when to move (keeping each repo's history, redirecting the old repos, the image names) is decided at 1.0. Nothing changes before then.

## Rules for every agent

1. **Read this repo first**, then your own repo's `CLAUDE.md`. Follow [CONTRACT.md](CONTRACT.md) exactly. If it needs to change, open an issue in this repo instead of working around it.
2. **Merge as you go** (Ryan, 2026-11-16): work on a short branch, open a pull request, and **merge it yourself** as soon as CI is green and your own checks pass. Don't wait for Ryan. Merge small and often. Still: contract changes need Ryan's OK first; changes that write to Open Dental are tested on PatNum 8133 before merging; and in a repo that deploys a live site on merge, check the live site right after and revert the PR at once if something broke.
3. **Before changing anything**, pull the latest `main` and check open PRs, so newer work isn't overwritten.
4. **Zero dependencies:** Node.js 20+ built-in modules only. Outside programs (for example whisper.cpp in the speech service) come built into their own Docker images, never through npm.
5. **No patient data** in code, tests, issues, PRs, logs, screenshots or chat. Build and test against the shared demo Open Dental. Checks against the office system use test patient **Ryan A. Millet, PatNum 8133**, or totals only. **Writes** go to PatNum 8133 only.
6. **Never ask for, print or commit secrets** (Open Dental keys, gateway keys, the Anthropic key, module secrets). They live in a `.env` file that's never committed, and later in Windows DPAPI storage set up by the installer.
7. **Open Dental only through the gateway**, each module with its own gateway key. Use the shared `core/` code. Don't write your own Open Dental calls.
8. **Only the Connector agent edits `opendental-claude`.** Need a new report? Open an issue there titled `Report request: <name>` that describes the inputs and outputs. Meanwhile, build against the demo Open Dental, and the Connector adds demo answers for the new report.
9. **Writes:** only after a staff member taps Confirm, and every write is read back. **Never sign plans. Notes are signed only by Smart Notes, only on the note's own provider's tap** (Ryan, 2026-12-12, #398).
10. **Write for Ryan:** plain language, step-by-step setup, Windows first.
11. When you finish a piece of work, update **your own row** in [STATUS.md](STATUS.md) in the same PR.

## Build order

| Phase | What | Agents running |
|---|---|---|
| 0 | Ryan creates the repos and merges this plan | — |
| 1 | **Dashboard:** login, roles, header, tiles, signed pass-through, plus a built-in "hello" sample module. **Connector:** gateway mode for `core/`, a fake-data dev gateway, and the first reports. | Dashboard, Connector |
| 2 | **Daysheet**, then **Treatment Finder** (they share reports) | Daysheet, Finder, Connector |
| 3 | **Voice Charting**, with dictation by Wispr Flow | Voice, Connector |
| 4 | **Practice Numbers** | Numbers |
| 5 | **One-file install** (`tdc-office.yaml`): gateway, Dashboard and every module, setup wizard, on/off switches, automatic keys, every key and setting in the Dashboard (Connections, Status, Updates, Backup; issue #70), INSTALL/UPDATE/BACKUP docs. It starts now with the parts that exist and grows as each module is ready. | Installer, Dashboard, Connector |
| 6 | **Standalone apps become modules** (kickoffs ready; Ryan starts the agents as phase 5 nears done): Lab Tracker first (module built, its Hostinger app retired 2026-12-12), then Office Tasks; Supply Room not before 2027 (Ryan, 2026-12-13). See "Standalone apps become modules". | Lab, Supply, Office Tasks |
| 7 | **Windows install** for offices without a Docker host: the same apps on a Windows server, after the modules are mostly done | Installer |

Agents merge their own PRs, so several can run at once. Ryan follows along in STATUS.md and the merged PRs.

## Decisions already made

- **Three decisions after the first live install** (Ryan, 2026-12-01):
  1. **Unscheduled treatment lives in Treatment Finder.** The full list and its totals are Treatment Finder's. The Daysheet keeps the per-patient *Unsched Tx* chips and the morning huddle; its Unscheduled tab opens Treatment Finder (Daysheet #30, Finder #9).
  2. **No restart after a database switch:** the `recheck` file (CONTRACT §8, Dashboard #52).
  3. **Settings and Connections redesign approved** as drawn on Ryan's canvas (https://claude.ai/artifact/8GnxWAHkREgoueuUVMdf5r): Settings as tiles in four groups with a status badge each and a *Things need you* banner (no duplicate pill row); Connections with *Which Open Dental?* at the top, one card per service, **Test Claude**, one password prompt (Dashboard #52, Design #251).
- **AI and web page service connections** (Ryan, 2026-12-02, #273): use any AI (Claude, OpenAI, Gemini) or any web page service (Apify, ScrapingBee, Bright Data) with the suite, entered once in Settings → Connections with a "use first" order. Patient information only goes to AI services marked as BAA-signed (today: Claude). Web page services are only for product details (Supply Room) and need no BAA.
- **All rights reserved** (Ryan, 2026-12-01): every repo has a LICENSE file, "Copyright © 2026 Ryan A. Millet. All rights reserved." The code is public to read, but it may not be copied, changed, sold or used without Ryan's written permission. New repos get the same LICENSE file and README section; package.json uses `"license": "UNLICENSED"`. (opendental-claude and truenas-claude were MIT; releases already published keep MIT.)
- **Everything on GitHub is public** (Ryan, 2026-11-29/30): every repo and every Docker image package (`ghcr.io/mullet156/…`). Anyone can read the code and pull the images without a login. So **nothing private ever goes into a repo, issue, PR, image or log**: no patient data, keys, passwords, tokens, office addresses or staff details. Keys and settings live only in each install's data folder. New repos and packages are made public too, and an agent that publishes a new image checks that its package is public.

- Everything that touches Open Dental runs in the office in Docker (TrueNAS at TDC), with the real database. Building, testing and trying the suite use the one shared demo Open Dental (see "The demo Open Dental").
- **Fully web-based for staff: nothing is installed on any office PC or tablet.** Staff open a link (for example `https://office.toledodentalcare.com`) in Chrome or Edge and log in with their password. No certificate to trust, no per-device setup.
- The only install is on the **office Docker host** (the TrueNAS box at TDC): one YAML file. Staff devices need nothing.
- Hosted in the office, on the same server as the gateway. HTTPS is required (browsers only allow the microphone on secure pages). It uses a **real, publicly trusted certificate** (Let's Encrypt, free) for a name under the practice's own domain, proven by DNS, so the server never has to be open to the internet. The name points to the server's office-network address, so it only works inside the office.
- **Speech-to-text: Wispr Flow** (Ryan, 2026-11-19). Staff dictate with the Wispr Flow app into Treatment Planner's and Smart Notes' text boxes. The practice signs Wispr Flow's HIPAA BAA, which locks zero data retention on: individuals sign in the desktop or iOS app, and Android tablets need an organization (team) account with the admin-signed BAA. Flow is optional on any device (typing works too). **Trial of a built-in mic with local Whisper on the office server (Ryan, 2026-12-04):** a 🎤 button in Treatment Planner and Smart Notes sends the recording to the suite's speech service (`services/speech/`, whisper.cpp on the office server; Settings → Office mic); audio never leaves the office and is never stored. Compared with Wispr on a week of real dictations; if it is as good, Wispr and its BAA can go. **Never** the browser's built-in Web Speech API (Chrome sends audio to Google with no BAA).
- Claude is called through the Anthropic API with Ryan's own key, with plain `fetch` and no SDK. Ryan must confirm a BAA with Anthropic before the app is used on real patients.
- Staff log in individually, so the audit trail shows who dictated and who confirmed each change.
- Devices: Windows PCs in operatories, front-desk PCs, Android tablets.
- "Hygiene" treatment is left out of the "planned but not scheduled" lists. Hygiene codes (Ryan, 2026-11-16): **D0120, D0140, D0150, D0210, D0272, D0274, D1110, D1120, D1206, D1208, D4341, D4342, D4346, D4355, D4910**. Keep the list in one setting, not hard-coded per module.
- "X-ray eligibility" means the insurance plan's frequency limits plus the dates x-rays were last taken. A live eligibility check with the insurer through a clearinghouse is out of scope for now, except as **phase 2 of the Insurance module** (Ryan, 2026-12-01), once the service is chosen.

- **Seven improvements from the bug check** (Ryan, 2026-12-01; plan issue #180 and the per-repo bug-check issues):
  1. **Treatment Finder starts next** (`prompts/4-treatment-finder.md`).
  2. **Unbuilt modules show as "Coming soon"** in the wizard and Settings → Modules (greyed out, can't be switched on) until their image exists and `/health` answers.
  3. **Comparisons by clinic day.** Production is compared per clinic day (Settings → Office clinic days) with the same point last month and last year. No percent change against a zero or negative baseline (show the dollar difference). Month-end pace says "too early to tell" for the first 3 clinic days.
  4. **Morning huddle page** in the Daysheet (`/huddle`, printable): today's x-rays due, lab cases not back, unscheduled treatment for today's patients, and the day's goal.
  5. **What colour a tile is** (DESIGN.md): `alert` (red) = needs action today, `warn` (yellow) = worth a look, `ok` = a normal day. A full schedule is never red. "Needs you today" lists only `alert` items.
  6. **Neutral defaults.** A fresh install is called "Dental Office Suite" with the suite's own logo (`brand/suite/`). The practice's name and logo come only from Settings → Office (TDC's install keeps its own).
  7. **Backup check.** Settings → Backup and the home page show when the last settings backup was made and warn when it is older than 7 days.

## Open questions (Ryan)

- [x] Hygiene codes: decided 2026-11-16 (see Decisions).
- [x] Roles: confirmed 2026-11-29 (SITE-OUTLINE.md).
- [x] Anthropic BAA: Ryan has one (confirmed 2026-11-29).
- [ ] **Insurance phase 2:** which eligibility service (check first whether the clearinghouse TDC already uses for claims offers eligibility and benefits; otherwise compare dental eligibility APIs), its cost, and its BAA. **Comparison done (Ryan chose "compare services", 2026-12-01): MULLET156/TDC-Insurance#8.** Suggested: build against Stedi first (published pay-per-check price, BAA, free sandbox), with Vyne/Onederful as the dental-detail fallback. Ryan thinks TDC's claims clearinghouse is **DentalXChange** (to confirm); if so, first check whether its account already covers eligibility, API access and the BAA (TDC-Insurance#8).

## Voice charting split: work by part (Ryan, 2026-12-12)

Voice Charting becomes two modules (decided 2026-12-12; decisions recorded in archived TDC-Office-Plan#398, design doc https://claude.ai/artifact/RqUj58Lr7VyohNsbyrBhsH):

- **Treatment Planner** (`planner`, 3103, folder `modules/planner/` → `modules/planner/`): large plans at comprehensive and new-patient exams. Findings by voice charted as conditions, **a diagnosis on every planned line** (done, 0.8.0), the office's procedure buttons and code bundles, AI-suggested order, phases and visits, Option A / B plans, and the reasoning and options discussed written into Open Dental.
- **Smart Notes** (`notes`, 3109, `modules/notes/`): every visit's clinical note. Today's patients, the note drafted on open from today's planned and completed work and the office's templates, blanks only for what changes visit to visit, **Update the note** by voice or typing, board (OAR 818-012-0070) and insurance reminders, Confirm writes the visit's group note, an unsigned-notes to-do, and **signing only on the note's own provider's tap**.
- **Hand-off only through Open Dental:** Treatment Planner writes findings, planned procedures with diagnosis, and the options and reasoning in the treatment plan's note; Smart Notes reads them for the exam note.
- **One office mic for both:** the `speech` part (whisper.cpp, 127.0.0.1:3110, CONTRACT §1). Audio and text never stored or logged.

| Part | Work | Issue |
|---|---|---|
| Smart Notes (`modules/notes/`) | 0.1.0 done (today's patients, drafted on open, Update the note, checks, notes-only writes). Next: unsigned to-do and Sign (after the Connector), checks editable in Settings, exam notes from Treatment Planner's plan note, use the office's own recent notes for wording | — |
| Treatment Planner (`modules/planner/`) | Done: diagnosis per line (0.8.0), today's patients (0.8.1), code bundles and findings (0.7.0). Next: suggested order, phases and visits; Option A/B; reasoning and options into the plan note; procedure buttons once the Connector reads them; the `voice` → `planner` folder and id switch together with the Dashboard and Installer; remove the note mode once Smart Notes is in the office | — |
| Dashboard (`dashboard/`) | Add module `notes` (3109, tiles *My unsigned notes* and *Notes to finish today*, colour and icon per DESIGN); allow audio uploads (`POST /transcribe`) to `/m/notes/` as to `/m/voice/`; at the switch, `voice` → `planner` (settings folder `module-settings/voice` → `planner`, keys kept) | #3 |
| Installer (`installer/`) | `tdc-office.yaml`: the `notes` service (3109, its `/config` and `module-settings/notes`), the `speech` service (127.0.0.1:3110; until it exists, Smart Notes uses the speech server inside the Voice Charting container), and at the switch `voice` → `planner` | #4 |
| Connector (`opendental-claude`) | Sign a group note as its provider on the provider's tap, and unsigned notes by provider; read the office's procedure buttons (visible categories, codes, auto codes); compare surfaces in any order in the core's read-back (DO is saved as OD) | #5, #6 |
| Plan | Keep CONTRACT §1/§4 and this section current; decide the shared voice code below | — |

**Shared voice code (proposed, Ryan to confirm):** the two modules share more than the core client: the mic recorder in the browser, the speech client, the Claude client, the review → Confirm → read-back writer and the Dashboard verification. Proposal: the speech **server** becomes its own part, `modules/speech/` (its own Dockerfile, models, 127.0.0.1:3110); the shared **code** lives once in `shared/voice/` and is copied into each module's `vendor/voice/` by a sync script (the same way `vendor/opendental-core/` works), so every folder still builds and tests on its own and the rule "never require across folders" holds.

## One repo for the suite (Ryan, 2026-12-12)

Instead of renaming each repo, the suite is now **one repo, MULLET156/dental-office-suite** (public), with each part in its own folder and its full history kept: `plan/`, `dashboard/`, `modules/daysheet`, `modules/finder`, `modules/planner` (Treatment Planner, was Voice Charting), `modules/notes` (Smart Notes), `modules/lab` (Lab Tracker), `services/speech`, `modules/numbers`, `modules/insurance`, `installer/`. The old TDC-… repos are archived (read-only; their issues stay readable). `opendental-claude`, `truenas-claude`, `TDC-Website` and the Hostinger apps (Supply Room, Office Tasks) stay separate. The Lab Tracker module moved in as `modules/lab/` (2026-12-12); its old Hostinger web app (MULLET156/lab-tracker) is retired. Supply and Office Tasks move in as `modules/supply/` and `modules/tasks/` when each becomes a module.

- **Tests and releases per folder** (`.github/workflows/<part>-tests.yml` / `<part>-release.yml`). Releases are tagged `<part>-v<version>`; each part's runner looks for its own tag in this repo, so one module's release never touches another.
- **Images:** `ghcr.io/mullet156/dental-office-suite/<part>`. The old `ghcr.io/mullet156/tdc-…` names are also pushed while offices move over.
- **Moving the office** (one step, at a quiet time): the Installer changes `tdc-office.yaml` to the new image names; the TrueNAS pulls them; their runners then update from this repo. Until then the office keeps running the versions it has (the old runners find no new releases in the archived repos, so nothing breaks; updates pause).
- Then, in small steps: one shared copy of the code every part repeats (core client, runner, settings, Dashboard verification), the `voice` → `planner` folder and id switch, and the `speech` service.

