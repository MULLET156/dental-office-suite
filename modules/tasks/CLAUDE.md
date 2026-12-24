# For agents working on Office Tasks

This folder (`modules/tasks/` in **MULLET156/dental-office-suite**) is the **Office Tasks module** of the Dental Office Suite (phase 6). Read the repo's top-level CLAUDE.md and `plan/` first (README, PLAN, CONTRACT, DESIGN, STATUS), and your kickoff `plan/prompts/11-office-tasks.md`.

Staff moved from the PHP app on Hostinger (**MULLET156/TDC-Office-Tasks**, https://tasks.toledodentalcare.app) to this module on **2026-12-24**. The Hostinger site and database were deleted the same day, the old repo is archived, and https://tasks.toledodentalcare.app forwards to the Dashboard (Cloudflare redirect rule). This module is the only copy of the data.

**Next:** Equipment and the sterilization log are built here (Ryan, 2026-12-24; `plan/PLAN.md` "Equipment and sterilization (Office Tasks)", issue #609). There is no separate equipment app.

## The module

- Module id `tasks`, port 3107, icon `checklist`, image `ghcr.io/mullet156/dental-office-suite/tasks`, releases `tasks-v<version>`. Node.js 20+ built-ins only; no npm dependencies.
- Manifest `"opendental": "none"`: no gateway, no gateway key, no demo/real check (CONTRACT §1).
- Follow CONTRACT.md exactly (changes: a `Contract change: ...` issue, Ryan's OK first) and DESIGN.md (`/shared/tdc.css` and `shell.js`; `public/tasks.css` is layout only; no inline scripts; no outside fonts). Design changes go to the Shared Design agent.
- `public/sched.js` holds the schedule rules (when a task is due), shared by the page and the server's tiles. It is the Hostinger page's code, unchanged apart from where "today" and the settings come from: keep the two in step.
- The data (`data/tasks.json`, `/config/data` on TrueNAS) uses the Hostinger app's collections (tasks, log, settings) and ids, so its Full backup imports as it is.
- Who may do what (Ryan, 2026-12-13): everyone logs, ticks subtasks and removes their own log entries; owners and admins edit tasks and settings, import, reset and remove anyone's entries. The server checks this (`lib/app.js`), not just the page.
- No patient data anywhere. Tests use invented tasks and initials only.
- `npm test` and the Dashboard's `scripts/check-module.js` before each merge. A new version in `package.json` makes a release that the office installs at night.

## Working here

- Short branch (`tasks/<what>`), pull request, and **merge it yourself** when CI is green and your checks pass (Ryan, 2026-11-16). Never push to `main`.
- No patient data, passwords or keys in code, commits, issues, PRs or screenshots; `.env` and `data/` are git-ignored.
- Plain language for Ryan, with a "How to test" section in each PR. Update only the Office Tasks row in `plan/STATUS.md`.
