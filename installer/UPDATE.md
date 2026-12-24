# Updates

## How updates work

Each part of Dental Office Suite (the Dashboard, the gateway and every module) **updates itself**. There's nothing to download or click.

- **Every night at 3 am** (office time), each part checks GitHub for a newer **regular** release. Test versions are never installed.
- A new version is installed only if:
  - the download matches its published checksum;
  - it accepts the practice's current settings;
  - it answers its health check within a minute of starting.
- **If any of those fail, it goes straight back** to the version that was working and never tries that version again. Staff may see the page reload once; nothing else.
- Settings, staff, keys and module records are never touched by an update. They live in the data folder, not in the app.
- **The container images themselves don't update at night**, only the code inside them. When a new part is added to the install file (or a part's notes say it needs a newer image), also pull the newest images once: TrueNAS **Apps → dental-office-suite → Update** (on other Linux: `sudo docker compose -f tdc-office.yaml pull` and `up -d`).

## Settings → Modules and updates (in the Dashboard)

One slim row per part (Dashboard, gateway, each module) with its version, **Update now** and, for modules, the on/off switch. Everything else for that part is under its **Details**.

| You want to… | Do this |
|---|---|
| Get a fix **now** instead of tonight | **Update now** on that part's row |
| Go back to the version before | That part's **Details → Roll back**. It stays on the older version until you press **Update now** or turn automatic updates back on |
| Stop a part updating for a while (e.g. during a busy week) | That part's **Details**, turn **Automatic updates** off |
| Stay on one exact version | That part's **Details**, **Pin** it to that version number |

Only an owner can update, roll back or switch updates off; admins can see versions and results. Each change is listed in **Settings → History**.

**The demo Open Dental** is the one part that doesn't update itself: it gets a new version when the app is updated in TrueNAS (**Apps → dental-office-suite → Update**, or `docker compose -f tdc-office.yaml pull && docker compose -f tdc-office.yaml up -d`). It holds only invented data, so there's no rush.

## Pinning in the install file (advanced)

Normally you never edit `tdc-office.yaml` again. Two settings in it **override the Dashboard** for one part, for unusual cases:

- `AUTO_UPDATE: "off"` under a part's `environment:` stops that part's updates completely. The Dashboard's buttons then can't update it either.
- `UPDATE_PIN: "1.2.3"` keeps a module on that version.

If you add one, the Dashboard's Updates page shows that part as "set in the install file". Remove the line, then **Apps → dental-office-suite → Edit → Save** on TrueNAS (or `docker compose -f tdc-office.yaml up -d`) to hand control back to the Dashboard.

The `:latest` after each image name is only the version a **new** install starts from. Changing it doesn't pin anything, because each part updates itself.

## Something broke after an update

1. **Settings → Modules and updates →** the part that changed last night **→ Details → Roll back.**
2. If the Dashboard itself won't open, restart the app: on TrueNAS, **Apps → dental-office-suite → Restart**. If the new version fails its checks, the Dashboard goes back to its last working version on its own.
3. Still stuck: see TROUBLESHOOTING.md, then tell the developer which part and which version (shown on the Status page).
