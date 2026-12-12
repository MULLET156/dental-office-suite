# Windows install: notes for later (phase 6, not now)

Not to be built until Ryan says so. Ideas collected while building the Docker install:

- Every image is a plain Node.js 22 app started by a runner (`runner.js /config`), so a Windows install can run the same code: one folder per part with the same layout as the Docker data folder (`gateway\`, `dashboard\`, `modules\`, `<id>\`).
- The gateway already has a Windows package (`opendental-gateway-windows-<version>.zip`, startup task running `node\node.exe app\gateway\runner.js data`). The other parts could follow that pattern: bundled `node.exe`, a scheduled task or service per part.
- Docker's per-container folder limits (a module sees only its own folders) become Windows folder permissions with one local service account per part.
- `127.0.0.1`-only listening and the Dashboard-only office port carry over unchanged; Windows Firewall should allow only the Dashboard's port inbound.
