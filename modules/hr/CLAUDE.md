# For agents working on HR

This folder (`modules/hr/`) is the **HR module**: office forms sent, filled in, signed and kept on the office server. Read the repo's top-level CLAUDE.md and `plan/` first (CONTRACT, DESIGN).

- Module id `hr`, port 3111, Node.js 20+ built-ins only, manifest `"opendental": "none"`. Releases `hr-v<version>`.
- **Forms are original wording** (`lib/forms.js`). Never paste text from an HR vendor, handbook service or government form. Government forms are links (`OFFICIAL`), always the agency's current copy.
- **This repo is public.** No practice pay rates, benefits, names, or signed or filled-in forms here, in issues, or in screenshots. The office's vendor manual and forms stay in the owner's private folder.
- A signed form keeps its own copy of the wording, so library changes never touch old papers. Bump `LIBRARY_VERSION` when wording changes.
- **Access rules live in `lib/flow.js` `access()`** and are tested in `test/hr.test.js`. Keep these true: coworkers see nothing; drafts are hidden from the person; `hidden` papers are never shown to the person; `pay` forms are for unlocked owners and the person; `route` forms open only for the filer and the one they chose; nobody signs for someone who has a login.
- Signed forms are never edited or deleted, only cancelled with a reason. Each signature is sealed (`sealOf`) and the seal is also added to `seals.log`. Changing what `sealOf` covers would break every old seal.
- Never ask for Social Security, full bank or ID numbers, birth dates, school dates, past pay or criminal history. Diagnoses stay out.
- Logs: method, path with ids removed, status. Tiles: counts and form names, never a person; confidential forms say "Confidential form".
- New or changed legal wording: tell Ryan it needs a look by an HR advisor or employment lawyer.
- `npm test`, and the Dashboard's `scripts/check-module.js`, before each merge.
- **Required forms** (`lib/required.js`): only forms signed by the person, never pay, complaints or managers' notes. A cancelled form doesn't count as done.
- **PDF archive** (`lib/pdf.js`, `archive()` in `lib/app.js`): never archive a `route` form; the folder has no per-person access rules. A failed archive write must never undo a signature; the daily sweep retries it.
- Show and file by the office's calendar day (`ymd`), never `toISOString().slice(0, 10)`.
