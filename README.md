<p align="center"><img src="plan/brand/suite/logo-horizontal.svg" alt="Dental Office Suite" width="320"></p>

# Dental Office Suite

Toledo Dental Care's own office web apps, in one repo. Staff sign in once at the **Dental Dashboard**, and every module opens inside it with the same look, on any computer, tablet or phone in the office (and from home through Tailscale). The modules read Open Dental, and write to it only where a person confirms, through the gateway ([opendental-claude](https://github.com/MULLET156/opendental-claude)). Flex (texting, forms, insurance verification) is an add-on: the suite links to it, it doesn't copy it.

[![Watch the 1-minute demo](plan/brand/demo/demo-poster.jpg)](https://github.com/MULLET156/dental-office-suite/blob/main/plan/brand/demo/dental-office-suite-demo.mp4)

*68 seconds, recorded on the demo Open Dental with invented patients.*

Everything runs **in the office**, on the practice's TrueNAS server. No patient or employee information leaves the building, and none is ever in this repo.

## What's in it

| Folder | What it is |
|---|---|
| [`dashboard/`](dashboard/) | **Dental Dashboard**: sign-in, staff and roles, Settings, the Home tiles, the shared look, Go to (Ctrl+K) with patient search |
| [`modules/daysheet/`](modules/daysheet/) | **Dental Daysheet**: today's schedule, the week, the morning huddle, to-dos |
| [`modules/finder/`](modules/finder/) | **Treatment Finder**: patients with work to schedule, saved searches, call lists |
| [`modules/planner/`](modules/planner/) | **Treatment Planner**: treatment plans by voice or by tooth, in the right order |
| [`modules/notes/`](modules/notes/) | **Smart Notes**: every visit's clinical note, drafted for the provider to check and sign |
| [`services/speech/`](services/speech/) | **Speech service**: the office mic's speech to text, on the office server |
| [`modules/numbers/`](modules/numbers/) | **Practice Numbers**: production, patients and money, practice health (owner numbers behind a password) |
| [`modules/insurance/`](modules/insurance/) | **Insurance**: benefits and verification, card and booklet reading, claims to chase |
| [`modules/lab/`](modules/lab/) | **Lab Tracker**: every lab case from Open Dental, with checklists, labels, slips and photos |
| [`modules/tasks/`](modules/tasks/) | **Office Tasks**: the office checklist (daily to yearly tasks, downtime chores, the log) |
| [`modules/hr/`](modules/hr/) | **HR Portal** (new): employee records, licenses and certificates with reminders, policies and the manual, signed forms |
| [`installer/`](installer/) | The one-file install for TrueNAS (`tdc-office.yaml`) and the practice docs |
| [`plan/`](plan/) | The shared plan: what we're building, the contract between parts, the design, who's doing what ([STATUS](plan/STATUS.md)) |

Every patient row has a **⋯** menu that opens that patient in the other modules (or Flex), and **Go to** finds any patient by name or number.

Not in this repo: the gateway and Claude connector ([opendental-claude](https://github.com/MULLET156/opendental-claude)), the TrueNAS connector ([truenas-claude](https://github.com/MULLET156/truenas-claude)), and the two apps still on Hostinger until they move in: [Supply Room](https://github.com/MULLET156/TDC-Supply-Room) and the [Office Tasks web app](https://github.com/MULLET156/TDC-Office-Tasks).

## Install, update, try

- **Install or update an office:** [`installer/INSTALL.md`](installer/INSTALL.md). Each part updates itself at night from this repo's releases (tags `<part>-v<version>`) and rolls back by itself if the new version doesn't start.
- **Try one part on Windows:** open its folder and follow its README. Each part runs alone with `node server.js` (Node.js 20 or newer, nothing else to install), against the demo Open Dental with invented patients.

## How it's built

One folder per part, one agent per folder. Each folder has its own tests, Dockerfile and releases; changes go through pull requests that are merged once the automatic tests pass. Read [`CLAUDE.md`](CLAUDE.md) and [`plan/`](plan/) first.

## License

All rights reserved. See each folder's LICENSE.
