# Dental Office Suite — for every agent

One repo for the whole suite (Ryan, 2026-12-12). Each part is a folder; each agent owns one folder.

| Folder | Agent | Module id / port |
|---|---|---|
| `plan/` | Plan (and Ryan) | the shared plan: README, PLAN, CONTRACT, DESIGN, SITE-OUTLINE, STATUS, `prompts/` |
| `dashboard/` | Dashboard | front door, :3443 |
| `modules/daysheet/` | Daysheet | `daysheet`, 3101 |
| `modules/finder/` | Treatment Finder | `finder`, 3102 |
| `modules/planner/` | Treatment Planner (was Voice Charting) | `planner`, 3103 |
| `modules/notes/` | Smart Notes | `notes`, 3109 |
| `modules/numbers/` | Practice Numbers | `numbers`, 3104 |
| `modules/insurance/` | Insurance | `insurance`, 3108 |
| `modules/lab/` | Lab Tracker (module) | `lab`, 3105 |
| `modules/tasks/` | Office Tasks (in use since 2026-12-24; equipment and sterilization log coming) | `tasks`, 3107 |
| `modules/hr/` | HR Portal (employee records, licenses and expirations, policies, signing; Ryan 2026-12-23) | `hr`, 3111 |
| `services/speech/` | Treatment Planner (speech service; Smart Notes may ask) | `speech`, 127.0.0.1:3110 |
| `installer/` | Installer | `tdc-office.yaml` and the practice docs |

Not here: `opendental-claude` (gateway and Claude connector, Connector agent), `truenas-claude`, the old Lab Tracker web app (MULLET156/lab-tracker; retired by Ryan 2026-12-12, the module replaces it), the Supply Room web app (standalone on Hostinger through 2026) (the Office Tasks Hostinger app was deleted 2026-12-24; its repo is archived).

## Rules for every folder
- **Read `plan/` first**, then your folder's own `CLAUDE.md` and your kickoff in `plan/prompts/`. Where a folder's CLAUDE.md says "this repo", read "this folder". `sync` = `plan/prompts/0-sync.md`.
- **Change only your own folder.** Another folder needs something: open an issue titled `<folder>: ...` (for example `dashboard: ...`), or `Contract change: ...` / `Design: ...` for the plan. The plan agent and Ryan change `plan/`; each agent may change only its own row in `plan/STATUS.md`.
- **Short branch → PR → merge it yourself when its checks are green** (Ryan, 2026-11-16). Name branches `<folder>/<what>` (e.g. `daysheet/huddle-tiles`). Pull `main` and look at open PRs for your folder first. Never push to `main`. Contract changes need Ryan's OK first; writes to Open Dental are tested on PatNum 8133 first.
- **CI runs per folder** (`.github/workflows/<part>-tests.yml`): a PR runs only the checks of the folders it touches. Keep each PR to one folder when you can.
- **Releases per folder** (`.github/workflows/<part>-release.yml`): a new `version` in your folder's `package.json` on `main` makes release `<part>-v<version>` and the image `ghcr.io/mullet156/dental-office-suite/<part>` (also still `ghcr.io/mullet156/tdc-…` while offices move over). The office runner installs it at night. Check your release run after merging; revert at once if it broke.
- Each folder keeps its own `package.json`, tests, Dockerfile and runner, and builds on its own: never `require('../..')` across folders. (Shared code will move to one place in small steps later.)
- No patient data, keys or passwords anywhere. Node.js 20+ built-ins only. Plain language, Windows first, "How to test" in every PR.

Old repos (TDC-Office-Plan, TDC-Dental-Dashboard, …) are archived and read-only: their issues stay readable at the old links.
