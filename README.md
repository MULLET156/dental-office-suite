<p align="center"><img src="plan/brand/suite/logo-horizontal.svg" alt="Dental Office Suite" width="320"></p>

# Dental Office Suite

Toledo Dental Care's office web apps, in one repo: the **Dental Dashboard** (front door, sign-in, Settings, home tiles) and the modules that open inside it, all talking to Open Dental through the gateway ([opendental-claude](https://github.com/MULLET156/opendental-claude)). Flex (patient texting, forms, insurance verification) is an add-on app: the suite links to it, it doesn't copy it.

| Folder | What it is |
|---|---|
| [`plan/`](plan/) | The shared plan: what we're building, the contract between parts, the design, status |
| [`dashboard/`](dashboard/) | Dental Dashboard: sign-in, staff and roles, Settings, home tiles, the shared look |
| [`modules/daysheet/`](modules/daysheet/) | Dental Daysheet: today's schedule, huddle, to-dos |
| [`modules/finder/`](modules/finder/) | Treatment Finder: patients with work to schedule, call lists |
| [`modules/planner/`](modules/planner/) | Treatment Planner (was Voice Charting): large treatment plans by voice |
| [`modules/notes/`](modules/notes/) | Smart Notes: every visit's clinical note, drafted for the provider to check and sign |
| [`services/speech/`](services/speech/) | Speech service: the office mic's speech to text, on the office server |
| [`modules/numbers/`](modules/numbers/) | Practice Numbers: production, collections, practice health |
| [`modules/insurance/`](modules/insurance/) | Insurance: benefits, verification, card and booklet reading |
| [`modules/lab/`](modules/lab/) | Lab Tracker: every lab case from Open Dental, with checklists, labels, slips and photos |
| [`modules/tasks/`](modules/tasks/) | Office Tasks: the office checklist (daily to yearly tasks, Downtime chores, the log) |
| [`installer/`](installer/) | The one-file install for TrueNAS (`tdc-office.yaml`) and the practice docs |

**Install or update an office:** [`installer/INSTALL.md`](installer/INSTALL.md). Each part updates itself at night from this repo's releases (tags `<part>-v<version>`).

**Try one part on Windows:** open its folder and follow its README (each part runs alone with `node server.js`, Node.js 20 or newer, no other installs).

## License

All rights reserved. See each folder's LICENSE.
