# Module contract

Every module follows this contract so the Dashboard can show it as part of one site. **Changing this file needs Ryan's OK** (open an issue in this repo titled `Contract change: ...`). Contract version: **1**.

## 1. Ports and addresses

Every module reads these settings: `TDC_DEMO_ONLY` (`on` or unset), `PORT`, `MODULE_SECRET`, `GATEWAY_URL`, `GATEWAY_KEY`. The Dental Dashboard keeps each module's **base URL** in its settings. Nothing hard-codes `127.0.0.1` or a port.

**Where (Ryan, 2026-11-27):** the Dental Dashboard, every module and the gateway run **in the office on the Docker host** (TrueNAS at TDC), using the table below.

**Demo or real Open Dental (Ryan, 2026-11-30).** There is one shared **demo Open Dental**: the Docker image `ghcr.io/mullet156/opendental-demo`. It answers like Open Dental's API Service, with one invented practice, and everyone uses it for building, testing, CI and trying the suite. The **real gateway** connects to either the demo or a practice's real Open Dental; nothing else changes.
- **Detected, never set by hand.** The demo identifies itself to the gateway (the Connector defines how). The gateway's `/health` reports `"opendental": "demo" | "real" | "not-set"`. During the switch-over it also keeps `"stage"` (`"design"` for demo, `"live"` for real) and `"fake"` for older modules.
- **`TDC_DEMO_ONLY=on`** on laptops, in tests and in CI. The module checks `/health` at startup and every 5 minutes. If the gateway says anything but `"demo"`, it stops serving patient pages (a clear message, cache cleared), so a test setup can never touch real patients.
- **In the office**, `TDC_DEMO_ONLY` is unset: a module works with demo or real. The Dashboard shows a **Demo data** badge in the shared header on every page whenever the gateway says `"demo"` (§6), so staff always know.
- `TDC_STAGE` is retired. During the switch-over, modules accept `TDC_STAGE=design` as `TDC_DEMO_ONLY=on`, and `TDC_STAGE=live` as unset.

