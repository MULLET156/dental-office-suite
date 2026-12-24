# For agents working on HR Portal

This folder (`modules/hr/` in **MULLET156/dental-office-suite**) is **HR Portal** (short label HR). Read the repo's top-level CLAUDE.md and `plan/` first (README, PLAN, CONTRACT, DESIGN, STATUS), then your kickoff `plan/prompts/14-hr.md`. The kickoff wins over anything here.

## The module

- Module id `hr`, port 3111, `"opendental": "none"`, image `ghcr.io/mullet156/dental-office-suite/hr`, releases `hr-v<version>`. Node.js 20+ built-ins only; no npm dependencies. Office server only: never Hostinger or an outside cloud.
- `lib/vault.js` encryption · `lib/store.js` records · `lib/licenses.js` what counts and when it runs out · `lib/dates.js` days in the office's time zone · `lib/app.js` pages and who may do what · `lib/forms.js` the form library (bump LIBRARY_VERSION when wording changes) · `lib/flow.js` who may see, send and sign, and the seals · `lib/formpages.js` form pages · `lib/required.js` who needs what · `lib/people.js` the suite's people from the Dashboard's `people.json`: for offering records and linking logins, never for access · `lib/laws.js` state law updates and the office's own wording (`lib/claude.js` is Insurance's client) · `lib/archive.js`, `lib/pdf.js`, `lib/zip.js` readable copies for the owner · `lib/settings.js` MODULE_SECRET and HR_KEY from `module.env`.
- `lib/packets.js` groups of forms; each form carries `packet: { run, name, n }`
- `lib/deskpages.js` overview, packets, policies, import, time off, checklists, reports and the staff's pages · `lib/policies.js` versions; each becomes a form `doc-<id>-<n>` · `lib/lists.js` checklists, review dates, time off (pure).
- `lib/tdc-verify.js` is the Dashboard's copy (hello-module). Don't edit it here.

## Two sides (Ryan, 2026-12-23)

`/`, `/me/*` and `/welcome` are someone's own HR, the same for everyone, also the owner. The office's side starts at `/admin`. `page()` picks the header by path; pages that serve both (a form, a policy) pass `side`. Never show office data on someone's own side.

## Rules that must not slip

- **Pay and medical forms are the owner's** (`pay: true` needs the owner unlock; `medical: true`), and the person's own. An office manager must not see that they exist: check lists, counts, tiles, history and required items. Ryan changed the kickoff's "no pay anywhere" on 2026-12-23 (#560). Employee records still have no pay fields.
- **Concerns** (`route`) are seen only by who they were sent to: never in the history, never copied to the owner's folder.
- Signed forms are never edited. The archive folder holds plain copies: never read them back. `tidy()` in `lib/formpages.js` moves a person's folder (new name, `_Archived` when Former).
- Tiles never name a person: home screens can face patients. Logs hold the path only, with ids replaced.
- Everything on disk goes through the vault. `--check` never opens the records, and a changed HR_KEY is ignored while they are open.
- Access is checked on the server for every page, picture and post; "not yours" and "not there" give the same answer.
- **Only `lib/signup.js` calls the sign-up page.** HR calls out, nothing calls in. Keep what passes through sealed, and never add passwords, SSN, bank or health questions to it.
- **`lib/manual.js` (the manual helper) uses `laws.ask`**: it sends the state, headcount, the office's typed answers, and one policy when someone presses Check.
- **Form I-9 scans live on the person (`x.i9`), never in the forms engine**: so they can't reach lists, zips or the archive. The office adds, only an owner opens.
- **Only `lib/laws.js` and `lib/manual.js` (through it) talk to AI**, and it sends the state, the headcount and blank forms (and policies written in HR, if the owner turned that on): never a name, a record or an answer. Treat what comes back as untrusted, and change no wording without the owner's yes. A form's wording must come from `store.formOf(id)`, not `getForm(id)`.
- Bent Ericksen's material is licensed to the practice. None of it, wording included, goes in this repo, tests, issues or screenshots.
- Invented people only in code, tests, issues, PRs and screenshots.
- Not legal advice: put rules to confirm in an issue for Ryan (#561), don't decide them.

## Where things stand

- In: records, licenses, forms, signing, required forms, copies, law updates (forms only), policies with versions, import, checklists, reviews, time off, reports, the staff pages. Also in: law updates for text policies (off by default), accounts to make elsewhere, sign-up from home (`lib/signup.js` and `signup/`; container `hr-signup` in the install, online once Ryan sets up `forms.toledodentalcare.app`; logins always need an owner's or admin's OK), packets, and the Dashboard's Invite and Add pages (`people.json`).
- Running at TDC since 2026-12-23. Open with others: the owner's folder for copies #576, the sign-up page's address and tunnel #589, legal questions #561.

## Working here

- Short branch (`hr/<what>`), pull request, merge it yourself when CI is green and your checks pass. Never push to `main`. Change only `modules/hr/`, its two workflows and the HR row in `plan/STATUS.md`.
- Before each merge: `npm test`, the contract check, and the pages at 1400, 768 and 390 px in light and dark.
