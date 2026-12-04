# TDC Office Installer — notes for agents

Read the shared plan first: **MULLET156/TDC-Office-Plan** (README, PLAN, CONTRACT, DESIGN, SITE-OUTLINE, STATUS). Your kickoff is `prompts/7-installer.md` there. Follow CONTRACT.md exactly (§8 and §10 above all); propose changes as an issue there titled `Contract change: ...`.

This repo owns **the install**: `tdc-office.yaml`, its CI test, and the practice docs (INSTALL, UPDATE, BACKUP, TROUBLESHOOTING). It changes no other repo: ask the Dashboard, Connector or module agent with an issue in their repo.

## Rules
- **Merge as you go** (Ryan, 2026-11-16): short branch, pull request, merge it yourself once CI is green and your own checks pass.
- On each `sync`, re-read README, CLAUDE.md and the practice docs as if new and fix what no longer matches (prompts/0-sync.md step 5).
- Node.js 20+ built-ins only. Tests and screenshots use **the shared demo Open Dental only** (PLAN.md "The demo Open Dental"; image `opendental-demo`). No patient data, keys or passwords anywhere.
- Docs for practices are plain language, TrueNAS first, step by step.
- Update only the Installer row in TDC-Office-Plan/STATUS.md, by PR there.

## Map
- `tdc-office.yaml` — the install. Includes `tdc-opendental-demo` (127.0.0.1:30223, `${TDC_DATA}/opendental-demo`, used only when the wizard chooses the demo). Four settings at the top (data folder, port, time zone, setup code: blank by default, never a fixed code). `tdc-setup` makes the data folders; every other part runs as 568 on the host network with only the folders §10 gives it (Docker volume `subpath`).
- `test/yaml.test.js` — checks the file against §10 (`npm test`, uses `docker compose config`).
- `test/compose.ci.yaml` + `test/smoke.js` + `test/wizard.js` + `test/backup.js` (helpers in `test/http.js`) — the whole install on the demo Open Dental (real gateway, modules `TDC_DEMO_ONLY=on`): the setup wizard (demo choice, modules on), every module opened through the Dashboard, then a fake AI key saved in Connections (checked to reach only the AI modules), a settings backup restored onto a fresh install and everything checked again; run by `.github/workflows/ci.yml` on PRs and nightly.
- **Demo or real (CONTRACT §1, 2026-11-30):** detected by the gateway, never set in `tdc-office.yaml` (no `TDC_STAGE`, no `TDC_DEMO_ONLY`; a test checks this). CI runs modules with `TDC_DEMO_ONLY=on`.
- `docs/windows-later.md` — notes for the later Windows install (don't build it yet).