Nothing that serves Open Dental data runs on Hostinger. Outside the office, only the Dashboard is reachable, through **Tailscale** (end-to-end encrypted; Tailscale can't read the traffic): the office server is reached on its own Tailscale address (no subnet route), at its own name remote.toledodentalcare.app, and Tailscale's access rules allow only that address and the Dashboard's port (3443). No part is published on the internet, **with one exception** (Ryan, 2026-12-23, #589): HR Portal's new-employee **sign-up page** (`hr-signup`, `127.0.0.1:3112`, path `/welcome` only) at `https://forms.toledodentalcare.app`, through a **Cloudflare Tunnel** for that one name. The tunnel never reaches the Dashboard, the gateway or any module; no router port is opened; the tunnel's token is typed by the owner in TrueNAS and kept nowhere else. No patient data can reach that page, and what a new employee types is encrypted on their phone with a key that is never sent. It is off by default for other offices. Before it is switched on: from a phone on cell data, only `/welcome` answers.

| Service | Listens on | Reached by |
|---|---|---|
| Dashboard | `0.0.0.0:3443` HTTPS (TrueNAS's own web page keeps 80/443; set at the top of `tdc-office.yaml`; dev: `127.0.0.1:8443`) | Office browsers |
| Daysheet | `127.0.0.1:3101` HTTP | Dashboard only |
| Treatment Finder | `127.0.0.1:3102` | Dashboard only |
| Treatment Planner (`planner`; was Voice Charting, `voice`) | `127.0.0.1:3103` | Dashboard only |
| Smart Notes (`notes`) | `127.0.0.1:3109` | Dashboard only |
| Practice Numbers | `127.0.0.1:3104` | Dashboard only |
| Demo Open Dental (`opendental-demo`) | `127.0.0.1:30223` | Gateway only (when chosen) |
| Lab Tracker (`lab`) | `127.0.0.1:3105` | Dashboard only |
| Supply Room (`supply`) | `127.0.0.1:3106` | Dashboard only |
| Office Tasks (`tasks`) | `127.0.0.1:3107` | Dashboard only |
| Insurance (`insurance`) | `127.0.0.1:3108` | Dashboard only |
| HR Portal (`hr`) | `127.0.0.1:3111` | Dashboard only |
| HR sign-up page (`hr-signup`) | `127.0.0.1:3112` | `/welcome` only, from the internet through the Cloudflare Tunnel (§1); off by default |
| Gateway | `127.0.0.1:8787` | Modules only |
| Speech service (`speech`: whisper.cpp, its own part, `services/speech/`; API: `GET /health`, `POST /model`, `POST /transcribe`, `POST /test`) | `127.0.0.1:3110` | Treatment Planner and Smart Notes (`/health`, `/transcribe`); the Dashboard's **Settings → Dictation** alone sends `/model` and `/test` (Ryan, 2026-12-15) |
| Next modules | `3111` | Assigned in this file |

Modules **must** listen on `127.0.0.1` only (inside their container network on TrueNAS). The port comes from `PORT`, defaulting to the value above.

**Modules without Open Dental** (issue #72): a module whose manifest says `"opendental": "none"` (§4) never calls the gateway. For it, `GATEWAY_URL` and `GATEWAY_KEY` are optional and the demo/real check above is skipped; the gateway gives it no key in the one-file install (§10), and its on/off switch only shows or hides it. Today that's the Supply Room and the Office Tasks.

## 2. Pass-through

The Dashboard passes `https://tdc-office/m/<module-id>/<rest>` to `http://127.0.0.1:<port>/<rest>`, removing the `/m/<module-id>` prefix. Modules build links with the base path from the `X-TDC-Base` header (for example `/m/daysheet`), or use relative links.

Request and response bodies are passed through unchanged, up to 25 MB (audio uploads), along with `Content-Type`. The Dashboard sets the security headers on every response.

- The browser's cookies and `Authorization` header are not passed to modules, and `Set-Cookie` from a module is dropped. Keep per-user state on the server, keyed by `X-TDC-User`.
- A module redirect to `/x` is rewritten to `/m/<module-id>/x`. Redirects to other sites are dropped.

## 3. Login and identity

Only the Dashboard handles logins. It strips any incoming `X-TDC-*` headers from the browser, then adds these to every request it passes on:

| Header | Example |
|---|---|
| `X-TDC-User` | `jsmith` (login name; never a patient) |
| `X-TDC-Name` | `Jane Smith` (display name) |
| `X-TDC-Roles` | `doctor,owner` (comma-separated, from the list below) |
| `X-TDC-Base` | `/m/daysheet` |
| `X-TDC-Office` | `tz=America/Los_Angeles;days=1,2,3,4;closed=2026-12-24,2026-12-25;prov=1:blue,2:teal` (see below) |
| `X-TDC-Time` | Unix time in milliseconds |
| `X-TDC-Sig` | hex HMAC-SHA256 (see below) |
| `X-TDC-Prov` | `3`: the user's Open Dental ProvNum, from Dashboard → Settings → People; empty when the user isn't a provider (#210) |
| `X-TDC-Sig2` | hex HMAC-SHA256 over the same six values **plus** `prov` (see below) |
| `X-TDC-Unlock` | owner logins only: `0` (locked) or the Unix time in **seconds** until which owner data is unlocked (#441) |
| `X-TDC-Sig3` | hex HMAC-SHA256 for the unlock (see below) |

**Signature:** `HMAC-SHA256(MODULE_SECRET, time + "\n" + method + "\n" + pathAndQuery + "\n" + user + "\n" + roles + "\n" + base)`
- The HMAC key is the `MODULE_SECRET` string exactly as written in `.env` (the hex text itself, as UTF-8), not the decoded bytes.
- `pathAndQuery` is the request target exactly as the module receives it (`req.url` in Node): the path after the prefix is removed, plus the query string.
- The six values are joined with a single `\n`; `method` is upper-case. The result is lower-case hex.
- **`X-TDC-Sig2`** (#210, Ryan 2026-12-14) = `HMAC-SHA256(MODULE_SECRET, time + "\n" + method + "\n" + pathAndQuery + "\n" + user + "\n" + roles + "\n" + base + "\n" + prov)`, same key and rules as `X-TDC-Sig`. `X-TDC-Sig` stays exactly as it is, so a module that doesn't use the provider changes nothing. A module that **uses** `X-TDC-Prov` must check `X-TDC-Sig2` and treat a missing or wrong one as "no provider"; it never trusts `X-TDC-Prov` alone. Reference: `verify(..., { withProv: true })` in `tdc-verify.js` returns `prov`; `check-module.js` has a case for it. Modules drop their own login → provider lists once the Dashboard sends it (Smart Notes' *Who is which provider* moves to the Dashboard once).
- **Owner unlock** (#441, Ryan 2026-12-16/17: his Dashboard password, 15 minutes, owner logins only). On requests from a login with the `owner` role the Dashboard also sends `X-TDC-Unlock` and **`X-TDC-Sig3`** = `HMAC-SHA256(MODULE_SECRET, "unlock" + "\n" + time + "\n" + user + "\n" + unlock)`, same key and `X-TDC-Time`. Never sent for other roles (admins never unlock). The shell's pop-up (tap on a `[data-tdc-unlock]` button) posts the password to `POST /auth/unlock` on the Dashboard, which checks it against the login's own password (rate limited like login), sets `unlockedUntil = now + 15 min` on the session and reloads the page; **Lock**, logout, the idle lock and a new login set it back to `0`. A module shows an owner-only part (what it already limits to `owner`: staff cost, overhead, profit, QuickBooks figures, pay) only when `X-TDC-Unlock` is a future time with a good `X-TDC-Sig3`; otherwise the **Show owner numbers** placeholder (DESIGN.md). Missing headers (an older Dashboard) = shown to owners as before. Never trust `X-TDC-Unlock` without `X-TDC-Sig3`. Reference: `verify(..., { withUnlock: true })` in `tdc-verify.js` returns `unlockedUntil`.
- `X-TDC-Name` is not signed. Names with non-ASCII letters (José) are percent-encoded; decode with `decodeURIComponent`.
- `X-TDC-Office` is not signed either (it grants nothing). It carries the office settings from Dashboard → Settings → Office, the one place they're set: `tz` the office time zone (IANA name); `days` the clinic days, 0 = Sunday … 6 = Saturday; `closed` the closed dates in the next 12 months, `yyyy-MM-dd`, comma-separated, at most 60. Parts are separated by `;`, and any part may be missing or empty. A module **uses these instead of its own settings**, and falls back to its own defaults when the header or a part is missing (an older Dashboard, `/health`, tests). `prov` (issue #87) gives each provider's colour from Dashboard → Settings → Providers: `<ProvNum>:<colour>` pairs, comma-separated, where the colour is one of `blue`, `teal`, `purple`, `magenta`, `brown`, `slate` (DESIGN.md §2). A provider that isn't listed uses the module's own fallback. Avoiding two providers with the same colour on the same day is the module's job. Use the CSS tokens `--tdc-prov-<colour>` and `--tdc-prov-<colour>-tint` from `/shared/tdc.css` (light and dark), never Open Dental's own colour. Reference parser: `officeFromHeaders(req)` in `tdc-verify.js`, returning `{ tz, days, closed, prov }` (`prov` as `{ 1: 'blue', … }`).
- Reference code: `examples/hello-module/tdc-verify.js` in `dashboard/`. Check a module with `scripts/check-module.js` there.
- Each module has its own `MODULE_SECRET`, at least 32 random bytes in hex, in its `.env`. The Dashboard holds a copy of each one in its own config.
- A module **must reject** with `401` any request whose signature is wrong or missing, or whose time is more than 30 seconds from now. Compare signatures with `crypto.timingSafeEqual`.
- Exceptions: `GET /health` needs no signature. Module-to-module calls are not allowed; go through the Dashboard or the gateway.
- The Dashboard calls `/manifest.json` as the system user `dashboard` with role `system`.
- The Dashboard calls `/tiles/*` **as the logged-in staff member** (their own `X-TDC-User` and `X-TDC-Roles`), so a tile can be personal, like *My drafts waiting*. It only asks for a tile when the user has one of the tile's `roles`; the module still checks roles itself.

**Roles:** `owner`, `admin`, `doctor`, `hygienist`, `assistant`, `front`. A module checks roles itself for each page and action.

**Users and module access** (#210, Ryan 2026-12-14): **Dashboard → Settings → Users** is the one place for each person: login, roles, **which modules they can open** (chosen person by person: the roles suggest the starting set when a user is added, then the owner or an admin ticks modules on or off for that user), their **Open Dental provider** (one per user, unique; hidden providers left out), and optional links to their **Open Dental employee** (EmployeeNum) and **QuickBooks employee** (an id only, never pay; owner only). The Dashboard enforces module access everywhere (module bar, Go to, `/m/<id>/`, tiles); no header changes for it. Modules keep their own action rules on top (in Treatment Planner, only doctor, hygienist and owner can Confirm).

**Sessions** (Dashboard): an HttpOnly, Secure, `SameSite=Strict` cookie. Sessions log out after 12 hours, or after a role-dependent idle time (default 30 minutes). Each user has a password, plus an optional 4–6 digit PIN for quick unlock on a shared tablet. For any request other than GET or HEAD, the Dashboard checks that `Origin` matches its own site.

## 4. Manifest

Each module serves `GET /manifest.json`:

```json
{
  "contract": 1,
  "id": "daysheet",
  "name": "Dental Daysheet",
  "version": "0.1.0",
  "description": "Today's patients with unscheduled treatment and x-ray status",
  "icon": "calendar",
  "roles": ["owner", "admin", "doctor", "hygienist", "assistant", "front"],
  "nav": [
    { "label": "Today", "path": "/" },
    { "label": "Unscheduled treatment", "path": "/unscheduled" }
  ],
  "tiles": [
    { "id": "today", "title": "Today's schedule", "path": "/tiles/today", "roles": ["owner","admin","doctor","hygienist","assistant","front"], "refreshSeconds": 120 }
  ],
  "opendental": "read"
}
```

`opendental` is `"read"` (default when missing), `"write"` (Treatment Planner: planned procedures, conditions and plans; Smart Notes: clinical notes (the visit's group note), and it signs a note only on its own provider's tap; it also takes a planned buildup (D2950) off today's appointment when the provider taps **No buildup needed** (planned only, the open patient, read back; #236), and changes the surfaces or code of, or removes, a procedure **completed today that isn't billed yet** (gateway `plan_change`, opendental-claude#142; never anything on a claim); Lab Tracker, Insurance, Treatment Finder: call notes as commlogs only, Dental Daysheet: plan BWX/FMX on that day's appointment only) or `"none"` (§1).

`uses` (optional, #273): `["ai"]`, `["scrapers"]`, `["quickbooks"]`, `["flex"]` or any of them together. It says which shared **Connections** groups the module needs keys for (§8). Missing = none. Treatment Planner, Smart Notes and Insurance declare `"ai"`; the Supply Room declares `"ai"` and `"scrapers"` once it is a module; Practice Numbers declares `"quickbooks"` (#391). Every module that lists or opens patients declares `"flex"` (#335).

A tile entry may have `"headline": true` (§5): at most one tile in the suite, the Daysheet's next clinic day.

`settings` (optional, Ryan 2026-12-12, one Settings door): `{ "path": "/settings", "description": "Claude model and office words", "roles": ["owner", "admin"] }`. It says the module has its own settings page. The Dashboard shows it as a tile in the **Apps** group of Dashboard → Settings (DESIGN.md §5), named after the module, to the roles listed (default owner and admin), and only while the module is switched on. `description` is one short line (at most 80 characters). The page itself stays in the module, at `/m/<id><path>`. A module with a `settings` entry **has no Settings button of its own** in its header or nav: Dashboard → Settings is the only door. Missing = no settings page.

`settingsIn` (optional, Ryan 2026-12-15, settings live in the shared Settings): `[{ "group": "people", "title": "Job titles and pay", "path": "/settings/staff", "roles": ["owner"] }]`. A module page that belongs to one of the Dashboard's own Settings pages rather than to the module. The Dashboard shows it as a **tab on that page** (`group`: `office`, `people`, `connections`), to the roles listed (default owner and admin), only while the module is switched on, and opens `/m/<id><path>`. The page uses the standard Settings header (DESIGN.md "Module settings pages") with its back link to that Settings page (`/settings/<group>`). Practice Numbers' staff job titles and costs are the first (owner only).

`patients` (optional, Ryan 2026-12-22, one patient menu and patient search in Go to): `{ "open": "/patient?patient={patnum}", "label": "Open in Daysheet", "search": "/patient-search" }`.
- `open`: the module's page for one patient. `{patnum}` is replaced with the Open Dental patient number (digits only). The Dashboard offers it as `label` (at most 30 characters) in the shared **patient menu** on patient rows and in **Go to**'s patient results (DESIGN.md §5), only to people who may open the module and only while it is switched on. A module without one patient page leaves `open` out.
- `search` (optional): `GET <search>?q=<text>`, through the signed pass-through like any page, answers `{ "patients": [ { "patNum": 8133, "name": "R. Millet", "born": "1980-01-31", "status": "Patient" } ] }`: at most 10, from the gateway's patient search, a number finding that patient; `name` in the DESIGN.md "Names of people" form, `born` and `status` optional. Nothing is kept on disk and only the path is logged. The browser asks the first module in the office order that the person can open and that has `search`; **the Dashboard's server never sees the answer** (it still never calls Open Dental).
- A module marks each patient row with `data-tdc-patient="<PatNum>"`; the Dashboard's `shell.js` adds the menu (DESIGN.md §5 Patient menu).

`icon` is one name from the shared icon set (`calendar`, `search`, `mic`, `chart`, `flask`, `box`, `wrench`, `home`, `settings`, `shield`, `shield-check`, `clipboard`, `note`, `checklist`, `badge`). Treatment Planner uses `clipboard`, Smart Notes `note`, Office Tasks `checklist` (Ryan, 2026-12-12, #65). HR Portal uses `badge` (Ryan, 2026-12-23, #574).

## 5. Tiles

`GET /tiles/<id>` returns JSON that the Dashboard renders. Modules never send HTML for tiles.

```json
{
  "title": "Today's schedule",
  "value": "23 patients",
  "status": "ok",
  "items": [ { "text": "8:00 Smith, J. — crown seat", "href": "/" } ],
  "link": "/",
  "updated": "2026-11-16T08:00:00-08:00"
}
```

- `status` is `ok`, `warn` or `alert`.
- `items` holds at most 8 entries.
- `href` values are module-relative; the Dashboard adds `/m/<id>`.
- Tiles must answer within 3 seconds. Cache them if needed (per user, if the tile depends on who is asking).
- **Calm home** (Ryan, 2026-12-12, DESIGN.md §5 "Home tiles"):
  - `value` is **short**: a number or amount ("4", "$3,110", "38%"). Optional `label` (at most 40 characters) is the few words under it ("tight spots", "to verify for Monday"). A tile that sends `"value": "4 tight spots"` and no `label` still works: the Dashboard splits off the leading number.
  - `items` are ordered **most important first**. The home shows **one row per tile** (Ryan, 2026-12-15, #312): the title, the value, and the **first** item as its one-line detail; the whole row links to `link`. Up to 8 items may still be sent (other views may show more). Each item is one short line (at most 60 characters shown). A fact belongs to **one** tile only: don't repeat what another module's tile already says (lab cases are the Lab tile's, not the huddle's).
  - `status` `ok` with a value of 0 (or no value and no items) means "nothing to do": the home folds it into one **All clear** line.
  - Optional `headline` (at most 60 characters) on a tile whose manifest entry has `"headline": true` (§4; the Daysheet's next clinic day only): the home's one-line start ("Monday: 4 patients · $3,110").
  - Never red for goals or targets (`warn` at most; DESIGN.md §2).
- **Names on Home** (Ryan, 2026-12-12): `X-TDC-Office` (§3) carries `names=0` unless an owner turned **Show patient names on Home** on in Settings → Office (off by default, since home screens may face patients). With `names=0`, tile items use counts, times and procedures, never a patient's name or initials. Module pages are unchanged. When names are on, they are "J. Smith" (DESIGN.md §5).
- Never include phone numbers, birthdates or SSNs.


## 5b. Tiles from standalone apps

The standalone PHP apps (Supply Room, Office Tasks; the Lab Tracker's was retired 2026-12-12 and is the `lab` module; PLAN.md "Standalone apps") run on their own sites with their own logins, not behind the Dashboard. They serve tiles this way instead of §5's pass-through (Ryan, 2026-11-16, issue #23).

- **Address:** `GET https://<app site>/tdc/tiles/<id>`. The answer is §5's tile JSON (`title`, `value`, `status`, `items`, `link`, `updated`).
- **Full links:** `link` and every `items[].href` are full `https://` URLs into the app. The Dashboard opens them as they are; staff sign in to that app as usual.
- **Server to server only:** the Dashboard calls from its server, never from the browser, with `Authorization: Bearer <TILE_TOKEN>`.
- **The token:** each app has its own `TILE_TOKEN` (at least 32 random bytes, hex), kept in the app's server-side config and in the Dashboard's settings, never in a repo, log or chat. The app compares it in constant time (`hash_equals`).
- **Answers:** `401` for a missing or wrong token. `404` when the app has no `TILE_TOKEN` set (tiles turned off). `429` when rate-limited (about 60 requests a minute per app). Every answer has `Cache-Control: no-store`. Answer within 3 seconds; the app may cache its own counts for up to a minute.
- **Content:** counts and short labels. **No patient names** on any standalone tile (they run on Hostinger, which has no BAA), and no phone numbers, birthdates, prices or notes. An app may leave `items` empty.
- **Logs:** nothing logged except the tile id and the status code.
- **Who sees it:** the tile is the same for every user, since the app doesn't know who is asking. The Dashboard decides which roles see it. Standalone apps have no manifest (§4), so the Dashboard keeps a list in its own settings: app name, base URL, tile ids, roles, accent and token.
- **Not responding:** as DESIGN.md says, the tile shows "Not responding" and the rest of the page keeps working.

| App | Tile ids |
|---|---|
| Lab Tracker | `due-week`, `late`, `to-check` |
| Supply Room | `to-order`, `waiting` |
| Office Tasks | `overdue`, `due-week` |

## 6. Shared look

The Dashboard serves the shared pieces, and every module page includes them:

```html
<link rel="stylesheet" href="/shared/tdc.css">
<script src="/shared/shell.js" defer></script>
<body data-module="daysheet"> ... <main class="tdc-main"> page content </main>
```

- `shell.js` draws the header: logo, module nav (from `/api/nav`), user name and log out.
- `GET /api/me` returns `{ user, name, roles }`.
- **Follow [DESIGN.md](DESIGN.md)** for colours, fonts, logo, header, status tiles, rows and the phone layout. `data-module` on `<body>` sets the module's accent colour.
- Use the CSS variables and classes in `tdc.css`: `--tdc-*` colours, `.tdc-card`, `.tdc-table`, `.tdc-btn`, `.tdc-btn-primary`, `.tdc-badge-ok|warn|alert`, `.tdc-form`, plus the list classes in DESIGN.md §8 (`.tdc-stats`, `.tdc-pagehead`, `.tdc-find`, `.tdc-seg`, `.tdc-row`, `.tdc-chip`, `.tdc-meter`, `.tdc-hbtn`). Page buttons go in `<nav class="tdc-actions">`; `shell.js` places them in the header.
- Don't ship your own fonts, colours or frameworks. The Dashboard serves the fonts from `/shared/fonts/`; never load fonts from an outside site.
- **No inline scripts.** The Dashboard's security policy (`script-src 'self'`) blocks `<script>…</script>` with code inside and `on…=` attributes such as `onclick`. Load scripts from files with `<script src="…" defer>`. Inline `style="…"` is fine.
- Requests a page makes **on a timer** (auto-refresh, polling) send the header `X-TDC-Background: 1`, so a screen left open doesn't keep an idle user logged in.
- Pages must work at tablet width (768px) and up, with touch targets at least 44px. Content must not break at phone width (390px): `shell.js` handles the phone header and bottom bar.

- **Demo data badge** (Ryan, 2026-11-30): when the gateway's `status.json` says `"opendental": "demo"`, `shell.js` shows a clear **Demo data** badge in the header of every page, Dashboard and modules alike. Modules don't draw their own.

## 7. Open Dental

- Every module uses its **own gateway key**, created with `node gateway/cli.js new-key "<module-id>"` in opendental-claude. Each key has the narrowest allow list that works.
- Use the shared `core/` code, copied into `vendor/opendental-core/` at a released opendental-claude version. `vendor/opendental-core/VERSION` records the version.
- Update the copy with `node scripts/sync-core.js <version>` (provided by the Connector agent). Never edit vendored files.
- Reports run through the gateway's `/v1/reports/<name>`. Any new SQL goes in `opendental-claude/core/reports.js`, written by the Connector agent.

## 8. Health, logs, config

- `GET /health` (no signature) returns `{ "ok": true, "version": "0.1.0", "contract": 1 }`.
- **Logs:** one JSON line per request with time, user, method, path, status and milliseconds. No patient names, no request bodies, no notes text.
- **Config:** `.env` (never committed) plus `.env.example` (committed, no real values).
- **Required env:** `PORT`, `MODULE_SECRET`, `GATEWAY_URL` (default `http://127.0.0.1:8787`), `GATEWAY_KEY`. Optional: `TDC_DEMO_ONLY=on` (laptops, tests, CI; §1).
- **Module settings from the Dashboard** (Ryan, 2026-11-29). In the office, Ryan never edits a module's `.env`:
  - **Dashboard → Settings → Modules** lists each module: its base URL (default `http://127.0.0.1:<port>`), a **Gateway key** box (paste once; shown masked afterwards, never sent back to a browser) and a status light (the module's `/health`). The **module secret is generated by the Dashboard** (32 random bytes) and never shown. An optional **Import from gateway** button reads the gateway's `module-keys.txt`, if Ryan mounts it, and fills every key in one go.
  - The Dashboard writes each module's settings to `<shared>/<module-id>/module.env` (`MODULE_SECRET=…`, `GATEWAY_KEY=…`, file mode 600, owner 568). On TrueNAS, `<shared>` is one folder (for example `/mnt/<pool>/dental-office-suite/module-settings`) mounted **read-write into the Dashboard** and, per module, **only that module's subfolder** at `/config/shared` in the module's container (read-write, so the module's runner can write `version.json`, §10; the module never writes `module.env`).
  - A module reads `/config/shared/module.env` at startup and re-reads it when it changes (check every 30 seconds), so a new or changed key takes effect without a restart. When the file exists, its values win over `.env`; `.env` remains for laptops and tests.
  - Neither value is ever logged, printed, shown in a page or sent over the network.
- **Provider list** (issue #87): the gateway writes `${TDC_DATA}/module-settings/gateway/providers.json` at startup and once an hour: `{ "updatedAt": "...", "providers": [ { "provNum": 1, "abbr": "DOC1", "name": "Dr. Example", "odColor": "#0000FF", "hidden": false, "hygienist": false } ] }`. Staff only, never patients. The Dashboard reads it for **Settings → Providers**, which pre-fills each provider with the closest of the six DESIGN.md colours to `odColor` (never shown) and lets an owner or admin change it; the choices reach modules in `X-TDC-Office` `prov` (§3). Without the file (laptops, tests), providers can be added there by hand.
- **Shared office settings** (Ryan, 2026-12-15: "keep settings that aren't app specific in the shared settings; keep app specific settings to a minimum"). Settings used by more than one module are set **once** in the Dashboard and written into **every switched-on module's** `module.env` (re-read within 30 s, no restart; a missing line means the module's own default, so laptops, tests and an older Dashboard keep working). A module **uses these and shows no setting of its own** for them:

  | Line | Set in | Values |
  |---|---|---|
  | `TDC_PRACTICE` | Settings → Office (practice name) | text, at most 80 characters (lab slips, letters) |
  | `TDC_TEETH` | **from Open Dental** (#436, Ryan 2026-12-16): the Dashboard reads Open Dental's own numbering (gateway report `tooth_numbering`) and writes it; no switch in the Dashboard or any module | `universal` or `fdi`; unreadable = `universal`. Every module that shows or takes tooth numbers handles both, and treats any other value (an older `match`) as Universal |
  | `TDC_AI_MODEL` | Settings → Connections → AI → **Claude model** | a model name; missing = the module's default (`claude-sonnet-5-5`) |
  | `TDC_MIC` | Settings → **Dictation** → Office mic | `off` (default) or the speech choice (`fast`, `accurate`); `off` hides the mic button |
  | `TDC_OFFICE_WORDS` | Settings → **Dictation** → Office words | the office's word list, one entry per line, lines joined by the two characters `\n`; at most 3000 characters |

  The Dashboard alone tells the speech service which model to load (`POST /model {choice, threads}`) and runs its test (`POST /test`); modules only call `/health` and `/transcribe` (§1). **Test Claude** is in Settings → Connections. Each module's own **Status** list (Open Dental, keys) is gone from its page: Settings → Modules and updates → Details and Settings → Status show it. A module's Settings page keeps only what is truly its own (DESIGN.md "Module settings pages").
- **Every key is entered in the Dashboard** (Ryan, 2026-11-29, issue #70). In the one-file install nobody edits a `.env` or text file. **Dashboard → Settings → Connections** holds every key the suite uses:

  | Key | Used by | Where the Dashboard puts it |
  |---|---|---|
  | Open Dental developer + customer key | gateway | `${TDC_DATA}/module-settings/gateway/inbox/opendental.env` (drop box, below) |
  | **AI** keys (#273): `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, and `AI_ORDER=claude,openai,gemini` | modules whose manifest has `"uses": ["ai"]`, switched on | their `/module-settings/<id>/module.env`. A module that uses Open Dental (`"opendental"` is not `"none"`) gets **only** the AI keys ticked **OK for patient information (BAA signed)** (off by default). Modules with `"opendental": "none"` get every AI key. |
  | **Web page services** (scrapers, #273): `APIFY_TOKEN`, `SCRAPINGBEE_KEY`, `BRIGHTDATA_KEY` + `BRIGHTDATA_ZONE`, and `SCRAPER_ORDER=…` | modules with `"uses": ["scrapers"]`, switched on | their `module.env`. Product details only, never patient data, so **no BAA box** (Ryan, 2026-12-02). |
  | **Flex** (#335, Ryan 2026-12-15): `FLEX_URL`, the practice's Flex address (`https://<practice>.myflex.app[:<port>]`, checked against that shape; not a secret) | modules with `"uses": ["flex"]`, switched on | their `module.env`. Used only to build the **Open in Flex** link (`FLEX_URL/#/pats/details/<PatNum>`, DESIGN §5). No key and no data goes to Flex from the suite. No value = no Flex links anywhere. |
  | **QuickBooks Online app** (#391): `QBO_CLIENT_ID`, `QBO_CLIENT_SECRET` (an app the owner creates once at developer.intuit.com) | modules with `"uses": ["quickbooks"]`, switched on (Practice Numbers) | their `module.env`. Read-only books (monthly Profit & Loss), never patient data, so **no BAA box**. The QuickBooks sign-in itself (OAuth, picking the company) happens in the module's owner-only page and its tokens stay in the module's own `/config` (mode 600); the module never writes `module.env`. |
| Eligibility service key (Insurance phase 2, later) | Insurance | `/module-settings/insurance/module.env` |
  | Cloudflare DNS token (Let's Encrypt) | Dashboard | Dashboard `data/` |
  | Tile tokens (§5b) | Dashboard | Dashboard `data/` |
  | Gateway keys, only when the gateway runs elsewhere | modules | `module.env` (above) |

  - **Write-only:** after saving, a key is shown only as "Set ✓" plus the last test time. It's never sent back to a browser, logged, or put in a backup unencrypted. Changing one needs the owner role and the password typed again. Every settings change is recorded in the Dashboard's settings history (who, which setting, when; never the value).
  - **Open Dental keys go only to the gateway** (drop box). The Dashboard writes `OD_DEVELOPER_KEY=…` and `OD_CUSTOMER_KEY=…` to `/module-settings/gateway/inbox/opendental.env` (mode 600). The gateway checks the inbox every few seconds, moves the values into its own `/config` (which the Dashboard can't read) and deletes the file. The Dashboard keeps no copy.
  - **Gateway status:** the gateway writes `/module-settings/gateway/status.json`: `{ "opendental": "ok" | "demo" | "wrong-key" | "unreachable" | "not-set", "testedAt": "...", "keysSetAt": "...", "stage": "live", "version": "...", "demoReset": { "at": "...", "result": "ok" | "failed" | "not-demo" } }`, with no key values and no patient data. `"demo"` means connected to the demo Open Dental (§1), and is what the Demo data badge (§6) goes by; during the switch-over the Dashboard also treats `"stage": "design"` as demo. **Test connection** in the Dashboard writes an empty `/module-settings/gateway/inbox/test-now`; the gateway runs a harmless check that reads no patient data, updates `status.json` and deletes the file. The Dashboard never calls Open Dental.
  - **Demo or real** (issue #145, Ryan, 2026-11-30). The setup wizard and Settings → Connections offer **Try it with the demo database** or **Connect to my Open Dental**:
    - **Demo:** the Dashboard writes `gateway/inbox/opendental.env` with only `OD_BASE_URL=http://127.0.0.1:30223/api/v1`, no keys. The gateway connects, sees the demo identify itself (§1) and reports `"opendental": "demo"`.
    - **Real:** the same file with the office's address and both keys, as above.
    - Each switch is recorded in the settings history, never with a key.
  - **Reset demo data** (owner or admin, after a confirm): the Dashboard writes an empty `gateway/inbox/demo-reset`. The gateway tells the demo to reset, deletes the file, and writes `demoReset` in `status.json`. It refuses with `"not-demo"` unless it's connected to the demo, so a reset can never touch a real Open Dental. The Dashboard talks only to the gateway, never to the demo.
- **Data files** (users, saved lists, drafts) go under `data/`, which is never committed. They never hold copies of Open Dental data: only the module's own records, referring to patients by PatNum.
- **Start:** `npm start`, which runs `node server.js`. **Test:** `npm test`, which runs `node --test` with fake data only.
- **Windows:** each repo includes `start.cmd` for running by hand. Windows services come later, from the Installer.


**HR Portal's people list** (Ryan, 2026-12-23, #578, #580; Dashboard 0.60–0.61): while HR Portal is switched on, the Dashboard writes `module-settings/hr/people.json` and rewrites it whenever Settings → People changes (removed when HR is off): `{ "people": [ { "login", "name", "roles", "on", "hr", "works": "prn" | "temp" | "", "ref"?, "asking"? } ], "invite": "/settings/staff/invite", "add": "/settings/staff/add-person" }`. `on` is false for switched-off and archived logins; `hr` says whether they may open HR Portal; `ref` is HR's own record id; `asking: true` marks an invited login waiting for approval. Never passwords, hashes, PINs, pay, QuickBooks ids or provider numbers. HR never writes back; access still goes by the signed headers (§3).
- **Invite** and **Add** are Dashboard pages HR opens from the owner's or an admin's browser (POST `name` and `ref`, plus `login` for Add). They pick roles (never owner or admin by invite) and Regular / PRN / Temp. An invite is a one-time link (3 days, stored as a hash) by Email, Text or QR; the new person picks a login name and password. **No login works until an owner or admin switches it on** (Ryan, 2026-12-23). The first sign-in after approval goes to `/m/hr/welcome`, once.
## 10. Docker packaging (Ryan, 2026-11-29)

Every part of the suite (gateway, Dashboard, each module) ships the same way, so one YAML file can run them all.

- **Image:** `ghcr.io/mullet156/<repo-name-lowercase>`, published by a GitHub workflow on every merge to `main` (`latest`) and for each version (`1.2.3`). Packages are public, so a practice can pull them without a GitHub login.
- **Dockerfile:** Node 22 (slim or alpine), no npm dependencies, runs as user `568:568`, `HEALTHCHECK` on `/health`, `EXPOSE` the module's port. Nothing Linux-only in the app itself (the Windows install will run the same code).
- **Settings:** environment variables in the YAML, plus `/config/shared/module.env` (§8). Never baked into the image.
- **Network:** the one-file install uses `network_mode: host`. Modules and the gateway listen on `127.0.0.1` only; the Dashboard alone listens on the office network, on the port set at the top of the YAML.
- **Data:** one data folder on the host (`${TDC_DATA}`), laid out as:

  | Folder | Mounted into | As |
  |---|---|---|
  | `${TDC_DATA}/gateway` | gateway | `/config` (read-write) |
  | `${TDC_DATA}/dashboard` | Dashboard | `/config` (read-write) |
  | `${TDC_DATA}/module-settings` | Dashboard, gateway | `/module-settings` (read-write) |
  | `${TDC_DATA}/module-settings/<id>` | that module only | `/config/shared` (read-write; the module writes only `update.json`, to clear `request`, and `version.json`, never `module.env`) |
  | `${TDC_DATA}/<id>` | that module only | `/config` (read-write, its own `data/`) |

- **Demo Open Dental** (Ryan, 2026-11-30): `ghcr.io/mullet156/opendental-demo` is part of the one-file install. It listens on `127.0.0.1:30223`, keeps its demo data in `${TDC_DATA}/opendental-demo` (with a **Reset demo data** action in the Dashboard), and is used only when the setup wizard or Settings → Connections chooses **Demo database**. Built by the Connector in opendental-claude, and the only fake Open Dental in the suite: the old demo gateway and the modules' own pretend gateways retire.
- **Keys in the one-file install:** the gateway writes `GATEWAY_KEY` into `/module-settings/<id>/module.env` for each module that is switched **on**, and revokes the key when it's switched **off**. The Dashboard writes `MODULE_SECRET` there. Module on/off state is kept in `${TDC_DATA}/module-settings/enabled.json`, written by the Dashboard and read by the gateway.
- **Updates:** each container has `AUTO_UPDATE` (nightly check, like the gateway) and can be pinned to a version in the YAML.
- **Re-check after a database switch** (Ryan, 2026-12-01, Dashboard #52): when the gateway's Open Dental changes (demo ↔ real, a new address or new keys), the Dashboard writes an empty file `/module-settings/<id>/recheck` for every module that is switched on. Each module looks for it whenever it re-reads `module.env` (at least every 30 s). When it's there, the module clears every cached Open Dental answer, re-checks the gateway's `/health` (§1, demo or real), and then deletes the file. Settings → Connections shows each module as switched once its file is gone. No restart is needed.
- **Updates from the Dashboard** (issue #70): each part's runner also reads `/module-settings/<id>/update.json`: `{ "autoUpdate": true, "pin": null, "request": null | "update-now" | "roll-back" }`. It clears `request` once acted on, and writes `/module-settings/<id>/version.json`: `{ "running": "...", "previous": "...", "lastCheck": "...", "result": "..." }`. The gateway uses the id `gateway`; the Dashboard uses its own config. A pin or `AUTO_UPDATE` set in the YAML wins over `update.json`.
- **Backup** (issue #70, details with the Installer in BACKUP.md): Dashboard → Settings → Backup makes one passphrase-encrypted file of the suite's settings, keys and switches, never Open Dental data. The setup wizard's first screen can restore it. The gateway contributes its own encrypted part, so the Dashboard never reads the gateway's `/config`.
- **Each repo keeps a `truenas/compose.yaml`** (or `docker/compose.yaml`) for running it alone while it's being built. The one-file `tdc-office.yaml` in `installer/` is the install for practices.

## 9. Required in every module repo

- `CLAUDE.md`: points to this plan and lists the module's own rules
- `README.md`: plain-language setup for Windows
- `.env.example`
- `server.js`, `manifest.json` (or generated), `test/`
- `vendor/opendental-core/` once the module reads Open Dental
- CI that runs `npm test` on Windows and Linux

## Changes

- 2026-12-24: **HR people list, invites and the sign-up page** (Ryan approved, #578, #580, #589): §8 `people.json` for HR Portal, Invite and Add with owner/admin approval; §1 the one internet exception, `hr-signup` at forms.toledodentalcare.app through a Cloudflare Tunnel (`/welcome` only).
- 2026-12-23: **App icon `badge`** (an ID badge) added to §4's set for HR Portal (Ryan approved, #574). Drawn in `shell.js` (Dashboard 0.58.1).
- 2026-12-23: **HR module** (`hr`, 127.0.0.1:3111, `"opendental": "none"`) added to the ports (Ryan, kickoff `prompts/14-hr.md`). Additive.
- 2026-12-22: **Patient links** (Ryan approved, "do 1-5"): optional manifest `patients` (`open`, `label`, `search`) and the row mark `data-tdc-patient`, for the shared patient menu and patient search in Go to (§4).
- 2026-12-19: **Owner unlock** (Ryan approved, #441): owner logins get signed `X-TDC-Unlock`/`X-TDC-Sig3`; owner-only parts stay behind a 15-minute password pop-up (Dashboard 0.51.0, Practice Numbers). **Tooth numbers from Open Dental** (Ryan approved, #436): `TDC_TEETH` is `universal` or `fdi`, set by the Dashboard from Open Dental, no switch anywhere. `X-TDC-Prov` is set in Settings → **People** (the page Users became). Additive; still contract version 1.
- 2026-12-15: **Flex connection** (Ryan approved, #335): Settings → Connections gets a **Flex** card with one field, the Flex address, sent as `FLEX_URL` to switched-on modules whose manifest `uses` `"flex"` (§4, §8). Modules show the standard **Open in Flex** control (DESIGN §5) on an open patient and on patient rows, only when `FLEX_URL` is set; Insurance drops its own Flex field. Additive; still contract version 1.
- 2026-12-15: **Shared settings live in the Dashboard** (Ryan, 2026-12-15): practice name, tooth numbers, Claude model, office mic and office words are set once in Dashboard → Settings and reach modules as `TDC_PRACTICE`, `TDC_TEETH`, `TDC_AI_MODEL`, `TDC_MIC`, `TDC_OFFICE_WORDS` in `module.env` (§8); the Dashboard alone sets the speech model (§1); manifest `settingsIn` puts a module page as a tab on a shared Settings page (§4), first Practice Numbers' job titles and pay in Settings → People (owner only). Modules drop their own copies and Status lists. Additive; still contract version 1.
- 2026-12-15: **Home shows one row per tile** (Ryan approved, #312): the first item is the row's detail line; no "+N more". Tile JSON unchanged, so no module needs to change.
- 2026-12-14: **Users, module access and the provider header** (Ryan approved, #210): Dashboard → Settings → **Users** is the one place for login, roles, per-user module access, the Open Dental provider and optional employee links; new signed `X-TDC-Prov` with `X-TDC-Sig2` (§3). Additive: `X-TDC-Sig` is unchanged. **Smart Notes writes** (Ryan approved, #236): No buildup needed takes a planned D2950 off today's appointment, and same-day unbilled completed procedures can be corrected or removed through the gateway's `plan_change` (§4). Still contract version 1.

- 2026-12-13: wording only: §5b's standalone apps are Supply Room and Office Tasks; the Lab Tracker's Hostinger app is retired and the Lab Tracker is the `lab` module (Ryan, 2026-12-12, #97). Still contract version 1.
- 2026-12-12: **App icons** `clipboard` (Treatment Planner), `note` (Smart Notes), `checklist` (Office Tasks) added to §4's set (Ryan approved, #65). **Office Tasks' module id is `tasks`** (was `maintenance`; Ryan, 2026-12-12, #56), port 3107. Still contract version 1.
- 2026-12-12: **Treatment Planner is live as `planner`** (Ryan, 2026-12-12): `voice` is retired (the Dashboard moves its saved settings, the install moves its folders, `/m/voice/` pages redirect, the gateway gives `planner` the `voice` preset). The **speech service** is its own part (`services/speech/`, `127.0.0.1:3110`) with a small API (`GET /health`, `POST /model` `{choice, threads}`, `POST /transcribe` WAV body + `X-Prompt`, `POST /test`); Planner and Smart Notes pass the owner's Fast/Accurate choice to it. Still contract version 1.
- 2026-12-12: **Calm home** (Ryan): tile `label`, short `value`, items most important first (3 shown), one fact per tile, `headline` (manifest `"headline": true`), and `names=0` in `X-TDC-Office` unless Settings → Office shows names on Home (§3, §4, §5). Still contract version 1: additive.
- 2026-12-12: **One Settings door** (Ryan, 2026-12-12): manifest `settings` (§4) lists a module's own settings page, shown as a tile in the new **Apps** group of Dashboard → Settings. Modules drop their own Settings buttons. Still contract version 1: additive.
- 2026-12-12: **Voice Charting splits into two modules** (Ryan, 2026-12-12, #398). **Treatment Planner** (`planner`, `127.0.0.1:3103`, today's Voice Charting renamed; `voice` keeps working until the Dashboard and Installer switch) plans large treatment at comprehensive and new-patient exams. **Smart Notes** (`notes`, `127.0.0.1:3109`) writes every visit's clinical note into the visit's group note and **signs it only when the note's own provider taps Sign** after seeing the final text (a change to PLAN's never-sign rule for Smart Notes notes only; plans are never signed; needs the Connector's signing tool, #399). They share data only through Open Dental. The office mic becomes its own **`speech`** part (`127.0.0.1:3110`, reached by `planner` and `notes`; audio and text never stored or logged); the Dashboard allows audio uploads to `/m/planner/` and `/m/notes/`. Next free port 3111. Still contract version 1: additive (`voice` remains an alias during the switch).
- 2026-12-11: **QuickBooks Online keys** (#391, approved by Ryan): Settings → Connections gets a **QuickBooks Online** row (`QBO_CLIENT_ID`, `QBO_CLIENT_SECRET`), written to the `module.env` of switched-on modules whose manifest `uses` `"quickbooks"` (§4, §8): Practice Numbers, for overhead and profit from the monthly Profit & Loss. Read-only, no patient data. The OAuth sign-in runs in the module (callback `/m/numbers/qbo/callback` through the Dashboard on the office address); the module makes outbound HTTPS calls to Intuit only. Still contract version 1: additive.
- 2026-12-11: **Away address for Tailscale** (Ryan, 2026-12-11). Outside access uses remote.toledodentalcare.app → the server's Tailscale address (100.x), on the same certificate as the office name; no subnet route to 192.168.1.200, which clashes with home networks on the same range. Nothing changes for modules.
- 2026-12-08: **Outside access through Tailscale, not a Cloudflare Tunnel** (Ryan, 2026-12-08). Cloudflare signs a BAA only with Enterprise customers, and a Tunnel decrypts traffic on Cloudflare's servers. Tailscale is end-to-end encrypted (Tailscale can't decrypt it) and its terms say it isn't a business associate. Tailscale runs as its own TrueNAS app (`tailscale`, host network) that advertises only the office server's address (`192.168.1.200/32`); Tailscale's access rules allow only `192.168.1.200:3443`, the Dashboard. People open the same `https://office.toledodentalcare.app:3443` from home. The Cloudflare Tunnel token row is removed from §8. Still contract version 1.
- 2026-12-04: **Office mic speech engine** (whisper.cpp on the office server, `127.0.0.1:3110`, built into the Voice Charting image in 0.5.0, so no separate service) for a 🎤 button in Voice Charting (Ryan, 2026-12-04, trial). Only Voice Charting calls it; audio is held in memory for one request and never stored or logged, and neither is the text. The Dashboard allows the microphone on its own pages and audio uploads to `/m/voice/`. Still contract version 1: additive.
- 2026-12-03: **Dental Daysheet** (`daysheet`) manifest `"opendental": "write"` for one action: plan BWX/FMX as treatment planned and attach it to that day's appointment, after a confirm. The gateway's `daysheet` key allows only that (office x-ray codes, that patient's appointment; opendental-claude #78); tested on PatNum 8133 first (issue #285, approved by Ryan 2026-12-02). Still contract version 1: additive.
- 2026-12-02: **AI and web page service connections** (#273, approved by Ryan): Settings → Connections gets **AI** (Claude, OpenAI, Gemini) and **Web page services** (Apify, ScrapingBee, Bright Data) groups. Each service has a card with Test, a status, Replace/Remove, and a **Use first** order per group. Keys go only to switched-on modules whose manifest `uses` the group (§4, §8). Modules with Open Dental get only the AI keys ticked *OK for patient information (BAA signed)*; scrapers need no BAA. The Supply Room keeps its own setup when running alone. Still contract version 1: additive (replaces the fixed Anthropic row).
- 2026-12-01: **Treatment Finder adds call notes** to Open Dental as commlogs (§4 `"opendental": "write"`; issue #248, approved by Ryan): only commlogs, through Confirm and a read-back, never edits or deletes. Still contract version 1: additive.
- 2026-12-01: **`recheck` file** after a database switch (§8; Dashboard #52, approved by Ryan): the Dashboard writes `module-settings/<id>/recheck`; the module clears its cache, re-checks demo/real and deletes it within 30 s. Still contract version 1: additive.
- 2026-12-01: **`shield` and `shield-check` icons** added to the shared icon set (§4; issues #206 and #224, approved by Ryan): `shield` (plain) means insurance; `shield-check` means insurance that has been confirmed / verified. Drawn by the Dashboard's `shell.js`. Still contract version 1: additive.
- 2026-12-01: the default data folder is **`dental-office-suite`** (was `tdc-office`), the suite's future name (Ryan). Only examples and defaults change; the layout inside is the same.
- 2026-12-01: **Insurance** module (`insurance`, 3108, manifest `"opendental": "write"`) added by Ryan; the Anthropic key also goes to its `module.env`; an eligibility-service key later (phase 2). Next free port 3109. Still contract version 1: additive.

- 2026-11-30: **demo or real through the drop box** (issue #145, approved by Ryan): the Dashboard's demo/real choice writes `gateway/inbox/opendental.env` (demo: address only, no keys); **Reset demo data** is `gateway/inbox/demo-reset`; `status.json` gains `"opendental": "demo"` and `demoReset` (§8). Still contract version 1: additive.
- 2026-11-30: **one shared demo Open Dental** (Docker image `opendental-demo`), which the real gateway connects to instead of a real Open Dental. The gateway reports `"opendental": "demo" | "real"` (detected, never set by hand). Modules use `TDC_DEMO_ONLY=on` for laptops, tests and CI instead of `TDC_STAGE`. A **Demo data** badge appears in the shared header. The old demo gateway retires (Ryan; §1, §6, §8, §10). Still contract version 1: `stage`, `fake` and `TDC_STAGE` keep working during the switch-over.

- 2026-11-30: the shared settings folder is renamed **`module-settings`** everywhere (Ryan): on the host `${TDC_DATA}/module-settings` (was `modules`), and inside the Dashboard and gateway containers `/module-settings` (was `/modules`). A module still sees only its own subfolder, at `/config/shared`. Still contract version 1.

- 2026-11-29: the Lab Tracker (`lab`, 3105), Supply Room (`supply`, 3106) and Office Tasks (`maintenance`, 3107) become modules; manifest `"opendental"` (`read`/`write`/`none`), and modules with `"none"` need no gateway key or stage check (§1, §4; issue #72, approved by Ryan). Provider colours: `providers.json` from the gateway, Dashboard → Settings → Providers, `prov` in `X-TDC-Office`, `--tdc-prov-*` tokens (§3, §8; issue #87, approved by Ryan). Still contract version 1: additive.

- 2026-11-29: the Cloudflare Tunnel token is a plain file `/modules/tunnel/token` (was `tunnel.env`), because the official tunnel container has no shell to read an `.env` file (§8; issue #97, approved by Ryan). Still contract version 1.

- 2026-11-29: a module's own folder `${TDC_DATA}/modules/<id>` is mounted **read-write** at `/config/shared` (was read-only), so its runner can clear the `update.json` request and write `version.json` (§8, §10; issue #83, approved by Ryan). The module never writes `module.env`, which stays mode 600, owner 568. Still contract version 1.
- 2026-11-29: every key and setting is entered in the Dashboard (§8 Connections, write-only keys, the Open Dental drop box to the gateway, gateway `status.json`) and updates and backup are driven from it (§10 `update.json`/`version.json`, encrypted backup) (issue #70, approved by Ryan). Still contract version 1: additive; `.env` keeps working for laptops and tests.

- 2026-11-27: §3 `X-TDC-Office` header: clinic days, closed dates and time zone are set once in Dashboard → Settings → Office and passed to every module (issue #56, approved by Ryan). Not signed; modules fall back to their own defaults. Still contract version 1: additive.
- 2026-11-16: new §5b, tiles from the standalone apps (Lab Tracker, Supply Room, Office Tasks): `/tdc/tiles/<id>`, Bearer `TILE_TOKEN`, full links, counts and short labels, no patient names (issue #23, approved by Ryan). Still contract version 1: additive.
- 2026-11-16: §6 now points to DESIGN.md, the shared design Ryan approved (warm base from the logo, one accent per module, Archivo/Figtree/JetBrains Mono served by the Dashboard, new list classes, phone layout). Still contract version 1: additive for modules.
- 2026-11-29: Docker packaging (§10): one image per repo on ghcr.io, a shared data-folder layout, and the one-file install `tdc-office.yaml` with module on/off switches and automatic keys.
- 2026-11-29: module settings come from the Dashboard's Settings → Modules page through a shared folder on TrueNAS (§8). Ryan pastes only each module's gateway key; the Dashboard makes the module secrets.
- 2026-11-27: there is no separate demo database. Dashboard, modules and gateway run in the office on TrueNAS with the real Open Dental (gateway `"stage": "live"`, every module key). Building and testing use fake data with `TDC_STAGE=design`. Modules check that the gateway's stage matches their own. Hostinger serves no Open Dental data. Outside use: Cloudflare Tunnel to the Dashboard only, behind Cloudflare Access. Still contract version 1.
- 2026-11-16 (superseded 2026-11-27): the design stage uses Ryan's Open Dental **demo database** through the office gateway and a secure tunnel. The stage guard is now the gateway's `"stage"` (`design`/`live`) instead of `"fake": true`. No Open Dental data on disk on Hostinger. Still contract version 1.
- 2026-11-15: clarified the signature (key, `pathAndQuery`), tiles are requested as the logged-in user, pass-through cookie and redirect rules, no inline scripts, `X-TDC-Background` (issues #6, #7, #8). Still contract version 1: no module had been built yet.
