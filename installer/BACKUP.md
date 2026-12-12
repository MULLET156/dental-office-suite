# Backing up and restoring Dental Office Suite

Dental Office Suite never stores Open Dental's own data (patients, charts, appointments). **Open Dental has its own backup; keep doing it.** What Dental Office Suite keeps is its settings, keys, staff logins and each module's own small records, all in **one data folder** (the one at the top of `tdc-office.yaml`).

## Two kinds of backup

| | **Settings backup** (one file) | **Data folder backup** |
|---|---|---|
| What it is | One file, locked with a passphrase you choose, made in the Dashboard | A copy of the whole data folder |
| What's in it | Staff and their logins, every setting and key (Open Dental, AI, web page services), which modules are on, the office certificate | Everything above, plus each module's own records (saved lists, drafts waiting for Confirm) and logs |
| Never in it | Open Dental data, module records | Open Dental data |
| Good for | A new or rebuilt server, a second office | Undoing a mistake on the same machine, getting module records back |
| How often | After any change to staff or keys, and at least weekly (the Dashboard warns after 7 days) | Automatic, daily |

Do both: the settings file is small and easy to keep somewhere safe; the data folder copy is the full picture.

## 1. Make a settings backup

1. Log in to the Dashboard as the owner.
2. **Settings → Backup → Make backup.**
3. Type your password, then a **passphrase** twice (at least 12 characters; a few unrelated words is easiest to remember).
4. Click **Make backup**. A file called `tdc-office-backup-<practice>-<date>.tdcbak` downloads.
5. Keep it somewhere off the server: a USB stick in the office safe, or a cloud folder such as Google Drive. It's encrypted, so it's safe there.
6. **Write the passphrase down** and keep it with the office's important papers, apart from the file. If the passphrase is lost, nobody can open the backup, not even us.

## 2. Back up the data folder (TrueNAS)

1. In TrueNAS go to **Data Protection → Periodic Snapshot Tasks → Add**.
2. **Dataset:** the Dental Office Suite data folder (for example `POOL/dental-office-suite`). **Lifetime:** 30 days. **Schedule:** daily. **Save.**
3. Keep a copy **off the box** too. Pick one of the three choices below (TDC uses the first). The data folder holds the Open Dental keys and module records, so the copy is **always encrypted** before it leaves the box: whoever stores it sees only scrambled data. Keep the encryption key or password with the Dashboard backup passphrase, on paper, **not** on the TrueNAS. Without it the copy can't be opened.

### Choice A: a second TrueNAS (TDC's choice)

Best if you have another TrueNAS somewhere else, for example at a second office or at home. There's no monthly fee.

1. The data folder must be an **encrypted** dataset. TrueNAS can only encrypt a dataset when it's made, so INSTALL.md step 1 sets that up. Download its key: **Datasets →** the dataset **→ Export Key**.
2. **Data Protection → Replication Tasks → Add.** Source: the Dental Office Suite data folder. Destination: the second TrueNAS (**SSH connection**, set up once with **Credentials → Backup Credentials**). Turn on **Include Dataset Properties**, so the copy arrives still encrypted. The second box can't read it without the key from step 1.
3. **Run Automatically**, using the daily snapshot task from step 2. **Save**, then **Run Now** once and check it turns green.

### Choice B: Backblaze B2

Cloud storage from a US company. For a folder this size it costs well under a dollar a month.

1. Make a Backblaze B2 account and a **private** bucket, then an **application key** for that bucket only. Ask Backblaze for their **BAA** (business associate agreement): the module records refer to patients, so treat the copy like any patient data.
2. In TrueNAS: **Credentials → Backup Credentials → Cloud Credentials → Add**, provider **Backblaze B2**, with the key from step 1.
3. **Data Protection → Cloud Sync Tasks → Add.** Direction **Push**, the B2 credential and bucket, source the Dental Office Suite data folder, schedule daily. Turn on **Remote Encryption** and type an encryption password and salt. **Save**, then **Run Now** once.

### Choice C: Amazon S3

The same setup as Backblaze, with Amazon Web Services. It usually costs a little more.

1. Make a **private** S3 bucket and an IAM user that can reach only that bucket. Accept the AWS **BAA** in AWS Artifact.
2. TrueNAS: **Cloud Credentials → Add**, provider **Amazon S3**, with that user's access key.
3. **Cloud Sync Tasks → Add**, the same as Choice B step 3, with **Remote Encryption** on.

**Any other Docker machine:** stop the suite (`docker compose -f tdc-office.yaml stop`), copy the whole data folder somewhere safe and encrypted, then start it again (`... start`).

## 3. Restore onto a new machine (settings file)

