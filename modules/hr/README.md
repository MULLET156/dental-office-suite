<p><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal-dark.svg"><img src="https://raw.githubusercontent.com/MULLET156/dental-office-suite/main/plan/brand/suite/logo-horizontal.svg" alt="Dental Office Suite" height="56"></picture></p>

# HR Portal (Dental Office Suite module)

The practice's own employee records and HR forms, inside the Dental Office Suite. It has **employee records, licenses with reminders, forms to fill in and sign, required-form tracking, the manual and policies with signatures, time off, checklists and reports**.

> **Before the first real record:** switch HR Portal on, then save one **Dashboard settings backup** and keep it somewhere other than the office server. It holds the key that opens HR's files. The nightly off-site backup already covers HR's folder.

## What's on each page

HR has two sides. It opens on **your own page**. The owner and office manager also have an **HR Admin** button for the office's side; **My HR** takes them back.

**Everyone** gets four pages, made for a phone:

- **Home**: what they need to do, one tap each, then shortcuts for time off, a certificate, an injury or any other form.
- **Papers**: copies of what they signed or sent.
- **My info**: their own record. They can correct their own phone, address and emergency contacts.
- **Policies**: the manual, the policies that apply to them, and their job description.

**Renewals:** from 90 days before a license runs out, the person sees **Renew your …** on their Home, and the number on the HR button counts it on every page of the suite. It stops when they add the new one. In HR Admin, **Expiring licenses** has a text or email reminder ready to send for each person; HR sends nothing by itself.

**HR Admin** (owner and office manager):

