# Ryan's checklist

*Agents: this file is for Ryan. Your instructions are in CLAUDE.md and your kickoff message.*

Updated 2026-12-17.

## Next, in order

- [ ] **Open Dental backup (urgent):** its newest backup copy is from Nov 13. Start the **VM Backups agent** on the office PC **DOCTOR** (Claude desktop app, Computer use on, Remote Desktop to the VMs) with its message and the 3 Open Dental script files. Open Dental first, then Romexis, then DEXIS; it ends with a skill for the Windows 11 rebuild.
- [ ] **Settings backup now:** Dashboard → Settings → Backup, with a passphrase kept in your password manager; save the file off the server. Make another after staff logins are in.
- [ ] **Backblaze cleanup** (sign in at backblaze.com; Claude can do the clicks): delete the old unencrypted folders at the top of bucket `TDC-TrueNas` (DEXIS, IMAGES, OPENDENTAL, ROMEXIS; leave `tdcpool/`), and set **Keep prior versions for 30 days**.
- [ ] **Staff logins:** when the Dashboard's **Settings → Users** is in (#210, its next job), add Christy, Hailey, Rayanne, Megan and yourself with their modules and Open Dental provider. Everyone else is a temp.
- [ ] **Old gateway folder:** the install made a fresh gateway (2026-12-01). Delete the old `opendental-gateway` folder on the TrueNAS (it holds the old `module-keys.txt`) when you're happy.
- [ ] **Flex:** ask Flex what **VerifySync** (benefit injection into Open Dental) would cost; it's greyed out on your plan. Automatic verification (5 days ahead, 8 pm) and the summary in appointment notes are on.
- [ ] **Add the Anthropic key as a GitHub secret** so Treatment Planner, Smart Notes and Insurance test the real Claude on every change: **MULLET156/dental-office-suite** → Settings → Secrets and variables → Actions → New repository secret, name `ANTHROPIC_API_KEY`.

## Later

- [ ] **Windows 11 rebuild** of the three VMs (next month or so): use the VM Backups agent's skill to set the backups up again.
- [ ] **Home TrueNAS:** move it to TrueNAS 27, then replicate the office pool to it (VM disks included).
- [ ] **TrueNAS updates** at a quiet time: the system update and the Tailscale app update.
- [ ] **Tailscale:** ask your HIPAA adviser to confirm Tailscale's "not a business associate" position.
- [ ] **Old GitHub repos** (TDC-Office-Plan, TDC-Dental-Dashboard, … and lab-tracker): archived and read-only. Nothing running uses them; they only hold old issue history that the plan and code comments still link to. Keep them archived, or make them private.
- [ ] **Insurance phase 2** (a live eligibility service): tabled 2026-12-15; Insurance works with Flex instead.

## Keeping agents in line

- After a plan change, or every few days, send each running agent the one word **`sync`**. It catches up on the plan and the other agents, fixes mismatches, tidies its STATUS row, and tells you only the decisions it needs from you.
- Agents **merge their own pull requests** once the automatic tests pass. You don't review each one. Watch STATUS.md and try the apps.
- To pick an agent back up later: open its session again, or start a new one with its kickoff message plus "Continue from STATUS.md."

## Rules to keep

- Everything on GitHub is public: never paste patient details, keys or passwords into an agent chat, an issue or a repo. Keys go into the Dashboard's Settings pages.
- Anything new that writes to Open Dental is tested on **PatNum 8133** first.
- Hostinger keeps only the Supply Room and Office Tasks web apps. No Open Dental data goes there.

## Agents and their kickoffs

| Agent | Where it works (✎ = it changes this) | Kickoff | State |
|---|---|---|---|
| Plan | `plan/` ✎ | — | Running |
| Connector | opendental-claude ✎ | `prompts/1-connector.md` | Running |
| Dental Dashboard | `dashboard/` ✎ | `prompts/2-dashboard.md` | Running; next: Settings → Users |
| Dental Daysheet | `modules/daysheet/` ✎ | `prompts/3-daysheet.md` | Running |
| Treatment Finder | `modules/finder/` ✎ | `prompts/4-treatment-finder.md` | Running |
| Treatment Planner (was Voice Charting) | `modules/planner/` + `services/speech/` ✎ | `prompts/5-treatment-planner.md` | Running |
| Practice Numbers | `modules/numbers/` ✎ | `prompts/6-practice-numbers.md` | Running |
| Installer | `installer/` ✎ | `prompts/7-installer.md` | Running |
| Shared Design | `plan/` design files ✎ and the standalone apps' design | `prompts/8-shared-design.md` | Running |
| Supply Room | TDC-Supply-Room ✎ (Hostinger) | `prompts/9-supply-room.md` | Standalone through 2026 |
| Lab Tracker | `modules/lab/` ✎ | `prompts/10-lab-tracker.md` | Running; the Hostinger app is retired |
| Office Tasks | `modules/tasks/` ✎ and TDC-Office-Tasks (Hostinger) | `prompts/11-office-tasks.md` | Module running; Hostinger app still in use |
| Insurance | `modules/insurance/` ✎ | `prompts/12-insurance.md` | Running; next: Verify in Flex, Flex Home widget |
| Smart Notes | `modules/notes/` ✎ | `prompts/13-smart-notes.md` | Running |
| TrueNAS connector | truenas-claude ✎ | (its own repo's CLAUDE.md) | Running; next: restore-test delete, excludes (truenas-claude#20) |
| VM Backups | the Windows VMs, from DOCTOR | the message from the Plan agent (2026-12-15) | To start |

## Done

- [x] Repos created and public (2026-11-15 to 30); combined into **dental-office-suite** (2026-12-12), old repos archived.
- [x] Gateway running on TrueNAS (2026-11-29); the suite installed with the one file in the `dental-office-suite` dataset (2026-12-01), on the real Open Dental.
- [x] Dashboard at **https://office.toledodentalcare.app:3443** (Let's Encrypt, 2026-12-07), and from home through **Tailscale** at **https://remote.toledodentalcare.app:3443** (2026-12-11).
- [x] Treatment Planner and Insurance Confirm tested on PatNum 8133, then widened to all patients (2026-12-02); Daysheet's Plan BWX/FMX (2026-12-04); Treatment Planner Option B + Undo (2026-12-13).
- [x] Office mic speech service (local, no outside service) replaces Wispr Flow for dictation.
- [x] Lab Tracker and Office Tasks are suite modules (2026-12-12); Supply Room tiles show on Home.
- [x] TrueNAS snapshots (hourly 2 days, daily 30 days) and **encrypted Backblaze B2** backups of `POOL/BACKUP` and `POOL/DATA` nightly; restore from Backblaze proven (2026-12-15).
- [x] Flex: address in Settings → Connections, Open in Flex on patients across the suite, Flex in the side rail (2026-12-16).
- [x] Hygiene codes (2026-11-16), roles (2026-11-29), Anthropic BAA (2026-11-29), Backblaze BAA (2026-12-15).
