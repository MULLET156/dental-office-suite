<p><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal-dark.svg"><img src="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal.svg" alt="Dental Office Suite" height="56"></picture></p>

# TDC Office Installer

The one-file install for **Dental Office Suite** (called TDC Office at Toledo Dental Care): the Dental Dashboard, its modules and the Open Dental gateway, all in Docker on one machine in the office. Staff use it from any web browser; nothing is installed on office PCs or tablets.

- **`tdc-office.yaml`**: one Docker Compose file. Run it with `docker compose` on any Docker host, or paste it into TrueNAS SCALE (**Apps → Discover Apps → ⋮ → Install via YAML**). At the top you set four things: the data folder, the Dashboard's port, the time zone and a setup code you choose. Everything else is set in the Dashboard's setup wizard.
- **[INSTALL.md](INSTALL.md)**: how to install it, with Docker on any machine, and on TrueNAS step by step.
- **[BACKUP.md](BACKUP.md)**: backing up and restoring.
- **[UPDATE.md](UPDATE.md)**: how updates work, rolling back.
- **[TROUBLESHOOTING.md](TROUBLESHOOTING.md)**: common problems and fixes.

## What's in the file today

| Part | What it does | Image | Address (this machine only, except the Dashboard) |
|---|---|---|---|
| Dental Dashboard | Login, staff and roles, Settings, home tiles; the only part staff browsers talk to | `ghcr.io/mullet156/dental-office-suite/dashboard` | `https://<machine>:3443` (office network) |
| Open Dental gateway | The only way into Open Dental; one key per module | `ghcr.io/mullet156/opendental-claude` | `127.0.0.1:8787` |
| Dental Daysheet | Today, appointment book, week, morning huddle | `ghcr.io/mullet156/dental-office-suite/daysheet` | `127.0.0.1:3101` |
| Treatment Finder | Patients with unscheduled treatment, call lists and notes | `ghcr.io/mullet156/dental-office-suite/finder` | `127.0.0.1:3102` |
| Treatment Planner (was Voice Charting) | Dictate, Claude drafts, Confirm saves the plan or note | `ghcr.io/mullet156/dental-office-suite/planner` | `127.0.0.1:3103` |
| Smart Notes | Today's clinical notes, drafted from today's work; dictate or type, then save to Open Dental | `ghcr.io/mullet156/dental-office-suite/notes` | `127.0.0.1:3109` |
| Speech service | The office mic's speech to text for Treatment Planner and Smart Notes (off until turned on in their Settings) | `ghcr.io/mullet156/dental-office-suite/speech` | `127.0.0.1:3110` |
| HR Portal | Employee records, licenses and certifications, reminders; encrypted on disk (starts off; see INSTALL.md "HR") | `ghcr.io/mullet156/dental-office-suite/hr` | `127.0.0.1:3111` |
| HR Portal sign-up page | New hires fill in their contact details from home; runs alone, local only until the office puts it online | `ghcr.io/mullet156/dental-office-suite/hr` (`node signup/server.js`) | `127.0.0.1:3112` |
| Sign-up page tunnel (off) | Cloudflare Tunnel for the sign-up page only (`forms.` → `localhost:3112`), inside its network | `cloudflare/cloudflared` | sign-up page only |
| Office Tasks | The office checklist: daily to yearly tasks, downtime chores, completion log (starts off) | `ghcr.io/mullet156/dental-office-suite/tasks` | `127.0.0.1:3107` |
| Lab Tracker | Lab cases: sent, due back, late, received, seated | `ghcr.io/mullet156/dental-office-suite/lab` | `127.0.0.1:3105` |
| Practice Numbers | Production, collections, A/R (owner and admin) | `ghcr.io/mullet156/dental-office-suite/numbers` | `127.0.0.1:3104` |
| Insurance | Read cards, booklets and EOBs, compare with Open Dental, save after Confirm | `ghcr.io/mullet156/dental-office-suite/insurance` | `127.0.0.1:3108` |
| Demo Open Dental | An invented practice, used only if you choose it | `ghcr.io/mullet156/opendental-demo` | `127.0.0.1:30223` |

The Lab Tracker starts switched off: turn it on in Dashboard → Settings → Modules and updates. Office Tasks is in the file too and starts off, while staff still use its Hostinger app. Supply Room stays a standalone app for now and joins later.

Treatment Planner, Insurance and the Daysheet's Plan BWX/FMX may save to any patient after Confirm (`WRITE_PATNUMS: "all"` in the file); Smart Notes does too by default. A practice that wants to test first can put a test patient's number there (`WRITE_PATNUMS: "8133"` under that part).

Treatment Planner, Smart Notes and Insurance use Claude: add the Anthropic key in **Settings → Connections**. The office mic (speech service) stays off until it's switched on in Treatment Planner's or Smart Notes' own Settings; it then downloads its speech model once.

## Status

**In use at Toledo Dental Care** since 2026-12-01, installed with this file on its TrueNAS (all parts on the one-repo images since 2026-12-12). If a part doesn't start, its log (Apps → dental-office-suite → Logs) and TROUBLESHOOTING.md are the place to start.

This folder is `installer/` in [MULLET156/dental-office-suite](https://github.com/MULLET156/dental-office-suite), one repo for the whole suite. Every change to this folder, and every night, GitHub runs a complete first install on the demo Open Dental: each part answering, the setup wizard, every module opening through the Dashboard with its own keys, an AI key reaching only the modules that use AI, and a settings backup restored onto a fresh install.

## How to test (on a computer with Docker)

The test runs the whole file against the **demo Open Dental** only (invented patients), with every module set to refuse anything but demo data (`TDC_DEMO_ONLY=on`). It goes through the setup wizard like a person would, then opens every module through the Dashboard.

1. Install Docker (on Windows: Docker Desktop, then use its WSL terminal for these commands) and Node.js 22.
2. Get the repo and go to this folder:
   ```
   git clone https://github.com/MULLET156/dental-office-suite
   cd dental-office-suite/installer
   ```
3. Check the file: `npm test`. Every line should say `ok`.
4. Start it on the demo Open Dental:
   ```
   mkdir -p /tmp/tdc-data
   CI_DATA=/tmp/tdc-data docker compose -f tdc-office.yaml -f test/compose.ci.yaml up -d
   node test/smoke.js
   node test/wizard.js
   ```
   To try the backup too: `node test/backup.js make /tmp/ci.tdcbak`, then stop everything, empty `/tmp/tdc-data`, start it again and run `node test/backup.js restore /tmp/ci.tdcbak`.
   Every line should say `ok`: each part answering, then the wizard steps, the gateway on the demo, and each module opening. Then open `https://localhost:3443` (accept the certificate warning) and log in as `ci-owner` / `ci-Owner-passw0rd-1` (test-only) to look around the demo.
5. Stop it: the same `docker compose ...` line with `down -v` in place of `up -d`.

GitHub runs the same test on every pull request and every night (Actions tab, "Whole install on the demo Open Dental").

## License

Copyright © 2026 Ryan A. Millet. **All rights reserved.** The code is public so it can be read, but it may not be copied, changed, sold or used without written permission. See [LICENSE](LICENSE).
