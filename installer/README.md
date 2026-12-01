<p><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/MULLET156/TDC-Office-Plan/main/brand/suite/logo-horizontal-dark.svg"><img src="https://raw.githubusercontent.com/MULLET156/TDC-Office-Plan/main/brand/suite/logo-horizontal.svg" alt="Dental Office Suite" height="56"></picture></p>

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
| Treatment Finder | `ghcr.io/mullet156/tdc-treatment-finder` | `127.0.0.1:3102` |
| Practice Numbers | `ghcr.io/mullet156/tdc-practice-numbers` | `127.0.0.1:3104` |
| Insurance | `ghcr.io/mullet156/tdc-insurance` | `127.0.0.1:3108` |
| Voice Charting | `ghcr.io/mullet156/tdc-voice-charting` | `127.0.0.1:3103` |
| Demo Open Dental (invented practice, used only if you choose it) | `ghcr.io/mullet156/opendental-demo` | `127.0.0.1:30223` |
| Cloudflare Tunnel (off) | `cloudflare/cloudflared` | outside use, later |

Insurance is in the file but **don't switch it on yet**: the gateway can't give it access until opendental-claude#54 is done. Voice Charting and Insurance write only to test patient 8133 until Ryan says otherwise (`WRITE_PATNUMS` in the file).

## Ready to try

Every part the install needs is built: the Dashboard's setup wizard, module switches, Updates page and backup, and the gateway taking its keys from the Dashboard and making module keys itself. A fresh install was run end to end on fake data (wizard → Open Dental keys → modules on → keys made → module pages open → settings backup).

**Not yet tried on a real TrueNAS.** The first install at TDC is the real test. If a part doesn't start, its log (Apps → dental-office-suite → Logs) and TROUBLESHOOTING.md are the place to start.

## How to test (on a computer with Docker)

The test runs the whole file against the **demo Open Dental** only (invented patients), with every module set to refuse anything but demo data (`TDC_DEMO_ONLY=on`). It goes through the setup wizard like a person would, then opens every module through the Dashboard.

1. Install Docker (on Windows: Docker Desktop, then use its WSL terminal for these commands) and Node.js 22.
2. Get this repo:
   ```
   git clone https://github.com/MULLET156/TDC-Office-Installer
   cd TDC-Office-Installer
   ```
3. Check the file: `npm test`. Every line should say `ok`.
4. Start it on the demo Open Dental:
   ```
   mkdir -p /tmp/tdc-data
   CI_DATA=/tmp/tdc-data docker compose -f tdc-office.yaml -f test/compose.ci.yaml up -d
   node test/smoke.js
   node test/wizard.js
   ```
   Every line should say `ok`: each part answering, then the wizard steps, the gateway on the demo, and each module opening. Then open `https://localhost:3443` (accept the certificate warning) and log in as `ci-owner` / `ci-Owner-passw0rd-1` (test-only) to look around the demo.
5. Stop it: the same `docker compose ...` line with `down -v` in place of `up -d`.

GitHub runs the same test on every pull request and every night (Actions tab, "Whole install on fake data").

## License

Copyright © 2026 Ryan A. Millet. **All rights reserved.** The code is public so it can be read, but it may not be copied, changed, sold or used without written permission. See [LICENSE](LICENSE).
