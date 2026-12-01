# TDC Office Installer — notes for agents

Read the shared plan first: **MULLET156/TDC-Office-Plan** (README, PLAN, CONTRACT, DESIGN, SITE-OUTLINE, STATUS). Your kickoff is `prompts/7-installer.md` there. Follow CONTRACT.md exactly (§8 and §10 above all); propose changes as an issue there titled `Contract change: ...`.

This repo owns **the install**: `tdc-office.yaml`, its CI test, and the practice docs (INSTALL, UPDATE, BACKUP, TROUBLESHOOTING). It changes no other repo: ask the Dashboard, Connector or module agent with an issue in their repo.

## Rules
- **Merge as you go** (Ryan, 2026-11-16): short branch, pull request, merge it yourself once CI is green and your own checks pass.
- Node.js 20+ built-ins only. Tests and screenshots use **the shared demo Open Dental only** (PLAN.md "The demo Open Dental"; image `opendental-demo`, opendental-claude#42). Until that image exists, CI uses the old demo gateway with `TDC_STAGE=design`. No patient data, keys or passwords anywhere.
- Docs for practices are plain language, TrueNAS first, step by step.
- Update only the Installer row in TDC-Office-Plan/STATUS.md, by PR there.

## Map
- `tdc-office.yaml` — the install. Four settings at the top (data folder, port, time zone, setup code: blank by default, never a fixed code). `tdc-setup` makes the data folders; every other part runs as 568 on the host network with only the folders §10 gives it (Docker volume `subpath`).
- `test/yaml.test.js` — checks the file against §10 (`npm test`, uses `docker compose config`).
- `test/compose.ci.yaml` + `test/smoke.js` — the whole install on fake data; run by `.github/workflows/ci.yml` on PRs and nightly.
- **Switch-over (CONTRACT §1, 2026-11-30):** `TDC_STAGE` is retired for `TDC_DEMO_ONLY`, but every part still needs `TDC_STAGE=live` in the file until all of them accept it unset. When `opendental-demo` is published: add it (127.0.0.1:30223, `${TDC_DATA}/opendental-demo`), switch CI to the real gateway + demo with `TDC_DEMO_ONLY=on`, and drop `TDC_STAGE` once every module accepts that.
- `docs/windows-later.md` — notes for the later Windows install (don't build it yet).
