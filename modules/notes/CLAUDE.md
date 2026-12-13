# Smart Notes — notes for agents

Read the shared plan first: **`plan/`** (in this repo) (README, PLAN, CONTRACT, DESIGN, SITE-OUTLINE, STATUS) and the kickoff `prompts/13-smart-notes.md`. Follow CONTRACT.md exactly; propose changes as an issue there titled `Contract change: ...` and wait for Ryan.

Module id `notes`, port 3109. Writes **clinical notes only** (the visit's group note, or appending to a procedure note): `lib/od.js` `WRITE_TOOLS`. Started from Voice Charting 0.7.1 (now Treatment Planner); its plan code was removed in 0.2.1 (plans are Treatment Planner's).

## Rules
- Node.js 20+ built-ins only. No npm dependencies.
- Pull `main` and check open PRs and branches first. Work on a short branch, open a PR, and **merge it yourself** when CI is green on Windows and Linux and your checks pass (Ryan, 2026-11-16). Still: contract changes need Ryan's OK; **changes that write to Open Dental are tested on PatNum 8133 before merging**; `main` publishes the image `ghcr.io/mullet156/dental-office-suite/notes` (and a release when `package.json` has a new version), so check the Release workflow right after merging and revert at once if it broke.
- No patient data in code, tests, issues, logs or screenshots, not even from the office system (test only with PatNum 8133). Tests use made-up data (`test/helpers.js`).
- Never print or commit secrets. `.env` and `data/` are git-ignored.
- Open Dental only through the gateway with this module's key, using `vendor/opendental-core/` (never edit it; `node scripts/sync-core.js <version>`). No hand-written Open Dental calls. Need a report? Open `Report request: <name>` in opendental-claude and build against fake data meanwhile. Only the Connector agent changes opendental-claude.
- Every page follows DESIGN.md with the Dashboard's `/shared/tdc.css` and `shell.js`. `public/notes.css` is layout only. No inline scripts.
- README and PR descriptions in plain language, Windows first, with "How to test".
- Update only the Smart Notes row in plan//STATUS.md, by PR there.

