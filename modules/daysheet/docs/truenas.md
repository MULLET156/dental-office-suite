# Daysheet on TrueNAS (the office server)

> **Install the suite with [INSTALL.md](https://github.com/MULLET156/dental-office-suite/blob/main/installer/INSTALL.md)** (the one-file install, which includes the Daysheet). This page installs the Daysheet **by hand** in **the same folders** (PLAN.md, "The data folder"), so the one-file install takes over later without moving anything.

The Daysheet runs **inside the office**, on the TrueNAS box, next to the gateway and the Dental Dashboard. It reads the real Open Dental only through the gateway on the same box, listens only on the NAS itself (`127.0.0.1:3101`), and updates itself from GitHub.

```
Office browsers ──► Dashboard (TrueNAS)
                        │ 127.0.0.1:3101, signed requests only
                   Daysheet (this app)
                        │ 127.0.0.1:8787, the "daysheet" key
                   gateway ──► Open Dental
```

- Staff only ever open the **Dashboard**. The Daysheet can't be reached from any other computer, and it answers only requests the Dashboard has signed.
- **Never point a tunnel or a port forward at 3101.**
- Read only. It keeps Open Dental answers in memory for up to a minute, never on disk.
- **Every key is entered in the Dashboard** (Settings → Modules). Nobody edits a settings file for the Daysheet.

## The folders

Inside the suite's data folder, `/mnt/<pool>/dental-office-suite` (its own encrypted TrueNAS dataset, preset **Apps**; the gateway's guide makes it). Below, **`<pool>`** is your pool's name, the one thing to fill in. (Already set up in `/mnt/<pool>/tdc-office`, the old default name? Keep it and use that name below: only the name changed, not what's inside.)

