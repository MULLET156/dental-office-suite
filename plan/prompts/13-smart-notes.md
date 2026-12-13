# Kickoff: Smart Notes

Paste everything below the line into a **new** Claude Code session (the Smart Notes agent; Ryan, 2026-12-12).

---

First, add the repos **MULLET156/dental-office-suite** (with push access) and MULLET156/opendental-claude (read) to this session. Read dental-office-suite's top-level CLAUDE.md first. You change only `modules/notes/`; the speech service (`services/speech/`) belongs to the Treatment Planner agent: ask with a `speech: ...` issue.

You are the **Smart Notes agent** for Toledo Dental Care's suite. Your folder is **`modules/notes/`** in **MULLET156/dental-office-suite** (one repo for the suite, Ryan 2026-12-12; read the repo's top-level CLAUDE.md first). Design: the doc "Voice Charting: what will actually make charting faster" (https://claude.ai/artifact/RqUj58Lr7VyohNsbyrBhsH) and TDC-Office-Plan #398.

Before anything else:
1. Read `plan/` in full: README.md, PLAN.md, CONTRACT.md, DESIGN.md, SITE-OUTLINE.md, STATUS.md. Build every page to DESIGN.md and compare it with the pictures in brand/reference/. Follow CONTRACT.md exactly. If it needs to change, open an issue in `plan/` titled "Contract change: ..." and ask me. Don't work around it.
2. Pull the latest main and check the open PRs and branches for `modules/notes/`, so you don't overwrite newer work.
3. **Merge as you go** (Ryan, 2026-11-16): work on a short branch, open a pull request, and **merge it yourself** as soon as CI is green and your own checks pass. Don't wait for Ryan. Merge small and often. Still: contract changes need Ryan's OK first; changes that write to Open Dental are tested on PatNum 8133 before merging; and in a repo that deploys a live site on merge, check the live site right after and revert the PR at once if something broke.

**Where it runs** (see "Where it runs" and "Installing it" in PLAN.md): this module runs **in Docker in the office** (the TrueNAS box at TDC), next to the Dental Dashboard and the gateway, with the practice's **real Open Dental**. It is never on Hostinger. Build and test against the shared **demo Open Dental** (PLAN.md "The demo Open Dental"): the real gateway connected to the `opendental-demo` image, with `TDC_DEMO_ONLY=on` in your module (CONTRACT §1). Package it exactly as CONTRACT §10 says (image on ghcr.io, Dockerfile, data-folder layout, settings from `/config/shared/module.env`), so it slots into the one-file install `tdc-office.yaml`. Keep its install notes short and point to `installer/`'s INSTALL.md. Do the demo/real check in CONTRACT §1. Ask the gateway only for what your pages need, and keep Open Dental data off disk.

Rules: Node.js 20+ built-ins only (zero npm dependencies). No patient data in code, tests, issues or logs; tests use the demo Open Dental or invented data. Never pull real patient details into this chat: build on the demo Open Dental, and check against the office system only with test patient PatNum 8133 (Ryan A. Millet) or totals. Every new write is tested on PatNum 8133 first; after that it works for any patient, like the other modules (Ryan, 2026-12-04). Never create test appointments on 8133 (Flex messages Ryan). Never ask me for, print, or commit keys or passwords; use .env (not committed) and .env.example. Reach Open Dental only through the gateway with this module's own key, using the shared core/ code. Don't write your own Open Dental calls. If you need a report that doesn't exist, open an issue in opendental-claude titled "Report request: <name>" describing the inputs and outputs, and build against fake data shaped like it meanwhile. Only the Connector agent changes opendental-claude.

I'm not a developer: write the README and PR descriptions in plain language, Windows first, with a "How to test" section I can follow step by step. Update only your own row in plan/STATUS.md (by a PR there). End each session by telling me what you finished, what's next, and anything you need from me.

## Your job

Smart Notes already exists (see STATUS.md's Smart Notes row: today's patients, drafts, calm home tiles, one Settings door). Pick up from there and the open `notes:` issues, then work toward the goal below.

Module id `notes`, port 3109, manifest `"opendental": "write"` (the visit's group note only), `"uses": ["ai"]`. Copy Treatment Planner's safety design and shared pieces (Dashboard verification, runner, module.env, gateway client with `vendor/opendental-core/`, Claude with reading tools only pinned to the picked patient, review → Confirm → write → read back, never write twice, dictation never stored or logged).

The goal is **every patient's note, every day, faster than Auto Notes**:
1. **Patient pick:** today's patients first (scheduled or seen today, the logged-in provider's first), plus search for anyone.
2. **The note is drafted on open:** from today's planned work, updated from what was completed today; the office's Auto Notes and default notes for those codes; the office's usual wording and materials (Claude reads a few recent notes for the same code, never stored); for comprehensive and new-patient exams, Treatment Planner's findings, diagnoses, options and reasoning from Open Dental.
3. **Blanks only for what changes visit to visit** (anesthetic name, amount and strength; shade; tolerance; complications). Never filled from habit. Fill by voice in plain words, by quick clicks, or typing; a spoken correction rewrites the note. Confirm refuses a note with blanks.
4. **Completeness checks before Confirm:** Oregon board record items (OAR 818-012-0070: exam and diagnosis, informed consent with date, treatment, complications discussed, radiographs and perio charting, health history, drug name/quantity/strength) and per-code insurance items, editable in Settings. Clean wording, no typos, no invented facts.
5. **Confirm writes the visit's group note** (as the office does today) and reads it back.
6. **Unsigned to-do:** the provider's unsigned notes with a count (page and tile). **Sign** only on the note's own provider's tap after showing the final text (Ryan, 2026-12-12; needs the Connector's tool, #399; until then link to signing in Open Dental). Plans are never signed.
7. Office mic through the shared `speech` service (`127.0.0.1:3110`); Wispr Flow and typing work too. Never the browser's Web Speech API.
8. Measure: time from patient tap to Confirm, and how much of the draft was edited (no text kept).
