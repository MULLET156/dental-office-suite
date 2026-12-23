<p><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal-dark.svg"><img src="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal.svg" alt="Dental Office Suite" height="56"></picture></p>

# Insurance

The **Insurance** module of the Dental Office Suite (TDC Office). The front desk uses it to:

- **Read an insurance card.** Take a photo with a tablet or phone, or upload a scan. Claude reads the carrier, member ID, group number, payer ID, phone and claims address. Staff check each field beside the photo, then tap **Confirm** to save the coverage to Open Dental, plus a new plan if one is needed. **The photo is never kept.**
- **Explain a benefit booklet or an EOB.** Paste the text or upload a PDF or photo. You get a plain-language summary, and every difference from what Open Dental has is flagged. **Confirm** updates the plan's benefits (booklet) or adds a commlog (EOB). **The document is never kept.**
- **See a benefit breakdown** for any patient: plans, annual maximum used and left, deductible, coverage %, x-ray limits with the next covered date, and an estimated patient portion for planned treatment.
- **Print a sheet for the patient.** One page in plain words with the practice's name and logo. It always ends with: *"This sheet is for reference only. It is an estimate based on the information we have, not a guarantee of payment. Please contact your insurance company to confirm your benefits."*
- **Mark benefits verified** after calling the insurer. This adds a commlog "Benefits verified 12/1 by …".
- **History**: who confirmed what, when, and how long Claude took to read it ("read in 4 s"). No documents or photos are kept.
- **Benefits left** looks the same as in every other module (DESIGN.md §5): amber below $500 (change it with `INSURANCE_LOW`), green otherwise.
- **Works with Flex**: Flex verifies insurance and stamps Open Dental's verified date; Insurance reads it. Home tile **"Insurance for Tuesday: 2 · need a look · 14 of 16 verified by Flex"** (#433): need a look = not verified within the **re-verify window (6 months**, Settings) or since the plan year restarted, plans Flex can't check online ("call the insurer"), **no insurance on file**, and **prepay plans** (e.g. Devoted). Each patient page shows **"Verified by Flex <date>"** (or "Verified <date>" when it was done here), amber when it's out of date.
- **Read a card saved in Open Dental Imaging**: on **Read a card**, the card pictures in the patient's **Insurance** Imaging folder are listed newest first with the date each was saved ("Saved Mar 4, 2024 (2 years 8 months ago)"). Pick one; Claude reads it (never kept) and the card form opens with that date. A picture 12 months old or more is amber: "may be out of date, ask the patient for their current card". Needs gateway 0.48.1+ and the read-only Imaging folder on TrueNAS; until then it says "Imaging isn't connected yet; take a photo instead".
- **Split across two plan years** (on the patient sheet): when the planned treatment needs more than the plan has left this year, the sheet shows what could be done now and what after the plan renews, and about how much the patient would save. Only shown when it saves at least $1; says to ask the doctor whether waiting is safe.
- **Eligible now?** (patient page): for cleanings, exams, bitewings, full-mouth X-rays, pano, CBCT, fluoride and SRP: the last date (SRP per quadrant), what the plan allows, and **Covered now** or **From <date>**. Ready for the visit also flags anything **scheduled** that the plan won't cover yet ("bitewings not covered until 2027-01-01") and **plan changed** since the last verification.
- **Verify in Flex** on the patient title row and the Ready rows (the Flex mark with the words); other patient rows show the plain mark.
- **Claims** (header button): **Claims to chase** in three groups: **Paid $0**, **Paid short** and **Not paid after 30 days**; a **Short by insurer** table for the last 60 days; and **Pre-authorizations** waiting for an answer. Prepay plans (Settings → Prepay plans, e.g. Devoted) pay the patient back, so their claims sit folded under **Prepay plans · paid to the patient** instead of in the lists to chase. Needs gateway 0.53+.
- **Claim help** (Help on any claim): the procedures with the insurer's remarks and the visit notes. **Explain and draft a narrative** asks Claude (no names sent) why it was denied or paid short, what to do, what to attach (x-rays, perio chart…), a short claim note and a narrative from the notes only, plus what the notes don't say. Edit them, then **Confirm** saves the claim note (and, for a claim that was **sent with nothing paid**, puts it back in Open Dental's **Send Claims**). **Print narrative** for an attachment. A **received** claim can't be re-sent through the API: use the claim's **Corrected/Replacement** option in Open Dental and paste the narrative. E-claims send only the first 80 characters of the note.
- Tooth numbers follow Open Dental's own setting (FDI or Universal; the Dashboard passes it on as `TDC_TEETH`).
- **Patient menu and Go to:** every patient row has the suite's **⋯** menu (Open in… other modules, Open in Flex), and **Go to** (Ctrl + K) finds patients through Insurance's patient search; **Check insurance** opens this module's patient page.
- **Ready for the visit** (the Insurance home page): the next **3 clinic days**, each patient who needs a check and why: *new patient* or *treatment visit* (crowns, implants, SRP, surgery, dentures) get a **Full breakdown** badge; also *never checked*, *last checked <date>* (over 30 days) and *not checked since the plan year started*. Full breakdowns come first, so there's a day or two for calls.
- **Open in Flex** on each patient, once the Flex address is set in **Dashboard → Settings → Connections → Flex**.
- **Settings** (owner and admin): **Dashboard → Settings → Apps → Insurance**: **Insurers to call** and **Prepay plans** (one per line; part of the name is enough). The Claude model that reads cards is chosen once for the suite in **Dashboard → Settings → Connections**, where **Test Claude** is too (CONTRACT §8).

**Who can do what:** front desk, admins and the owner read cards and documents and Confirm. Doctors and hygienists can view breakdowns and print the sheet. Assistants don't see the module.

## Safety

Copied from Treatment Planner's design (it was Voice Charting), and in places stricter:
- **Claude never touches Open Dental.** It only reads the photo or document and fills in a form. The module compares that form with Open Dental itself, so the "before" values you see are exactly what Open Dental holds.
- **Nothing is written before Confirm.** Every change is shown before and after. A plan shared by several patients says "This plan is used by N patients", and you must tick "Change it for all N patients".
- **Every write is read back** and shown with ✓ or "Doesn't match".
- **Progress is saved after each step**, so trying Confirm again never writes the same thing twice. If someone changed Open Dental in the meantime, Confirm stops and writes nothing more.
- **Never deletes and never signs anything.** On claims it changes only the claim note and, for a sent claim with nothing paid, puts it back in Send Claims, after Confirm. It never sends claims and never touches payments, write-offs or the ledger.
- **Real Open Dental: Confirm writes to any patient** (Ryan, 2026-12-02). To limit it while testing, set `WRITE_PATNUMS` to patient numbers, for example `8133`. On the demo database, any invented patient.
- **Photos and documents live in memory only**, for the seconds Claude takes to read them. They are never saved to disk and never written to a log.

## What's ready, and what's waiting

| | |
|---|---|
| ✅ In use at TDC (v0.5.0) | Full breakdown (every plan, maximum, deductible met, coverage %, limits, how many patients share a plan), print sheet, reading cards, booklets and EOBs in one quick Claude call, the check and compare screens, history, tile. Insurance's own gateway key |
| ✅ Saving to Open Dental | With the Connector's insurance tools (core 0.34.0). Tested live on PatNum 8133 in the office (card, booklet, Mark benefits verified), and every Confirm runs in CI against the demo Open Dental, read back included. **Confirm writes to any patient** (Ryan, 2026-12-02) |
| 🔜 Phase 2 (Ryan picks a service) | **Check with insurer**: live benefits from an eligibility service, shown in the same breakdown |

## Install

In the office it runs in Docker on the TrueNAS box (`ghcr.io/mullet156/dental-office-suite/insurance`, port 3108 on 127.0.0.1, data in `dental-office-suite/insurance`), as part of the one-file install. See **INSTALL.md** in [`installer/`](https://github.com/MULLET156/dental-office-suite/tree/main/installer).

Nobody edits settings by hand:
- the **Anthropic key** is entered in **Dashboard → Settings → Connections** (Claude card, ticked "OK for patient information");
- the module secret and gateway key arrive automatically in `module-settings/insurance/module.env` when Insurance is switched on in **Dashboard → Settings → Modules**.

**Updates:** Insurance updates itself at night when a new version is released. To update now: **Dashboard → Settings → Modules and updates → Update now**. Afterwards, **Dashboard → Settings → Connections → Claude → Test** checks the key and model.

To run it alone, use [`truenas/compose.yaml`](truenas/compose.yaml).

## How to test (Windows, on your own PC, with the demo database)

You need **Node.js 20 or newer** ([nodejs.org](https://nodejs.org), the LTS button) and **Git for Windows**.

1. **Start the demo Open Dental.** Open *Command Prompt* and type:
   ```
   git clone https://github.com/MULLET156/opendental-claude
   cd opendental-claude
   npm run demo
   ```
   Leave that window open. It prints a list of **test keys**. Copy the one next to `insurance` (it starts `odg_test_insurance_key_`).
2. **Get Insurance.** Open a second Command Prompt:
   ```
   git clone https://github.com/MULLET156/dental-office-suite
   cd dental-office-suite\modules\insurance
   copy .env.example .env
   notepad .env
   ```
   In Notepad, fill in:
   - `GATEWAY_KEY=` the test key from step 1;
   - `MODULE_SECRET=` 64 characters of 0–9 and a–f (any you like on your own PC);
   - `ANTHROPIC_API_KEY=` your Anthropic key, only if you want to try reading cards. Never paste it anywhere else.

   Save and close.
3. **Start it:** double-click **`start.cmd`** (or type `npm start`). It should say *"Open Dental: the demo database."*
4. **See it through the Dashboard.** Pages need the Dashboard's header and login. Add Insurance in **Dashboard → Settings → Modules** with the address `http://127.0.0.1:3108`, then open it from the module bar (or **Alt + 4**, or **Ctrl + K** → Insurance).
5. **Try it**, with invented demo patients only:
   - Search "a", open a patient, and look at the breakdown. **Print for patient** should end with the reference-only notice.
   - **Read a card**: photograph any made-up card (never a real patient's card on the demo). Check the fields, then tap **Confirm**: it saves to the demo Open Dental and shows each field read back with ✓.
   - **Claims** (header): the demo's claims to chase; open one, **Explain and draft a narrative**, edit the note, **Confirm**: the note is read back with ✓.
   - **History** shows the Confirm and "read in N s".
   - **Settings**: Dashboard → Settings → Apps → Insurance opens it, with "‹ Settings" back.
6. **Automatic tests:** `npm test` (no network needed, invented data only).

## For developers

Node.js 20+ built-ins only, no npm dependencies. `npm test` runs everything with a fake gateway and a fake Claude (`test/helpers.js`, which also implements the requested Connector tools). CI (`.github/workflows/insurance-tests.yml`, only for changes in this folder) runs the tests on Windows and Linux, then runs the module against the shared demo Open Dental and checks it with the Dashboard's `scripts/check-module.js`. Notes for agents: [CLAUDE.md](CLAUDE.md).

## License

Copyright © 2026 Ryan A. Millet. **All rights reserved.** The code is public so it can be read, but it may not be copied, changed, sold or used without written permission. See [LICENSE](LICENSE).
