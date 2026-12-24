# HR (Dental Office Suite module)

The office's HR forms: start one, send it, sign it on any device, and keep it in the person's file on the office server. Nothing goes to the cloud.

## How it works

- **My forms** (everyone): what's waiting for your signature, requests you've sent, and copies of everything you've signed.
- **Start a form** (everyone): time off, time corrections, mileage, continuing education, a hazard, a concern and more.
- **To review** (owners and office managers): requests waiting for an answer, forms out for signature, drafts.
- **Required** (owners and office managers): who is missing what. Each employee has a checklist: done, waiting, overdue, missing, or due again. **Send all missing forms** sends the rest. **Change the list** sets which forms are required, for whom, and once or every year, and can send them automatically. Form I-9 and the W-4s are ticked off with a date; no copy is stored.
- **Send forms**: any forms to one person, several, or everyone. A form that needs filling in first (such as a policy change) is filled in once. **Take it back** removes one nobody has signed.
- **People**: a personnel file and a separate confidential file for each person.
- **Official forms**: links to the current I-9, W-4, OR-W-4 and state notices. They aren't copied here because agencies change them.

Signing: tick the consent box, type your full name, and draw a signature if you like. People with a Dashboard login sign on their own login. Applicants and temps without one sign on an office device with a manager beside them, and the record says who was there.

On paper: **Print blank** prints any form with lines to write on. **Sign on paper instead** prints a person's form, then keeps it open until the scan is attached and checked.

## PDF copies for long-term storage

Every finished form is saved as a PDF with its answers, signatures, history and seal, plus any scans, in `archive/<person>/Personnel file` or `Confidential file`. Set `HR_ARCHIVE_DIR` to put them in another folder. **Only the owner should be able to open that folder:** it holds pay and medical papers. Concerns and complaints are never copied there; they stay in the app, where only the person who filed one and the one they chose can open it.

## Who can see what

| Form | Who can open it |
|---|---|
| Ordinary forms | The person, owners, office managers |
| Forms that show pay | The person, and owners after **Show owner numbers**. Owners can let office managers see them in Settings |
| A concern or harassment report | Only the person who filed it and the one they chose (owner or office manager) |
| Managers' notes (interviews, investigations) | Managers only |

These rules are about this app. Someone who runs the office server itself can reach its files, as with any program there.

## What it keeps

In its data folder: `people.json`, `settings.json`, one file per form in `docs/`, scans in `files/`, PDFs in `archive/`, and `seals.log`. Signed forms can be cancelled with a reason, never edited or deleted. Each signature is sealed, so a later change shows a red warning. **The office backup must include this folder.** Print or save any form as a PDF from its page.

## Try it on a Windows PC

1. Install Node.js 20 or newer. In the Dashboard: **Settings → Modules → Add a module**, id `hr`, address `http://127.0.0.1:3111`. Copy the secret.
2. Copy `.env.example` to `.env`, paste the secret after `MODULE_SECRET=`, and double-click `start.cmd`.

## Before using the forms for real

They're practical starting points, not legal advice. Have an HR advisor or employment lawyer look them over, above all the offer, warning, termination, leave, accommodation and testing forms.
