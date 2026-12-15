# Office Tasks (TDC Office module)

The office checklist: daily, weekly, monthly, quarterly and yearly tasks, subtasks, Downtime chores and the completion log, inside the Dental Office Suite. It's the Office Tasks app from Hostinger (https://tasks.toledodentalcare.app), moved into the suite:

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

## Moving from the Hostinger app

The Hostinger app stays in use until the switch-over. Nothing is ever read from its database directly.

1. **Practice run (any time):** in the Hostinger app, **Setup › Import & export › Full backup (.json)**. In the Dashboard, **Settings → Apps → Office Tasks → Import & export → Choose file…**, pick that file. It shows how many tasks and log entries it will bring in before anything is saved; then **Import**. Compare the two apps side by side: the numbers on the five tiles, a few tasks' Last and Next dates, Downtime and the Log.
2. **Switch-over (outside clinic hours, about 15 minutes):** take one more Full backup from Hostinger and import it again. Tasks and log entries keep their ids, so this only adds what was logged since the practice run; nothing is doubled. Then switch Office Tasks on in **Settings → Modules and updates** and put the Hostinger app in "moved" mode.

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
