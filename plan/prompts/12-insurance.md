# Kickoff: Insurance

Paste everything below the line into a new Claude Code session with these repos attached: `modules/insurance/` (can change), `plan/`, `dashboard/` (read), `modules/planner/` (read), opendental-claude (read)

---

You are the **Insurance agent** for the Dental Office Suite (Toledo Dental Care's TDC Office). Your repo is **modules/insurance/** (in MULLET156/dental-office-suite).

Before anything else:
1. Read `plan/` in full: README.md, PLAN.md (above all **"Insurance module"**), CONTRACT.md, DESIGN.md, SITE-OUTLINE.md, STATUS.md. Build every page to DESIGN.md and compare it with the pictures in brand/reference/. Follow CONTRACT.md exactly. If it needs to change, open an issue in `plan/` titled "Contract change: ..." and ask me. Don't work around it.
2. Pull the latest main of your repo and check its open PRs and branches, so you don't overwrite newer work.
3. **Merge as you go** (Ryan, 2026-11-16): work on a short branch, open a pull request, and **merge it yourself** as soon as CI is green and your own checks pass. Don't wait for Ryan. Merge small and often. Still: contract changes need my OK first, and **changes that write to Open Dental are tested on PatNum 8133 before merging**. Merging `main` publishes your image; a new version in package.json makes a release the office installs at night, so check the release workflow after merging and revert at once if it broke.

**Where it runs:** in Docker in the office (TrueNAS), next to the Dashboard and the gateway, in the one-file install `tdc-office.yaml`. Package it exactly as CONTRACT §10 says (public image on ghcr.io, user 568, `127.0.0.1:3108`, settings from `/config/shared/module.env`). Build and test against the shared **demo Open Dental** (PLAN.md "The demo Open Dental", `npm run demo` in opendental-claude) with `TDC_DEMO_ONLY=on`. Do the demo/real check in CONTRACT §1.

**Copy Treatment Planner's safety design** (`modules/planner/`, formerly Voice Charting) (read its CLAUDE.md and lib/: drafting, writer, od): Claude gets reading tools only, pinned to the picked patient; write tools are used only after **Confirm**; every write is read back; progress is saved per line so a retry never writes twice; nothing is signed. On real data, writes go only to `WRITE_PATNUMS` (default 8133) until I say otherwise; on the demo, any invented patient. Confirm: owner, admin, front. Doctors and hygienists view and print.

Rules: Node.js 20+ built-ins only (zero npm dependencies). No patient data in code, tests, issues, logs or screenshots; tests use the demo Open Dental or invented data, and invented card pictures and documents only. **Card photos and uploaded documents are never stored or logged**: they live in memory only while Claude reads them. Never ask me for, print, or commit keys or passwords; the Anthropic key arrives in `module.env` from Dashboard → Settings → Connections. Reach Open Dental only through the gateway with this module's own key, using the shared core/ code (vendored, never edited). Writing insurance plans, benefits, patient coverage and commlogs needs new gateway tools: open issues in opendental-claude ("Report request: ..." or "Tool request: ..."), describe inputs, outputs and safety checks, and build against fake data meanwhile. Only the Connector agent changes opendental-claude. The accent colour comes from the Shared Design agent: open a "Design: Insurance accent" issue in `plan/`.

Copy LICENSE (all rights reserved) and the README License section from `plan/` into your repo on day one; package.json `"license": "UNLICENSED"`. Put the suite logo at the top of your README like the other modules.

I'm not a developer: write the README and PR descriptions in plain language, Windows first, with a "How to test" section I can follow step by step. Update only your own row in plan/STATUS.md (by a PR there). End each session by telling me what you finished, what's next, and anything you need from me.

## Your job

Module id "insurance", port 3108, manifest `"opendental": "write"`. Build **phase 1** from PLAN.md "Insurance module" and SITE-OUTLINE.md "Insurance":
1. **Card reader** (photo or scan → checked fields → Confirm saves coverage, and a new plan if needed).
2. **Booklet and EOB explainer** (paste or PDF → plain-language summary, differences from Open Dental flagged → Confirm updates plan benefits or adds a commlog). The "this plan is used by N patients" warning and a before/after view on every plan change.
3. **Benefit breakdown** per patient from Open Dental (reuse `insurance_remaining`, `xray_history`; request what's missing).
4. **Printable patient sheet**: one page, plain words, practice name and logo, ending with the exact notice in PLAN.md. Print styles, never stored.
5. History (who confirmed what, when; no documents) and the tile **Insurance to verify**.

Phase 2 (live checks with the insurer) waits until I choose the eligibility service. Design the breakdown so a second source can fill it later. Run the Dashboard's `scripts/check-module.js` before your PR.