| Folder on the NAS | In the Daysheet | What's in it |
|---|---|---|
| `/mnt/<pool>/dental-office-suite/daysheet` | `/config` | Downloaded updates (`code/`). No `data/`: the Daysheet saves nothing of its own. |
| `/mnt/<pool>/dental-office-suite/module-settings/daysheet` | `/config/shared` | Written by the Dashboard and the gateway: `module.env` (the Daysheet's secret and gateway key), `update.json`. The Daysheet writes `version.json` here. |

You need the **gateway** and the **Dashboard** on TrueNAS, using the same `dental-office-suite` folder.

## 1. Make the two folders

In **System → Shell** (one line, with your pool name):

```sh
sudo mkdir -p /mnt/<pool>/dental-office-suite/daysheet /mnt/<pool>/dental-office-suite/module-settings/daysheet && sudo chown 568:568 /mnt/<pool>/dental-office-suite/daysheet /mnt/<pool>/dental-office-suite/module-settings/daysheet
```

(If the Dashboard already made `module-settings/daysheet`, that's fine.)

## 2. Install the app

**Apps → Discover Apps → ⋮ (top right) → Install via YAML**. Name it `tdc-daysheet` and paste [`truenas/compose.yaml`](../truenas/compose.yaml) with `<pool>` filled in (twice):

```yaml
services:
  tdc-daysheet:
    image: ghcr.io/mullet156/dental-office-suite/daysheet:latest
    restart: unless-stopped
    network_mode: host
    user: "568:568"
    environment:
      TZ: America/Los_Angeles
      PORT: "3101"
      GATEWAY_URL: http://127.0.0.1:8787
    volumes:
      - /mnt/<pool>/dental-office-suite/daysheet:/config
      - /mnt/<pool>/dental-office-suite/module-settings/daysheet:/config/shared
```

Click **Save**. If TrueNAS says it can't download the image, make the package public once: **github.com/MULLET156?tab=packages → tdc-dental-daysheet → Package settings → Change visibility → Public** (the image holds code only, no settings or patient data).

The log says `Waiting for the Dashboard to write its module settings`. That's expected until step 3.

## 3. Switch it on in the Dashboard

**Dashboard → Settings → Modules → Daysheet** (address `http://127.0.0.1:3101`):
- Switch it **on**. The Dashboard makes the Daysheet's secret.
- The gateway key arrives by itself when the gateway uses the same `module-settings` folder. If the Dashboard shows a **Gateway key** box for the Daysheet instead, paste the `daysheet` key from the gateway's `module-keys.txt` (`sudo cat /mnt/<pool>/dental-office-suite/gateway/module-keys.txt`).

Within 30 seconds, no restart needed, the Daysheet's log shows `settings_changed` and then a line with `"event":"opendental_ok"` and `"opendental":"real"` (or `"demo"` if the gateway uses the demo Open Dental): it reached the gateway with its key. The **Today's schedule** and **Lab cases due before seat** tiles appear on the Dashboard, and **Daysheet** is in the menu. Clinic days, closed dates, the time zone and provider colours come from **Dashboard → Settings → Office** and **Providers**.

Switched **off** in the Dashboard, the Daysheet's pages say so (no error), and it asks nothing of Open Dental.

## 4. Check it

In **System → Shell**:

```sh
curl http://127.0.0.1:3101/health
```

answers `{"ok":true,"version":"…","contract":1}`.

Then check it against the module contract, the way the Dashboard calls it. This borrows the Dashboard's checker from GitHub for one run and reads the Daysheet's secret from its `module.env`; nothing is installed. One line, with your pool name:

```sh
sudo docker run --rm --network host --user 568:568 -v /mnt/<pool>/dental-office-suite/module-settings/daysheet:/s:ro -w /tmp node:22-alpine sh -c 'mkdir -p c/scripts c/lib && for f in scripts/check-module.js lib/env.js lib/sign.js; do wget -qO c/$f https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/dashboard/$f; done && node c/scripts/check-module.js http://127.0.0.1:3101 --env /s/module.env'
```

It ends with **All required checks passed**. It only prints PASS/FAIL lines, never patient details.

## Updates

Nothing to do. Every merge into `main` builds a new image (`:main`); merging a new **version** publishes a release (after the tests pass) and the `:latest` image.

At 3 am (`UPDATE_HOUR`) the Daysheet checks for a newer **regular release**, downloads it into `code/<version>` in its folder, checks it against the release's checksums and its settings, switches over, and confirms it answers within a minute. If anything fails it goes back to the version that was working and never tries that version again. The app log says what happened. A restart also checks after two minutes.

**From the Dashboard** (Settings → Updates; CONTRACT §10), through `update.json`, checked every 30 seconds:
- automatic updates on or off;
- **pin** a version: it installs exactly that version and stays on it; clear the pin to go back to normal;
- **Update now**, or **Roll back** to the version before (it won't return to the one it left).

The Daysheet writes `version.json` (running, previous, last check, result) for the Dashboard to show. `AUTO_UPDATE` or `UPDATE_PIN` in the YAML win over the Dashboard: `AUTO_UPDATE: "off"` means it never downloads anything, and `UPDATE_PIN: "0.4.1"` stays on that version.

## Troubleshooting

| What you see | What to do |
|---|---|
| Log: `Waiting for the Dashboard to write its module settings` | Switch the Daysheet on in Dashboard → Settings → Modules (step 3). Check the second `volumes` line points at `module-settings/daysheet`. |
| Pages: "switched off in the Dashboard" | Switch it on there, or the gateway key hasn't arrived yet (step 3). |
| Log: `Cannot start: TDC_STAGE (retired) …` or `TDC_DEMO_ONLY must be …` | Remove `TDC_STAGE` and `TDC_DEMO_ONLY` from the YAML: the office needs neither. |
| Log: `Gateway check failed: … not responding` | Is the gateway app running? `curl http://127.0.0.1:8787/health` |
| Log: `Gateway check failed` about the key | Paste the `daysheet` key again in the Dashboard (step 3). If you made new gateway keys, every module needs its new one. |
| Page: "only works with the demo Open Dental" | Remove `TDC_DEMO_ONLY` from the YAML: that's for test copies. |
| Page: "not connected to an Open Dental yet" | Connect the gateway in Dashboard → Settings → Connections (demo or your Open Dental). |
| Dashboard says the module is down | The address must be `http://127.0.0.1:3101`. |
| Log: `can't write to /config/shared` | The second folder must be owned by 568 (step 1); the Dashboard won't see `version.json` until it is. |
| Log: `update check failed` | Usually a short GitHub problem; it tries again the next night. The running version keeps working. |

## Without the Dashboard (testing only)

To try the Daysheet before the Dashboard is installed, give it its own settings file. Leave out the second `volumes` line. Then run:

```sh
sudo docker run --rm --user 568:568 -v /mnt/<pool>/dental-office-suite/daysheet:/config ghcr.io/mullet156/dental-office-suite/daysheet:latest node scripts/init.js /config
sudo nano /mnt/<pool>/dental-office-suite/daysheet/.env
```

Paste the `daysheet` gateway key after `GATEWAY_KEY=` (**Ctrl+O, Enter**, **Ctrl+X**). Remove that `.env` once the Dashboard manages the Daysheet. Its `module.env` wins over `.env` anyway.
