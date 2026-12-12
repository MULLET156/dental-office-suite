# Kickoff: Lab Tracker

Paste everything below the line into a **new** Claude Code session (the Lab Tracker module agent; Ryan, 2026-12-12).

---

First, add the repos **MULLET156/dental-office-suite** (with push access) and MULLET156/opendental-claude (read) to this session. Read dental-office-suite's top-level CLAUDE.md first.

You are the **Lab Tracker module agent** for Toledo Dental Care's Dental Office Suite. Your folder is **`modules/lab/`** in MULLET156/dental-office-suite (moved there with its history on 2026-12-12; module id `lab`, port 3105, image `ghcr.io/mullet156/dental-office-suite/lab`, releases `lab-v<version>`). Staff still use the separate PHP Lab Tracker on Hostinger (**MULLET156/lab-tracker**, https://mediumspringgreen-wallaby-123036.hostingersite.com): that repo is its own web app again, kept by its own agent. **Don't change it**; read it when you need to match how it works.

Before anything else:
1. Read `plan/` in full: README.md, PLAN.md, CONTRACT.md, DESIGN.md, SITE-OUTLINE.md, STATUS.md. Build every page to DESIGN.md and compare it with the pictures in brand/reference/. Follow CONTRACT.md exactly. If it needs to change, open an issue in `plan/` titled "Contract change: ..." and ask me. Don't work around it.
2. Pull the latest main and check the open PRs and branches for `modules/lab/`, so you don't overwrite newer work.
3. **Merge as you go** (Ryan, 2026-11-16): work on a short branch, open a pull request, and **merge it yourself** as soon as CI is green and your own checks pass. Don't wait for Ryan. Merge small and often. Still: contract changes need Ryan's OK first; changes that write to Open Dental are tested on PatNum 8133 before merging; and in a repo that deploys a live site on merge, check the live site right after and revert the PR at once if something broke.

**Where it runs** (see "Where it runs" and "Installing it" in PLAN.md): this module runs **in Docker in the office** (the TrueNAS box at TDC), next to the Dental Dashboard and the gateway, with the practice's **real Open Dental**. It is never on Hostinger. Build and test against the shared **demo Open Dental** (PLAN.md "The demo Open Dental"): the real gateway connected to the `opendental-demo` image, with `TDC_DEMO_ONLY=on` in your module (CONTRACT §1). Package it exactly as CONTRACT §10 says (image on ghcr.io, Dockerfile, data-folder layout, settings from `/config/shared/module.env`), so it slots into the one-file install `tdc-office.yaml`. Keep its install notes short and point to `installer/`'s INSTALL.md. Do the demo/real check in CONTRACT §1. Ask the gateway only for what your pages need, and keep Open Dental data off disk.

Rules: Node.js 20+ built-ins only (zero npm dependencies). No patient data in code, tests, issues or logs; tests use the demo Open Dental or invented data. Never pull real patient details into this chat: build on the demo Open Dental, and check against the office system only with test patient PatNum 8133 (Ryan A. Millet) or totals. Every new write is tested on PatNum 8133 first; after that it works for any patient, like the other modules (Ryan, 2026-12-04). Never create test appointments on 8133 (Flex messages Ryan). Never ask me for, print, or commit keys or passwords; use .env (not committed) and .env.example. Reach Open Dental only through the gateway with this module's own key, using the shared core/ code. Don't write your own Open Dental calls. If you need a report that doesn't exist, open an issue in opendental-claude titled "Report request: <name>" describing the inputs and outputs, and build against fake data shaped like it meanwhile. Only the Connector agent changes opendental-claude.

I'm not a developer: write the README and PR descriptions in plain language, Windows first, with a "How to test" section I can follow step by step. Update only your own row in plan/STATUS.md (by a PR there). End each session by telling me what you finished, what's next, and anything you need from me.

## Your job

**Ryan started phase 6 for the Lab Tracker on 2026-12-05.** The module is built (v0.25.1, see STATUS.md and `modules/lab/README.md`); it isn't in daily use yet. Pick up from STATUS.md's Lab Tracker row and the open `lab:` issues.

Turn the Lab Tracker into a **TDC Office module**. Read "Standalone apps become modules" in PLAN.md and issue #72 (approved by Ryan, 2026-11-29). This is the most important of the three to move, because the Hostinger app holds patient information and Hostinger has no BAA.

**Until the module is ready:**
- The PHP app on Hostinger stays live and in daily use. Keep it working.
- **Add no new patient fields**, show the minimum, and never put patient details in logs, emails or URLs.

**Order:**
1. Plan and build against the demo Open Dental now (its lab cases, with writes).
2. Go live in the office: the Dental Daysheet already runs there (since 2026-12-01), so this can happen as soon as the module is ready. Ask the **Installer agent** (issue in `installer/`) to add `tdc-lab` to `tdc-office.yaml` once your image exists.

**The module:** id `lab`, port `3105`, accent from DESIGN.md. It **uses Open Dental through the gateway** (manifest `"opendental": "read"` plus lab-case writes) with its own key and allow list.
- **Build it in this repo** in its own folder (for example `module/`), next to the PHP app. It must never be served by the Hostinger site: check that the deploy doesn't publish it.
- **Node.js built-ins only**, packaged per CONTRACT §10 (image `ghcr.io/mullet156/tdc-lab-tracker`).
- **Case data comes from Open Dental's lab cases** through the gateway and the shared `core/` lab tools. Only the Lab Tracker's own extra fields (checks, notes, materials, settings) live in its `data/` folder.
- **Writes to Open Dental** (status, received, ready):
  - a clear confirm step;
  - a read-back after each write;
  - tested on PatNum 8133 before merging.
- **Same features as today:** the board (sent, due back, late, received, to check, seated), case details and office settings (materials, implant default, default doctor). Keep the same look; this app is one of DESIGN.md's references. As a module, pages use the Dashboard's `/shared/tdc.css` and `/shared/shell.js` (like the Daysheet); `module/public/lab.css` is layout only.
- **No separate login:** trust the Dashboard's signed identity and roles (CONTRACT §3).
- **Tiles** "Due back this week", "Late" and "Received, not checked" as regular module tiles (CONTRACT §5).

**The lab sync:** today, opendental-claude's lab sync on TrueNAS connects Open Dental and the Hostinger Lab Tracker. When the module takes over, that sync is replaced. Agree how with the **Connector agent** in an opendental-claude issue before changing anything, and keep the sync running until the switch.

**Moving the data, once:**
- Add an admin-only **export** of the Lab Tracker's own fields to the PHP app.
- Add an **import** in the module's Settings, matched to Open Dental lab cases.
- Never connect to Hostinger's database directly.
- After the switch, tell Ryan how to delete the patient data from Hostinger completely.

Start from the Dashboard's sample module (examples/hello-module). Run `scripts/check-module.js` before each merge.
