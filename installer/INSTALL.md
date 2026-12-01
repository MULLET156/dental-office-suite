# Installing Dental Office Suite

> **Status:** ready to try. Every step was run end to end on fake data, but not yet on a real TrueNAS. Screenshots come from the first real install.

You need:
- a **TrueNAS SCALE** box (25.04 or newer) in the office, or any Linux machine with Docker (Docker Engine 26 or newer);
- the **Open Dental API keys**: the developer key (Open Dental developer portal) and the office's customer key (in Open Dental: **Setup → Advanced Setup → API**). You type them into the Dashboard at the end, not into any file.

Nothing is installed on the office PCs or tablets: staff use a web browser.

## On TrueNAS

### 1. Make the data folder

1. **Datasets →** click your pool (the top line, e.g. `POOL`) **→ Add Dataset**.
2. **Name:** `dental-office-suite`. **Dataset Preset:** Apps. Under **Encryption**, untick **Inherit** and tick **Encryption**, **Encryption Type: Key**. **Save**, then **Export Key** and keep it on paper or a USB stick, not on the TrueNAS. Encryption lets the off-site backup stay unreadable to anyone without that key (BACKUP.md).
   Its full path is now `/mnt/POOL/dental-office-suite` (with your pool's name in place of `POOL`).

Everything Dental Office Suite keeps goes in this one folder, in the same subfolders whether a part was set up by hand earlier or by this file (PLAN.md, "The data folder"). **Already have the Open Dental gateway on this TrueNAS?** If you set it up with the Connector's TrueNAS guide, it's already in `dental-office-suite/gateway`. Skip making the dataset, and point the file at that same dataset: the gateway keeps its settings and Open Dental keys, and you can skip the Open Dental step in the wizard. The same goes for a Dashboard, Daysheet or Practice Numbers installed by hand there. **Stop and delete those hand-installed apps first** (**Apps → Installed →** the app **→ Delete**; the data stays in the dataset), or the two would fight over the same ports. BACKUP.md says how to back it up.

### 2. Copy the install file

1. Open https://github.com/MULLET156/TDC-Office-Installer/blob/main/tdc-office.yaml and click the **copy** button (two squares, top right of the file).
2. Paste it into Notepad and change the four things at the top:
   1. **The data folder:** the `device:` line, e.g. `device: /mnt/POOL/dental-office-suite`.
   2. **The port:** leave `3443` unless something else on the box uses it.
   3. **The time zone:** e.g. `America/Los_Angeles`, `America/Denver`, `America/Chicago`, `America/New_York`.
   4. **A setup code you choose:** between the quotes on the `setup_code` line, e.g. `setup_code: &setup_code "blue-otter-42"`. At least 8 characters; you'll type it once on the Dashboard's first screen. It protects the few minutes before the owner account exists: without it, anyone on the office network who opened the Dashboard first could make themselves the owner. (Leave it `""` and the Dashboard makes one up: copy it from **Apps → dental-office-suite → Logs**.)

### 3. Install it

1. In TrueNAS: **Apps → Discover Apps → ⋮ (top right) → Install via YAML**.
2. **Name:** `dental-office-suite`. Paste the file from Notepad. **Save.**
3. Wait until **Apps → Installed** shows `dental-office-suite` as **Running** (a few minutes the first time, while it downloads).

### 4. Open the Dashboard and run the setup wizard

1. On an office PC, open `https://<the TrueNAS address>:3443`, e.g. `https://192.168.1.20:3443`, and enter your setup code.
2. The browser warns about the certificate the first time. That's the office's own certificate: the wizard shows how to trust it once on each PC, tablet and phone (with a QR code for phones).
3. The first screen offers **Start fresh** or **Restore from a backup** (BACKUP.md). Start fresh asks for the setup code and the **owner account** (your name, login and password).
4. The wizard then walks through five steps. Each can be skipped and finished later (**Settings → Restart the setup wizard**):
   - **Practice:** name, clinic days, time zone.
   - **Open Dental:** two choices.
     - **Try it with the demo database:** a pretend practice with invented patients, already on the server. No keys needed: just your password. Every page then shows a **Demo data** badge, and nothing reaches a real chart. Good for a first look or for training. **Reset demo data** in **Settings → Connections** puts it back to the start.
     - **Connect to my Open Dental:** your password again, the two Open Dental keys, and the Open Dental API address if you use the API Service on the office server (e.g. `http://192.168.1.201:30223/api/v1`; leave it empty for Open Dental's cloud). The gateway tests them; **Settings → Status** shows a green light. Skip it if your gateway already has its keys.
     You can switch between them any time in **Settings → Connections**.
   - **Modules:** tick the ones to turn on (Daysheet, Treatment Finder, Practice Numbers, Voice Charting). Each gets its keys within a minute. Leave **Insurance** off for now: its access to Open Dental isn't ready yet (opendental-claude#54).
   - **Staff:** add the rest of the team and their roles.
   - **HTTPS:** a proper certificate later (optional; the office's own one works meanwhile).
5. For Voice Charting (and Insurance, later), add the **Anthropic key** in **Settings → Connections**.
6. Done. Staff log in at the same address.

## On any other Linux machine with Docker

1. Make the data folder, e.g. `sudo mkdir -p /srv/dental-office-suite`.
2. Download the file: `curl -LO https://raw.githubusercontent.com/MULLET156/TDC-Office-Installer/main/tdc-office.yaml`
3. Edit the four things at the top (`nano tdc-office.yaml`); the data folder is `/srv/dental-office-suite`.
4. Start it: `sudo docker compose -f tdc-office.yaml up -d`
5. Open `https://<this machine's address>:3443` and follow step 4 above.

## Good to know

- **Only the Dashboard is reachable** from office PCs. The gateway and the modules answer only inside the machine.
- **Updates are automatic** at 3 am. UPDATE.md covers pausing, pinning and rolling back.
- **Changing the data folder later:** remove the app, then install it again with the new folder. (Docker remembers the folder from the first install.)
- **Outside use (later):** a Cloudflare Tunnel to the Dashboard only, behind Cloudflare Access. It's in the file, switched off.
