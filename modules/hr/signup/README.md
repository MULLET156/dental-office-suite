# Sign-up page (not running anywhere yet)

Lets a new employee fill in their contact details from home, before they have a login. It's the only part of HR that would face the internet, so it's separate, small, and **off until Ryan decides to use it**. It isn't in the office image.

## How it works

1. In HR, on a new employee's record: **Send a sign-up link → Make the link**, then text, email or copy it.
2. They open it on their phone and fill in their phone, email, address, emergency contacts and the user name they'd like.
3. Their phone locks the answers before sending them. HR collects them within about 15 seconds, files them on the record, and answers. Only then does the phone say their profile is created.

## What this page can and can't see

- It holds a sealed note for each link, and passes it on. The key is in the part of the link after `#`, which browsers never send to a website, so the page can't read a name or an address.
- The answers are deleted from it as soon as HR has filed them. The rest goes after 3 days, or when the link runs out (14 days).
- It takes orders only from this office's HR (Ed25519 signature). HR always calls out; nothing can call in to HR.
- A link works once. A new link stops the old one.
- It never asks for a password, a Social Security number, bank details or anything about health.
- What's left to trust: whoever controls this page could change its code to read what people type. So host it somewhere only the office controls. Also, anyone who gets the link before it's used could fill it in, so send it to that person only.

## Running it (later)

`node server.js` with `PORT`, `DATA_DIR` and `HR_PUBLIC_KEY` (shown in HR → Settings → Sign-up from home; not a secret). It must sit behind https at its own address, at the top level (`https://welcome.example.com/`). Then the owner enters that address in the same settings page.

It must be reachable from any phone. An address that only opens over Tailscale won't work for someone who isn't on it.
