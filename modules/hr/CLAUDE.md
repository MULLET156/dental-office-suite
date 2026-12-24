# For agents working on HR

This folder (`modules/hr/` in **MULLET156/dental-office-suite**) is the **HR module**. Read the repo's top-level CLAUDE.md and `plan/` first (README, PLAN, CONTRACT, DESIGN, STATUS), then your kickoff `plan/prompts/14-hr.md`. The kickoff wins over anything here.

## The module

- Module id `hr`, port 3111, `"opendental": "none"`, image `ghcr.io/mullet156/dental-office-suite/hr`, releases `hr-v<version>`. Node.js 20+ built-ins only; no npm dependencies. Office server only: never Hostinger or an outside cloud.
- `lib/vault.js` encryption · `lib/store.js` records · `lib/licenses.js` what counts and when it runs out · `lib/dates.js` days in the office's time zone · `lib/app.js` pages and who may do what · `lib/settings.js` MODULE_SECRET and HR_KEY from `module.env`.
- `lib/tdc-verify.js` is the Dashboard's copy (hello-module). Don't edit it here.

## Rules that must not slip

- **No pay, wages or salary anywhere**, including forms. Pay stays in the Dashboard and QuickBooks.
- **Medical entries are owner-only**, stored apart, and never on lists, tiles or an admin's history.
- Tiles never name a person: home screens can face patients. Logs hold the path only, with ids replaced.
- Everything on disk goes through the vault. `--check` never opens the records, and a changed HR_KEY is ignored while they are open.
- Access is checked on the server for every page, picture and post; "not yours" and "not there" give the same answer.
- Bent Ericksen's material is licensed to the practice. None of it, wording included, goes in this repo, tests, issues or screenshots.
- Invented people only in code, tests, issues, PRs and screenshots.
- Not legal advice: put rules to confirm in an issue for Ryan (#561), don't decide them.

## Where things stand

- Step 1 (records, licenses, reminders) is in. Steps 2 to 5 (documents, signing, printing, import) wait for Ryan's ticks on #560.
- The branch `hr/forms-draft` holds an earlier forms and signing draft. **Don't merge it**: it has pay forms and unencrypted storage. Take pieces from it once they fit the kickoff.
- Open with others: HR_KEY #556, icon and colour #557, installer #558, Dashboard list #559.

## Working here

- Short branch (`hr/<what>`), pull request, merge it yourself when CI is green and your checks pass. Never push to `main`. Change only `modules/hr/`, its two workflows and the HR row in `plan/STATUS.md`.
- Before each merge: `npm test`, the contract check, and the pages at 1400, 768 and 390 px in light and dark.
