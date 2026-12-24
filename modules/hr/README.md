<p><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal-dark.svg"><img src="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal.svg" alt="Dental Office Suite" height="56"></picture></p>

# HR Portal (Dental Office Suite module)

The practice's own employee records and HR forms, inside the Dental Office Suite. Today it has **employee records, licenses with reminders, forms to fill in and sign, and required-form tracking**. The policy manual with its versions, more printing, and importing older papers come next.

> **Before the first real record:** switch HR Portal on, then save one **Dashboard settings backup** and keep it somewhere other than the office server. It holds the key that opens HR's files. The nightly off-site backup already covers HR's folder.

## What's on each page

- **Employees** (owner and office manager): one record per person, with a search, status tiles, and Group by. Applicants and former employees are here too.
- **To review**: certificates to check, requests waiting for an answer, forms out for signature, and drafts.
- **Required**: who is missing what. **Send all missing forms** sends the rest. **Change the list** sets which forms are required, for whom, once or every year, and can send them by themselves to new people. Form I-9 and the W-4s are ticked off with a date.
- **Forms**: about 90 forms in plain language. Start one, send it to several people, or print it blank. **Official forms** links to the current government copies.
- **Expiring**: licenses that lapsed or run out within 30, 60 or 90 days.
- **My record** (everyone): the person's own record, forms to sign, and copies of what they signed. They can add certificates and correct their own phone, address and emergency contacts.
- **History**: who added, changed, sent, signed, opened or printed something, and when. It names forms and fields, never what was in them.
- **Settings** (Dashboard → Settings → Apps → HR Portal): required forms, signed copies, and kinds of licenses.

## Signing

- **On screen:** read it, tick the box to agree, type the full name, and draw a signature. HR keeps who signed, when, the exact wording they saw, and a seal (SHA-256). If anything is changed later, the page shows a red warning.
- **Someone without a login** signs on an office device with a manager beside them, and the record says who was there.
- **On paper:** print it, sign it, attach a photo or scan, and file it.
- A signed form is never edited. To correct one, cancel it (it stays on file) and start a new one.

## Who sees what

| | Owner | Office manager (admin) | Everyone else |
|---|---|---|---|
| Employee records and licenses | All | All | Their own |
| Confirm a license | Yes | Yes, but not their own | No |
| Ordinary forms | All | All | Their own |
| Medical part (hepatitis B, accident reports, leave, health papers) | Yes | Only their own forms | Only their own forms |
| Pay forms (offers, pay changes, direct deposit) | Yes, after **Show owner numbers** | Only their own | Only their own |
| A concern or harassment report | Only if it was sent to them | Only if it was sent to them | The person who wrote it |
| Whole file as a zip, signed copies | Yes | No | No |
| Delete a record | Yes, by typing the name | No | No |

Medical and pay papers never show on tiles, the office manager's lists, or their history.

**Linking someone's login:** they open HR once from the Dashboard. Then edit their record and choose their login.

## Where the records live

In HR's data folder: `/config/data` in the container, which is `hr/data/` in the suite's folder on the office server. On a PC it's `data\` next to `server.js`. Every file is encrypted (AES-256-GCM) with `HR_KEY`.

**If that key is lost, the records can't be read again, by anyone.** The Dashboard makes it and its settings backup must hold it. With a wrong key HR locks itself and changes nothing.

**Backup:** the suite's folder, HR included, goes to Backblaze every night. The key is in that same copy, so also keep a Dashboard settings backup somewhere else, such as the password manager.

## Signed copies in the owner's own folder

When the office install connects a folder (`/archive` in the container, `HR_ARCHIVE_DIR` on a PC), HR saves a PDF of each finished form there by itself, by person: `Personnel file`, `Confidential`, `Medical`, `Pay`. The owner can also save one person's whole file as a zip. If the folder can't be reached, HR catches up later.

**These copies are ordinary files.** Anyone who can open the folder can read them, so only the owner's login should reach it. Concerns and complaints are never copied there, because the folder can't keep them to the one person they were sent to.

Encryption protects a copied disk or backup. Someone who runs the office server itself can still reach the key, as with any program there.

## Run it on a Windows PC (for testing, invented people only)

1. Install Node.js 20 or newer from nodejs.org.
2. In the Dashboard: **Settings → Modules and updates → Add a module**: id `hr`, address `http://127.0.0.1:3111`. Copy the secret it shows.
3. In this folder, copy `.env.example` to `.env` and paste the secret after `MODULE_SECRET=`.
4. Make a test key: open Command Prompt and run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Paste the result after `HR_KEY=`.
5. Double-click `start.cmd`. Open the Dashboard and go to HR.

## How to test

1. **Employees → New employee**: add an invented person, with a start date.
2. Open the record. Under **Required forms**, choose **Send** on one form, or **Send all missing**.
3. Sign in as a staff login and open HR once. As the owner, edit the record and choose that login. The person now sees the forms under **My record**, and can sign one.
4. As the owner, open the signed form: it shows the signature and "Unchanged since it was signed". Try **PDF copy** and **Print**.
5. Start an **Offer letter**. Sign in as the office manager: it isn't anywhere.
6. Add a **license** that runs out in three weeks. **Expiring** and the home tile show it.
7. For the PDF folder, make an empty folder, put its path after `HR_ARCHIVE_DIR=` in `.env`, restart, and sign a form.

## In the office (TrueNAS)

The image is `ghcr.io/mullet156/dental-office-suite/hr`. It's in the one-file install (`installer/tdc-office.yaml`, service `hr`), and it starts switched off. To turn it on, once the office's app has the current install file: **Dashboard → Settings → Modules and updates**, switch **HR Portal** on (Dashboard 0.58.0 or newer; it makes the storage key then). At first only owners can open it: give it to staff in **Settings → People**. Then save a settings backup and keep it off the server. Updates come each night from the `hr-v…` releases, and **Settings → Modules and updates** can update now, pin a version or roll back.

## Not legal advice

The forms are practical starting points: have an HR adviser or employment lawyer look them over, above all offers, warnings, terminations, leave, accommodation and testing. What to keep, for how long, and who may see it are questions for an HR adviser. The open ones are in issue #561. HR keeps everything until the owner deletes it.

## For developers

`npm test` runs the tests (invented people only, no npm packages). `node ../../dashboard/scripts/check-module.js http://127.0.0.1:3111 --env .env` checks the module contract. See `CLAUDE.md`.

## License

Copyright (c) 2026 Ryan A. Millet. All rights reserved. See [LICENSE](LICENSE).
