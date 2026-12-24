<p><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal-dark.svg"><img src="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal.svg" alt="Dental Office Suite" height="56"></picture></p>

# Treatment Planner

Dictate findings and a treatment plan, check Claude's draft, then tap **Confirm** to write it into Open Dental. Part of the TDC Office suite (the plan is in [`plan/`](https://github.com/MULLET156/dental-office-suite/tree/main/plan)).

**How it works for staff**

1. Open **Treatment Planner** from the Dashboard and find the patient.
2. Tap the big box and dictate with **Wispr Flow** (or just type).
3. Tap **Draft**. Claude turns it into a draft in about 10 seconds.
4. Check it. Each line shows the code, tooth, surfaces, priority and diagnosis, and can be changed or removed. Each line shows its fee, each visit its total, and the whole plan's total (Option B too), from the patient's fee schedule, before insurance.
5. A doctor, hygienist or the owner taps **Confirm**. The module writes it to Open Dental, reads it back, and shows you what Open Dental now has, with fees.

Nothing is ever signed. Sign plans in Open Dental as usual.

**Draft by tooth (0.16.4):** after Draft, the lines show tooth by tooth: the tooth number, then **Existing** in blue (what's already charted on that tooth in Open Dental: completed and existing work, with the year), **Findings** in black, and **Treatment** in red (codes with short names, then priority and diagnosis). Whole-mouth items are under **Mouth**. Each tooth's fields open with **Edit** (they open by themselves when something needs fixing). Seat codes added with a crown stay in Edit.

**Exam note beside the plan (0.15.0):** the plan draft shows an **Exam note** panel next to the lines (below them on a phone): findings, then diagnosis and planned treatment tooth by tooth, Option B, and the plan summary. It follows every edit, so you can check nothing was missed. **Copy** puts it on the clipboard for the visit's note, and **Open Smart Notes** opens Smart Notes for the same patient in a new tab. Seat codes and unticked extras are left out of it.

**The exam note goes into Open Dental (0.16.0):** when you Confirm, the exam note is added **to the end of the plan's note** in Open Dental: the patient's Active plan, the plan you picked, or the new named plan. Whatever the note already said is kept. Smart Notes can start the visit's note from it. It's added once (a retry never adds it twice), and **Undo** takes it back off the end, leaving the earlier note as it was (unless someone changed the note since; then Undo leaves it and says so). History keeps only the plan number and a fingerprint, never the text.

**Notes are written in Smart Notes** (since 0.15.0, Ryan, 2026-12-13): Treatment Planner makes plans and findings only, and links to Smart Notes for the same patient. A note draft made before then shows a link to Smart Notes and can only be discarded.

**Switching between the demo and your Open Dental** needs no restart: when you switch in Dashboard → Settings → Connections, Treatment Planner forgets everything it remembered from the old database and checks the new one within 30 seconds.

**Office mic (speech to text on the office server):** besides Wispr Flow, Treatment Planner has its own mic button. Speech is turned into text by [whisper.cpp](https://github.com/ggml-org/whisper.cpp) running in the suite's speech service on the office server (`services/speech/`, shared with Smart Notes), so **no audio leaves the building**, and the recording and text are never saved or logged.
1. Treatment Planner → **Settings → Office mic**: choose **Fast** (60 MB download, quickest) or **Accurate** (190 MB, better with dental words), then **Save**. The model downloads once into the speech service's data folder and is checked before use.
2. On the dictation page, tap **Office mic**, speak, tap **Stop**. The text appears in the box; check it, then tap **Draft**.
   - **Words as you speak (0.13.0; in the box since 0.16.3):** while you talk, the words appear in the dictation box where the cursor was, a second or two behind, with "…" after the part that is still a guess. The box can't be typed in while listening; at **Stop** the guess becomes the final text. The recording goes to the office server in pieces of about 10 seconds, cut at a pause, so after **Stop** only the last few seconds are left and the text lands quickly. Live pieces run only when the mic isn't busy with someone's finished recording; if it is, the preview just waits. On the office server (Fast, 8 threads) 11 s of speech takes about 1.8 s.
3. The browser asks once to use the microphone: allow it.
While it listens it shows a timer and a level meter; each recording can be up to 3 minutes, and two can be turned into text at once. Office words from Dashboard → Settings → Dictation and the dental word list help it spell dental terms.
4. **Dashboard → Settings → Dictation** (shared with Smart Notes): the office mic (Off, Fast or Accurate), the processor threads (default 8 of the server's 32), and **Test the office mic**, which turns a built-in 11-second public sample into text and shows how long it took.
5. **The trial:** Settings → *Office mic or typing/Wispr* compares the last 30 days: drafts made with each, how many were written, how often the mic's text was changed before Draft, and how long speech to text took. No audio or text is kept.

**Real Claude check:** every change is also tested with one made-up dictation against the real Claude API (GitHub secret `ANTHROPIC_API_KEY`), so a change on Anthropic's side can't break Draft without anyone noticing.

**If Draft fails:** Treatment Planner → Settings → **Test Claude** sends one short test message (no patient data) and shows Anthropic's own answer, for example that the account is out of credit.

## Safety

- **Only Confirm writes.** Drafting only reads. Claude gets reading tools only (patient, chart, treatment plans, procedure codes, priorities), and only for the patient you picked. It can never write.
- **Who can Confirm:** doctor, hygienist, owner. Assistants can make and edit drafts; they wait in **Waiting for Confirm**.
- **Read-back:** every line is read back from Open Dental after writing. If anything doesn't match, the line says "Check in Open Dental".
- **No double writes:** if Open Dental stops part-way, the lines already written turn green and are never written again when you Confirm the rest. If Open Dental saved a line but the check after saving said no, Treatment Planner finds that procedure on the chart instead of making a second one.
- **Findings are only conditions.** A finding such as decay on #4 is charted with status *Condition*. Treatment Planner never charts anything *Complete*, so it never posts a fee.
- **Who Confirm can write to:** any patient (Ryan, 2026-12-02). To limit it, for example to the test patient **PatNum 8133** while trying a new change, set `WRITE_PATNUMS=8133`. On the demo database, any invented patient.
- **Demo or real:** every 5 minutes the module asks the gateway whether it's connected to the shared **demo Open Dental** or the practice's real one (the Dashboard shows a **Demo data** badge for the demo). On demo data, Confirm can write to any invented patient so you can try everything. On a laptop or in tests (`TDC_DEMO_ONLY=on`), patient pages switch off if the gateway is ever connected to real data. If no Open Dental is connected yet, pages say where to connect it.
- **The dictation isn't kept.** It goes to Claude and is dropped. Only the draft is kept, and only until Confirm or Discard (drafts nobody confirms are deleted after 3 days). History keeps who dictated, who confirmed, the patient number and codes, never the note text.
- **No browser speech recognition.** Chrome's built-in one sends audio to Google without a BAA, so it's never used. Spell-check is off in the dictation box for the same reason.

## Wispr Flow

Wispr Flow types into whatever box has focus, so there's nothing to connect: the dictation box is selected when the page opens. Typing works too.

- Before real patients: sign Wispr Flow's **HIPAA BAA** (it locks Privacy Mode on). Android tablets need a team account with the admin-signed BAA. (Anthropic's BAA for the Claude drafting is in place.)
- **Add these words to Wispr Flow's Dictionary** so they come out right:

  The full list (about 330 dental words in groups: charting shorthand, anesthetics and drugs, the office's own products from the supply list, dental terms, oral pathology and anatomy) lives in `lib/words.js`. The office mic can only take about 90 words with each recording: your **Office words** (Dashboard → Settings → Dictation) first, then the hardest ones. Claude also fixes misheard dental words when it drafts.

  Add any other implant brands you use. The same list is on the module's **Settings** page.

**Tooth numbers:** Treatment Planner shows, accepts and understands teeth the way your Open Dental shows them, Universal or FDI. There's no setting for it: the Dashboard reads Open Dental's own choice (#436). Open Dental always receives them in its own form, so the chart is right either way. If Open Dental's setting can't be read, Universal is used.

**Partials, dentures and quadrant work:** Treatment Planner picks **Max** or **Mand** (or the quadrant) from the tooth you said, shown as bubbles you can tap to change, and writes it to Open Dental.

**Provider:** planned work goes under the Open Dental provider of the person who confirms it (Dashboard → Settings → People → This is a provider). When the login has none, Open Dental's default is used (the patient's provider).

Claude already understands dictation as people say it: "crown on thirty", "MOD composite on three", "bitewings", "phase two", tooth numbers as words, surfaces as letters. Anything it keeps getting wrong goes in **Dashboard → Settings → Dictation → Office words**. The Claude model is chosen once for the suite in Dashboard → Settings → Connections.

## How to try it with the demo database (easiest)

In the office install (`tdc-office.yaml`), choose **"Try it with the demo database"** in the setup wizard, or Settings → Connections → Demo database. The Dashboard shows a **Demo data** badge.

1. Dashboard → Settings → Modules: switch **Treatment Planner** on. Its keys arrive by themselves.
2. Dashboard → Settings → Connections: enter the **Anthropic key**.
3. Open **Treatment Planner**, find any demo patient, and dictate a plan ("Crown on thirty, MOD composite on three, phase two"). Tap **Draft**, check it, then **Confirm**. On demo data Confirm works for every patient, so you can try the whole flow. **Reset demo data** in the Dashboard puts it back.
4. When you switch to your real Open Dental, Confirm writes to any patient (set `WRITE_PATNUMS=8133` to limit it to the test patient).

## How to test on your Windows computer (demo Open Dental)

(For building. This uses the shared **demo Open Dental**: an invented practice behind the real gateway.)

You need **Node.js 20 or newer** (type `node -v` in a terminal; get it from nodejs.org). Three things run side by side, each in its own window.

1. **The demo Open Dental and the gateway.** Download [opendental-claude](https://github.com/MULLET156/opendental-claude) (Code → Download ZIP → Extract All) and double-click **start-demo.cmd** (or `npm run demo`). Leave the window open. It serves invented patients at `http://127.0.0.1:8787`.
2. **The Dashboard.** In your `dashboard/` folder, double-click **start.cmd** and log in.
   Go to **Settings → Modules → Add a module**: id `planner`, name `Treatment Planner`, address `http://127.0.0.1:3103`, leave Secret empty, **Add module**. Copy the secret it shows.
3. **This module.** Download this repository the same way. In its folder, copy `.env.example` to `.env` and open `.env` in Notepad:
   - `TDC_DEMO_ONLY=on` (already there: only ever the demo)
   - `MODULE_SECRET=` paste the secret from step 2
   - `GATEWAY_KEY=odg_test_voice_key_0003` (the published test key; demo data only; the gateway gives `planner` the old `voice` preset)
   - `ANTHROPIC_API_KEY=` your Anthropic key

   Save, then double-click **start.cmd**. It should say `Open Dental: the demo database.`
4. In the Dashboard, open **Treatment Planner**:
   - Type a letter such as `a` and tap **Find**, then **Choose** one of the invented patients.
   - Leave **Treatment plan** selected, click in the big box and dictate (or type): *"Crown on thirty, MOD composite on three, phase two. Four bitewings."*
   - Tap **Draft**. Check the three lines: D2740 #30, D2393 #3 MOD, D0274, priority 2.
   - Tap **Confirm and write to Open Dental**. You'll see each line with **Read back** and its fee.
6. Try an assistant: in the Dashboard add a staff member with only the **assistant** role, log in as them, and make a draft. There's no Confirm button; the draft waits under **Waiting for Confirm** for a doctor.
7. On the Dashboard home page you'll see the **Plans waiting** tile (unsigned notes are now Smart Notes' tile). Settings are under Dashboard → Settings → Apps → Treatment Planner.

The demo keeps what you write until you start it with `npm run demo -- --fresh`.

**Automatic tests against the demo:** with the demo running, `set VOICE_DEMO_GATEWAY=http://127.0.0.1:8787` then `npm test` also runs `test/demo.test.js`. CI does this on every pull request.

## In the office (Docker on TrueNAS)

Treatment Planner is part of the one-file install, `tdc-office.yaml`, from **`installer/`** (see its INSTALL.md). It runs as the image `ghcr.io/mullet156/dental-office-suite/planner`, listening only on `127.0.0.1:3103`, where only the Dashboard reaches it. To run it alone while building, use [truenas/compose.yaml](truenas/compose.yaml).

**Keys are never typed into a file:**
- **Module secret** and **gateway key**: added automatically when Treatment Planner is switched on in Dashboard → Settings → Modules (the Dashboard makes the secret, the gateway the key).
- **Anthropic key**: Dashboard → Settings → Connections.

**Open in Flex:** when Dashboard → Settings → Connections has the practice's Flex address, Treatment Planner shows Flex's small mark next to each patient (today's patients, search results, the chosen patient and drafts waiting). It opens that patient in Flex in a new tab; only the patient number goes in the link. No address, no button.

They land in `module.env` in the module's settings folder (`module-settings/planner` in the office data folder). Treatment Planner checks that file every 30 seconds, so a new or changed key works without a restart. Its **Settings** page shows which keys are set (never the keys themselves).

**Updates:** every night at 3 am it installs a newer release from GitHub. The release is checked before use, and if it doesn't start, Treatment Planner goes back to the version that was working. You can also **Update now**, **Roll back**, turn automatic updates off, or stay on one version from the Dashboard. `AUTO_UPDATE` or `UPDATE_PIN` in the YAML win over the Dashboard.

## Diagnosis on every planned line

Every planned line needs a diagnosis from the office's Open Dental diagnosis list (Caries, Cracked Tooth, Irreversible Pulpitis, Abscess and so on) before Confirm. Claude picks it from what was said; if nothing fits, the line shows **Needs a diagnosis** and a dropdown. The diagnosis is written to Open Dental with the procedure and read back. The owner can turn the rule off in Settings.

## Order, visits and the plan summary

Claude suggests an order of treatment and groups it into visits: urgent work first, then disease control, then restorative by quadrant, then prosthetic and implant work, then elective. Each line gets a **Visit** number and a short **Why** (from the findings said), both editable. A **Plan summary** box holds the main findings, the order and why, and any options discussed.

When Confirm makes a **new named plan**, its note in Open Dental gets the summary and the visit list, for example:

```
Cracked tooth #30 and caries #3. Crown first, then the filling.

Suggested visits:
Visit 1: D2740 #30 (cracked MO cusp)
Visit 2: D2393 #3 MOD (MOD caries)
```

Smart Notes reads that note for the exam note. An existing plan's note is never changed.

## Option B and Undo (0.14.0)

- **Option B** (Ryan, 2026-12-13): when two treatments were discussed (implant or bridge), set the alternative's lines to **Option B (saved plan)** and give it a name. At Confirm, Option A is planned as usual; Option B becomes a **Saved treatment plan** in Open Dental with its codes, teeth and fees, not on the chart or the Active plan. (Open Dental's API can't make inactive procedures, so Treatment Planner plans the lines briefly on a temporary plan, saves it, then removes the temporary procedures and plan.) If the patient chooses B later, plan it then.
- **Undo** for 10 minutes after Confirm, for the person who confirmed (or the owner), on the done page and in History. It removes only what that Confirm wrote: planned procedures still planned, the new named plan and Option B's Saved plan. Findings charted as conditions can't be deleted through Open Dental's API; Undo lists them to remove in the chart.

## How fast plans get done (0.12.1)

Settings shows, for the last 30 days, the middle time from opening the patient to Confirm and how much of Claude's draft was changed (plan lines: code, tooth, surfaces, diagnosis). Only those numbers are kept.

## The office's procedure buttons

Treatment Planner reads the office's procedure buttons from Open Dental (visible categories only) every 15 minutes:

- **Packages:** Claude sees every button and plans all of a button's codes when the dictation names it ("crown and buildup", "delayed implant", "ext and graft"), and picks the right code of an auto code (composites by surfaces).
- **Seat and delivery codes:** when a button adds both a procedure and its N-code (D2740 + N2740, D6058 + N6058), planning the procedure also plans the N-code on the same tooth, priority and diagnosis, shown as "With D2740 (code bundle)".
- **Combo buttons come with checkboxes:** when a button's first code is the procedure ("+ Crown + buildup" = D2740 D2950 N2740), planning a crown also adds the buildup as a line with an **Add buildup** checkbox, ticked by default. Untick it to leave it out; it stays on the draft (marked "left out") so you can tick it again. Saying "crown only" or "no buildup" starts it unticked. Unticked lines are never written.
- Settings shows how many buttons were read and which seat codes are added. Turn it off there; the typed code bundles below still apply.

## Code bundles and findings (Settings page)

- **Code bundles:** one per line, `main code -> added codes`, for example `D2740 -> N4119` or `D6010 -> D6056, D6058`. Put `?` after a code to make it a checkbox on the draft, ticked by default (`D9944 -> D9982?`). When the main code is planned, the added codes go on the same tooth with the same priority. They show in the draft as "With D2740 (code bundle)" so you can remove one before Confirm. Codes are checked against Open Dental when you save.
- **Finding codes:** one per line, for example `decay = 15105`. When the dictation names a finding ("decay on four, DO"), Claude charts it with that condition code. Findings never go on a treatment plan. **Add a finding** on the draft adds one by hand.
- Surfaces are put in Open Dental's own order (DO is sent as OD).

## Settings

In the office these come from the YAML; keys from the Dashboard. On a laptop, put them in `.env`.

| Name | What |
|---|---|
| `TDC_DEMO_ONLY` | `on` on a laptop or in tests (only ever the demo Open Dental). Left out in the office. |
| `PORT` | `3103` |
| `MODULE_SECRET`, `GATEWAY_KEY`, `ANTHROPIC_API_KEY` | Laptop only: in the office they come from the Dashboard |
| `GATEWAY_URL` | Default `http://127.0.0.1:8787` |
| `WRITE_PATNUMS` | Leave empty (or `all`) for any patient. Patient numbers, such as `8133`, limit Confirm to those patients on real Open Dental |
| `DRAFT_HOURS` | Unconfirmed drafts are deleted after this many hours (default 72) |
| `TZ` | Used until the Dashboard's Settings → Office time zone arrives |
| `AUTO_UPDATE`, `UPDATE_PIN`, `UPDATE_HOUR` | Office only: nightly updates `on`/`off`, stay on a version, the hour (default 3) |

Never put keys in email, chat or GitHub.

## Later (not built yet)

A built-in microphone button using **Whisper on the office server** (`127.0.0.1:3110`) for devices without Wispr Flow. The page is ready for a second way to fill the box; it'll be built when you ask.

## For developers

`npm test` runs the tests (made-up data only). No npm dependencies. Open Dental code is the shared `core/` from opendental-claude in `vendor/opendental-core/` (don't edit; update with `node scripts/sync-core.js <version>`). See [CLAUDE.md](CLAUDE.md).

## License

Copyright © 2026 Ryan A. Millet. **All rights reserved.** The code is public so it can be read, but it may not be copied, changed, sold or used without written permission. See [LICENSE](LICENSE).