## Safety design (keep it)
- Claude gets **reading** tools only (`lib/drafting.js` `claudeTools`), always pinned to the picked patient. Write tools live in `lib/od.js` `WRITE_TOOLS` and are used only by `lib/writer.js` after Confirm.
- Confirm: doctor, hygienist, owner. Assistants draft. Real Open Dental: any patient when `WRITE_PATNUMS` is empty or `all` (Ryan, 2026-12-02, #22); a list such as `8133` limits Confirm (use it to test a new write change); the demo Open Dental (`"opendental": "demo"`): any invented patient.
- Demo or real (CONTRACT §1): `openDentalKind()` in `lib/od.js` reads the gateway's `/health` (`opendental`, falling back to `stage`/`fake`). `TDC_DEMO_ONLY=on` (laptops, tests, CI) pauses patient pages unless it's the demo; `not-set` pauses everywhere. Any pause or demo↔real switch clears what was remembered. The Dashboard's `/config/shared/recheck` file (CONTRACT §8) is handled by `lib/recheck.js` → `app.recheck()`, then deleted. `TDC_STAGE` is retired (design = demo only).
- Every write is read back; a failed Confirm never writes twice. Signing only on the note's own provider's tap (Ryan, 2026-12-12, #5), never by Claude.
- The dictation is never stored or logged. Drafts live in `data/drafts.json` until Confirm/Discard (pruned after `DRAFT_HOURS`). History holds PatNum, codes, ProcNums, who dictated/confirmed — no note text, no names.
- Never the browser Web Speech API. The office mic is the suite's shared `speech` service on 127.0.0.1:3110 (CONTRACT §1): `lib/whisper.js` with `external: true` only checks it answers and sends WAV to it. This image has no speech server. Audio and text are never stored or logged. Browser records 16 kHz WAV (`public/notes.js`) → `POST /transcribe`.
- Smart Notes flow: today's patients (`od_get_appointments`) → POST /draft with nothing dictated drafts from today's completed work, else the work planned on today's appointment (`todaysVisit` in `lib/drafting.js`) → **Update the note** (`reviseNote`, one Claude call, no tools; additions never stored) → `lib/checks.js` board/insurance reminders (built-in `RULES` can be switched off, plus the office's own rows: codes, words that count, reminder; Settings → Checks before Confirm, `settings.checks`) → Confirm (group note).
- Earlier days (0.4.0, Ryan 2026-12-12): home `?day=YYYY-MM-DD` (`pickDay`: today back to `MAX_BACK_DAYS` = 30). A draft keeps `visitDate`; drafting, checks and Confirm use `visitDay(draft)` instead of today. Confirm for an earlier day (group note) is a new write: only `PAST_DAY_PATNUMS` (8133) on the real Open Dental until Ryan has tested it there, then any patient (`pastDayProblem`). *Note written* comes from History (`visitDate`, or the day it was written).
- Unsigned notes (`/unsigned`, 0.2.0): the logged-in provider's own, from the `unsigned_notes` report with `provider`; the owner may see everyone (an owner who isn't a provider sees everyone). Who is which provider = Settings → *Who is which provider* (`providerLogins` in settings, `lib/providers.js`; owner/admin only, one provider per login). The gateway returns only the report's declared columns (no ProvNum or description). Sign (0.5.0, #5): `/unsigned/<ProcNum>?pat=` shows the latest note; Sign only if the login is linked to the procedure's `ProvNum`, the note is on completed work and unsigned, and the form's SHA-256 of the shown text still matches; then `od.signNote` → gateway `sign_note` (it checks again). `signatures.json` is the signing record (login, time, PatNum, ProcNum, ProvNum, text hash, Open Dental's answer; no text; never trimmed). Real Open Dental: `SIGN_PATNUMS` (8133) only until the first signature has been checked.
- Calm home (CONTRACT §5): tiles *Notes to finish* and *Unsigned notes* (personal: the person's own provider, link `/unsigned`) (`value` a number, `label` the words); no patient names in tile items when `X-TDC-Office` has `names=0` (the default). Settings is reached from Dashboard → Settings → Apps (manifest `settings`); no Settings button of its own.

## Docker and the Dashboard (CONTRACT §8, §10)
- Runs as `node runner.js /config` (`lib/runner.js`, same design as the Dashboard's and gateway's runners): restarts, nightly self-update from GitHub releases with checksum, `server.js --check`, health check and rollback.
- Keys (`MODULE_SECRET` from the Dashboard, `GATEWAY_KEY` from the gateway when the module is switched on, `ANTHROPIC_API_KEY` from Settings → Connections, optional `GATEWAY_URL`) come from `/config/shared/module.env` (host: `${TDC_DATA}/module-settings/notes`, read-write; never write `module.env`), re-read every 30 s and winning over `.env` (`lib/shared-config.js`). Nothing else may come from that file. Never log or show values.
- The runner reads `/config/shared/update.json` (`autoUpdate`, `pin`, `request`), acts on a request once, clears it and writes `version.json`. `AUTO_UPDATE`/`UPDATE_PIN` in the YAML win. Don't set `AUTO_UPDATE` in the Dockerfile.
- Manifest declares `"opendental": "write"` (§4).
- The office time zone comes from the `X-TDC-Office` header (`officeFromHeaders` in `lib/tdc-verify.js`).

## Map
- `server.js` start-up and settings (`--check`). `runner.js` + `lib/runner.js` Docker entry and updates. `lib/shared-config.js` module.env. `lib/app.js` routes, stage guard, tiles. `lib/pages.js` HTML.
- `lib/templates.js` Auto Notes / default notes parsing, blanks `___(X)` (Confirm refuses a note with blanks). Notes start from `autonote` (default), `default`, `both` or `dictation`; history keeps only the source type, names and whether the text was edited.
- `lib/drafting.js` Claude prompt, reading tools and the note draft (`makeDraft`, `reviseNote`, `composeAutoNote`). `lib/claude.js` Messages API with fetch. `lib/writer.js` Confirm: the group note or an addendum, saved before the read-back so a retry never writes twice. `lib/teeth.js` shows teeth in the office's numbering.
- Names (DESIGN §5): `listName` "J. Smith" in lists and tiles, `patientName` "Jane Smith" only where one patient is open.
- `lib/od.js` gateway client + core tools. `lib/store.js` the module's own records. `lib/tdc-verify.js` copied from the Dashboard's hello module.
- `test/` — `node --test`, fake gateway and fake Claude in `test/helpers.js`; `test/demo.test.js` runs against the shared demo Open Dental (`NOTES_DEMO_GATEWAY`, CI job `demo`).
