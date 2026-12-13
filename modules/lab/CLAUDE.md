# For agents working on the Lab Tracker

This folder (`modules/lab/` in **MULLET156/dental-office-suite**) is the **Lab Tracker module** of the Dental Office Suite (phase 6, Ryan, 2026-12-05; moved here 2026-12-12). Read the repo's top-level CLAUDE.md and `plan/` first (README, PLAN, CONTRACT, DESIGN, STATUS), and your kickoff `plan/prompts/10-lab-tracker.md`. The old Hostinger web app (**MULLET156/lab-tracker**) is retired (Ryan, 2026-12-12): staff use this module. Never change that repo from here; read it only to match how something worked.

## The module

- Module id `lab`, port 3105, image `ghcr.io/mullet156/dental-office-suite/lab`, releases `lab-v<version>`. Node.js 20+ built-ins only; no npm dependencies.
- Follow CONTRACT.md exactly (propose changes as a `Contract change: ...` issue in dental-office-suite; Ryan's OK first) and DESIGN.md (`/shared/tdc.css` and `shell.js` from the Dashboard; `public/lab.css` is layout only; no inline scripts; no outside fonts). Design changes go to the Shared Design agent.
- Open Dental only through the gateway with this module's key and the shared `vendor/opendental-core` (never edited; `node scripts/sync-core.js <version>`). Missing report or action → issue in opendental-claude.
- Every new write to Open Dental: a confirm step, a read-back, and a test on PatNum 8133 before merging. **Never create test appointments on 8133.**
- The tracker's own data lives in `data/` (`/config/data` on TrueNAS), keyed by LabCaseNum: no patient names or other patient details there, nor in logs, URLs or tests (invented data only).
- `npm test` and the Dashboard's `scripts/check-module.js` before each merge. A new version in `package.json` makes a release that the office installs at night.

## Working here

- Short branch (`lab/<what>`), pull request, and **merge it yourself** when CI is green and your checks pass (Ryan, 2026-11-16). Never push to `main`.
- No patient data, passwords or keys in code, commits, issues, PRs or screenshots; `.env` and `data/` are git-ignored.
- Plain language for Ryan, with a "How to test" section in each PR. Update only the Lab Tracker row in dental-office-suite `plan/STATUS.md`.
