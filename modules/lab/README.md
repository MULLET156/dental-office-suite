<p><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal-dark.svg"><img src="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal.svg" alt="Dental Office Suite" height="56"></picture></p>

# Lab Tracker

> **Installing the whole suite for a practice?** Use the one install guide: [installer/INSTALL.md](https://github.com/MULLET156/dental-office-suite/blob/main/installer/INSTALL.md) in dental-office-suite. This README is for running and developing the Lab Tracker on its own.

Lab cases for the office, inside the Dental Dashboard with one login: every lab case comes straight from Open Dental (through the gateway), with the tracker's own checklist, notes, photos, labels and lab slips on top. It replaces the Lab Tracker website on Hostinger ([MULLET156/lab-tracker](https://github.com/MULLET156/lab-tracker)), which Ryan retired on 2026-12-12.

- Module id `lab`, port `3105`, image `ghcr.io/mullet156/dental-office-suite/lab`. Folder `modules/lab/` in dental-office-suite.
- Node.js 20+ built-ins only. Open Dental only through the gateway, with this module's own key (`lab` preset), using the shared `vendor/opendental-core`.
- Follows [CONTRACT.md](https://github.com/MULLET156/dental-office-suite/blob/main/plan/CONTRACT.md) and [DESIGN.md](https://github.com/MULLET156/dental-office-suite/blob/main/plan/DESIGN.md).

## What it does (0.30.1)

0.30.1 (Ryan, 2026-12-14): Settings → Open Dental instructions is one clean row with an **on/off switch**; the explanation and the example are behind its (i). Switching it on still shows the example and asks first.

0.30.0 (Ryan, 2026-12-14): with Settings → Open Dental instructions on, **every open case's instructions in Open Dental are put in the Lab Tracker's layout by themselves**, right away (no test-patient step, no button to press). What staff type in Open Dental fills the case type, teeth, shade, material and the other details (never over what was set here); **anything it can't use stays on top in quotes**; then the tidy block, ending with `== End Lab Tracker ==`. When someone types in Open Dental again, the next board or tile load (within about a minute) reads it the same way. Cases with nothing typed, cancelled and delivered cases are left alone. Older cases with `== Notes ==` move to the new layout by themselves.

```
"call pt when ready"
== Lab Tracker ==
Crown (CEREC) | #3 | Shade A2 | e.max CAD
Being made here | Ready by Fri | 2/6 steps
[x] Scan / prep scan
...
Next: Mill
== End Lab Tracker ==
```

0.29.0 (Ryan, 2026-12-14): with Settings → Open Dental instructions on, **a started case** (one with a case type, picked here or read from the words typed in Open Dental) **gets the Lab Tracker layout in its Open Dental instructions by itself**, without anyone changing it here: a few cases per board or tile load, checked against the patient and read back, typed words kept under "== Notes ==". It starts with the test patient only (Pt #8133); Settings → Open Dental instructions → **Use for every case** turns it on for all open cases. Cases without a case type are left as typed.

0.28.2 (#142): a case page's browser tab says "Pt #<number> · Lab Tracker", never the patient's name (browsers keep titles in their history); the status tiles' spoken names start with what they show ("1 Active"), so voice control finds them; the file fields (photo, backup, photos file) look like the shared buttons; no "No case type" chip on cases without a type.

0.28.1: the label preview can be scrolled with the keyboard on phones.

0.28.0: **each case type has its own materials and default material**, as in the Hostinger app. In Settings → Lab Tracker → Case types, open a type: **Materials** has a tick for each material list (CEREC blocks, 3D printing resin, Milled temporary) and a **Default material**, filled in on new cases of that type (staff can change it). Until a type is changed, it keeps the built-in lists and default it always had (for example Printed model → SprintRay Die and Model 2 – Tan). The Hostinger import brings each type's materials and default too. Settings now says "the office's own list" (not "imported") for case types, and the last import shows how many cases it brought ("case types and lists only, no cases" when none).

0.27.1: the shared Open Dental code is 0.41.1. With the office gateway on 0.41.1 or later, the board gets every case's instructions in one report, so it no longer reads cases one by one to sort them. The README has the switch steps (below).

0.27.0 (Ryan, 2026-12-12): **Open Dental shows how a case is doing.** Turn on **Settings → Open Dental instructions** (owners and admins; it shows an example and asks first). From then on, every change to a case here (a step, Case details, hold, delivered, Mark it ready) rewrites that case's instructions in Open Dental as a tidy block, and reads it back:

```
== Lab Tracker ==
Crown (CEREC) | #3 | Shade A2 | e.max CAD
Being made here | Ready by Fri | 2/6 steps
[x] Scan / prep scan
[x] Design
[ ] Mill
...
Next: Mill
== Notes ==
crown #3 A2 emax, call pt when ready
```

What staff typed stays under "== Notes ==" (and words typed above the block are kept there too). If someone is typing in Open Dental at the same moment, their words are read again and kept. Cancelled cases are left alone. If Open Dental doesn't keep it, the case page says so and **Update Open Dental now** tries again; the tracker's own change is always saved.

0.26.0 (Ryan, 2026-12-12): **cases sort themselves from what was typed in Open Dental.** Staff make a lab case in Open Dental (one In-House lab for everything made here) and type a few words in its instructions, for example `crown #3 A2 emax`, `NG upper hard` or `implant crown #19 straumann blt 4.1x10 TB NP 3.5 GH1`. The Lab Tracker reads them and fills in the case type, teeth, shade, material, implant system and size, Ti-base, arch and Rush. The board reads cases nobody has opened in the background, a few at a time. The case page says what came from the instructions; a change in Case details replaces it, and a case is read only once. Nothing is written to Open Dental by this. Also: every case made here before the cut-off date (1 Oct 2026) counts as delivered, sent or received or not.

0.25.0: the module's **Settings** opens from **Dashboard → Settings → Apps → Lab Tracker** (owners and admins; the module has no Settings button of its own). Home tiles show a number and a short label ("2 late cases"), most important first, with the case type, lab and date but **no patient names** unless an owner turns names on in Dashboard → Settings → Office.


0.24.0: **case types switch on and off** in Settings → Case types (one at a time, or a whole group). An off type isn't offered for new cases or in Case details; cases that already have it keep it.


It works like the Hostinger app (0.23.0): the same board groups, one checklist per case that saves when you tick it, and the case page in the same order.


- **Cases made here (in-house)** work like the Hostinger app's: no "sent", their case type's steps are the progress, the date is "Ready by", and they're ready when every step is done (then **Mark it ready in Open Dental** records sent, received and checked at once, with the seat appointment's note). Which Open Dental labs are made here is set in **Settings → Labs made here** (at first: any lab named In-House, CEREC or starting with TDC). Cases made here before a cut-off date (1 Oct 2026, changeable in Settings → Clean up) count as delivered.
- **Status tiles** as in the Hostinger app: Active (being made here) · Sent out · Overdue (with the 911 count) · Ready to deliver · On hold. Tapping one filters the list; on phones they are the bottom tab bar.
- **Cases:** every lab case in Open Dental that isn't delivered, grouped as in the Hostinger app: 911 (not finished, patient in within 2 days), Needs new delivery date, Overdue, Ready to deliver, Next 7 days, Later, No due date; rush cases first. A case leaves the board when its delivery (seat) appointment is set Complete in Open Dental, or when you mark it delivered. Each row: case type, teeth, lab, where an outside case is (Not sent · Sent · At lab · Back), Rush, Tight, "Next: … · Last: …", the due and delivery dates and "2/5 steps". **Search as you type**, a lab filter, and **Group by** Due date · Case type · Lab (remembered on the device).
- **Case page,** in the Hostinger app's order: the delivery appointment (with 911, Needs new delivery date or Tight), **Mark delivered · Put on hold · Cancel case**, then **Steps**: one checklist with a progress bar that saves when you tick a box. Cases made here have their case type's steps; when the last one is ticked it asks to mark the case ready in Open Dental (sent, received and checked at once, plus the delivery appointment's note). Outside labs have the Hostinger app's list: Rx & scans sent, **Shipped / uploaded**, Lab confirmed received, **Back in office**, **Checked & ready to deliver**. The three in bold are kept in Open Dental: ticking one asks to confirm, saves it with the office time and reads it back (ticking a later one records the missing ones before it). "Add a check" adds a step to one case. Then Print label, Lab slip (PDF), New case for this patient, Linked cases, the lab (phone, instructions from Open Dental), Lab communication, Case details (saved when you leave a field), History and Photos.
- **Dashboard tiles:** Due back this week, Late, Received not checked.
- **New case:** find the patient, choose who makes it (in-house first) and the doctor, the due date, the seat appointment (one of the patient's scheduled ones) and the lab instructions, plus the case type, teeth and Rush. After a confirm step the case is made **in Open Dental** (so it shows there and on the Daysheet) and read back; the tracker's fields are saved here.
- **The tracker's own fields** on each case, kept in the module (not Open Dental): case type, teeth, shade, material and the type's other details, rush, on hold, remake, lab case #, tracking #, notes, lab messages and history. In-house cases get their case type's steps as a checklist (who checked each step and when); outside labs get the steps Open Dental doesn't keep. Each row on the board shows the case type, teeth, lab, Rush / Remake / On hold, "Next: … · Last: …", and the checklist progress ("2/6 steps").
- **Settings → Import from the Hostinger app** (owners and admins): choose the Hostinger app's *Full backup (.json)*. Each tracker case is matched to its Open Dental lab case: cases the old Open Dental sync made are looked up by their key through the gateway (when the gateway has `LAB_SYNC_SECRET`), the rest by patient number, lab and dates. You see the matches, the open cases with no match and what stays behind **before** anything is saved; then **Import** copies the tracker's own fields and the office's case types, steps and lists. Names, chart numbers, birth dates and lab website logins are not copied. Delete the backup file from your computer afterwards: it has patient names and the labs' website passwords.
- **Settings** (owners and admins): edit the case types (name, group, steps, details asked for), add or remove one, the outside-lab steps, materials, shades and the default doctor for New case. Each list can go back to the standard one.
- **Photos** on each case: add (JPEG, PNG or WebP, up to 12 MB, 30 per case), view, delete (asks first). They're kept in `data/photos/` on the office server, never on Hostinger.
- **Photos from the Hostinger app:** after the cases, Settings → Photos from the Hostinger app takes the Hostinger app's *Photos for the new Lab Tracker (.json)* files (about 20 MB each) and puts each photo on its imported case. Importing a file twice adds nothing.
- **Case label** for the box or bin, as in the Hostinger app: the same label printers and sizes (DYMO, Brother, Zebra / Rollo, remembered on the device), with a QR code that opens the case. `public/qr.js` is the Dashboard's QR maker, for the browser.
- **Cancel this case** (asks first, with an optional reason): Open Dental never deletes lab cases, so "CANCELLED – <reason> (date, who)" goes at the top of its instructions in Open Dental, read back, and the case leaves the board. A case whose instructions already start with CANCELLED (cancelled in Open Dental itself) shows as cancelled and is off the board too.
- **Mark delivered** (or **Already delivered** on an older open case) takes it off the board now, for a case with no seat appointment to complete; **Put it back on the board** undoes it. **Settings → Clean up** finds every case made more than 3, 6 or 12 months ago that is still on the board and marks them delivered at once, after showing the list. None of this changes Open Dental. Delivered cases from the Hostinger app come over delivered.
- **Labs page:** every lab in Open Dental with its phone, fax, email and address, its turnarounds, how it did in the last 12 months (cases back, average and longest days, late returns), and its open cases. Contacts are kept in Open Dental (Lists → Laboratories); the labs' website logins stay behind on Hostinger.
- **Linked cases**, as in the Hostinger app: link a case to another of the same patient's lab cases (a crown and its abutment, upper and lower), both ways, with a Linked chip on the board. The import brings links over when both cases matched.
- **Lab slip (PDF)** on every case, the same slip as the Hostinger app (US Letter, built with built-ins): patient and Pt #, case type, teeth, lab, details, dates, doctor, lab case #, tracking #, rush, remake, instructions, notes and the steps. The office name at the top is set in Settings. No birth date.

## Try it on a Windows laptop with the demo Open Dental

1. In **opendental-claude**, double-click `start-demo.cmd` (or `npm run demo`). It starts the demo Open Dental and the gateway, and prints test keys. Note the `lab` one.
2. In the Dashboard: **Settings → Modules → Add a module**: id `lab`, address `http://127.0.0.1:3105`. Copy the secret it shows.
3. In this folder, copy `.env.example` to `.env`. Paste the secret after `MODULE_SECRET=` and the lab test key after `GATEWAY_KEY=`.
4. Double-click `start.cmd`, then open the Lab Tracker in the Dashboard.

Before every merge: `npm test` here, and from the Dashboard folder `node scripts\check-module.js http://127.0.0.1:3105 --env <path to this .env>`.

## In the office (TrueNAS)

It comes with the one-file install (`tdc-office.yaml`, see dental-office-suite's installer/INSTALL.md) as the part `lab`, added switched off: turn it on in **Dashboard → Settings → Modules**. Keys come from **Dashboard → Settings → Modules**; nobody edits a file. `truenas/compose.yaml` runs it on its own. It updates itself at night from this repo's releases.

## Open Dental check

The module asks the gateway whether it reaches the demo or a real Open Dental (CONTRACT §1): every 5 seconds for the first 2 minutes after it starts or after a failed check, then every 5 minutes. When the whole suite restarts at once, patient pages work within seconds of the gateway coming up, and a failure is logged only once it has lasted 2 minutes.

## What it stores

Nothing from Open Dental is written to disk: lab cases are asked for when a page needs them and kept in memory for a minute. The tracker's own fields are in one file, `data/lab.json` (`/config/data/lab.json` on TrueNAS), keyed by Open Dental's LabCaseNum: case type, teeth, details, checklist with staff names, notes, lab messages and history. No patient names or other patient details are copied there. Photos are in `data/photos/<case number>/`. Each save keeps the previous copy as `lab.json.bak`; the office's TrueNAS snapshots back up the folder.

## The old Hostinger app (retired)

The PHP Lab Tracker on Hostinger ([MULLET156/lab-tracker](https://github.com/MULLET156/lab-tracker)) is retired (Ryan, 2026-12-12): staff use this module. At the switch (2026-12-12) its **case types, their on/off switches, detail labels and shades** were brought into the module and checked one by one; its cases (checklist ticks, notes, lab messages, photos) were **not** imported, by Ryan's choice. The Dashboard no longer shows the old app or its tiles. Settings → Import from the Hostinger app stays, in case its full backup is ever needed.

### Delete the patient information from Hostinger (once, about a week after the switch)

In this order:
1. **Any backup files** saved from the Hostinger app on a PC (Desktop, Downloads): delete them and empty the Recycle Bin. They hold patient names and the labs' website passwords.
2. **The database** (this is where every case, photo and lab login is): Hostinger hPanel → **Websites → Manage → Databases → Management**. Find the Lab Tracker's database (its name is in `config.php`, `DB_NAME`), open **⋮ → Delete**, and confirm. Deleting the database removes all its tables at once.
3. **The website files:** hPanel → **Websites → Manage → Advanced → GIT**: delete the repository link (so it can't redeploy). Then **Files → File Manager**: delete everything in the site's folder (`public_html` of that site), including `config.php` (it holds the database password and the sync code).
4. **The website itself:** hPanel → **Websites** → the Lab Tracker site (mediumspringgreen-wallaby-123036.hostingersite.com) → **⋮ → Delete website**.
5. **Hostinger's own backups:** Hostinger keeps automatic backups of the site and database for a while. hPanel → **Websites → Manage → Files → Backups** shows them. Ask Hostinger support (live chat) to delete every backup of that site and its database, and keep their answer.
6. **Browsers:** nothing to clear. The Hostinger app keeps no patient information in the browser (only the Group by choice).

The module keeps only its own fields (no names) in the office server's `lab` folder; patient names come from Open Dental when a page is open.

## License

Private to Toledo Dental Care.
