<p><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal-dark.svg"><img src="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal.svg" alt="Dental Office Suite" height="56"></picture></p>

# HR (Dental Office Suite module)

The practice's own employee records, inside the Dental Office Suite. This is step 1: **employee records, licenses and certificates, and reminders before they run out**. Documents, signing, printing and importing come next.

> **Don't put real records in yet.** First the Dashboard has to make HR's storage key and keep it in its settings backup (issue #556), and the nightly off-site backup has to include HR's folder (issue #558). Until then HR says "HR isn't ready yet" in the office and saves nothing.

## What's on each page

- **Employees** (owner and office manager): one record per person, with a search, status tiles, and Group by status or job title. Former employees stay on file.
- **Employee record**: job title, status, temp or not, start date, birthday (never the year), phone, email, address, emergency contacts, Dashboard login, and licenses and certificates. No pay, anywhere.
- **Licenses and certificates**: number, dates, a note, and up to four pictures or PDFs. A newer one replaces the old one, which stays on file. Continuing education is kept as hours.
- **Expiring soon**: what has lapsed or runs out within 30, 60 or 90 days, and what's waiting to be checked. The home tile shows the same count, with the kind of license and never a name.
- **My record** (everyone): the person's own record. Staff add their own certificates with a phone picture. The owner or office manager confirms each one or sends it back.
- **History**: who added, changed or opened a record, and when. It names the fields, never what was in them.
- **Settings** (Dashboard → Settings → Apps → HR): which kinds of licenses the office keeps.

## Who sees what

| | Owner | Office manager (admin) | Everyone else |
|---|---|---|---|
| Employee records and licenses | All | All | Their own |
| Confirm a license | Yes | Yes, but not their own | No |
| Medical part (hepatitis B and other health papers) | Yes | No | No |
| Delete a record | Yes, by typing the name | No | No |

The medical part never shows on lists, tiles, or the office manager's history.

**Linking someone's login:** they open HR once from the Dashboard. Then edit their record and choose their login.

## Where the records live

In HR's data folder: `/config/data` in the container, which is `hr/data/` in the suite's folder on the office server. On a PC it's `data\` next to `server.js`. Every file is encrypted (AES-256-GCM) with `HR_KEY`.

**If that key is lost, the records can't be read again, by anyone.** The Dashboard makes it and its settings backup must hold it. With a wrong key HR locks itself and changes nothing.

Encryption protects a copied disk or backup. Someone who runs the office server itself can still reach the key, as with any program there.

## Run it on a Windows PC (for testing, invented people only)

1. Install Node.js 20 or newer from nodejs.org.
2. In the Dashboard: **Settings → Modules and updates → Add a module**: id `hr`, address `http://127.0.0.1:3111`. Copy the secret it shows.
3. In this folder, copy `.env.example` to `.env` and paste the secret after `MODULE_SECRET=`.
4. Make a test key: open Command Prompt and run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Paste the result after `HR_KEY=`.
5. Double-click `start.cmd`. Open the Dashboard and go to HR.

## How to test

1. **New employee**: add an invented person. Then **Add a license or certificate** with an expiration date three weeks away.
2. **Expiring** shows it under "Within 30 days", and the home tile counts it.
3. Sign in as a staff login and open HR. Only "My record" shows. Link that login on an employee record, then add a certificate and a picture from a phone.
4. Back as the owner, **Expiring** lists it under "Waiting for you to check". Confirm it, or send it back with a reason.
5. On an employee record, open the **Medical part**. Sign in as the office manager: it isn't there.

## In the office (TrueNAS)

The image is `ghcr.io/mullet156/dental-office-suite/hr`. It isn't in the one-file install or the Dashboard's list yet (issues #558 and #559). Once it is, updates come each night from the `hr-v…` releases, and **Settings → Modules and updates** can update now, pin a version or roll back.

## Not legal advice

What to keep, for how long, and who may see it are questions for an HR adviser. The open ones are in issue #561. HR keeps everything until the owner deletes it.

## For developers

`npm test` runs the tests (invented people only, no npm packages). `node ../../dashboard/scripts/check-module.js http://127.0.0.1:3111 --env .env` checks the module contract. See `CLAUDE.md`.

## License

Copyright (c) 2026 Ryan A. Millet. All rights reserved. See [LICENSE](LICENSE).
