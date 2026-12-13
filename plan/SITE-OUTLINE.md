# Site outline

Address: `https://office.toledodentalcare.com` (final name to confirm). Staff need only this link and their password; nothing is installed on their devices. Every page has the shared header: **practice logo · app name (+ Demo data badge) · Apps · user · theme · Log out**, with the page's own buttons on a second row (DESIGN.md).

```
https://<office server>:3443/        (later: https://office.toledodentalcare.com)
├── /login                         Dashboard
├── /                              Dashboard home (tiles + other apps)
├── /account                       Your name, password, PIN
├── /settings                      [owner, admin]
│   ├── /office  /providers  /staff  /sessions (login times)
│   ├── /connections               Open Dental: demo database or the practice's own; gateway status
│   ├── /modules  /links (other apps)  /tiles
│   ├── /status  /updates  /backup  /history
│   └── /wizard                    First-run setup: practice → Open Dental → modules → staff → HTTPS → done
│
├── /m/daysheet/                   Dental Daysheet
│   ├── /                          Today (next clinic day when closed)
│   ├── /day?date=                 Any day
│   ├── /week                      This week
│   ├── /book                      Appointment book (columns per chair)
│   ├── /unscheduled               Patients with planned, unscheduled treatment
│   └── /patient?patient=&apt=     Patient panel
│
├── /m/finder/                     Treatment Finder              [owner, admin, doctor, hygienist, front]
│   ├── /                          Filter builder + results (quick picks, Saved: buttons)
│   ├── /searches                  Saved searches: filters kept under a name, run fresh each time
│   ├── /lists                     Call lists
│   └── /lists/<id>                One call list (call status, export CSV)
│
├── /m/planner/                    Treatment Planner (was /m/voice/) [doctor, hygienist, assistant, owner]
│   ├── /                          Today's patients or search → findings, diagnoses, treatment by voice → Draft
│   ├── /draft/<id>                Review: findings, plan lines with diagnosis, suggested order/phases/visits, Option A/B, reasoning → Confirm
│   ├── /history                   Mine / everyone: what was drafted and written
│   └── /settings                  Code bundles, finding codes, office words, mic     [owner, admin]
│
├── /m/notes/                      Smart Notes                   [doctor, hygienist, assistant, owner]
│   ├── /                          Today's patients (seen today, by provider) or search
│   ├── /note/<id>                 The visit's note, drafted from today's planned and completed work → voice or clicks for blanks → checks → Confirm
│   ├── /unsigned                  My unsigned notes (count on the tile) → review → Sign (the note's own provider only)
│   ├── /history                   What was written and signed (no note text kept)
│   └── /settings                  Completeness checks per code, templates, mic        [owner, admin]
│
├── /m/numbers/                    Practice Numbers              [owner, admin]
│   ├── /                          At a glance
│   ├── /production                By provider / day / code
│   ├── /per-day                   Production per doctor day
│   ├── /collections               Patient + insurance
│   └── /ar                        A/R aging, outstanding and unsent claims
│
└── Other apps (new tab, until they become modules):  Supply Room · Office Tasks
```

## Dashboard home

- **Top:** "Good morning, <name>" · today's date · shortcut buttons for the user's most-used modules.
- **Tiles grid** (each from a module, filtered by role):
  - Daysheet: *Today's schedule*, *Lab cases due before seat*
  - Treatment Finder: *Unscheduled treatment ($ total)*
  - Treatment Planner: *My drafts waiting*
  - Smart Notes: *My unsigned notes* (count), *Notes to finish today*
  - Practice Numbers: *Production MTD* (owner and admin only)
- **Other apps:** link cards for the Supply Room and Office Tasks (the Lab Tracker is the `lab` module, Ryan 2026-12-12).
- If a module is down, its tiles show "Not responding" and the rest of the page still works.

## Daysheet: Today

The table lists one row per appointment: time · patient · provider/op · appointment procedures · badges. Tapping a row opens a side panel with:
- **Planned, not scheduled:** procedure, tooth, fee, priority (hygiene excluded).
- **X-rays:** BWX / FMX / Pano, each showing the last date taken, the plan's limit (for example "1 per 12 mo") and the date it's next covered. Overdue, due today and covered today are colour-coded.
- **Lab cases** tied to the appointment, and their status.

