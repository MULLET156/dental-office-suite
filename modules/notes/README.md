# Smart Notes

Part of the Dental Office Suite for Toledo Dental Care. Smart Notes writes **every visit's clinical note**, faster than Auto Notes:

1. Open Smart Notes. **Today's patients** are listed by time. Tap **Start note** (or find any patient).
2. The note is **already drafted** from today's work: the procedures completed today (or, if nothing is marked complete yet, the work planned on today's appointment), the office's Auto Notes or procedure default notes, and clean professional wording.
3. Anything that changes from visit to visit is left as a blank, for example `___(Anesthetic: name, carpules, strength)` or `___(Shade)`. It's never filled in from habit.
4. **Add or correct** by speaking (Wispr Flow, or the office mic) or typing in plain words, for example *"two carps articaine 4% with epi, shade A2, tolerated well, PARQ given"*, then tap **Update the note**. Claude puts each piece in the right place and fills the matching blanks.
5. **Before you Confirm** shows what the Oregon Board of Dentistry and insurers expect but the note doesn't have yet: anesthetic name, amount and strength; consent; reasons for a crown, buildup or extraction; pocket depths for SRP. Board items, blanks and safety items (**Fix first**) hold Confirm until the note has them; insurance items are reminders (since 0.30.0). **The owner can change the checks** (new in 0.3.0): see below.
6. A doctor, hygienist or owner taps **Confirm**: the note is written as the visit's **group note** in Open Dental and read back.

7. **Unsigned notes** (new in 0.2.0): each doctor and hygienist sees their own unsigned notes in Open Dental, oldest first, on the **Unsigned notes** page and on their Home tile. The owner can also look at everyone's. Sign them right there (below).

8. **Earlier days** (new in 0.4.0): **‹ Previous day** above the patient list goes back to yesterday and earlier (up to 30 days), or pick a day in the date box. **Start note** there drafts from that day's work, and Confirm puts the group note on that day's completed procedures. Patients whose note was already written in Smart Notes show **Note written**.

9. **How fast notes get done** (new in 0.4.1): Settings shows, for the last 30 days, the middle time from tapping Start note to Confirm and how many words of Claude's draft were changed. Only those numbers are kept, never the text.

9. **Sign** (new in 0.5.0): on **Unsigned notes**, tap **Review** to read a note exactly as it is in Open Dental. If it's your note, tap **Sign as …**: Smart Notes adds the line *Reviewed and signed by Dr. …, date and time (Smart Notes, signed in as your login)* and signs it in Open Dental, then reads it back. Only the note's own provider can sign, only the text they just read, and never twice. Smart Notes keeps a signing record (who, when, which note, a fingerprint of the text; no note text). Works for every patient since 0.6.0 (first signature checked on the test patient 2026-12-13). **Group notes** can be signed here too, for every patient (0.13.0; checked live on 8133 2026-12-14). The office has Open Dental's "Procedure Group Notes aggregate" on, which puts a procedure's own note in front of the group note when it's saved; if a procedure in the group has its own note, the gateway refuses before signing and says to sign that one in Open Dental, so what's signed is always exactly what you read.

**Page titles** (0.6.1): a page about one patient shows *Pt #1234 · Smart Notes* in the browser tab and its history, never the patient's name.

