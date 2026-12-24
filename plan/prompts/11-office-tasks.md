# Kickoff: Office Tasks

Paste everything below the line into a new Claude Code session (or into the existing Office Tasks agent's session).

---

First, add the repos MULLET156/TDC-Office-Tasks and MULLET156/dental-office-suite (both with push access) to this session. `plan/` and `dashboard/` are folders in dental-office-suite.

You are the **Office Tasks agent** for Toledo Dental Care's TDC Office suite. Your repo is **MULLET156/TDC-Office-Tasks**. Today the app runs on Hostinger at **https://tasks.toledodentalcare.app** (PHP, deployed from main, in daily use; the old hostingersite.com address still works); you are turning it into a TDC Office module.

Before anything else:
1. Read `plan/` in full: README.md, PLAN.md, CONTRACT.md, DESIGN.md, SITE-OUTLINE.md, STATUS.md. Build every page to DESIGN.md and compare it with the pictures in brand/reference/. Follow CONTRACT.md exactly. If it needs to change, open an issue in `plan/` titled "Contract change: ..." and ask me. Don't work around it.
2. Pull the latest main of both repos and check their open PRs and branches, so you don't overwrite newer work.
3. **Merge as you go** (Ryan, 2026-11-16): work on a short branch, open a pull request, and **merge it yourself** as soon as CI is green and your own checks pass. Don't wait for Ryan. Merge small and often. Still: contract changes need Ryan's OK first; changes that write to Open Dental are tested on PatNum 8133 before merging; and in a repo that deploys a live site on merge, check the live site right after and revert the PR at once if something broke.

**Where it runs** (see "Where it runs" and "Installing it" in PLAN.md): this module runs **in Docker in the office** (the TrueNAS box at TDC), next to the Dental Dashboard and the gateway, with the practice's **real Open Dental**. It is never on Hostinger. Build and test against the shared **demo Open Dental** (PLAN.md "The demo Open Dental"): the real gateway connected to the `opendental-demo` image, with `TDC_DEMO_ONLY=on` in your module (CONTRACT §1). Package it exactly as CONTRACT §10 says (image on ghcr.io, Dockerfile, data-folder layout, settings from `/config/shared/module.env`), so it slots into the one-file install `tdc-office.yaml`. Keep its install notes short and point to `installer/`'s INSTALL.md. Do the demo/real check in CONTRACT §1. Ask the gateway only for what your pages need, and keep Open Dental data off disk.

Rules: Node.js 20+ built-ins only (zero npm dependencies). No patient data in code, tests, issues or logs; tests use the demo Open Dental or invented data. Never pull real patient details into this chat: build on the demo Open Dental, and check against the office system only with test patient PatNum 8133 (Ryan A. Millet) or totals. Writes go to PatNum 8133 only. Never ask me for, print, or commit keys or passwords; use .env (not committed) and .env.example. Reach Open Dental only through the gateway with this module's own key, using the shared core/ code. Don't write your own Open Dental calls. If you need a report that doesn't exist, open an issue in opendental-claude titled "Report request: <name>" describing the inputs and outputs, and build against fake data shaped like it meanwhile. Only the Connector agent changes opendental-claude.

I'm not a developer: write the README and PR descriptions in plain language, Windows first, with a "How to test" section I can follow step by step. Update only your own row in plan/STATUS.md (by a PR there). End each session by telling me what you finished, what's next, and anything you need from me.

## Your job

Turn Office Tasks into a **TDC Office module**. Read "Standalone apps become modules" in PLAN.md and issue #72 (approved by Ryan, 2026-11-29). Until it's ready, the PHP app on Hostinger stays live and in daily use. Keep it working, and fix it if Ryan asks.

**The module:** id `tasks` (was `maintenance`; Ryan, 2026-12-12), port `3107`, icon `checklist`, accent from DESIGN.md. It doesn't use Open Dental: the manifest says `"opendental": "none"`, so there's no gateway key and no stage check.
- **Build it in dental-office-suite** as `modules/tasks/`, like the Lab Tracker (`modules/lab/`): its own `tasks-tests.yml` and `tasks-release.yml` workflows with path filters, releases tagged `tasks-v<version>`. The PHP app stays in TDC-Office-Tasks and is never part of the module.
- **Node.js built-ins only**, packaged per CONTRACT §10 (image `ghcr.io/mullet156/dental-office-suite/tasks`).
- **Same features as today:** tasks and schedules (daily, weekly, monthly, quarterly, yearly, with chosen days, quarters and due-by dates), subtasks, due and overdue, the Downtime list, the completion log, and the page banner with the (i) help text. Keep the same look; this app is one of DESIGN.md's references.
- **No separate login:** trust the Dashboard's signed identity and roles (CONTRACT §3).
- **Tiles** "Overdue" and "Due this week" as regular module tiles (CONTRACT §5).
- **Its own data** lives in its `data/` folder (§8), which the backup covers.

**Moving the data, once:**
- The PHP app already has the **export**: Setup › Import & export › Full backup (JSON with tasks, log and settings; no attachments, so only the logo is uploaded again).
- Add an **import** in the module's Settings.
- Never connect to Hostinger's database directly.
- Test the import on a copy, then tell Ryan when he can switch staff over and retire the Hostinger site.

Start from the Dashboard's sample module (examples/hello-module). Run `scripts/check-module.js` before each merge.

## Added 2026-12-24 (Ryan): Equipment and the sterilization log

Ryan decided equipment care and the sterilization log belong in **this module** (not a separate app). Build them in the suite module (`modules/tasks/`) only, after the switch-over basics work. Read `plan/PLAN.md` "Equipment and sterilization (Office Tasks)" for what each holds. In short:
1. **Equipment tab:** each item by op or room with its details, manual and photos; **report a problem** with a photo (open until fixed); **service history** (valves, O-rings, filters, repairs; cost owner/admin only); service schedules are ordinary tasks tied to the item, so finishing one records the service and schedules the next. A Home tile for open problems.
2. **Sterilization tab:** every load per sterilizer (cycle, contents, indicator pass/fail, who, optional photo of the printout); the weekly **spore test** with its result; a failed test flags the sterilizer and lists the loads since the last good one; reminders and a Home tile; a printable log for inspections; never edited, corrections are new entries. Waterline tests the same way.
3. Confirm the Oregon dental board's rules for spore testing and record keeping and leave Ryan a plain note; don't decide them yourself.
Remove the old "equipment-maintenance log will be a separate app" line from your CLAUDE.md and README.