The **Unscheduled** page lists patients, the planned $ total and the oldest plan date, and links to the Treatment Finder.

## Treatment Finder

- **Filters** (combine any): has planned treatment (code or category, min $) · no future appointment · last visit before/after · insurance plan / carrier · benefits remaining ≥ $ · x-rays due · recall overdue · provider · age range.
- **Results table:** patient · planned $ · benefits remaining · last visit · next appointment · phone shown only after a tap. Sortable.
- **Save search** (Ryan, 2026-12-01): keep the filters under a name and open them again any day; it always finds who matches **today**. Shown as **Saved:** buttons above the filters and on the Saved searches page, with how many patients match now. Only the filters are stored.
- **Save as call list:** keep today's patients and mark each one as called / scheduled / declined. Export to CSV (owner, admin, front).
- **Call notes** (#248): on a call list, each patient has a note box with quick phrases (Left voicemail, No answer, Wants a call back…). **Add to Open Dental** shows the exact text, then **Confirm** saves it as a commlog (Mode Phone) and reads it back. 8133 only on real data until Ryan says otherwise.

## Treatment Planner (was Voice Charting)

Voice Charting becomes Treatment Planner (Ryan, 2026-12-12, #398); the flow below is today's, and grows into findings, a diagnosis on every line, suggested order and phases, and Option A/B. Notes move to Smart Notes.


1. Pick a patient (search) and choose **Treatment plan** or **Note** (progress or group note).
2. Dictate into the large text box with **Wispr Flow** (or type), then tap **Draft**. Claude turns the dictation into a draft.
3. **Draft** screen:
   - For a plan: each line shows code, tooth/surfaces, priority/phase and fee estimate, and can be edited or removed.
   - For a note: the note text can be edited.
4. **Confirm** writes to Open Dental and shows the read-back result. **Discard** throws the draft away. Nothing is signed.

## Practice Numbers

Month-to-date and year-to-date cards, a trend chart by month, and breakdowns by provider. The date range can be picked on every page.

## Insurance (added 2026-12-01; starts later)

- **Read a card:** pick the patient → take a photo or upload a scan → check the fields beside the photo → **Confirm** saves the coverage (and a new plan if needed). The photo is not kept.
- **Explain a booklet or EOB:** pick the patient → paste text or upload a PDF → plain-language summary, with differences from Open Dental flagged → **Confirm** updates the plan's benefits or adds a commlog.
- **Benefit breakdown** (per patient): plans, maximum used/left, deductible, coverage %, frequency limits with last dates, waiting periods, estimated patient portion for planned treatment. Phase 2 adds **Check with insurer** (live).
- **Print for patient:** one plain-language page with the practice's logo, ending with the reference-only notice (PLAN.md "Insurance module").
- **History:** who confirmed what and when (no documents, no photos).
- Tile: **Insurance to verify**: patients on the next clinic day whose benefits weren't checked in the last 30 days.

## Roles (confirmed by Ryan, 2026-11-29)

**A person can have more than one role** (Ryan, 2026-11-29), for example **owner + doctor**. They get everything any of their roles allows. The Dashboard's staff settings let you tick several roles per person, and modules check `X-TDC-Roles` for *any* matching role (CONTRACT §3 already sends a comma-separated list).

| Module | owner | admin | doctor | hygienist | assistant | front |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Dashboard | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Daysheet | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Treatment Finder | ✓ | ✓ | ✓ | ✓ |   | ✓ |
| Treatment Planner | ✓ |   | ✓ | ✓ | ✓ (draft only) |   |
| Smart Notes | ✓ |   | ✓ (sign own) | ✓ (sign own) | ✓ (draft only) |   |
| Practice Numbers | ✓ | ✓ |   |   |   |   |
| Insurance | ✓ | ✓ | view, print | view, print |   | ✓ |
| Settings | ✓ | ✓ |   |   |   |   |