1. Set up the new machine and make an empty data folder (INSTALL.md steps 1–2).
2. Paste `tdc-office.yaml` (INSTALL.md step 3), with the new data folder at the top.
3. Open the Dashboard. On the setup wizard's first screen choose **Restore from a backup**.
4. Pick the `.tdcbak` file and type the passphrase.
5. The wizard shows a green tick for the Dashboard, the modules and the gateway, then the Open Dental connection light. Staff log in with their usual passwords. Tablets and PCs that trusted the old server's certificate keep working.

Module records (saved lists, drafts) aren't in the settings file. To get those back too, restore the data folder instead (next section).

## 4. Restore the data folder

- **Undo a mistake on the same TrueNAS:** **Datasets →** the data folder **→ Snapshots**, pick the day, **Rollback**. Then restart the app (**Apps → dental-office-suite → Restart**).
- **New machine:** copy the data folder to the new machine, paste `tdc-office.yaml` with that folder at the top, start. Everything comes back as it was.

## If something goes wrong

- **"That passphrase doesn't open this backup":** check for typos and capitals. There is no way around a lost passphrase: start fresh in the wizard and enter the keys again (the Open Dental developer key from the Open Dental developer portal, the customer key from Open Dental's API setup).
- **"This backup is from a newer version":** the new machine is running an older suite. Let it update (UPDATE.md), then restore again.
- **A script or app outside Dental Office Suite had its own gateway key:** module keys come back on their own, but a key made by hand can't be restored (only its fingerprint was kept). Make a new one for it after the restore (the gateway's `new-key` command; the developer can help).
- **The gateway part fails:** the Dashboard part is still restored. Open **Settings → Connections**, enter the Open Dental keys and press **Test**.

---

## How it works (for the agents building it)

Agreed in TDC-Office-Plan#77 (archived), from CONTRACT §8 and §10 (issue #70, approved by Ryan 2026-11-29). This section is the detail §10 refers to. Questions or changes: comment on #77.

### What goes in the settings file

