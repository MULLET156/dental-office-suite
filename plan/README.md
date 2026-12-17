<p><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal-dark.svg"><img src="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal.svg" alt="Dental Office Suite" height="56"></picture></p>

# Dental Office Suite — shared plan

Self-hosted office tools for dental practices on Open Dental. Started at Toledo Dental Care (TDC) in Toledo, Oregon, where it runs as **TDC Office**: one TrueNAS app, `dental-office-suite`, installed with the one file from [`installer/`](https://github.com/MULLET156/dental-office-suite/tree/main/installer) (in use since 2026-12-01).

This repo is the **plan**, not code. Every agent working on any part reads it first.

## The parts

| Part | Repo | Port | What it does |
|---|---|---|---|
| Dashboard | [`dashboard/`](https://github.com/MULLET156/dental-office-suite/tree/main/dashboard) | 3443 | Login, staff and roles, Settings (Office, Connections, Modules, Updates, Backup), home tiles, the shared look |
| Gateway + demo Open Dental | [opendental-claude](https://github.com/MULLET156/opendental-claude) | 8787 / 30223 | The only way into Open Dental, one key per module; also the Claude connector for Open Dental |
| Dental Daysheet | [`modules/daysheet/`](https://github.com/MULLET156/dental-office-suite/tree/main/modules/daysheet) | 3101 | Today, appointment book, week, Morning huddle |
| Treatment Finder | [`modules/finder/`](https://github.com/MULLET156/dental-office-suite/tree/main/modules/finder) | 3102 | Find patients (unscheduled treatment and more), call lists, call notes |
| Treatment Planner (was Voice Charting) | [`modules/planner/`](https://github.com/MULLET156/dental-office-suite/tree/main/modules/planner) | 3103 | Big plans at comprehensive and new-patient exams: findings, a diagnosis on every line, the office's procedure buttons, suggested order and visits, plan summary; Confirm writes to Open Dental |
| Smart Notes | [`modules/notes/`](https://github.com/MULLET156/dental-office-suite/tree/main/modules/notes) | 3109 | Every visit's note, drafted on open from today's work; board and insurance checks; Confirm writes the group note; unsigned-notes to-do |
| Lab Tracker | [`modules/lab/`](https://github.com/MULLET156/dental-office-suite/tree/main/modules/lab) | 3105 | Lab cases from Open Dental with the office's checklist, photos, labels and lab slips |
| Speech (office mic) | [`services/speech/`](https://github.com/MULLET156/dental-office-suite/tree/main/services/speech) | 3110 (inside the server only) | Speech to text on the office server for Treatment Planner and Smart Notes; audio never stored |
| Practice Numbers | [`modules/numbers/`](https://github.com/MULLET156/dental-office-suite/tree/main/modules/numbers) | 3104 | Production, collections, A/R, per doctor day (owner and admin) |
| Insurance | [`modules/insurance/`](https://github.com/MULLET156/dental-office-suite/tree/main/modules/insurance) | 3108 | Read cards, booklets and EOBs; compare with Open Dental; save after Confirm; patient sheet |
| Office Tasks | [`modules/tasks/`](https://github.com/MULLET156/dental-office-suite/tree/main/modules/tasks) | 3107 | The office checklist (daily to yearly tasks, Downtime chores, the log) as a module; the Hostinger app (TDC-Office-Tasks) is still in use too |
| Supply Room | TDC-Supply-Room | — | Standalone app on Hostinger through 2026 (Ryan, 2026-12-13), with Dashboard tiles |
| Flex | outside service | — | Patient texting, forms and insurance verification. An add-on app: Open in Flex on patients and in the side rail (PLAN › Flex is an add-on app) |

## The files

| File | What's in it |
|---|---|
| [PLAN.md](PLAN.md) | The goal, the modules, decisions, the rules, and **When is it 1.0?** |
| [CONTRACT.md](CONTRACT.md) | The technical contract every part follows (ports, login, manifest, tiles, settings folders, Docker) |
| [DESIGN.md](DESIGN.md) | The shared look. Pictures in [brand/reference/](brand/reference/); the suite logo in [brand/suite/](brand/suite/) |
| [SITE-OUTLINE.md](SITE-OUTLINE.md) | Every page of the site and what's on it |
| [STATUS.md](STATUS.md) | Where each part stands. Each agent updates only its own row |
| [CLAUDE.md](CLAUDE.md) | Short instructions that load automatically for agents |
| [TDC-CHECKLIST.md](TDC-CHECKLIST.md) | Ryan's own to-do list |
| [prompts/](prompts/) | The kickoff message for each agent, and `0-sync.md`: the catch-up message for any agent (Ryan just sends `sync`) |

## How agents work

- Short branch → pull request → **merge it yourself** when CI is green (Ryan, 2026-11-16). A new version on `main` publishes a release; the office TrueNAS installs it at 3 am, or from Dashboard → Settings → Updates.
- **Contract and design changes** need Ryan's OK first: open an issue titled `Contract change: ...` or `Design: ...`.
- No patient data anywhere. Changes that write to Open Dental are tested on PatNum 8133 first.

## License

Copyright © 2026 Ryan A. Millet. **All rights reserved.** The code is public so it can be read, but it may not be copied, changed, sold or used without written permission. See [LICENSE](LICENSE).
