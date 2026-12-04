<p><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/MULLET156/TDC-Office-Plan/main/brand/suite/logo-horizontal-dark.svg"><img src="https://raw.githubusercontent.com/MULLET156/TDC-Office-Plan/main/brand/suite/logo-horizontal.svg" alt="Dental Office Suite" height="56"></picture></p>

# Dental Office Suite — shared plan

Self-hosted office tools for dental practices on Open Dental. Started at Toledo Dental Care (TDC) in Toledo, Oregon, where it runs as **TDC Office**: one TrueNAS app, `dental-office-suite`, installed with the one file from [TDC-Office-Installer](https://github.com/MULLET156/TDC-Office-Installer) (in use since 2026-12-01).

This repo is the **plan**, not code. Every agent working on any part reads it first.

## The parts

| Part | Repo | Port | What it does |
|---|---|---|---|
| Dashboard | [TDC-Dental-Dashboard](https://github.com/MULLET156/TDC-Dental-Dashboard) | 3443 | Login, staff and roles, Settings (Office, Connections, Modules, Updates, Backup), home tiles, the shared look |
| Gateway + demo Open Dental | [opendental-claude](https://github.com/MULLET156/opendental-claude) | 8787 / 30223 | The only way into Open Dental, one key per module; also the Claude connector for Open Dental |
| Dental Daysheet | [TDC-Dental-Daysheet](https://github.com/MULLET156/TDC-Dental-Daysheet) | 3101 | Today, appointment book, week, Morning huddle |
| Treatment Finder | [TDC-Treatment-Finder](https://github.com/MULLET156/TDC-Treatment-Finder) | 3102 | Find patients (unscheduled treatment and more), call lists, call notes |
| Voice Charting | [TDC-Voice-Charting](https://github.com/MULLET156/TDC-Voice-Charting) | 3103 | Dictate → Claude draft → Confirm → note or plan in Open Dental |
| Practice Numbers | [TDC-Practice-Numbers](https://github.com/MULLET156/TDC-Practice-Numbers) | 3104 | Production, collections, A/R, per doctor day (owner and admin) |
| Insurance | [TDC-Insurance](https://github.com/MULLET156/TDC-Insurance) | 3108 | Read cards, booklets and EOBs; compare with Open Dental; save after Confirm; patient sheet |
| Lab Tracker, Supply Room, Maintenance Tracker | TDC-Lab-Tracker, TDC-Supply-Room, TDC-Maintenance-Tracker | — | Standalone apps on Hostinger with Dashboard tiles; become modules at the switch-over (phase 6) |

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