| Part | Made by | Contents | Left out |
|---|---|---|---|
| `dashboard` | Dashboard | `users.json` (password and PIN hashes only), `config.json` (modules list, module base URLs, tile tokens, Cloudflare DNS token, practice profile, office settings, links), settings history, the office CA and its key (`certs/local-ca.pem` + key), the Let's Encrypt account key | `sessions.json` (everyone logs in again), `SETUP-CODE.txt`, the current leaf certificate (re-made), `code/`, logs |
| `modules` | Dashboard | `enabled.json`, each `/module-settings/<id>/update.json` (auto-update and pins), every **Connections** key (AI: Claude, OpenAI, Gemini, with each one's "OK for patient information" box and the **Use first** order; web page services: Apify, ScrapingBee, Bright Data; the tunnel token), as entered in Settings → Connections (CONTRACT §8, #273) | `module.env` secrets and gateway keys (made fresh on restore), `version.json`, `status.json`, the inbox |
| `gateway` | **Gateway**, encrypted by the gateway | `gateway.config.json` (apps, presets, allow lists, lab sync settings, stage), the Open Dental developer and customer keys, `OD_BASE_URL`/`OD_API_PLAN`, and `LAB_SYNC_SECRET` (without it, a restored gateway would bring every lab case in a second time) | Module key hashes (made fresh on restore), `logs/`, `code/`, runner state |

**The demo Open Dental's folder** (`${TDC_DATA}/opendental-demo`) isn't in the settings file and isn't worth backing up: it's invented data, and **Reset demo data** puts it back to the start. (Data-folder snapshots include it anyway; that's harmless.)

**The office mic's speech model** (`${TDC_DATA}/speech/data/models`) can be left out of off-site copies: the speech service downloads it again when the office mic is switched on in Treatment Planner's or Smart Notes' settings.

**Module data** (`${TDC_DATA}/<id>/data`) is not in the settings file: Treatment Planner drafts are patient dictation, and saved lists are PatNums. They come back only from the data-folder copy.

**Module keys and secrets are made fresh** on restore, the way the one-file install already makes them (§10): the Dashboard writes new `MODULE_SECRET`s, the gateway issues new keys for every module switched on and writes them to `module.env`. Nothing to copy, nothing stale.

**Restoring the office CA** means the tablets and PCs that already trust `/office-ca.crt` keep working on the new server with no re-setup.

### The file

`tdc-office-backup-<practice-short-name>-<yyyy-mm-dd>.tdcbak`, JSON:

```json
{
  "format": "tdc-office-backup",
  "formatVersion": 1,
  "createdAt": "2026-11-29T21:00:00-08:00",
  "versions": { "dashboard": "0.3.0", "gateway": "0.18.0" },
  "opendental": "real",
  "stage": "live",
  "kdf": { "name": "scrypt", "N": 131072, "r": 8, "p": 1, "salt": "<base64, 16 bytes>" },
  "parts": [
    { "id": "dashboard", "iv": "<base64, 12 bytes>", "tag": "<base64>", "data": "<base64>" },
    { "id": "modules",   "iv": "...", "tag": "...", "data": "..." },
    { "id": "gateway",   "iv": "...", "tag": "...", "data": "..." }
  ]
}
```

- **Only Node built-ins:** `crypto.scrypt` (N 2^17, r 8, p 1, `maxmem` 256 MB) turns the passphrase and salt into a 32-byte master key. `crypto.hkdfSync('sha256', master, salt, 'tdc-backup/<part id>', 32)` gives one key per part. Each part is gzip'd JSON sealed with AES-256-GCM, with `"tdc-office-backup/1/<part id>"` as additional data so parts can't be swapped.
- **The outside of the file shows nothing private:** only dates, versions, and whether the gateway was on the demo or a real Open Dental (`opendental`; `stage` is still written for older readers: `design` = demo). The practice name is inside.
- **Passphrase:** at least 12 characters, typed twice, never stored or logged. The page says plainly: *if you lose the passphrase the backup can't be opened; write it down and keep it with the office's important papers.*
- **Test vector:** the Dashboard agent puts a fixed passphrase, salt, IV and expected output in `test/fixtures/backup-vector.json`; the gateway's test uses the same numbers so both sides agree.

### The gateway's part, without the Dashboard reading the gateway's settings

Same one-way drop box as the Open Dental keys (CONTRACT §8). The Dashboard derives the gateway's part key from the passphrase and hands over **only that key** (never the passphrase). It never keeps a copy and never opens the gateway's part.

The `id` matches the file name and is `[A-Za-z0-9_-]{1,64}`; `aad` may be left out or must be `tdc-office-backup/1/gateway`. The gateway answers within about 5 seconds and keeps the last `backup`/`restore` result in `status.json` across later connection tests. A part made by a **newer** gateway is refused (`failed`, logged "update first"). Built in opendental-claude v0.21.0; its test vector is `test/fixtures/backup-vector-gateway.json` there (compare the cipher step on the gzip bytes: gzip output can differ by a byte between systems).

**Making a backup**
1. Dashboard writes `/module-settings/gateway/inbox/backup-<id>.json` (mode 600): `{ "id": "<random>", "key": "<base64, the gateway part key>", "aad": "tdc-office-backup/1/gateway" }`.
2. Gateway reads it, deletes it, seals its part with that key, writes `/module-settings/gateway/outbox/backup-<id>.part` (`{ iv, tag, data }`, mode 600), and sets `status.json` → `"backup": { "id": "...", "result": "ok" | "failed", "at": "..." }`.
3. Dashboard copies the part into the file as it is, deletes the outbox file, and offers the download. Gives up after 30 seconds with "The gateway didn't answer; try again" and makes no file.

**Restoring**
1. Dashboard opens its own two parts with the passphrase (a wrong passphrase stops here: "That passphrase doesn't open this backup").
2. Dashboard writes `/module-settings/gateway/inbox/restore-<id>.part` (the gateway part as it is) **first**, then `/module-settings/gateway/inbox/restore-<id>.json` (`{ "id", "key", "aad" }`); the `.json` is the trigger. A `.part` with no `.json` for over a minute is deleted.
3. Gateway opens the part and checks it. **Demo or real never blocks a restore** (opendental-claude v0.26.1, #77): the file records which one the backup came from (`opendental`, in the outside header and in the gateway's part), and the gateway detects which one it's on right after the restore anyway, so the Demo data badge stays true. Restoring onto the other kind only **warns**: the Dashboard's Restored page says so and points to Settings → Connections, and the gateway's `status.json` says `"restore": { "result": "ok", "warning": "demo-real-mismatch", ... }`. Still refused: a part from a newer gateway, a wrong key, a bad request. Then it writes its config and Open Dental keys, deletes both inbox files, issues fresh keys for the modules in `enabled.json`, runs the harmless connection test and sets `status.json` → `"restore": { "id", "result": "ok" | "failed", "at" }` plus the usual `opendental`.
4. Dashboard shows each part's result and the Open Dental connection light.

### Rules the backup follows
- Owner role, password typed again, to make or restore a backup. Both are recorded in settings history (who, when; never the passphrase).
- Restore only from the setup wizard's first screen (an empty Dashboard), so a backup never silently overwrites a running office.
- A backup from a **newer** version than the one running is refused ("update first"); an older one is accepted and brought up to date.
- Nothing about a backup is logged except "backup made" / "restore ok|failed" and the part ids.
- **Reminders:** the Status page shows the date of the last backup. Settings → Backup and the home page show when the last settings backup was made, and warn when there's none yet or it's **older than 7 days** (PLAN.md, 2026-12-01).

