# Daysheet on TrueNAS (the office server)

> **For a practice install, use the one-file install** (`tdc-office.yaml` in MULLET156/TDC-Office-Installer). It does all of this for you, and every key is entered in the Dashboard. This page is for running the Daysheet **on its own**, while it's being built or before the one-file install. See also "In the one-file install" at the end.

The Daysheet runs **inside the office**, on the TrueNAS box, next to the gateway and the Dental Dashboard (PLAN.md, "Where it runs"). It reads the real Open Dental only through the gateway on the same box, listens only on the NAS itself (`127.0.0.1:3101`), and updates itself from GitHub.

```
Office browsers ──► Dashboard (TrueNAS)
                        │ 127.0.0.1:3101, signed requests only
                   Daysheet (this app)
                        │ 127.0.0.1:8787, the "daysheet" key
                   gateway ──► Open Dental
```

- Staff only ever open the **Dashboard**. The Daysheet can't be reached from any other computer, and it answers only requests the Dashboard has signed.
- **Never point a tunnel or a port forward at 3101.**
- Read only. It keeps Open Dental answers in memory for up to a minute, never on disk. The `/config` folder holds only its settings (`.env`) and its downloaded updates (`code/`); the Daysheet has no `data/` folder because it saves nothing of its own.

You need:
- The **gateway on TrueNAS** already running (opendental-claude `docs/truenas.md`), and the `daysheet` key from its `module-keys.txt`.
- For staff to use it: the **Dashboard on TrueNAS** too. Until then you can still install the Daysheet and check it reaches Open Dental (step 4).

## 1. A folder for the Daysheet

In TrueNAS: **Datasets** → your apps pool → **Add Dataset**.
- Name: `tdc-daysheet`
- Dataset Preset: **Apps**

Note its path, for example `/mnt/tank/apps/tdc-daysheet`. Below, `/mnt/POOL/...` means that path.

## 2. Make the settings

In **System → Shell** (one line, with your path):

```sh
sudo docker run --rm --user 568:568 -v /mnt/POOL/apps/tdc-daysheet:/config ghcr.io/mullet156/tdc-dental-daysheet:latest node scripts/init.js /config
```

This writes `.env` in the folder: live stage, port 3101, the gateway at `http://127.0.0.1:8787`, and a new random `MODULE_SECRET`. Only the owner can read it.

Paste the Daysheet's gateway key into it:

```sh
sudo cat /mnt/POOL/apps/opendental-gateway/module-keys.txt
sudo nano /mnt/POOL/apps/tdc-daysheet/.env
```

Put the `daysheet` key after `GATEWAY_KEY=`. Save with **Ctrl+O, Enter**, exit with **Ctrl+X**.

## 3. Install the app

**Apps → Discover Apps → ⋮ (top right) → Install via YAML**. Name it `tdc-daysheet` and paste [`truenas/compose.yaml`](../truenas/compose.yaml) with the `volumes` line changed to your folder:

```yaml
services:
  tdc-daysheet:
    image: ghcr.io/mullet156/tdc-dental-daysheet:latest
    restart: unless-stopped
    network_mode: host
    user: "568:568"
    environment:
      TZ: America/Los_Angeles
      AUTO_UPDATE: "on"
      UPDATE_HOUR: "3"
    volumes:
      - /mnt/POOL/apps/tdc-daysheet:/config
```

Click **Save**. If TrueNAS says it can't download the image, make the package public once: **github.com/MULLET156?tab=packages → tdc-dental-daysheet → Package settings → Change visibility → Public** (the image holds code only, no settings or patient data).

## 4. Check it

Open the app's **logs**. You should see:
- `listening on http://127.0.0.1:3101/`, and
- a line with `"event":"stage_ok"`, `"stage":"live"` and `"fake":false`: it reached the real gateway with its key.

In **System → Shell**:

```sh
curl http://127.0.0.1:3101/health
```

answers `{"ok":true,"version":"…","contract":1}`.

Then check it against the module contract, the way the Dashboard will call it. This borrows the Dashboard's checker from GitHub for one run; nothing is installed. One line, with your path:

```sh
sudo docker run --rm --network host --user 568:568 -v /mnt/POOL/apps/tdc-daysheet:/config:ro -w /tmp node:22-alpine sh -c 'mkdir -p c/scripts c/lib && for f in scripts/check-module.js lib/env.js lib/sign.js; do wget -qO c/$f https://raw.githubusercontent.com/MULLET156/TDC-Dental-Dashboard/main/$f; done && node c/scripts/check-module.js http://127.0.0.1:3101 --env /config/.env'
```

