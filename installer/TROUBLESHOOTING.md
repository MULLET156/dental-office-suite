# Troubleshooting

Start with **Dashboard → Settings → Status**: a green or red light for each part, whether Open Dental is reachable, versions, the certificate and the last backup. Most problems show up there first.

On TrueNAS, each part's own messages are under **Apps → dental-office-suite → (the part) → Logs**. They never contain patient details or keys, so they're safe to send to the developer.

## The Dashboard won't open

| What you see | What to do |
|---|---|
| "This site can't be reached" | Check the address: `https://`, the TrueNAS address and `:3443` (e.g. `https://192.168.1.20:3443`). On TrueNAS, check **Apps → Installed** shows `dental-office-suite` as **Running**. |
| "Your connection is not private" / certificate warning | That device doesn't trust the office's own certificate yet. Open `https://<address>:3443/office-ca.crt` on it and follow the steps on the Dashboard's setup page (once per device). |
| The app won't start on TrueNAS, with "no such file or directory" | The data folder at the top of `tdc-office.yaml` doesn't exist, or is spelled differently from the dataset. Fix the `device:` line (INSTALL.md step 2). |
| Changed the data folder, but the old one is still used | Docker remembers the folder from the first install. Remove the app (data stays), then install it again with the new folder. |
| "Permission denied" in the logs | The data folder must be owned by TrueNAS's **apps** user (568). Use the **Apps** dataset preset (INSTALL.md step 1), or **Datasets →** the folder **→ Permissions → Edit**, user and group `apps`. |
| Port 3443 is in use | Something else on the box uses it. Change the port at the top of the file (e.g. `"3444"`) and save. |

## Open Dental

| What you see | What to do |
|---|---|
| Status: **Open Dental: wrong key** | Re-enter the developer and customer keys in **Settings → Connections** and press **Test**. The customer key is in Open Dental under the API setup; a new one is made there if it was changed. |
| Status: **Open Dental: unreachable** right after choosing **Try it with the demo database** | The demo's part of the install isn't running: **Apps → dental-office-suite** should show it running; restart the app. |
| Status: **Open Dental: unreachable** | Open Dental's API service isn't answering. Check the Open Dental server is on and its API service is running, then **Test** again. |
| Status: **Open Dental: not set** | The keys haven't been entered yet: **Settings → Connections**. |
| Every page shows a **Demo data** badge | The gateway is connected to the demo Open Dental, not yours. **Settings → Connections →** choose **Connect to my Open Dental**, enter the keys and press **Test**. |
| A module page says it only works with **demo data** | That module was started as a test copy (`TDC_DEMO_ONLY`). The office file never sets it: put `tdc-office.yaml` back to the original lines. |

## Modules

_After switching between the demo and your real Open Dental (Settings → Connections), every module re-checks within about 30 seconds on its own; no restart is needed._

| What you see | What to do |
|---|---|
| A module's tile says **Not responding** | **Settings → Status**: is its light red? Restart the app. If it stays red, check that module's **Logs**. |
| A module is missing from the menu | It's switched off: **Settings → Modules and updates**, turn it on. It gets its key and starts within a minute. |
| A module says **Not set up** | It hasn't got its key yet. Wait a minute after turning it on; if it stays, turn it off and on again in **Settings → Modules and updates**. |
| Treatment Planner, Smart Notes or Insurance: **Draft** shows an error about Claude | The Anthropic key is missing or wrong: **Settings → Connections**, enter it and press **Test**. |
| The mic button does nothing, or says speech is off | The office mic is switched off: turn it on in that module's own **Settings**. The first time, the speech service downloads its model; give it a few minutes. |
| Patient pages say **paused** for a few minutes after a restart | The module started before the gateway was ready. It checks again on its own and clears; if it stays, check **Settings → Status** for Open Dental. |
| Supply Room tiles are missing | It's a separate app on Hostinger: **Settings → Other apps**, check its address and tile token. |
| A part just added to the install keeps restarting, and its **Logs** say `Cannot find module` | Its image is older than the install file. TrueNAS **Apps → dental-office-suite → Update** pulls the newest images (UPDATE.md). |
| Office Tasks or HR Portal isn't on the home page | Turn it on in **Settings → Modules and updates**; HR Portal also has to be given to each person in **Settings → People**. |

## Updates and backups

- **Something broke after last night's update:** **Settings → Modules and updates →** that part **→ Details → Roll back** (UPDATE.md).
- **Restore says the passphrase is wrong, or the backup is too new:** BACKUP.md, "If something goes wrong".

## Sending a problem to the developer

Include: what you clicked, what you saw (a screenshot is fine, but **not** one showing patient names), the time it happened, and the part's version from **Settings → Status**. Never send keys, passwords or the backup passphrase.
