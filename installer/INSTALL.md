# Install guide: Dental Office Suite

> **Status:** in use. First installed with this file on a real TrueNAS at Toledo Dental Care on 2026-12-01 (demo first, then the real Open Dental). Every step is also run end to end on demo data on every change.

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

**Gateway installed by hand in another folder** (for example an older `opendental-gateway` app, as at TDC): the install makes a fresh gateway in `dental-office-suite/gateway`. Delete the old app first (**Apps → Installed →** the app **→ Delete**), then enter the Open Dental keys in the wizard's **Open Dental** step. Keep the old folder for a week in case you need something from it, then delete it; it holds keys the new gateway doesn't use.

### 2. Copy the install file

1. Open https://github.com/MULLET156/dental-office-suite/blob/main/installer/tdc-office.yaml and click the **copy** button (two squares, top right of the file).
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
2. The browser warns about the certificate the first time. That's the office's own certificate: click **Advanced → Continue** for now, then trust it once on each PC, tablet and phone (**[Trust the office certificate](#trust-the-office-certificate-on-each-device)** below).
3. The first screen offers **Start fresh** or **Restore from a backup** (BACKUP.md). Start fresh asks for the setup code and the **owner account** (your name, login and password).
4. The wizard then walks through five steps. Each can be skipped and finished later (**Settings → Restart the setup wizard**):
   - **Practice:** name, clinic days, time zone.
   - **Open Dental:** two choices.
     - **Try it with the demo database:** a pretend practice with invented patients, already on the server. No keys needed: just your password. Every page then shows a **Demo data** badge, and nothing reaches a real chart. Good for a first look or for training. **Reset demo data** in **Settings → Connections** puts it back to the start.
     - **Connect to my Open Dental:** your password again, the two Open Dental keys, and the Open Dental API address if you use the API Service on the office server (e.g. `http://192.168.1.201:30223/api/v1`; leave it empty for Open Dental's cloud). The gateway tests them; **Settings → Status** shows a green light. Skip it if your gateway already has its keys.
     You can switch between them any time in **Settings → Connections**.
   - **Modules:** tick the ones to turn on (Daysheet, Treatment Finder, Treatment Planner, Smart Notes, Practice Numbers, Insurance, Lab Tracker, Office Tasks). Each gets its keys within a minute. You can turn more on later in **Settings → Modules and updates**.
   - **Staff:** add the rest of the team and their roles.
   - **HTTPS:** a proper certificate later (optional; the office's own one works meanwhile). **Settings → Office address** gives the Dashboard its own web address with a certificate every device already trusts.
5. For Treatment Planner, Smart Notes and Insurance, add the **Anthropic key** in **Settings → Connections**.
6. To dictate with the office mic, switch it on in Treatment Planner's or Smart Notes' own **Settings**. The speech service then downloads its speech model once (a few minutes).
7. Done. Staff log in at the same address.

## On any other Linux machine with Docker

1. Make the data folder, e.g. `sudo mkdir -p /srv/dental-office-suite`.
2. Download the file: `curl -LO https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/installer/tdc-office.yaml`
3. Edit the four things at the top (`nano tdc-office.yaml`); the data folder is `/srv/dental-office-suite`.
4. Start it: `sudo docker compose -f tdc-office.yaml up -d`
5. Open `https://<this machine's address>:3443` and follow step 4 above, then trust the office certificate on each device (next section).

## HR Portal (keep its key safe before you use it)

HR Portal holds staff records, so it keeps them **encrypted on disk** with a key the Dashboard makes when HR Portal is first switched on (`HR_KEY`). **Without that key the HR Portal files can't be read, even from a backup.** Before staff enter real records:

1. **Off-site copy of the data folder:** make sure the Dental Office Suite data folder goes off site every night (BACKUP.md, Choice A, B or C).
2. **The key, kept apart:** after switching HR Portal on, make a **settings backup** (Dashboard → Settings → Backup), which includes the key, and keep that file **off the NAS** (for example in the practice's password manager), with its passphrase.

### HR Portal: signed copies in the owner's folder (optional)

HR Portal can also save an **ordinary, unencrypted PDF copy** of each signed form in one folder of the owner's own share (at TDC `DOCTOR\HR\Signed files`). These copies include medical and pay forms, so **first check who can open that folder over Windows**: the folder's own permissions, not just the share. Then in TrueNAS, **Apps → dental-office-suite → Edit**, remove the `#` in front of the `/archive` line under `hr`, check the path, and Save. HR Portal runs as user 568 and needs to write in that one folder only. Without it, HR Portal says "Not connected" there and catches up by itself once the folder appears.

### HR Portal: sign-up from home (optional)

New hires can fill in their contact details on their own phone before day one. The page runs on the NAS in its own small network and stays **local** until you switch on its tunnel. It's the only part of the suite on the internet: only `/welcome` answers, it never asks for an SSN, bank or health details, and what's typed is locked on the phone before it's sent. The tunnel can reach that page and nothing else.

1. In Cloudflare (**Networking → Tunnels → Create a tunnel**, type *Cloudflared*; no Zero Trust setup needed), name it for example `tdc-forms`, and copy its **token**. Add one route, a **published application**: hostname `forms.<your domain>`, path `^/welcome`, service **HTTP** `localhost:3112`. Nothing else. Cloudflare makes the DNS record itself.
2. In TrueNAS, **Apps → dental-office-suite → Edit**. Under `forms-tunnel`, delete the line `profiles: ["forms"]`, and type the token in place of `TYPE-IT-IN-TRUENAS`. It stays on the NAS; never put it in a file, issue or chat. **Save.** Then **Apps → dental-office-suite → Update** (newest images): the sign-up page needs an HR Portal image from 2026-12-24 or later, and an older one stops at start with `Cannot find module`.
3. **Check from a phone on cell data** (Wi-Fi off): `https://forms.<your domain>/welcome` opens the sign-up page, and `https://forms.<your domain>/` or any other path says not found.
4. Enter `https://forms.<your domain>/welcome` in **HR Portal → Settings → Sign-up from home**; HR tests it before saving.

To switch it off again: put the `profiles: ["forms"]` line back (or stop the tunnel in Cloudflare).

## Optional: scanned insurance cards from Open Dental Imaging

Insurance can show a patient's scanned insurance card. The gateway reads it from Open Dental's images folder (Setup → Data Paths; at TDC `\\OPENDENTAL\OpenDentImages`), **read-only**, and only for the patient asked about. Without this, everything else works; Insurance just says the images folder isn't set.

1. On the Open Dental server, make a Windows user only for this (for example `odimages-read`) with **Read** on that share and nothing more. Steps: [opendental-claude docs/truenas.md, "Optional: scanned insurance cards"](https://github.com/MULLET156/opendental-claude/blob/main/docs/truenas.md#optional-scanned-insurance-cards-from-open-dental-imaging).
2. In TrueNAS, **Apps → dental-office-suite → Edit**, and remove the `#` in front of the three `od-images` parts of the file: the `od-images:` volume at the top, and the gateway's `OD_IMAGES_DIR` and `od-images` lines. Change the share name if yours differs.
3. Type that Windows user's password in place of `TYPE-IT-IN-TRUENAS`, there in TrueNAS. It stays on the NAS; never put it in a file, issue or chat.
4. **Save.** Check: Insurance → a patient with a scanned card → **From Imaging** opens the card.

## Using it from outside the office (Tailscale)

The Dashboard is never put on the internet. Staff reach it from home through **Tailscale**, which is end-to-end encrypted (Tailscale can't read the traffic). Nothing opens on the router.

1. In TrueNAS, **Apps → Discover Apps → Tailscale → Install**. Use **host network**, sign it in to the practice's Tailscale account (an auth key from the Tailscale admin page), and **don't advertise any routes** (home networks often use the same `192.168.1.x` as the office).
2. In the Tailscale admin page, **Machines**: note this server's address (starts with `100.`).
3. In the Tailscale **access rules**, allow only that address and **port 3443** (the Dashboard). Never the gateway (8787), a module port (31xx), Open Dental or any other office machine.
4. In the Dashboard, **Settings → Office address → away address**: enter that `100.` address. The Dashboard gives it a second name (at TDC `remote.toledodentalcare.app`) on the same trusted certificate.
5. On a phone or laptop: install Tailscale, sign in to the practice's account, then open the away address with `:3443`, and log in to the Dashboard as usual.

## Trust the office certificate on each device

Do this once per PC, tablet and phone. Until you do, the browser shows a "Your connection is not private" warning. (Skip this if you set up **Settings → Office address**: the Dashboard then has its own web address, such as `https://office.yourpractice.com:3443`, with a Let's Encrypt certificate every device trusts on its own. TDC uses this since 2026-12-07.)

On the device, open `https://<server address>:3443/office-ca.crt`. The first time, the browser warns: click **Advanced → Continue** (Chrome and Edge) or **Show Details → visit this website** (Safari). A file called **Office-CA.crt** downloads. It's a public certificate, with no password or key in it.

- **Windows** (Chrome and Edge): double-click the file → **Install Certificate** → **Local Machine** → **Place all certificates in the following store** → **Browse** → **Trusted Root Certification Authorities** → **Next → Finish**.
- **iPads and phones, the easy way:** on a computer, open **Settings → Status** (or the setup wizard's HTTPS step) and point the iPad's or phone's camera at the QR code there. It opens the link above.
- **iPhone / iPad:** open the link in **Safari** → **Allow**. Then **Settings → General → VPN & Device Management → Office local CA → Install**, then **Settings → General → About → Certificate Trust Settings** → turn on **Office local CA**.
- **Android:** **Settings → Security (or Security & privacy) → More security settings → Encryption & credentials → Install a certificate → CA certificate** → **Install anyway** → pick the file.
- **Mac:** double-click the file → **Keychain Access** puts it in **login**. Double-click **Office local CA** → **Trust → When using this certificate: Always Trust**.

Close and reopen the browser, then open `https://<server address>:3443`. No warning means it worked. The office certificate is good for 10 years; the server's own certificate renews itself every year without touching the devices again.

## Good to know

- **Only the Dashboard is reachable** from office PCs. The gateway, the modules and the speech service answer only inside the machine.
- **Saving to patients:** Treatment Planner, Smart Notes, Insurance and the Daysheet's Plan BWX/FMX save to any patient after Confirm. To try one on a test patient first, add `WRITE_PATNUMS: "<test patient's number>"` under that part's `environment:` in the file, and put it back to `"all"` (or remove it, for Smart Notes) when you're happy.
- **Updates are automatic** at 3 am. UPDATE.md covers pausing, pinning and rolling back.
- **Changing the data folder later:** remove the app, then install it again with the new folder. (Docker remembers the folder from the first install.)
- **Outside the office:** Tailscale, to the Dashboard only ("Using it from outside the office" below). The one exception is HR Portal's sign-up page, through its own tunnel, off until you switch it on. Never open a port on the router.
