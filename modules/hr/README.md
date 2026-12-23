# HR (Dental Office Suite module)

The office's HR forms: start one, send it, sign it on any device, and keep it in the person's file on the office server. Nothing goes to the cloud.

## How it works

- **My forms** (everyone): what's waiting for your signature, requests you've sent, and copies of everything you've signed.
- **Start a form** (everyone): time off, time corrections, mileage, continuing education, a hazard, a concern and more.
- **To review** (owners and office managers): requests waiting for an answer, forms out for signature, drafts.
- **People**: a personnel file and a separate confidential file for each person. **Send the new hire packet** sends ten forms at once.
- **Official forms**: links to the current I-9, W-4, OR-W-4 and state notices. They aren't copied here because agencies change them.

Signing: tick the consent box, type your full name, and draw a signature if you like. People with a Dashboard login sign on their own login. Applicants and temps without one sign on an office device with a manager beside them, and the record says who was there.

## Who can see what

| Form | Who can open it |
|---|---|
| Ordinary forms | The person, owners, office managers |
| Forms that show pay | The person, and owners after **Show owner numbers**. Owners can let office managers see them in Settings |
| A concern or harassment report | Only the person who filed it and the one they chose (owner or office manager) |
| Managers' notes (interviews, investigations) | Managers only |

These rules are about this app. Someone who runs the office server itself can reach its files, as with any program there.

## What it keeps

In its data folder: `people.json`, `settings.json`, one file per form in `docs/`, scans in `files/`, and `seals.log`. Signed forms can be cancelled with a reason, never edited or deleted. Each signature is sealed, so a later change shows a red warning. **The office backup must include this folder.** Print or save any form as a PDF from its page.

## Try it on a Windows PC

1. Install Node.js 20 or newer. In the Dashboard: **Settings → Modules → Add a module**, id `hr`, address `http://127.0.0.1:3111`. Copy the secret.
2. Copy `.env.example` to `.env`, paste the secret after `MODULE_SECRET=`, and double-click `start.cmd`.

## Before using the forms for real

They're practical starting points, not legal advice. Have an HR advisor or employment lawyer look them over, above all the offer, warning, termination, leave, accommodation and testing forms.
