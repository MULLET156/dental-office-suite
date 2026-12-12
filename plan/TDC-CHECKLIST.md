# Ryan's checklist

*Agents: this file is for Ryan. Your instructions are in CLAUDE.md and your kickoff message.*

Updated 2026-12-01.

## Next, in order

- [x] **Create the dataset** on TrueNAS: `dental-office-suite`, preset **Apps**, **Encryption: Key** (path `/mnt/<pool>/dental-office-suite`).
- [x] **Install with the one file:** follow INSTALL.md in TDC-Office-Installer, using `tdc-office.yaml`. Name the TrueNAS app `dental-office-suite`.
- [x] In the setup wizard, choose **Try it with the demo database** first and look around. Then switch to your real Open Dental (Settings → Connections).
- [ ] **Old gateway folder:** the install made a fresh gateway (2026-12-01). Once everything has run for a week, delete the old `opendental-gateway` folder on the TrueNAS (it holds the old `module-keys.txt`).
- [x] ~~Trust the office certificate on each device~~ Not needed: since 2026-12-07 the Dashboard is at **https://office.toledodentalcare.app:3443** with a Let's Encrypt certificate (Settings → Office address, Cloudflare DNS). Bookmark that address on each PC, tablet and phone instead.
- [ ] **Voice Charting:** draft notes from an Auto Note and a default note on the demo, then Confirm one on **PatNum 8133** on the real Open Dental.
- [ ] **Insurance:** on the demo, read an invented card and explain a booklet; then on the real Open Dental, Confirm one change on **PatNum 8133** and print the patient sheet.
- [ ] **Add the Anthropic key as a GitHub secret** so Voice Charting tests the real Claude on every change: TDC-Voice-Charting → Settings → Secrets and variables → Actions → New repository secret, name `ANTHROPIC_API_KEY`. (Same for TDC-Insurance if its agent asks.)
- [ ] **Staff accounts:** add each staff member in Settings → Staff with their roles, and make a **settings backup** (Settings → Backup).
- [ ] **Wispr Flow:** sign its HIPAA BAA before dictating about real patients (desktop app → Settings → Data & Privacy, or the iOS app). Android tablets need a Wispr Flow team account with the BAA signed by the admin. Turn off any screenshot or "context" feature you don't need, and add your dental words to Flow's dictionary.
- [ ] **Tiles from the other apps:** make the tile codes in the Lab Tracker and Supply Room and paste them into Dashboard → Settings → Other apps.

## Later

- [x] Start the **Treatment Finder** agent. Running (v0.2.0, 2026-12-01).
- [ ] As the one-file install settles: start the **Supply Room**, **Maintenance Tracker** and **Lab Tracker** agents (`prompts/9`, `11`, `10`). Lab Tracker goes live after the Daysheet runs in the office. *(Reminder set for Dec 6.)*
- [ ] For use outside the office: **Tailscale** (decided 2026-12-08, instead of the Cloudflare Tunnel): make the practice's Tailscale account, approve the office server, paste the Dashboard-only access rules, then install Tailscale on each home device and sign in. From home, use **https://remote.toledodentalcare.app:3443** (not the office address; 2026-12-11). Ask your HIPAA adviser to confirm Tailscale's "not a business associate" position.
- [x] Create the public repo `TDC-Insurance` (done 2026-12-01).
- [x] Start the **Insurance** agent. Running (v0.1.0, 2026-12-01).
- [x] New images `tdc-insurance` and `tdc-treatment-finder` made public (2026-12-01).
- [x] Shield icon for Insurance approved (#206, in CONTRACT §4).
- [ ] **Insurance phase 2:** choose an eligibility service (ask the clearinghouse TDC uses for claims first).
- [ ] After 1.0: combine the suite into **Dental Office Suite** (`dental-office-suite`), then one agent for everything. The 1.0 checklist is in PLAN.md "When is it 1.0?". The planning agent reports progress on each sync.

## Keeping agents in line

- After a plan change, or every few days, send each running agent the one word **`sync`**. It catches up on the plan and the other agents, fixes mismatches, tidies its STATUS row, and tells you only the decisions it needs from you.
- Agents **merge their own pull requests** once the automatic tests pass. You don't review each one. Watch STATUS.md and try the apps.
- To pick an agent back up later: open its session again, or start a new one with its kickoff message plus "Continue from STATUS.md."

## Rules to keep

- Everything on GitHub is public: never paste patient details, keys or passwords into an agent chat, an issue or a repo. Keys go into the Dashboard's Settings pages.
- Anything that writes to Open Dental is tested on **PatNum 8133** first.
- Hostinger keeps only the Supply Room, Maintenance Tracker and (for now) Lab Tracker. No Open Dental data goes there.

## Agents and their kickoffs

| Agent | Repo (✎ = it changes this one) | Kickoff | State |
|---|---|---|---|
| Connector | opendental-claude ✎ | `prompts/1-connector.md` | Running |
| Dental Dashboard | TDC-Dental-Dashboard ✎ | `prompts/2-dashboard.md` | Running |
| Dental Daysheet | TDC-Dental-Daysheet ✎ | `prompts/3-daysheet.md` | Running |
| Treatment Finder | TDC-Treatment-Finder ✎ | `prompts/4-treatment-finder.md` | Running |
| Voice Charting | TDC-Voice-Charting ✎ | `prompts/5-voice-charting.md` | Running |
| Practice Numbers | TDC-Practice-Numbers ✎ | `prompts/6-practice-numbers.md` | Running |
| Installer | TDC-Office-Installer ✎ | `prompts/7-installer.md` | Running |
| Shared Design | TDC-Office-Plan ✎ (design files) and the three standalone apps | `prompts/8-shared-design.md` | Running |
| Supply Room | TDC-Supply-Room ✎ | `prompts/9-supply-room.md` | Standalone; becomes a module later |
| Lab Tracker | TDC-Lab-Tracker ✎ | `prompts/10-lab-tracker.md` | Standalone; becomes a module later |
| Maintenance Tracker | TDC-Maintenance-Tracker ✎ | `prompts/11-maintenance-tracker.md` | Standalone; becomes a module later |
| Insurance | TDC-Insurance ✎ | `prompts/12-insurance.md` | Running |

Each kickoff's first line attaches the repos it needs. Other repos are attached read-only, so the agent can look at them without changing them.

## Done

- [x] Repos created and public (2026-11-15 to 30); TDC-Office-Installer created.
- [x] Gateway running on TrueNAS (2026-11-29).
- [x] opendental-claude PR #1 and PR #2 merged.
- [x] Hygiene codes (2026-11-16), roles (2026-11-29), Anthropic BAA (2026-11-29).
- [x] Data folder named `dental-office-suite` (2026-12-01).
