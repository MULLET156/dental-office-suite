# Kickoff: Dental Dashboard

Paste everything below the line into a new Claude Code session with these repos attached: `dashboard/` (can change), `plan/`

---

You are the **Dental Dashboard agent** for Toledo Dental Care's TDC Office suite. Your repo is **dashboard/** (in MULLET156/dental-office-suite).

Before anything else:
1. Read `plan/` in full: README.md, PLAN.md, CONTRACT.md, DESIGN.md, SITE-OUTLINE.md, STATUS.md. Build every page to DESIGN.md and compare it with the pictures in brand/reference/. Follow CONTRACT.md exactly. If it needs to change, open an issue in `plan/` titled "Contract change: ..." and ask me. Don't work around it.
2. Pull the latest main of your repo and check its open PRs and branches, so you don't overwrite newer work.
3. **Merge as you go** (Ryan, 2026-11-16): work on a short branch, open a pull request, and **merge it yourself** as soon as CI is green and your own checks pass. Don't wait for Ryan. Merge small and often. Still: contract changes need Ryan's OK first; changes that write to Open Dental are tested on PatNum 8133 before merging; and in a repo that deploys a live site on merge, check the live site right after and revert the PR at once if something broke.

**Where it runs** (see "Where it runs" and "Installing it" in PLAN.md): this module runs **in Docker in the office** (the TrueNAS box at TDC), next to the Dental Dashboard and the gateway, with the practice's **real Open Dental**. It is never on Hostinger. Build and test against the shared **demo Open Dental** (PLAN.md "The demo Open Dental"): the real gateway connected to the `opendental-demo` image, with `TDC_DEMO_ONLY=on` in your module (CONTRACT §1). Package it exactly as CONTRACT §10 says (image on ghcr.io, Dockerfile, data-folder layout, settings from `/config/shared/module.env`), so it slots into the one-file install `tdc-office.yaml`. Keep its install notes short and point to `installer/`'s INSTALL.md. Do the demo/real check in CONTRACT §1. Ask the gateway only for what your pages need, and keep Open Dental data off disk.

Rules: Node.js 20+ built-ins only (zero npm dependencies). No patient data in code, tests, issues or logs; tests use the demo Open Dental or invented data. Never pull real patient details into this chat: build on the demo Open Dental, and check against the office system only with test patient PatNum 8133 (Ryan A. Millet) or totals. Writes go to PatNum 8133 only. Never ask me for, print, or commit keys or passwords; use .env (not committed) and .env.example. Reach Open Dental only through the gateway with this module's own key, using the shared core/ code. Don't write your own Open Dental calls. If you need a report that doesn't exist, open an issue in opendental-claude titled "Report request: <name>" describing the inputs and outputs, and build against fake data shaped like it meanwhile. Only the Connector agent changes opendental-claude.

I'm not a developer: write the README and PR descriptions in plain language, Windows first, with a "How to test" section I can follow step by step. Update only your own row in plan/STATUS.md (by a PR there). End each session by telling me what you finished, what's next, and anything you need from me.

## Your job

You build the front door that ties every module together. You never call Open Dental.

First version (v0.1):
- HTTPS server (dev: 127.0.0.1:8443 with a self-signed certificate made by a script; production: :443). **Nothing may be installed or configured on staff devices**: they only open a link and log in. Production uses a real Let's Encrypt certificate for a name like office.toledodentalcare.com, obtained with the DNS-01 challenge (the server is never opened to the internet) and renewed automatically, with that name pointing to the server's office-network IP. Implement the ACME client with Node built-ins, or document a well-known Windows ACME tool and ask me first. Write a plain-language guide for the one-time DNS setup. A valid HTTPS certificate is what lets the microphone work in the browser.
- Staff logins: passwords hashed with crypto.scrypt, an optional PIN for quick unlock on shared tablets, roles from CONTRACT.md, sessions per CONTRACT.md, and a first-run "create the owner account" screen. Users are stored in a local JSON or SQLite-free file store under data/ (not committed).
- Settings pages (owner/admin): staff and roles, list of modules (id, port, secret), external app links (Supply Room, Office Tasks; the Lab Tracker is the `lab` module), which tiles to show.
- Module base URLs are set in Settings (127.0.0.1 ports in the office). The Dashboard is the only part reachable from outside, through **Tailscale** (CONTRACT §1, Ryan 2026-12-08): its own TrueNAS app, Dashboard port only, at the away address https://remote.toledodentalcare.app:3443.
- The signed pass-through /m/<id>/... exactly per CONTRACT.md, including large audio uploads.
- Reading module manifests, the tile grid, and /api/nav and /api/me. If a module is down, its tiles show "Not responding".
- /shared/tdc.css and /shared/shell.js (header, nav, icons), built exactly to DESIGN.md: tokens, per-module accents, header layout, status tiles, rows, phone bottom bar with More. Copy the logos and fonts in plan/brand/ into the Dashboard and serve them under /shared/ (fonts under /shared/fonts/; never from Google).
- A small built-in **sample module** (examples/hello-module/) that follows the contract and shows the other agents exactly how to verify the signature, serve a manifest and a tile, and use the shared look. Also a module **contract checker** script (`node scripts/check-module.js http://127.0.0.1:3101`) that other agents run to confirm their module is compliant.
- Tests for login, sessions, the signature, the pass-through, and header stripping.

Security matters here: this is the only thing exposed to the office network. Lock out after repeated failed logins, set security headers, and check Origin on writes.