**Insurance reasons hold Confirm** (0.7.0; turned round in 0.30.0: now *Board* items hold Confirm and *Insurance* items remind): the *Insurance* items under *Before you Confirm* (why a crown, why a buildup, SRP pocket depths, why an extraction, when the tooth was lost for an implant, and the office's own insurance checks) must be in the note before Confirm writes it. *Board* reminders still only remind. A check that doesn't fit the office can be switched off in Settings → Smart Notes → Checks before Confirm.

**More claim and board checks** (0.27.0, from Delta Dental's and Aetna's claim documentation guides and Oregon's record rules, OAR 818-012-0070 and 818-026):
- *Insurance* (hold Confirm): crowns need a reason other than wear; a **cracked** tooth needs how it was confirmed (biting pain, Tooth Slooth, crack seen); a **replacement** crown needs about when the old one was placed; buildups say what's missing (cusps, walls or %); SRP has bone or attachment loss; perio maintenance has the SRP/perio history; D4346 says inflammation; D4355 says deposits blocked the exam; D7210 says flap, bone removal or sectioning; grafts and sinus lifts name the planned implant or prosthesis; implant crowns say when the implant was placed; night guards give signs of bruxism; limited exams and palliative visits give the complaint.
- *Board* (reminders): nitrous has vital signs before **and after**; oral sedation has the drug, dose, route and time given.

**Visit blocks with the claim details** (0.28.0, Ryan 2026-12-17): the TDC visit blocks now ask for what the checks look for, and fill it from the chart where they can:
- **Crowns:** a *Findings* line (pain on biting, Tooth Slooth, crack seen, fracture line, recurrent decay, pre-op photo). If the chart has an older crown on the tooth, it says "replacing the crown placed about 2014" and the reason "replacement of a failing crown". If Treatment Planner's exam diagnosed the tooth (cracked tooth, fractured cusp...), that is the reason.
- **Implant crowns:** "implant placed Jun 2026" from the implant in the chart.
- **Perio maintenance:** the last SRP from the chart.
- **Buildups:** *Missing* (cusps, walls, how much). **Surgical extractions:** why the surgical approach.
- **Nitrous and oral sedation:** *Vitals after*, and the time the sedative was taken by mouth.
**Prompt review** (0.28.1): the Norco option asks quantity and directions; the perio chart's last date and a delayed implant's extraction date (with its diagnosis) come from the chart; SRP warns when the last perio chart is over 12 months old; a D7210 note with no flap, sectioning or bone removal waits at Confirm (it reads as a simple extraction).
These are in Smart Notes' drafts at once. Open Dental's own copies of the Auto Notes get the 7 new prompts from Settings → Auto Notes → Add; updating the changed Auto Notes there needs a gateway change (asked).

**TDC visit blocks** (0.8.0, test): in Settings → Smart Notes → *Notes start from*, choose **TDC visit blocks (test)**. Smart Notes then builds the note itself from the office's reviewed blocks (opening, anesthesia once, one block per procedure, closing), with the office's usual materials and the rules by tooth and surface (matrix, injection, risks by jaw, consent under 18, front-tooth crowns). Nothing dictated: the note is ready in about a second, with blanks ___(X) to fill. Dictated: one Claude call fills the blanks. Confirm works as before. These blocks don't need anything in Open Dental yet.

**Hygiene restorative** (0.8.2): with *TDC visit blocks*, a filling note started by a hygienist uses the restorative hygienist wording from the office's own Allie_Restorative note (verbal consent for a restorative hygienist, caries removed and prep refined by Dr. Millet, Dr. Millet checks margins, contacts and occlusion) and ends with both names.

**Premed alerts** (0.9.0): Smart Notes reads the patient's medical alerts in Open Dental (the Chart's patient info: the Premedicate flag and "premed: …" lines that Flex forms put in Med Urgent). With a premed alert, the note's premedication line asks whether it was taken and shows the alert (for example *Premedication: ___ (Open Dental premed alert: Knee)*), and a warning says so; it is never filled as "not indicated". A penicillin allergy with amoxicillin in the note is flagged too. Nothing is stored.

**Faster notes** (0.10.0):
- **Board and Insurance checks at the top.** Two badges sit above the draft: red with what's missing, green once the note has it. They update as you type or tap. Tap a red one to jump to the list.
- **Quick picks under the note.** Only what still needs you shows; tap a choice (or type and tap Fill) and that row hides. **Show all choices** brings every row back, including what Smart Notes filled in, to change anything. A crown with a buildup has **No buildup needed**: the buildup line becomes "No core buildup needed on #…", and Confirm waits until the buildup is off today's procedures in Open Dental (so it isn't billed). The "Blanks to fill in" box updates as you fill them.
- **Easier to see and change** (0.12.0): on a computer screen **Add or correct** (with the office mic) and the choices are on the left and the note on the right; the note box grows to show the whole note (no scrolling inside it) and stays in view as you scroll. In the note, **yellow** marks what still needs you and **blue** marks what can be changed; tap one to open its choices. With **Show all choices**, filled rows show what's in the note (the chosen button, or the typed words back in the box with **Change**). Chief complaint has a **none** button. A pick still finds its line ("Vitals:", "Chief complaint:") after the blank was edited.
- **No buildup needed takes it off the plan** (0.12.0): the tap also removes the planned buildup (D2950) on that tooth from today's appointment in Open Dental and reads it back, so the buildup check and insurance check pass. Only planned buildups; a completed one is changed in Open Dental. Other patients follow once the first one checks out live, (gateway 0.45.0 or later).
- **Change surfaces** (0.14.0): a filling's tooth and surfaces in the note (like *#30 O*) are marked blue; tap it, toggle the letters (M O D B L on back teeth, M I D F L on front teeth) and tap **Change in Open Dental**. The planned filling gets the new surfaces and the matching code (D2391 → D2392 …, front teeth D2330–D2335), read back; the note and its matrix line follow. Completed fillings are changed in Open Dental. **Board**, **Insurance**, **Redo from chart** and **Save changes** sit right beside "Note text"; Save turns solid blue and says "not saved yet" once anything changes. "Still to fill" and the "Check" items sit inside the patient box at the top; while you're in a choice's box or buttons, its spot in the note lights up green, and Add or correct is a short box with the mic and Update the note.
- **Patient box** (0.15.0): bigger name, and today's procedures right under it in large type, with the code, the tooth and surfaces, and the description in plain words. They're in order (exams, x-rays and cleanings first, then by tooth), with add-on codes tabbed in under their main one: seat, buildup and post under the crown; abutment and seat under the implant crown; graft or sinus lift under the extraction or implant. Each completed one has a tick: the note goes on the ticked ones, and **Redo from chart** rebuilds the note from the ticked ones only. **Today's patients** shows the appointment's status ("Appointment: complete") apart from the note's: *No note yet*, *Note started, not written*, or *Note written*.
- **Completed work too, and a little celebration** (0.16.0): Change surfaces and No buildup needed also work on a filling or buildup **completed today**, when the gateway allows it (it refuses one that's on an insurance claim or paid, and says so; opendental-claude#142). The new fee shows when Open Dental reprices. Every pick plays one of Office Tasks' short chimes (the suite's Sound on/off) with a small burst where you tapped (no burst when the device is set to reduce motion).
- **Quicker to finish** (0.17.0): **Board** and **Insurance** are just red or green; hover (or tab to) one for a balloon with what's missing. (The separate Before you Confirm box is gone.) **Save changes** and **Redo from chart** sit on one line above Add or correct. **Where it goes** is one short line. Choices highlight on hover (and their spot in the note lights up). **Next visit** has two buttons: what's next on the patient's treatment plan (first priority, e.g. "crown #14") and **Hygiene recare**. Changing or removing work **completed today** (gateway 0.46.0: not on a claim, no payment or adjustment; the fee follows the code) works for every patient (checked live on 8133 2026-12-14).
- **Wording check on Confirm** (0.18.0): tapping Confirm first proofreads the note once (grammar, incomplete sentences, wording that doesn't make sense). If it finds something, the note stays open with a **Wording check** box: each problem crossed out with the suggested fix and **Use fix**, or **Use all fixes**. To keep the note as it is, tap Confirm again. A suggestion that would change a number, tooth, surface or brand name is never shown. Random letters or words that aren't words are flagged too, with **Remove**. If the check can't run (no answer in about 20 seconds), the page says so and the next Confirm writes the note as it is.
- **Next visit isn't today's work; deep caries gets a liner** (0.18.2): the note-vs-chart check skips lines about the next visit or the plan ("Next visit: composite #5 DO", "recommend", "watch", "refer"). Picking **deep dentin, close to the pulp** for a filling's caries depth sets that tooth's liner to **TheraCal LC** (and back to no liner if you pick a shallower depth); Board reminds you if a deep filling still says no liner.
- **Words as you speak** (0.19.0): while the office mic listens (first screen and Add or correct), what you've said so far shows under the mic, a second or two behind, like Treatment Planner. At Stop only the last few seconds are left to turn into text, so it lands quickly.
- **Redo from chart** (0.11.3): changed today's procedures in Open Dental (surfaces, a buildup taken off)? Reload the draft and tap **Redo from chart** under "Add or correct": the visit-blocks note is rebuilt from the chart as it is now. What's typed in the note is replaced; anything in the Add or correct box is added again. (Smart Notes reads the chart fresh every time the page opens; the note text only changes when you tap this.) Each row says where its value came from: *Usual*, *By tooth* (for example no matrix on a one-surface filling), *Open Dental alert*, or *From this patient*.
- **From this patient's earlier notes.** For visit blocks, Smart Notes reads the patient's earlier notes and fills what they already say: the shade used on that tooth (or another tooth), the implant size and Ti-base on that tooth, the diagnosis written when it was planned, and if the patient had plain anesthetic or no topical before (with a warning so you see it). The row shows which note it came from, like *May 1, 2025 note, #3*. Other note starts give the same hints to Claude.
- **Add or correct** gets those hints too, so saying "same shade as last time" fills the shade.

- **Edit a note after Confirm** (0.20.0): after Confirm, the page has **Review and sign** and **Edit note**. Unsigned notes and signed notes also have **Edit note**. Change the text and tap **Save to Open Dental**: Open Dental keeps the old text in the note's history and shows the new one. Only the note's own provider (or the owner) can edit it. If the note changed in Open Dental since the page opened, nothing is saved and you're asked to reload. Editing a signed note saves it as a new, unsigned version, so it has to be signed again. Needs the gateway's `edit_note` action (dental-office-suite#285); until then the page says so and nothing changes.

- **Start from Treatment Planner's exam note** (0.22.0): when Treatment Planner was confirmed for this patient on the visit day, its exam note (findings, diagnosis and treatment planned, what was discussed) is in the plan's note in Open Dental. The note draft then shows a card **Exam note from Treatment Planner**: tap **Start from the exam note** and it goes at the top of the note; add the rest by voice or typing. Smart Notes only reads the plan; it never changes it. Redo from chart keeps it at the top. **From Treatment Planner** (0.24.0, #346): when you tick "Then start today's visit note in Smart Notes" at Confirm there, its button opens Smart Notes for that patient with the exam note ready to go first: tap **Draft** (add today's details first if you like). If you already have a note open for that patient today, it opens that one instead.

- **Open in Flex** (0.25.0): when the Flex address is set in Dashboard → Settings → Connections → Flex, an open patient (the patient you picked, the note draft, Review note and Edit note) shows Flex's small mark. Tap it to open that patient in Flex in a new tab. No Flex address means no button. Lists of many patients don't show it.

- **Already a group note in Open Dental?** (0.26.0): if the patient already has a group note for that visit day in Open Dental (for example someone wrote it straight in Open Dental), the patient and the note draft show a yellow card **Already a group note in Open Dental** with the first words, Signed or Unsigned, and **Open it** (to add to that note instead). Confirm asks once: tap Confirm again to add a second note anyway. If Open Dental can't be checked, the card says so.

**0.33.1** (sync, 2026-12-24): the Claude model now follows Anthropic's newest Sonnet, Opus or Haiku (Dashboard → Settings → Connections). If the office's model doesn't take Smart Notes' "effort" setting, the draft is asked once more without it instead of failing.

**0.32.1** (Ryan, 2026-12-18): extractions fill **Hemostasis achieved with gauze pressure** and implant crowns **35 N·cm** screw torque as the usual (tap to change).

**0.32.0** (sync, 2026-12-17):
- **Auto Notes: Update.** Settings → *Auto Notes in Open Dental* → **Check** now also lists "TDC …" Auto Notes and prompts whose text in Open Dental is older than Smart Notes' (for example the 8 visit blocks changed in 0.28.0). The owner's **Update in Open Dental** brings them up to date and reads them back (gateway 0.51.0, #449). Nothing is deleted, and Auto Notes not starting with "TDC" are never touched.
- **Who is which provider** comes from Dashboard → Settings → People (*This is a provider*, #210). Smart Notes' own login boxes are gone from its Settings; the **Provider for assistants' notes** stays.

**0.31.1** (Ryan, 2026-12-17: a wrong diagnosis showed for a #5): a diagnosis offered from earlier notes now comes only from the part of the note about **that tooth** (a group note covering several teeth was giving another tooth's Dx), only from the **same kind of work** (a filling's Dx is no longer offered for a crown or buildup), and only from the last 2 years; Treatment Planner exams count for 12 months. A crown and a buildup on the same tooth each keep their own. When nothing fits, the note asks.

**0.31.0** (Ryan, 2026-12-17): **Assistants can Confirm.** The note goes into Open Dental unsigned and the doctor checks it when he signs. A **Provider** list by *Where it goes* says whose name the group note goes under: the confirmer's own provider, or for an assistant the office's choice in **Settings → Who is which provider → Provider for assistants' notes** (Dr. Millet at TDC), or the patient's primary provider. Changing a plan (surfaces, No buildup needed), editing a written note and signing stay with doctors, hygienists and the owner.

**0.30.0** (Ryan, 2026-12-17): **Board checks are required, insurance checks are reminders** (the other way round before). Confirm waits until the note has every *Board* item (Oregon's record rules); *Insurance* items show as reminders and don't stop Confirm. The deep-caries liner check is a plain reminder. Settings lists Board first; any check can still move to the other group or be switched off.

**0.29.0** (Ryan, 2026-12-17):
- **Implants:** the note says the osteotomy was done under irrigation with sterile saline (0.9% sodium chloride) and asks the **final osteotomy** (last drill); the bone graft is hydrated with sterile saline.
- **Before you can Confirm:** when Confirm can't write yet, the list of what's missing sits right above the Confirm button (not as a red box at the top). Blanks are buttons: tap one to jump to it in the note. Insurance items and fixes follow, then board reminders. It updates as you type and turns green when all is done.
- **Office mic:** the mic button shows again whenever the speech service is ready (Dashboard → Settings → Dictation). Smart Notes checks every 30 seconds.
- **Settings → Checks before Confirm:** grouped into *Insurance (holds Confirm)* and *Board (reminds)*. Each check has a menu to move it to the other group, and a switch. The office's own checks have one empty row (fill it to add one).

**Safety holds and learning** (0.11.0):
- **Kids' anesthetic maximum.** For a patient under 18 with local anesthetic in the note, the note asks for the weight (*Weight: ___ lb*). If the carpules are over the maximum for that weight and anesthetic (two anesthetics add up), Confirm waits with a red **Fix first** item that shows the numbers.
- **Note vs chart.** If the note says a tooth or surfaces that today's chart doesn't have (for example the note says *#31 O* and the chart has *#30 O*), Confirm waits and shows both, until the note or the chart is fixed.
- **Your usual picks learn.** Smart Notes counts which option of each usual pick ends up in your confirmed notes (counts only: no patients, no note text). When another option wins most of your last month (at least 5 notes), the Smart Notes home page asks: *Make it my usual* or *Keep*. Nothing changes until you tap, and it's only for your own notes.
- **Auto Notes into Open Dental.** Dashboard → Settings → Apps → Smart Notes → *Auto Notes in Open Dental*: **Check** shows what would be added to the "Smart Notes" folder (it writes nothing). Then the owner taps **Add** (or **Update**). It adds what's missing and brings "TDC …" Auto Notes and prompts whose text changed in Smart Notes up to date (gateway 0.51.0 or later; older gateways only add). It never deletes, and never touches Auto Notes that don't start with "TDC". First installed in the office on 2026-12-14. Prompt names may only use letters, numbers, underscores and spaces.

**Maybe later** (Ryan, 2026-12-17): Auto Notes picked from today's procedure codes.

## Change the checks before Confirm

Dashboard → Settings (gear) → Apps → **Smart Notes** → **Checks before Confirm**:

- **Built-in checks**, grouped **Board** (required: they hold Confirm) and **Insurance** (reminders). Each has a menu to move it to the other group and a switch to turn it off; then **Save checks**.
- **The office's own checks**: one row each.
  - **Codes**: the procedures it's for, for example `D2740, D2750`. `D27*` means every code starting with D27.
  - **Words that count**: if the note has any one of these, the reminder isn't shown, for example `stump shade, ND`.
  - **Reminder**: what to show when none of the words is there, for example `Crown: note the stump shade.`
  - **Kind**: Board (holds Confirm) or Insurance (reminds).
  - To remove a row, empty it and save. One empty row is always there for a new one.

## Set up once: who is which provider

Which Open Dental provider each person is, is set in the Dashboard: **Settings → People**, open a person, tick **This is a provider** and pick their provider. It decides whose unsigned notes each person sees and who may sign which notes. Only the owner or an admin can change it.

In **Settings → Apps → Smart Notes → Who is which provider**, pick the **Provider for assistants' notes** (Dr. Millet at TDC): a note an assistant confirms goes under that provider, who reviews and signs it. On each note it can be changed.

(With a Dashboard older than 0.49.0, this card instead has a login-name box per provider.)

## Safety

- Claude only **reads** Open Dental. Smart Notes writes only when someone taps: **Confirm** (the visit's group note, or a line added to an earlier procedure's note), **Edit note** (a new version of a note), **Sign** (the note's own provider), **Change surfaces** / **No buildup needed** (today's filling or buildup), and the owner's **Auto Notes** Add/Update. It can't add or chart procedures.
- Every write is read back. A failed Confirm never writes the same note twice.
- What you say or type is sent to Claude and dropped. It's never stored or logged. The draft note waits in Smart Notes until Confirm or Discard.
- Assistants can start, edit and Confirm notes (unsigned, under the provider for assistants' notes); only the note's own provider signs.

## How to test (Windows)

1. Install Node.js 22 from nodejs.org.
2. Download this repo (Code → Download ZIP) and unzip it.
3. Open the folder, type `cmd` in the address bar, press Enter, then run `npm test`. Every test should pass. The tests use made-up patients only.
4. To try the **Unsigned notes** page against the demo Open Dental: in opendental-claude, double-click `start-demo.cmd`; then in this folder run `set NOTES_DEMO_GATEWAY=http://127.0.0.1:8787` and `node --test test\demo.test.js`. All three demo tests should pass.
5. In the office it runs in Docker as part of the one-file install (`tdc-office.yaml` from the office installer repo), as module `notes` on port 3109. The Dashboard passes its pages through at `/m/notes/`.

## The office mic

Smart Notes uses the suite's shared speech service on the office server (`127.0.0.1:3110`). It is its own part of the suite (`services/speech/`). The owner picks Off, Fast or Accurate once for the suite in **Dashboard → Settings → Dictation**, with the office words. Tooth numbers follow Open Dental's own setting (Universal or FDI; there's no switch) and the Claude model (Settings → Connections) is shared with Treatment Planner too (CONTRACT §8); Smart Notes' own Settings page keeps only where notes start, the checks before Confirm and who is which provider. Audio and text are never stored or logged. Never the browser's built-in speech (it sends audio to Google).
