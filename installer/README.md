# TDC Office Installer

The one-file install for the **TDC Office** suite: the Dental Dashboard, its modules and the Open Dental gateway, all in Docker on one machine in the office.

- **`tdc-office.yaml`**: one Docker Compose file. Run it with `docker compose` on any Docker host, or paste it into TrueNAS SCALE (**Apps → Discover Apps → ⋮ → Install via YAML**). At the top you set four things: the data folder, the Dashboard's port, the time zone and a setup code you choose. Everything else is set in the Dashboard's setup wizard.
- **[INSTALL.md](INSTALL.md)**: how to install it, with Docker on any machine, and on TrueNAS step by step.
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
| Voice Charting | `ghcr.io/mullet156/tdc-voice-charting` | `127.0.0.1:3103` |
| Cloudflare Tunnel (off) | `cloudflare/cloudflared` | outside use, later |

Treatment Finder is added when its image exists. Voice Charting writes only to test patient 8133 until Ryan says otherwise (`WRITE_PATNUMS` in the file).

## Ready to try

Every part the install needs is built: the Dashboard's setup wizard, module switches, Updates page and backup, and the gateway taking its keys from the Dashboard and making module keys itself. A fresh install was run end to end on fake data (wizard → Open Dental keys → modules on → keys made → module pages open → settings backup).

**Not yet tried on a real TrueNAS.** The first install at TDC is the real test. If a part doesn't start, its log (Apps → tdc-office → Logs) and TROUBLESHOOTING.md are the place to start.

## How to test (on a computer with Docker)

The test runs the whole file with **invented data only**, never a real Open Dental, and every module set to refuse anything but demo data (`TDC_DEMO_ONLY=on`). It uses opendental-claude's demo gateway until the shared demo Open Dental image is published (opendental-claude#42).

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