It ends with **All required checks passed**. It only prints PASS/FAIL lines, never patient details.

## 5. Add it to the Dashboard

When the Dashboard runs on TrueNAS: **Settings → Modules → Add a module**
- id `daysheet`
- address `http://127.0.0.1:3101`
- **Secret**: the `MODULE_SECRET` from the Daysheet's `.env` (`sudo cat /mnt/POOL/apps/tdc-daysheet/.env`)

Then open the Dashboard: the **Today's schedule** and **Lab cases due before seat** tiles appear, and **Daysheet** is in the menu. Clinic days, closed dates and the time zone come from **Dashboard → Settings → Office**.

To change the secret later: run step 2 again with `--force` at the end (that replaces the whole `.env`, so paste the gateway key again), restart the app, and enter the new secret in the Dashboard.

## Updates

Nothing to do. Every merge into `main` builds a new image (`:main`); merging a new **version** publishes a release (after the tests pass) and the `:latest` image. At 3 am (`UPDATE_HOUR`) the Daysheet checks for a newer **regular release**, downloads it into `code/<version>` in your folder, checks it against the release's checksums and your settings, switches over, and confirms it answers within a minute. If anything fails it goes back to the version that was working and never tries that version again. The app log says what happened. A restart also checks after two minutes.

To stay on one version, set `UPDATE_PIN: "0.4.0"` in the YAML (it installs that version and stays), or `AUTO_UPDATE: "off"` to never download anything. To roll back by hand, set the image to a version (for example `ghcr.io/mullet156/tdc-dental-daysheet:0.3.0`) with `AUTO_UPDATE: "off"`, and delete the `code` folder.

## Troubleshooting

| What you see | What to do |
|---|---|
| Log: `Cannot start: MODULE_SECRET …` or `TDC_STAGE …` | Check `.env` (step 2). |
| Log: `Gateway check failed: … not responding` | Is the gateway app running? `curl http://127.0.0.1:8787/health` |
| Log: `Gateway check failed` about the key | Paste the `daysheet` key again (step 2). If you made new gateway keys with `--force`, every module needs its new one. |
| Log or page: stage doesn't match | The gateway's `/health` must say `"stage":"live"`; the Daysheet's `.env` says `TDC_STAGE=live`. |
| Dashboard says the module is down | The address must be `http://127.0.0.1:3101`, and the secret the same in both places. |
| Log: `update check failed` | Usually a short GitHub problem; it tries again the next night. The running version keeps working. |

## In the one-file install

Nothing on this page is needed there. How the Daysheet gets its settings (CONTRACT §8, §10):

| Where | What |
|---|---|
| `${TDC_DATA}/modules/daysheet` → `/config/shared` | Written by the Dashboard and the gateway: `module.env` (`MODULE_SECRET`, `GATEWAY_KEY`), `update.json`. The Daysheet writes `version.json` here. |
| `${TDC_DATA}/daysheet` → `/config` | The Daysheet's own folder: downloaded updates (`code/`). No `data/`, because the Daysheet saves nothing of its own. |

- **Keys:** the Daysheet reads `module.env` at startup and every 30 seconds, so a new or changed key works within half a minute, without a restart. Its values win over any `.env`. Neither value is ever logged or shown.
- **Switched off** in the Dashboard (no gateway key in `module.env`): pages and tiles say "switched off in the Dashboard" instead of an error. Until the Dashboard has written the secret, pages say the Daysheet is waiting for its settings.
- **Updates from the Dashboard:** every 30 seconds the Daysheet reads `update.json`, `{ "autoUpdate": true, "pin": null, "request": null }`:
  - `autoUpdate: false` turns off the nightly check.
  - `pin: "0.4.0"` installs exactly that version and stays on it; `pin: null` goes back to normal.
  - `request: "update-now"` checks right away; `"roll-back"` goes back to the version before (and won't return to the one it left). The request is cleared once done.
  - It writes `version.json`: `{ "running", "previous", "lastCheck", "result" }`, for the Dashboard to show.
  - `AUTO_UPDATE` or `UPDATE_PIN` set in the YAML win. `AUTO_UPDATE: "off"` means nothing is ever downloaded.
