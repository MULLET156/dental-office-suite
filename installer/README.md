# TDC Office Installer

The one-file install for the **TDC Office** suite: the Dental Dashboard, its modules and the Open Dental gateway, all in Docker on one machine in the office.

- **`tdc-office.yaml`**: the file you paste into TrueNAS (or run with `docker compose`). At the top you set three things: the data folder, the Dashboard's port and the time zone. Everything else is set in the Dashboard's setup wizard.
- **[INSTALL.md](INSTALL.md)**: how to install it, TrueNAS first.
- **[BACKUP.md](BACKUP.md)**: backing up and restoring.
- **[UPDATE.md](UPDATE.md)**: how updates work, rolling back.
- **[TROUBLESHOOTING.md](TROUBLESHOOTING.md)**: common problems and fixes.

## What's in the file today

| Part | Image | Address (this machine only, except the Dashboard) |
|---|---|---|
| Dental Dashboard | `ghcr.io/mullet156/tdc-dental-dashboard` | `https://<machine>:3443` (office network) |
| Open Dental gateway | `ghcr.io/mullet156/opendental-claude` | `127.0.0.1:8787` |
| Dental Daysheet | `ghcr.io/mullet156/tdc-dental-daysheet` | `127.0.0.1:3101` |
| Practice Numbers | `ghcr.io/mullet156/tdc-practice-numbers` | `127.0.0.1:3104` |
| Voice Charting (held back until published) | `ghcr.io/mullet156/tdc-voice-charting` | `127.0.0.1:3103` |
| Cloudflare Tunnel (off) | `cloudflare/cloudflared` | outside use, later |

Voice Charting is in the file but held back until its first version is published (it's waiting for a live test on test patient 8133); the test builds it from its pull request meanwhile. Treatment Finder is added when its image exists.

## Not ready for an office yet

The file follows the plan (CONTRACT §10 in [TDC-Office-Plan](https://github.com/MULLET156/TDC-Office-Plan)), but a fresh install only works end to end once the other agents finish these:

- the Dashboard's setup wizard and module switches: TDC-Dental-Dashboard#12, backup: #13;
- the gateway taking its Open Dental keys from the Dashboard and making module keys itself: opendental-claude#25, backup: #26;

(The Daysheet and Practice Numbers already read their keys from `/config/shared/module.env`.) Until then, keep TDC's TrueNAS on the separate apps it runs now.

## How to test (on a computer with Docker)

The test runs the whole file with **fake data** (the demo gateway), never the real Open Dental.

1. Install Docker (on Windows: Docker Desktop, then use its WSL terminal for these commands) and Node.js 22.
2. Get this repo and opendental-claude side by side:
   ```
   git clone https://github.com/MULLET156/TDC-Office-Installer
   git clone https://github.com/MULLET156/opendental-claude
   cd TDC-Office-Installer
   ```
3. Check the file: `npm test`. Every line should say `ok`.
4. Start it on fake data:
   ```
   mkdir -p /tmp/tdc-data
   CI_DATA=/tmp/tdc-data OD_SRC=$PWD/../opendental-claude docker compose -f tdc-office.yaml -f test/compose.ci.yaml up -d
   node test/smoke.js
   ```
   You should see `ok` for the gateway, Daysheet, Numbers, Dashboard and the Dashboard's first page. Then open `https://localhost:3443` (accept the certificate warning) to see the setup page.
5. Stop it: the same `docker compose ...` line with `down -v` in place of `up -d`.

GitHub runs the same test on every pull request and every night (Actions tab, "Whole install on fake data").
