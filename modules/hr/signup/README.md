# Sign-up page (in the install, not on the internet yet)

Lets a new employee fill in their contact details from home, before they have a login. It's the only part of HR that faces the internet, so it runs by itself, away from the records. Planned address at TDC: `https://forms.toledodentalcare.app/welcome` (Ryan, 2026-12-23).

## How it works

1. In HR, on a new employee's record: **Send a sign-up link → Make the link**, then text, email or copy it.
2. They open it on their phone and fill in their phone, email, address, emergency contacts and the user name they'd like.
3. Their phone locks the answers before sending them. HR collects them within about 15 seconds, files them on the record, and answers. Only then does the phone say the details are in.
4. **It never makes a login.** HR's Overview shows who is asking for one, and the owner or office manager approves it by making it in Settings → People.

## What this page can and can't see

- It holds a sealed note for each link, and passes it on. The key is in the part of the link after `#`, which browsers never send to a website, so the page can't read a name or an address.
- The answers are deleted from it as soon as HR has filed them. The rest goes after 3 days, or when the link runs out (14 days).
- It takes orders only from this office's HR (Ed25519 signature). HR always calls out; nothing can call in to HR.
- A link works once. A new link stops the old one.
- It never asks for a password, a Social Security number, bank details or anything about health.
- What's left to trust: whoever controls this page could change its code to read what people type. So host it somewhere only the office controls. Also, anyone who gets the link before it's used could fill it in, so send it to that person only.

## Running it

- In the office install it's its own container from the HR image: `node signup/server.js`, with `PORT=3112` and `DATA_DIR` set to a small folder it shares with HR. Nothing else is mounted: not HR's data, not its key, not the suite's settings.
- HR gets the same folder and two settings: `HR_SIGNUP_DIR` (HR writes `hr-public-key.txt` there, which isn't a secret) and `HR_SIGNUP_LOCAL=http://127.0.0.1:3112`, so HR talks to the page inside the server.
- On the office server it answers at 127.0.0.1:3112 only (in the install it has its own small network). A tunnel or proxy for this one address brings the internet to it: only `/welcome` exists, everything else answers "not found".
- Then the owner enters `https://forms.toledodentalcare.app/welcome` in HR → Settings → Sign-up from home. HR tests it before saving.
- Unlike the other parts it doesn't update itself at night. It changes only when the install is updated.