- **Packets** (HR Admin, Forms or a person's record): forms sent together, such as the New employee packet; the person signs them one after another. Pay forms in a packet are added and seen only by the owner. The I-9, W-4 and OR-W-4 open from the agency; the person hands them to the office, and no copy is kept with the packet. **Print it all** prints the packet blank.
- **Signing:** most forms are finished when the employee signs. Requests need the office's answer (one tap on Approve). Two-sided agreements are signed by the office as it sends them.
- **Overview**: Waiting for you, Your team (everyone, with what they still need), When you have time, and the next 30 days (time off, birthdays, work anniversaries, returns from leave).
- **People**: one record per person, with a search, status tiles, and Group by. Applicants and former employees are here too.
- **To review**: certificates to check, requests waiting for an answer, forms out for signature, and drafts.
- **Forms**: about 90 forms in plain language. Start one, send it to several people, or print it blank.
- **Policies**: write the text here or upload a PDF. Every version is kept, with who signed it. A new version asks everyone again, or choose **Save, ask later**.
- **Time off**: requests, who is away, and what's coming up. Balances stay in payroll.
- **Manual helper** (under Policies and More): writes a first draft of a policy manual from a few questions, and checks a policy, text or PDF, against your state's rules. See below.
- **Form I-9**: on each person's Required forms. Print the government's current form, then add a scan or photo of the signed one. The scans are kept apart: only an owner opens them, and they're never in the zip or the folder of signed copies.
- **More**: required forms (and **Send all missing forms**), expiring licenses, **Import files** (many PDFs or photos at once, then say what each one is), official government forms, **Reports** to print (licenses, contacts, required forms, time off, signatures for a policy, a new-hire packet), and history.
- **Law updates** (owner): changes in employment law for the office's state, and suggested wording for the forms they touch. See below.
- **History**: who added, changed, sent, signed, opened or printed something, and when. It names forms and fields, never what was in them.
- **Checklists**: start one on someone's record when they join or leave. The new person sees their own steps on their Home. HR also reminds you of 90-day and yearly reviews.
- **Settings** (Dashboard → Settings → Apps → HR Portal): the state, required forms, checklists and review reminders, signed copies, and kinds of licenses.

## Signing

- **On screen:** read it, tick the box to agree, type the full name, and draw a signature. HR keeps who signed, when, the exact wording they saw, and a seal (SHA-256). If anything is changed later, the page shows a red warning.
- **Someone without a login** signs on an office device with a manager beside them, and the record says who was there.
- **On paper:** print it, sign it, attach a photo or scan, and file it.
- A signed form is never edited. To correct one, cancel it (it stays on file) and start a new one.

## Law updates

Choose the office's state in **Settings → Apps → HR Portal**. Once a month, or when the owner chooses **Check now**, Claude searches the web for employment-law changes that affect an office of that size, and for changes taking effect in the next 4 months. Each one says what changed, whether it applies, what to do, which forms it touches, and where it came from. A source that isn't a government page is marked.

It can also suggest new wording for a form. **Nothing changes until the owner chooses "Use this wording"**, and they can edit it first or go back to the original later. Forms already sent or signed keep the wording they had.

- **Other states:** the forms were written for Oregon. The first check in another state goes through every form that mentions Oregon and suggests that state's wording. Read those before using the forms.
- **What is sent to Claude:** the state, how many people work there, and the wording of the office's blank forms. Never a name, a record or a filled-in form. It uses the office's own Claude key from **Settings → Connections**, so each check costs a little.
- **It isn't legal advice.** AI can miss a change or get one wrong. Read the source, and ask an HR adviser before changing anything important.
- **Your own policies:** off by default. Turn on **Look at your policies too** in the same place to include the ones written in HR (never PDFs). Leave it off if a policy names a person. Accepted wording becomes a new version; you choose when to ask people to sign it.

## Manual helper

- **No manual yet?** Answer a few questions, and Claude drafts it section by section for your state and size. Anything it doesn't know is marked **[Fill in: …]**, and it can't become your manual until those are answered. You edit it, then choose **Make it our manual**. Nobody is asked to sign until you do that in Policies.
- **Have one already?** Choose **Check it against the law** on the manual or a policy. You get what's missing, in conflict or out of date, each with its source and suggested wording. For a policy written in HR, accepted wording becomes a new version. For a PDF, copy the wording into the original and import it again.
- **When a law changes,** Law updates suggests wording for the policies too, if the owner turned that on.
- **What is sent to Claude:** the state, how many people work there, your answers, and the one policy you check. Never a record. Don't check a policy that has private details about someone, or whose owner doesn't allow it.
- **It isn't legal advice.** Have an HR adviser read it.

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
| Law updates and form wording | Yes | No | No |
| Delete a record | Yes, by typing the name | No | No |

Medical and pay papers never show on tiles, the office manager's lists, or their history.

**People and logins:** logins are made in **Settings → People**. The Dashboard shares its list with HR, so **People** shows everyone in the suite who has no record yet: add a record for one person or all of them, or link the record that has the same name. A record also says when a former employee's login still works, or when someone can't open HR Portal yet.

**A login for a new employee:** on their record, choose **Invite** (the Dashboard makes a one-time link to email, text or show as a QR code; they choose their own user name and password) or **Make their login** (opens Settings with their name filled in). **No login works until the owner or office manager switches it on**; HR Admin shows who is waiting. The invite opens only on the office network or over Tailscale, and they land on a short **Welcome** page.

**Accounts elsewhere:** a new employee's record has **Accounts to make**: what to type for their suite login, Open Dental and QuickBooks Payroll, with Copy buttons and a Done mark. HR doesn't sign in to those programs. Tax and bank details are typed by the employee in QuickBooks, never here.

**Sign-up from home:** the page is in the office install as its own container (`hr-signup`) and stays off the internet until the owner sets up its address; see [signup/README.md](signup/README.md) and the installer's INSTALL.md. When it's on, a new employee gets a link by text or email, fills in their details on their phone, and they land on their record. It never makes a login: HR Admin shows who is asking for one.

## Where the records live

In HR's data folder: `/config/data` in the container, which is `hr/data/` in the suite's folder on the office server. On a PC it's `data\` next to `server.js`. Every file is encrypted (AES-256-GCM) with `HR_KEY`.

**If that key is lost, the records can't be read again, by anyone.** The Dashboard makes it and its settings backup must hold it. With a wrong key HR locks itself and changes nothing.

**Backup:** the suite's folder, HR included, goes to Backblaze every night. The key is in that same copy, so also keep a Dashboard settings backup somewhere else, such as the password manager.

## Signed copies in the owner's own folder

When the office install connects a folder (`/archive` in the container, `HR_ARCHIVE_DIR` on a PC), HR saves a PDF of each finished form there by itself. Each employee has one folder, `Last, First (code)`, with `Personnel file`, `Confidential`, `Medical` and `Pay` inside; the short code keeps two people with the same name apart. A new name renames the folder. When someone's status is set to **Former**, their folder moves to `_Archived`, and back if they return. The owner can also save one person's whole file there as a zip. If the folder can't be reached, HR catches up within the hour.

**These copies are ordinary files.** Anyone who can open the folder can read them, so only the owner's login should reach it. Concerns and complaints are never copied there, because the folder can't keep them to the one person they were sent to.

Encryption protects a copied disk or backup. Someone who runs the office server itself can still reach the key, as with any program there.

## Run it on a Windows PC (for testing, invented people only)

1. Install Node.js 20 or newer from nodejs.org.
2. In the Dashboard: **Settings → Modules and updates → Add a module**: id `hr`, address `http://127.0.0.1:3111`. Copy the secret it shows.
3. In this folder, copy `.env.example` to `.env` and paste the secret after `MODULE_SECRET=`.
4. Make a test key: open Command Prompt and run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Paste the result after `HR_KEY=`.
5. Double-click `start.cmd`. Open the Dashboard and go to HR.

## How to test

1. **HR Admin → New employee**: add an invented person, with a start date.
2. Open the record. Under **Required forms**, choose **Send** on one form, or **Send all missing**.
3. Sign in as a staff login and open HR once. As the owner, edit the record and choose that login. The person now sees the forms on their **Home**, and can sign one.
4. As the owner, open the signed form: it shows the signature and "Unchanged since it was signed". Try **PDF copy** and **Print**.
5. Start an **Offer letter**. Sign in as the office manager: it isn't anywhere.
6. Add a **license** that runs out in three weeks. **Expiring licenses** and the home tile show it.
7. For the PDF folder, make an empty folder, put its path after `HR_ARCHIVE_DIR=` in `.env`, restart, and sign a form.

8. Choose a state in Settings, then **Law updates → Check now** (needs a Claude key, `ANTHROPIC_API_KEY=` in `.env` on a PC). It takes a few minutes.

## In the office (TrueNAS)

The image is `ghcr.io/mullet156/dental-office-suite/hr`. It's in the one-file install (`installer/tdc-office.yaml`, service `hr`), and it starts switched off. To turn it on: **Dashboard → Settings → Modules and updates**, switch **HR Portal** on (Dashboard 0.58.0 or newer; it makes the storage key then). At first only owners can open it: give it to staff in **Settings → People**. Then save a settings backup and keep it off the server. Updates come each night from the `hr-v…` releases, and **Settings → Modules and updates** can update now, pin a version or roll back.

## Not legal advice

The forms are practical starting points: have an HR adviser or employment lawyer look them over, above all offers, warnings, terminations, leave, accommodation and testing. What to keep, for how long, and who may see it are questions for an HR adviser. The open ones are in issue #561. HR keeps everything until the owner deletes it.

## For developers

`npm test` runs the tests (invented people only, no npm packages). `node ../../dashboard/scripts/check-module.js http://127.0.0.1:3111 --env .env` checks the module contract. See `CLAUDE.md`.

## License

Copyright (c) 2026 Ryan A. Millet. All rights reserved. See [LICENSE](LICENSE).
