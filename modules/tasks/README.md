# Office Tasks (TDC Office module)

The office checklist: daily, weekly, monthly, quarterly and yearly tasks, subtasks, Downtime chores and the completion log, inside the Dental Office Suite. It's the Office Tasks app that ran on Hostinger (https://tasks.toledodentalcare.app), moved into the suite on 2026-12-24:

- **One login.** Staff open it from the Dashboard. There's no office password and no "Logging as": every log entry is stamped with the person signed in to the Dashboard.
- **Same pages.** Today, Overdue, Due soon, Not started, Completed, All tasks, Downtime, the Log, the (i) help, the Done button, ⋯ for a note or another date, subtasks.
- **Who can change things.** Everyone can log tasks, tick subtasks and remove their own log entries. Owners and admins can also add, edit, reorder and delete tasks, change the schedule rules, import, reset, and remove anyone's log entries.
- **Settings** are in **Dashboard → Settings → Apps → Office Tasks** (owners and admins): clinic days, schedule rules, import & export, reset & delete. Clinic days come from Dashboard → Settings → Office. Team initials, the logo, themes and the tile code are gone: the Dashboard has those.
- **Home tiles:** *Overdue tasks* and *Due this week*.
- **Sounds** are the suite's: a chime on Done and a little fanfare when a list is finished, switched on or off per device in the initials menu (More on phones).
- It doesn't use Open Dental and keeps no patient data.

## What it keeps

One file, `tasks.json`, in its data folder (`/config/data` on the office server, `data\` next to `server.js` on a PC), plus `tasks.json.bak`, the copy before the last change. The office backup covers the folder.

| Part | What's in it |
|---|---|
| tasks | Each task: name, how often, its days / day of the week / quarters / due-by date, subtasks and their ticks, order, on or off, when it was last done |
| log | One entry per time a task was done: date, initials, login name, optional note |
| settings | Schedule rules (due soon windows), reset dates, clinic days (only used if the Dashboard doesn't send them) |

## Moved from the Hostinger app (2026-12-24)

Staff moved over on **2026-12-24**: the Hostinger app's Full backup (66 tasks, 91 log entries, schedule rules, reset dates) was imported here and matched the old app row for row (all five tiles, each task's status, next and last dates). The Hostinger app at https://tasks.toledodentalcare.app now shows "Office Tasks has moved" with the Dashboard's addresses and saves nothing.

- **Its data stays on Hostinger, unchanged, for 30 days** (until about 2027-01-23). `https://tasks.toledodentalcare.app/?old` shows it read-only and can still make a Full backup.
- **To go back:** revert TDC-Office-Tasks #33 and #34 (the old app works again as it was) and switch Office Tasks off in Settings → Modules and updates. Anything logged in the module in the meantime would need to be entered there by hand.
- **Importing again** is always safe: tasks and log entries keep their ids, so a second import only adds what's new.

## Run it on a Windows PC (for testing)

1. Install Node.js 20 or newer from nodejs.org.
2. In the Dashboard: **Settings → Modules and updates → Add a module**: id `tasks`, address `http://127.0.0.1:3107`. Copy the secret it shows.
3. In this folder, copy `.env.example` to `.env` and paste the secret after `MODULE_SECRET=`.
4. Double-click `start.cmd`. Open the Dashboard and go to Office Tasks.

## In the office (TrueNAS)

Office Tasks is in the one-file install (`installer/tdc-office.yaml`, service `tasks`, image `ghcr.io/mullet156/dental-office-suite/tasks`). To turn it on: **Dashboard → Settings → Modules and updates**, switch **Office Tasks** on. The Dashboard writes its secret for it within a minute; nothing is copied by hand. Its data is in the suite's data folder under `tasks/data/`.

**Updates** come by themselves each night (3 am), from the `tasks-v…` releases on GitHub; **Settings → Modules and updates** can update now, pin a version or roll back.

## For developers

- `npm test` runs the tests (invented tasks only). `node ../../dashboard/scripts/check-module.js http://127.0.0.1:3107 --env .env` checks the module contract.
- `public/sched.js` is the one copy of the schedule rules, used by the page and by the tiles.
- `public/tasks.js` talks to the server only through `POST <base>/api` (the same operations as the Hostinger app's api.php). `lib/app.js` checks who may do what.
