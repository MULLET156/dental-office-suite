# TDC Office — shared design

Every TDC Office page looks like one family: the Dental Dashboard, every module (Daysheet, Treatment Finder, Treatment Planner, Smart Notes, Practice Numbers, Insurance, Lab Tracker, anything new), and the standalone Supply Room app on Hostinger. This file is the rule book. Ryan approved this design on 2026-11-16.

**Who builds what**
- The **Dental Dashboard** owns the shared pieces: `/shared/tdc.css`, `/shared/shell.js`, the fonts and the logos. It turns this file into CSS variables and classes.
- **Modules** use those classes and variables. They don't ship their own fonts, colours or header.
- The **standalone app** Supply Room is a separate PHP app on Hostinger with its own CSS. The Lab Tracker and Office Tasks are suite modules only (`modules/lab/`, `modules/tasks/`); their Hostinger apps are retired (Lab 2026-12-12, Office Tasks 2026-12-24, Ryan). It follows this design and are the **reference implementations**: when this file and their look disagree, ask Ryan which one is right, and update the other.
- The **Shared Design** agent keeps this file, `brand/` and the reference pictures up to date. Design changes go through it (or Ryan), not through individual modules.

Pictures of the finished design are in [`brand/reference/`](brand/reference/). Look at them before building a page.

## 1. The idea in one line

One warm, quiet base taken from the Toledo Dental Care logo, the same building blocks everywhere, and **one accent colour per app** so you always know where you are.

## 2. Colours

### Base (the same in every app)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--tdc-ink` | `#1F2D33` | `#E5EBE7` | All text |
| `--tdc-navy` | `#23333D` | `#93B4FF` | Logo navy. Dashboard accent, header text |
| `--tdc-olive` | `#51573D` | `#A8B680` | Logo green. Brand colour, Lab Tracker accent |
| `--tdc-bg` | `#F4F4EF` | `#11191C` | Page background (warm off-white) |
| `--tdc-surface` | `#FFFFFF` | `#18242A` | Cards, rows, header |
| `--tdc-sunk` | `#EBECE4` | `#1F2E34` | Inputs, second-level sub-headings inside a card, empty track of a progress bar |
| `--tdc-line` | `#D7D9CD` | `#2D3E45` | Borders and dividers |
| `--tdc-muted` | `#5C6459` | `#9AA69F` | Secondary text (still at least 4.5:1 on `--tdc-bg`) |

### Status (the same meaning in every app)

| Token | Light colour / soft | Dark colour / soft | Means |
|---|---|---|---|
| `--tdc-alert` / `--tdc-alert-soft` | `#B3261E` / `#F9DEDB` | `#E98680` / `#413336` | 911, overdue, late, out of stock |
| `--tdc-911` | `#C62828` (white text) | `#C62828` (white text) | The solid **911** chip only |
| `--tdc-warn` / `--tdc-warn-soft` | `#8A4B00` / `#FBEAD2` | `#F58500` / `#403522` | Due soon, on hold, needs a date, expiring |
| `--tdc-low` | `#F2C12E` | `#F2C12E` | Stripe and bar fill for "below reserve" (never text) |
| `--tdc-ok` / `--tdc-ok-soft` | `#2C7638` / `#DCEFDF` | `#47BB5B` / `#204032` | Done, ready, stocked, completed |
| `--tdc-new` / `--tdc-new-soft` | `#56696E` / `#E9EEEF` | `#96A9AD` / `#2E3C42` | Not started, never logged |
| `--tdc-info` / `--tdc-info-soft` | `#2F557F` / `#E0E8F2` | `#84AAD1` / `#293C4A` | Sent out, on the way, informational |

Every text/background pair above is at least 4.5:1. In dark mode, text on a solid status or accent fill is dark (`#11191C`) instead of white.

Never use colour alone: every status also has a word or an icon (the "911" chip, "Overdue", a check mark).

### One accent per app

The accent is the app's main colour: the "+ New" button, focus rings, and the default page colour. **It is the only colour that changes between apps.**

**Page colour.** The line under the header and the page banner take the colour of the page you're on: the selected status tile's colour (Overdue = red, Due soon = amber, Ready = green …), or the colour of the header button that opened the page (All cases = navy, Setup = grey). The app's home page uses its accent. This is the same in every app. A module sets it once: `<body data-module="daysheet">` and `tdc.css` picks the accent.

| App | Accent / soft (light) | Accent / soft (dark) | Dark text colour | Notes |
|---|---|---|---|---|
| Dental Dashboard | `#23333D` / `#E1E6EA` | `#93B4FF` / `#2E3E50` | same | Logo navy |
| Office Tasks | `#0E6B73` / `#DCEFEF` | `#149AA5` / `#173940` | `#17AFBC` | Teal |
| Lab Tracker | `#4E5833` / `#E5E9D8` | `#A8B680` / `#323E39` | same | Olive |
| Supply Room | `#1C3466` / `#DFE6F4` | `#698CD6` / `#273749` | `#85A1DE` | Navy |
| Dental Daysheet | `#2B5FAE` / `#E0E9F7` | `#5A8BD6` / `#243749` | `#7BA2DE` | Blue |
| Treatment Finder | `#6A3FC4` / `#EFE8FC` | `#9A7DD7` / `#2F3449` | `#AC94DE` | Violet |
| Treatment Planner | `#A02A72` / `#F9E3F0` | `#D664AA` / `#3A3041` | `#DD80B9` | Magenta (was Voice Charting; split #398, 2026-12-12) |
| Smart Notes | `#2E2EB8` / `#E6E6F8` | `#7C7CF0` / `#2A2D4C` | `#9A9AF5` | Ink indigo (#398). The widest gap left: 0.10 from Finder violet in OKLab, farther than Dashboard–Supply (0.07); far from every status colour, so it never reads as "late" or "done". White on it 9.5:1; dark text on the dark accent 5.1:1 |
| Practice Numbers | `#7A4E1C` / `#F5E9DA` | `#C17B2C` / `#36342A` | `#D48F42` | Bronze |
| Insurance | `#5B2A6E` / `#F0E7F3` | `#A97BC0` / `#362F45` | `#C29BD5` | Aubergine (issue #199). Picked because it is the farthest from every other accent and from the status colours; greens and teals were too close to Maintenance teal and the "ok" green the module shows a lot. |
| HR Portal | `#7E5370` / `#F7E5F1` | `#C990B6` / `#422E3B` | `#D9A5C7` | Dusty rose (#557, 2026-12-23). The widest gap left that isn't a status colour: 0.10 from its nearest accent in OKLab (Planner magenta, Insurance aubergine), dark 0.084. Warm and calm for "the people who work here"; text contrast 6.3 on white, 8.6 in dark. |

In dark mode the accent is used for borders, stripes and fills; where a "dark text colour" is given, use it for accent-coloured text.

A new module gets a new accent here before it ships (ask the Shared Design agent). White text on every accent is at least 4.5:1.

### Header buttons: colour by what they do

Header buttons are tinted (soft background, coloured border and text). The **same kind of button has the same colour in every app**:

| Kind | Colour (light) | Colour (dark) | Examples |
|---|---|---|---|
| Lists / browse | Navy `#1C3466` | `#85A1DE` | All tasks, All cases, Saved lists |
| New | The app's accent | the app's dark accent | + New task, + New case, + New product |
| Log / history | Olive `#4E5833` | `#99AA6B` | Log, History, My dictations |
| Setup / settings | Grey `#46575B` | `#90A5AA` | Setup, Settings |
| Money | Green `#1E7A3C` | `#2EBB5C` | Spending, Production |
| Warning | Amber `#8A4B00` | `#F08200` | Expiring (with a count) |
| Tool | Cyan: text `#067590`, border and fill `#077D9A` | `#0AB1D9` | Editor |

The current page's button is filled solid in its colour with white text.

### Provider colours (Daysheet appointment book and goal cards; issue #54, Ryan 2026-11-29)

A fixed set of six. Each provider is given one in Dashboard → Settings (pre-filled with the closest match to their Open Dental colour, `provider.ProvColor`); Open Dental's own colours are never shown directly. A provider colour is a **dot, a name chip or a light tint** on the appointment block or goal card; the 6px stripe on the left stays the **status** colour. Always show the provider's name or initials too.

**Chip recipe** (issue #218): provider **tint background, ink text (`--tdc-ink`), and the provider colour in the 12px `.tdc-prov-swatch` dot**:

```html
<span class="tdc-prov-chip" style="background:var(--tdc-prov-blue-tint)"><span class="tdc-prov-swatch" style="background:var(--tdc-prov-blue)"></span>DR</span>
```

Never put the provider colour on the text: in dark mode blue, purple, magenta and brown are only 4.0–4.45:1 on their tint. Ink on every tint passes 4.5:1 in light and dark mode. The provider colours themselves pass 4.5:1 on white and on the dark surface `#18242A`, so they can also be used for dots, the left edge of a goal bar, or a 2px outline.

| Name | Light | Light tint | Dark | Dark tint |
|---|---|---|---|---|
| Blue | `#2B5FAE` | `#E6ECF5` | `#6F9BE0` | `#293C4E` |
| Teal | `#0F7470` | `#E2EEEE` | `#3FB8B0` | `#204245` |
| Purple | `#6A3FC4` | `#EDE8F8` | `#A88BE6` | `#353950` |
| Magenta | `#A02A72` | `#F4E5EE` | `#E07BB8` | `#403546` |
| Brown | `#8A5A1E` | `#F1EBE4` | `#D09A55` | `#3D3C33` |
| Slate | `#4A5A6A` | `#E9EBED` | `#A3B2C2` | `#344048` |

More than six providers: reuse in order, so two providers never share a colour on the same day if it can be avoided.

## 3. Fonts

| Font | Use | Weights |
|---|---|---|
| **Archivo** (narrow: `font-stretch: 80%`) | App name, page banner title, section headings, group headings in capitals | 700–800 |
| **Figtree** | Everything else: text, buttons, labels | 400–800 |
| **JetBrains Mono** | Dates, times, counts, money, tooth numbers, chart numbers, version numbers | 400–700 |

The font files are in [`brand/fonts/`](brand/fonts/) (free licence, SIL OFL). The Dashboard serves them from `/shared/fonts/`. **Never load fonts from Google or any other outside site**: the live office site has no outside access, and patient pages shouldn't call out.

Sizes: app name 28px desktop / 20–22px phone; page banner title 24px / 18px; body 15–16px; small labels at least 12px.

## 4. The logo

**Two logos, two places (Ryan, 2026-12-14):** in the suite header the **Dental Office Suite mark** (the molar, no words, `suite-mark.png`) always sits top left, and **the practice's own logo** sits **right after the module name, in the same place in every module**, when Settings → Office has one; without one, the practice's name is shown there in plain text (nothing on a fresh install). The login page and the Hostinger apps keep the old rule: the practice's logo when there is one, else the suite logo.
- Toledo Dental Care's install uses the TDC logo.
- A fresh install anywhere else shows the suite logo until the practice uploads its own.
- Supply Room on Hostinger shows the TDC logo, uploaded in its Setup.
- Everything else on the page (colours, fonts, layout) is the same whichever logo is shown.

**Dental Office Suite logo** (`brand/suite/`, chosen by Ryan 2026-12-01; see `brand/suite/README.md`):

| File (in `brand/suite/`) | Where |
|---|---|
| `logo-horizontal.svg` / `-dark.svg` (+ `.png`) | Desktop and tablet header, login page, READMEs |
| `mark.svg` / `mark-dark.svg` | Phone header and anywhere 40px or bigger without the name |
| `mark-small.svg` / `mark-small-dark.svg` | Below 40px |
| `favicon-32.png`, `apple-touch-icon.png` | Browser tab, phone home screen |

**Toledo Dental Care logo** (`brand/`):

| File (in `brand/`) | Where |
|---|---|
| `logo-horizontal.png` | Desktop and tablet header: circle, trees, tooth **and** the words TOLEDO DENTAL CARE |
| `logo-mark.png` | Phone header: the circle, trees and tooth only, no words |
| `logo-horizontal-dark.png`, `logo-mark-dark.png` | The same, for dark mode (light navy parts, lighter olive) |
| `stacked2.png` | Login page and Dashboard home |

**Rules for every logo** (the suite's, TDC's, or one a practice uploads):
- Never stretch, squash or crop it. Set its height and let the width follow (`width: auto`, `object-fit: contain`).
- On phones, show the mark only, never the full logo shrunk down. The mark must show whole (the whole TDC circle, the whole suite molar).
- An uploaded logo sits in the same 240px logo column at the same height as the suite logo: 64px on desktop, 52px at 641–1099px, and the mark at 44px on phones (`.tdc-logo-full`, `.tdc-logo-mark`), with 96px on the login page.
- If the practice has no separate mark, the phone shows the suite mark.
- Use the dark version in dark mode when there is one; otherwise show the logo on a white rounded tile so it stays readable.
- Don't redraw or recolour the suite logo. Its four tiles are module colours from §2 by design.

## 5. Page layout

- **Width (Ryan, 2026-12-14: use more of the screen):** suite pages are at most **1600px** wide, centred, with 16px side padding (24px from 1600px up). The header and module bar line up with the page. On a 1920px office monitor that leaves about 160px each side instead of 390px. Schedules, boards, lists and the glance cards use the extra room (more cards per row, more page buttons in the header before More).
- **Narrow pages stay narrow:** reading pages and setup (a single note or plan to read) keep **1140px**. **Settings pages use the full page width like the rest** (Ryan, 2026-12-14), with text boxes capped at 720px (`.tdc-main.tdc-narrow` or `--tdc-width-narrow`) so lines don't get too long. Text blocks inside wide pages stay at most about 75 characters per line.
- **Page width setting (Ryan, 2026-12-14):** Settings → Office has **Page width**, two choice cards: **Standard** (up to 1600px, the default) and **Full width** (the page fills the window, keeping its side padding; for very wide monitors). It applies to every suite page in the office. Narrow pages (forms, Settings, reading) stay 1140px either way, and phones and tablets are unchanged. Like the other office settings, it is recorded in settings history.
- The tokens are `--tdc-width` (1600px, or `none` for Full width) and `--tdc-width-narrow` (1140px). The Hostinger apps keep 1140px until changed with them.
- **Page background:** plain `--tdc-bg` (warm off-white) under the header on every page. Don't tint it with the page colour, and don't add a second line at the top of the page area. Sticky bars inside the page (like "Add to list") use the same plain background.
- **Corners:** 10px on cards, tiles, buttons and inputs. Pill buttons use full rounding.
- **Touch:** everything you can tap is at least 44px tall on tablets and phones (36px header pills are fine on desktop only).
- **Sizes to check:** 1400px, 1100px, 1000px, 768px (tablet) and 390px (phone).

### Header (drawn by `shell.js`)

Desktop and wide tablet (1100px and up): a bar that runs the full width of the window, with **one 4px line** along its bottom edge in the current page colour (see §2). No second line, no shadow instead of it. In the suite the bar is **tinted in the module's colour** (see "Which module you're in" below); the standalone apps on Hostinger keep a white bar until they become modules. Laid out in three columns:

```
| logo (240px column) | App name (Archivo 28px)         | user · Lock · Log out      |
|                     | Monday, November 16, 2026 (mono) | [List] [+ New] [Log] [Setup] |
```

- The **app name always starts in the same place**, right after the 240px logo column, in every app. Don't centre it.
- The right column takes as much room as the buttons need. Row 1 is the person (user name or "Logging as", sound, theme). Row 2 is the page's own buttons, colour-coded as in §2.
- **The app name is never cut off, at any width** (issues #180, #251). If the buttons don't fit, they give way, in this order: (1) they wrap onto a third line in the right column; (2) at 1100–1279px, long labels may switch to a short label ("Appointment book" → "Book"). Never icon-only, and never the app name shortened with "…".
  - **Tablets (641–1099px):** the page's own buttons (row 2) move to **their own full-width row under the header**, left-aligned and wrapping, so the logo, the app name and row 1 share the top row. The name may use a smaller size (down to 20px) but stays whole.
  - **Phones (640px and narrower):** the mark, the app name (18–20px, allowed to wrap onto two lines, never "…") and the initials ▾. The page's buttons are in the More sheet or on the page, not in the header. The Demo data badge goes on its own line under the name. In CSS: `.tdc-appname-title` gets `flex:none` and no `text-overflow` at 1100px and up, and the button row gets `flex-wrap:wrap`.
- Between 641px and 1099px the same parts are kept, but the logo column shrinks to the logo's own width and the buttons may wrap to a second line.
- Switching apps: an **Apps** button (grid icon) in row 1 opens the list of modules and links (Home, Daysheet, Lab Tracker and so on). In the suite, "Logging as" is replaced by the logged-in user's name, Lock and Log out.

**Slim header (Ryan, 2026-12-17; replaces "One line in the suite" below for 641px and up).** In the suite the header is **one short line** (about 54px) and a **tab row** under it:

```
| [icon] App name  date (mono) |      practice logo (true middle)      |   [Lock] [initials ▾] |
| [page button] [page button] [page button] … [More ▾]                                       |
```

- **The line:** the module icon and name (still the Go to… button) with the date beside it, on the left; the **practice logo exactly in the middle** of the bar (left and right columns are equal); **Lock** and **initials ▾** on the right. Nothing else. The logo keeps its white tile, at most 42px tall; below 900px it's left out.
- **The tab row:** the page's own buttons (`nav.tdc-actions`), left-aligned, colour-coded as in §2, as many as fit on one line; the rest go into **More ▾**, and the current page's button always stays out (same rules as below). No tab row on pages without page buttons. 34px buttons with a mouse, 44px on touch screens.
- **The suite's mark** sits at the **top of the side rail** and goes Home. Phones keep the mark in their own header.
- Phones (640px and narrower) are unchanged.
- **Phones (Ryan, 2026-12-24):** only **one slim line** stays at the top: 52px (+ the notch), with the suite mark, module icon and name (19px; a long name may take two lines inside the bar, never cut, #322), initials ▾, and a 4px band in the module colour. It **slides away while you scroll down and comes back as soon as you scroll up** (also near the top of the page, when it gets focus, and never while one of its menus is open; no animation if the phone asks for reduced motion). The page buttons, banner, search and tiles **scroll with the page**. The banner is one line when it fits: title, then the count; a long title wraps rather than being cut. Bottom bar 63px. `shell.js` and `tdc.css` do all this: modules write nothing.
- **Date bars on phones** (#638): ‹ and › are 44px icon buttons with spoken labels ("Previous day" / "Next day", "Previous week" …), the date short ("Thu 12/24", the full date in its spoken label), and a view switch (List · Chairs) may share the row. The banner keeps its count: beside the title when it fits, under it in small type when not.
- **Supply Room** (the Hostinger app) follows the same line since 2026-12-19: name + date | practice logo in the middle | theme, sound, Logging as; their header buttons in a row under it; no logo from 641 to 1023px.
- Modules write nothing new: `shell.js` builds both rows from the same `nav.tdc-actions`.
- Keep each module to **about five page buttons**. A view of the same thing (day, week, book) is one switch, not three buttons (`.tdc-seg`, §9).

**One line in the suite (Ryan, 2026-12-12).** On the Dashboard and every module (641px and up), the header's right side is **a single line**, never two or three:

```
| suite mark | App name · date (300px) | practice logo | [page button] … [More ▾] [Lock] [initials ▾] |
```

- **Practice logo in a fixed place (Ryan, 2026-12-14):** the app name and date get a fixed 300px column (the longest name, "Toledo Dental Care", is about 280px), so the logo starts at the same spot in every module. It is on the same white tile as the suite mark, at most 240px wide and 68px tall. It may sit left of centre: the page buttons get all the room to its right. From 1000px up; narrower screens leave it out. A new module name longer than about 280px needs this column widened for everyone, not one module.

- **Initials ▾** opens the account menu, the same one phones use: the person's name, Settings (owners and admins), My account, Dark/Light mode and Log out. These no longer sit in the header as their own buttons.
- **Lock** stays visible (padlock + "Lock"), because staff use it at the chair all day.
- **Page buttons** (the module's `nav.tdc-actions`) show in their own order, colour-coded as in §2, as many as fit. The rest go into **More ▾**, a menu with the same icons, colours and order.
  - The button for the page you're on always stays visible; if it would overflow, it takes the last visible place.
  - `shell.js` measures this again when the window size changes.
- **Nothing wraps.** The app name keeps its full size and is never cut off (#180, #251). The buttons give way to it, not the other way round. With no page buttons, there's no More.
- **Tablets (641–1099px):** the same single line; most page buttons sit in More.
- **Phones (640px and narrower):** mark, app name, initials ▾; the page buttons show as a row under the header that scrolls sideways (Ryan, 2026-12-20).
- The rows above (row 1 = person, row 2 = page buttons, tablets moving row 2 under the header) still describe the **Hostinger apps**, which keep their header until they become modules.

Phone (640px and down):

```
| mark | App name (Archivo 20–22px, cut with … if needed) | initials ▾ |
| page banner (one slim line)                                         |
| search box ............................................ | Filters |
```

Everything else from the header (Apps, Log, Setup, sound, theme, Log out) moves into the **More** tab of the bottom bar. Tapping **initials ▾** opens the same More sheet (in the suite it also holds My account and Lock).

### Which module you're in, and switching modules (Ryan, 2026-12-02; canvas page "Know where you are · switch fast", option A + 1, 2, 3)

Staff should know which module they're in **without reading**, and reach any other module in **one tap**. `shell.js` draws all of this, so every module gets it at once.

**Colour band (option A).** The suite header shows the module's identity:
- **Background:** the module's accent-soft (dark mode: its dark soft).
- **Top edge:** an **8px bar** in the module's accent.
- **Module chip:** left of the app name, a **40px rounded square** (32px on phones) filled with the accent, holding the module's icon in white (§5 Icons). In dark mode the square uses the dark accent and the icon is `#11191C`, as on buttons. The Dashboard home uses `home` in Dashboard navy.
- **App name:** in the module's accent (dark mode: its dark text colour, §2), never cut off (§5 Header). Every module's name passes 4.5:1 on its own tint, in light (5.1–10.4:1) and dark (4.6–5.4:1).
- **Logo:** sits on a white rounded tile so it stays readable on the tint.
- **Bottom line:** the 4px page-colour line stays as it is, below everything else.
- The accent band is identity only. Status still comes only from status colours, so a red tile in a magenta module still means "today".

**Side rail (switching 1; desktop and tablet, wider than 640px; Ryan, 2026-12-16, from the canvas "top bar vs side rail").** One white column down the left of every page (`nav.tdc-modbar.tdc-rail aria-label="Modules"`, 76px wide, fixed while the page scrolls), like Open Dental's module buttons. It replaced the module bar under the header.
- **The suite's mark** at the top (Ryan, 2026-12-17), on its white tile; it goes Home.
- **One button per module** this person can open, in the office order (Settings → Modules): the module icon in its accent over its short name. Hovering shows the full name and its Alt number.
- **Flex** (Ryan, 2026-12-16): when the Flex address is set (Settings → Connections), Flex is the **last** button, with Flex's mark (§5 Open in Flex) and the name Flex, opening Flex in a new tab. No count badge and no Alt number.
- **Hidden modules:** a module that is switched off or not allowed for this person isn't shown.
- **Current module:** the soft tint of its accent, its name in the accent, and a 3px accent mark at the left edge; `aria-current="page"`.
- **Count badge:** a small mono badge at the top right of another module's button, only when one of its tiles is `alert` (red) or `warn` (amber), same rules as before. Never on the current module.
- **Settings** sits at the bottom of the rail for owners and admins (also still in the initials ▾ menu).
- Buttons are 58px tall (50px on screens shorter than 720px); if they don't fit, the rail scrolls by itself. Hidden when printing.
- The rail replaces the **Apps** button on desktop and tablet. Phones keep **Switch to…** (below).

**Go to… (switching 2).** **Ctrl + K** (⌘ + K on a Mac), or a click on the app name, opens a `.tdc-dialog` titled "Go to":
- A search field, then the modules with their chips and shortcuts **Alt + 1 … Alt + 9**. **The numbers are fixed per module**, so they become habit: Home 1, Daysheet 2, Finder 3, Insurance 4, Planner 5, Notes 6, Numbers 7, Lab 8, Supply 9. The tenth module in the order (Tasks by default) has no Alt number; it is one Ctrl + K away. Offices reorder in Settings → Modules. A module that's off or not allowed leaves its number unused; the others never shift.
- **The order is set in Settings → Modules** (Ryan, 2026-12-02), for the whole office, so everyone learns the same shortcuts:
  - **Home** is always first and **Alt + 1**.
  - Each other module is a row: icon chip, name, its **Alt number**, and **Move up / Move down** buttons (44px on touch screens; real buttons, so it works with a keyboard). Dragging is optional, never the only way.
  - The Alt numbers follow this order, and so do the side rail, the Go to list and the phone sheet.
  - A new module goes at the end. A module that's switched off keeps its place and number for when it comes back.
  - Changes show in Settings → History and apply on every device at the next page load. "Reset to the standard order" puts back Daysheet, Finder, Insurance, Planner, Notes, Numbers, Lab, Supply, Tasks. Under them, each module's own pages from its manifest `nav`; typing filters both.
- **Recent:** the last 5 pages this person opened, as "Page · Module".
- **No patient names** in the recent list. It's kept in the browser, and patient details never go into browser storage, logs or URLs.
- Enter opens the highlighted line, and Esc closes the dialog.
- Alt + 1 … 9 also work without opening the dialog. They never fire while someone is typing in a field.

**Decided while building it** (Dashboard v0.22.0, #289):
- The header logo is always the **light** logo, on its white tile, in dark mode too.
- **Settings** is in the initials ▾ menu for owners and admins (suite header, one line, 2026-12-12), and in the account sheet on phones.
- **Home** in the bar always opens the home page; "back where you were" is for modules only.
- **Count badges:** red counts are filled `--tdc-alert` with white text. Amber counts are `--tdc-warn-soft` with ink text and a 1px `--tdc-warn` ring, because white on amber fails 4.5:1.
- **Recent pages** are named only from the module's manifest `nav` or the Dashboard's own page titles, never from a page's own title (it could hold a patient's name). Only paths are kept, without query strings, in `sessionStorage`.
- **Go to** lists a module's `nav` pages when it has 2 or more, and Settings for people who can open it.

**Phones (switching 3).** No module bar. The module chip + app name in the header is one button with a ▾:
- Tapping it opens a **bottom sheet**, "Switch to…", with a 3-column grid of module tiles: the soft tint, the chip, the short name and the same count badges. The current module is filled in its accent.
- Two taps from anywhere to any module. This replaces the Apps button on phones.

**Back where you were.** When you switch to a module you've already used today, the shell opens the **page you last had open there**, not its home page. The shell remembers one path per module for this browser tab only, and paths never contain patient details (CONTRACT). Choosing the module you're already in takes you to its home page.

### Status tiles (top of a list page)

A row of 4–6 tiles, one per status of the thing the page lists (Today / Overdue / Due soon …, or Active / Sent out / Overdue …).

- Each tile shows **count · icon · label on one line**, 48px tall, 2px border in its status colour, soft background.
- The selected tile is filled solid in its colour with white text, with a dark outline ring. **The other tiles stay in full colour**: never fade them with `opacity`, which pushes their words below 4.5:1 (issue #180).
- **Markup** (issue #180): either `<button aria-pressed="true|false">` tiles (they filter the page), or `role="tab"` tiles inside a `role="tablist"` with `aria-selected`. Never `aria-selected` on a plain button (axe `aria-allowed-attr`). In a tablist, the phone **More** tab is a `role="tab"` too. The Dashboard's tiles use `aria-pressed`; the three apps already use the tablist pattern.
- **Spoken name:** put a real space between the tile's parts (`<span class="tdc-stat-count">2</span> <span class="tdc-stat-label">Overdue</span> <span …>911</span>`). Without it, screen readers and axe hear "2Overdue", which no longer matches an `aria-label` such as "2 Overdue, 2 911" (*label-content-name-mismatch*, serious). An `aria-label` is only needed when it adds something the tile doesn't show; when it does, it starts with the visible words.
- **A tile that is still loading** (or has no number yet: "Loading…", "—") is **`new` (grey)**, never `warn` or any other colour. A colour is only shown once the number is known (#251). If loading fails, it shows "Couldn't load" in `new` grey with a Retry link; it's `alert` only if the failure is itself something to fix today.
- **What colour a tile is** (Ryan, 2026-12-01; issue #180):
  - **`alert` (red)** = needs action **today**: an overdue office task, a lab case late for a patient coming in, an item out of stock.
  - **`warn` (amber)** = worth a look, but nothing breaks today: due soon, on hold, needs a delivery date.
  - **`ok` (green)** = a normal day. A full schedule is a normal day, never red.
  - `new` (grey) and `info` (blue) only describe, they never call for action.
  - On the Dashboard's home list, `alert` and `warn` rows come first with a red or amber dot (§5 Home).
- A small **corner badge** (red, mono) can flag urgent items inside a tile, for example `2 911`. Use an icon or text, never emoji.
- Phone (Ryan, 2026-12-20, uniform navigation): the tiles **stay on the page** as one row that scrolls sideways, with their words. The bottom bar is the same on every page: Home, the three apps this person's role uses most, and **More**.
- Tablets and small laptops (641–1199px): tiles wrap to a second line rather than cut their words off.

**Compact tiles (Ryan, 2026-12-17, #453).** A list page may use the smaller row, `.tdc-stats.tdc-stats-compact`: the same tiles (count, label, colours, selected state, badge) at 40px tall, sized to their text instead of sharing the width. The row may sit **on its own line** or **inside the search row** (`.tdc-find`, after the search box), where it reads as filters.
- **Zero tiles may be left out:** a tile whose count is 0 can be dropped, but never the "all" tile (first) or the selected one. Tiles don't reorder when counts change; a tile that comes back takes its usual place.
- Phones: the same sideways row as the other tiles.
- **Group by inside the search row** (`.tdc-seg` or `.tdc-groupby` in `.tdc-find`) folds behind **Filters** on phones, like the dropdowns; `shell.js` adds the Filters button when either is there.

### Page banner

Under the tiles: a soft band in the page colour with a 6px edge in the page colour on the left. Icon and title (Archivo 24px) on the left, a mono count on the right ("18 cases", "24 need attention").

**Info button.** Every page has a one-line help text, and it stays **hidden behind a small (i) button** right after the title:
- A 22px circle (20px on phones) with an italic serif "i", outlined in the page colour; filled in the page colour when open. Its tap area is 44px (invisible padding around it).
- Tap to show the help line under the title (full width of the banner); tap again to hide it.
- Closed when a page first opens, and closes again when you change page. Pages without help text don't show the button.
- `aria-label="About this page"`, `aria-expanded` and `aria-controls` pointing at the help line. Works the same on desktop and phones.

### Search and filters

Under the banner: a search box that fills the row (soft `--tdc-sunk` background, magnifier icon), followed by 1–3 dropdown filters ("All labs", "All frequencies"). Phone: the search box plus a **Filters** button that opens the dropdowns.

### Group by

A segmented control labelled **Group by** above the list (for example Due date · Case type · Lab). The choice is remembered on the device. Phone: hide the "Group by" label and keep the control.

### Rows (lists of tasks, cases, products, patients)

- White rows inside a card with a 1px border, separated by 1px lines.
- **Group headings** sit *above* their card, on the page background (not a bar inside the card): a 12px colour dot (or a 28px icon chip `.tdc-gicon`, as in Office Tasks, a supplier logo or a pin) · the NAME in Archivo capitals (19px desktop, 16px phone) · a mono count pill · a **fold arrow**. Tapping the heading folds or opens the group, and the device remembers it. A section that should start **folded on phones** (summary cards above the list people came for, like the Daysheet's "At a glance") uses the same heading with `data-fold-phone`: folded at 640px and narrower until someone opens it there, open on wider screens. Use this, not a `<details>` with its own "Hide" text, so every fold in the suite looks and works the same. Totals or tools (Order online, Quick count, Select all) go to the right of the same heading. The dot takes the group's status colour (911/overdue red, needs a date amber, ready green, later grey) or the page colour. A second level inside a card (a case type within Crown & bridge) is a small grey sub-heading row. Built by `tdc-shared.css`/`tdc-shared.js` (§9).
- A **6px solid stripe** on the left edge in the row's status colour (red 911/overdue, amber due soon, yellow below reserve, green done/ready, grey not started). Solid, never hatched or tinted across the whole row.
- Name in Figtree 600; under it, small **chips** (6px corners: type, tooth, lab, frequency). The solid red **911** chip marks the most urgent rows.
- Dates and money on the right in mono, the most urgent line in red.
- A **progress bar** wherever there are steps or stock: 6px tall, rounded, `--tdc-sunk` track, filled in the status colour, with a mono label ("2/6 steps", "1 of 3 · 911 at 1"). An optional dark tick marks a threshold (the 911 level).
- The main action on a row (Done, Order quantity) sits at the far right.

### Cards, dashboard tiles and links

Keep the existing `.tdc-card`, `.tdc-tile`, `.tdc-table`, `.tdc-form` and `.tdc-badge-*` classes, restyled with the tokens above. Dashboard tiles get a 5px accent strip on top in the colour of the module they come from.


### Home: one quiet list (Ryan, 2026-12-15, option A; replaces the "calm home" cards)

The home page is read in a few seconds between patients. The old cards said the same things three times (start line, Needs-you banner, eight cards), each with its own stripe, icon chip, big number and detail lines. Now each tile is **one row in one list**, and it says each thing once. Picture: design canvas › "Home page · rows" › A (desktop and phone).

1. **One card, one row per tile.** Each row has, left to right:
   - the module's icon, in its accent colour, with no chip behind it;
   - the tile's **short title** (16px, 600);
   - **one** short detail line under the title (13px, muted, cut with "…");
   - on the right, the **number** (mono, bold);
   - a chevron.

   The whole row is the link (44px min height). No "Open" link, no stripes, no big numbers, no second or third detail line, no "+N more".
2. **Colour only where it means something.** A row that needs someone has a small dot and its number in red (`alert`) or amber (`warn`). Every other row is plain ink: no colour except the module icon. Goals and targets are never red (amber at most).
3. **Order:** red rows first, then amber, then the rest in each person's order.
4. **All clear:** tiles with nothing to do (status `ok` and 0, or empty) fold into **one grey line** at the bottom of the card: a green check, "All clear:", then their names as links.
5. **Start line:** one line above the card: "Today" (or the next clinic day), patients and production, and how many rows need you in red ("Today 3 patients · $1,820 · 4 need you"). **No "Needs you today" banner.** The red and amber rows at the top of the list are that list.
6. **Reminders** such as no settings backup or setup not finished are **one small muted line under the card**, with a link each. They are not banners above it.
7. **Phones:** the same list, full width, with no "All tiles" dropdown.
8. **Each person's home:** Settings → Home tiles sets which roles see each tile by default (front: schedule, verify, unscheduled; doctors: huddle, notes, month; and so on). Each person can **Customize my home** (a button under the list) to hide a row or move it up or down. It is saved with their login, and "Reset" goes back to the role's default.
9. **No patient names on Home by default** (CONTRACT §5 `names=0`). Settings → Office → "Show patient names on Home" turns them back on for offices whose screens never face patients.
10. **What a tile sends** (CONTRACT §5) is unchanged. The row uses the tile's title, its number and the first of its lines as the detail. The other lines are still sent and shown in the module.

### Demo data badge (CONTRACT §6; issue #146)

When the gateway says `"opendental": "demo"`, the Dashboard's `shell.js` puts a **Demo data** badge in the shared header of every page, Dashboard and modules alike. Modules never draw their own.

- **Look:** an amber pill with a 1.5px amber border, a small beaker icon and the words **Demo data** (Figtree 700, 13px). The border and icon set it apart from ordinary amber status badges ("Locked out", "Off"), because it describes the whole page, not one item. Class: `.tdc-demo-badge`, in `tdc-shared.css`.
- **Place:** right after the page title, in `.tdc-title-row`. On phones the badge goes on its own line under the title, so neither the title nor the badge is cut off (#251).
- **Tap or click** shows the explanation as a toast: "Demo Open Dental: invented patients. Nothing here reaches a real chart." It's a `<button>`, not a hover tooltip, so it works on iPads and phones (§10). Give it `tdc-compact` too, so it keeps its size and gets a 44px tap area on touch screens.
- **Printing:** it prints, in black outline, so a printed page from the demo is marked too.
- When the gateway says `"real"`, nothing is shown. There is no "Real data" badge.

### Benefits left (Ryan, 2026-12-01)

Insurance benefits remaining look the same in every module (Daysheet, Treatment Finder, Insurance, Practice Numbers): the **Daysheet's design**. Classes: `.tdc-benefits` in `tdc-shared.css` (markup in its comment).

- **Text:** the amount left in **bold mono in the status colour**, then "of $2,000 left", then the carrier in muted text: "**$932** of $2,000 left · Delta Dental".
- **Bar:** 6px, rounded, `--tdc-sunk` track, filled in the status colour to the share of the annual maximum that is **left** (left ÷ max).
- **Colour:**
  - **ok** (green) when the amount left is at or above the low line;
  - **warn** (amber) when it is below. The low line is **$500** unless the office changes it (the Daysheet's `INSURANCE_LOW`).
  - Never red: low benefits are worth a look, not action today (§5 Status tiles).
- **No maximum on file:** an `alert` chip "No ins max on file". **No insurance:** muted "No insurance". In both cases there is no bar.
- **Compact** (rows, table cells, call lists; `.tdc-benefits-compact`): leave out the carrier. The bar is 150px in rows and the cell width in tables (at least 90px). The amount stays right-aligned in a money column.
- Show the icon `shield` (or `shield-check` when verified) on headings and tiles about benefits, not inside each row (§5 Icons).
- With it, the same footnote wherever there's room: "Estimate from Open Dental's claims and the plan's annual maximum, not a live check with the insurer."

### Names of people (issue #251)

One format in every module, on every screen:
- **Patients:** first initial and last name: **"J. Smith"**. Use the preferred name's initial if Open Dental has one.
- **Staff and providers:** as they're set up in Settings (name or initials).
- The full name ("Jane Smith") appears only where one patient is open: the patient panel's title, a printed sheet for that patient.
- Never "Smith, J." or "SMITH, JANE" on screen. Sorting by last name is fine; showing it first is not.
- CSV exports keep separate Last name and First name columns.
- **Never in the page title** (`<title>`, what the browser tab and its history show) or the address. Browsers keep titles in their history, on shared office computers too. Where one patient is open, the title uses the **Open Dental patient number** instead (Ryan, 2026-12-13): "Pt #8133 · Lab Tracker", "Pt #8133 · Insurance". Pages without one patient use the page's name ("Review draft · Treatment Planner").

### Back inside a module (Ryan, 2026-12-16)

Any module page **below its main pages** (a patient, a case, a note, a claim, a form you reached from a list) shows **‹ Back** at the start of its page title. `shell.js` adds it; modules write nothing.
- **Main pages** (no Back): the module's home, the pages in its manifest `nav`, and any page its header marks `aria-current="page"`. Everything else in `/m/<id>/` gets Back, except Settings pages, which have their own (§ Module Settings).
- **One patient open on a main page** (`?pat=<PatNum>`, as Smart Notes and the Treatment Planner do; Ryan 2026-12-17) counts as a drill-down: Back returns to that main page without the patient. Any other in-page drill-down marks its banner `data-tdc-back` (optionally `data-tdc-back="<parent href>"`).
- **Where it goes:** back to the page you came from in this module (your list, filter and scroll as you left them), else to the main page you last used in that module in this tab, else the module's home. Never out of the module, never to another site.
- **Looks** exactly like the Settings Back: the small pill `a.tdc-back` in `.tdc-pagehead h2`, 44px on touch screens.
- **Needs:** a `header.tdc-pagehead` with an `h2` (every page has one, §5). A page that wants a different parent writes its own `<a class="tdc-back" href="…">` there and the shell keeps it; `data-tdc-noback` on the `.tdc-pagehead` turns it off.
- "Back to the patient" or "Back to Unsigned notes" buttons **after an action** (saved, printed) are fine and stay; the header Back is the one way back from a drill-down page.

### Show owner numbers (Ryan, 2026-12-16, #441)

Owner-only parts (staff cost, overhead, profit, QuickBooks figures, pay) stay hidden until the owner unlocks them for 15 minutes with their Dashboard password (CONTRACT §3 owner unlock).
- **Placeholder** where the hidden part would be: one muted line with the `lock` icon and a secondary button **Show owner numbers** (`<button data-tdc-unlock>`), the height of the hidden part's first card row. No numbers, no blurred numbers.
- **Pop-up** (the shell's, `tdc-dialog`): title "Show owner numbers", one password box (16px text), **Show** (primary) and **Cancel**; 44px targets on touch. A wrong password shows the usual red message and the `bonk` sound. On success the page reloads with the parts shown.
- While unlocked, the header's initials menu shows **Lock owner numbers**. Never shown to non-owners: they don't see the placeholder either.

### Open in Flex (Ryan, 2026-12-15, #335)

Where one patient is open, a module that has the Flex address (`FLEX_URL`, CONTRACT §8) shows one **Open in Flex** button, the same in every module. It is **Flex's small mark, not words** (Ryan, 2026-12-15).
- **Where** (Ryan, #335: "on every patient list pretty much"):
  - **One patient open:** in the patient panel's title row, at the right end, after the module's own patient buttons. On phones it is the last button in that row.
  - **Patient rows** (board, results, call lists, day lists): at the **end of the row, after the row's own buttons** (Phone, Open…). The mark is its own button; the row's main link must not wrap it (no link inside a link), so clicking the rest of the row still does what it did.
  - **Never** in the page header, on group headings, or on rows that aren't one patient (a lab, a day total).
- **Markup, exactly:**
  `<a class="tdc-btn tdc-flex" href="…" target="_blank" rel="noopener noreferrer" aria-label="Open in Flex (opens in a new tab)" title="Open in Flex"><img src="/shared/flex-mark.png" alt="" width="22" height="22"></a>`
  The Dashboard's `tdc.css` sizes it (44px square-ish target, quiet grey border) and puts a small white backing behind the mark in dark mode, where the navy X would vanish. Don't restyle it.
- **"Verify in Flex" (Insurance only; Ryan, 2026-12-16, #359 option 1, #493):** on Insurance's patient title row and its Ready-for-the-visit rows, the same button carries words after the mark: add `tdc-flex-label`, put `<span>Verify in Flex</span>` after the `img`, and use `aria-label="Verify in Flex (opens in a new tab)"`. Same link. Everywhere else the button is the plain mark.
- **The mark** is Flex Dental Solutions' own, taken from flex.dental, kept in `brand/partners/flex-mark.png` and served as `/shared/flex-mark.png`. Use it only for this link to Flex, at this size, never recoloured or stretched.
- **Only when set:** no Flex address means no button. Never a greyed-out button and never a "set up Flex" hint on a patient page; that belongs in Settings → Connections.
- **Address:** `FLEX_URL` + `/#/pats/details/<PatNum>`. The patient number is the only patient detail in it (§5 Names).

### Patient menu (Ryan, 2026-12-22)

Every patient row offers the same way into the rest of the suite.
- **Mark the row:** put `data-tdc-patient="<PatNum>"` on the row (`.tdc-row` or a table row). That's all a module does; `shell.js` adds a **⋯** button at the end of the row (after the row's own buttons and Open in Flex): into the element marked `data-tdc-pm-here` if the row has one, else `.tdc-row-act`, else a table row's last cell, else the row itself.
- **The menu** lists, for that patient, the **Open in…** link of every other module this person can open that has one (manifest `patients.open`, CONTRACT §4), in the office's module order, then **Open in Flex** when the row has no Flex button of its own. The current module is left out. On phones the menu opens as a sheet from the bottom.
- The button is `aria-label="More for this patient"`, 44px on touch screens. Rows that aren't one patient get no mark.
- Never rebuild this menu by hand in a module.

### Patient search in Go to (Ryan, 2026-12-22)

**Go to** (Ctrl/⌘ + K, or the module name) also finds patients. After two letters (or any number), a **Patients** group lists up to 10 matches as "R. Millet · born 1980-01-31" with the patient number. Choosing one shows that patient's **Open in…** links (the patient menu above, as a list in the dialog). On phones, **Switch to…** has a **Find a patient** button that opens the same search. The answers come from a module's `patients.search` (CONTRACT §4) and are never stored by the browser or the Dashboard.

### Date bar (Ryan, 2026-12-22)

One look and wording wherever a page shows one day or one week (Daysheet, Treatment Planner, Smart Notes, and any later module):

```html
<nav class="tdc-datebar" aria-label="Choose the day">
  <a class="tdc-btn" href="…" rel="prev" aria-label="Previous day">‹ Prev</a>
  <form class="tdc-datebar-pick" method="get" action="…"><input type="date" name="date" value="2026-12-22" aria-label="Pick a day"><button class="tdc-btn tdc-datebar-go" type="submit">Go</button></form>
  <a class="tdc-btn" href="…" rel="next" aria-label="Next day">Next ›</a>
  <a class="tdc-btn tdc-btn-primary" href="…">Today</a>
</nav>
```
- Words: **‹ Prev**, **Next ›**, **Today** (aria-labels say "Previous day/week", "Next day/week"). A week page says **This week** instead of Today.
- **Today** shows only when another day is open. A direction you can't go is `<span class="tdc-btn" aria-disabled="true">` (greyed), never left out, so the buttons don't jump.
- Picking a date opens it at once (`shell.js`); the **Go** button is only there for browsers without JavaScript and is hidden otherwise. The input's `name` is the module's own (`date`, `day`); other query fields go in hidden inputs.
- The page's own view buttons (List / Chairs, Print) may follow Today inside the bar.
- Styles are the Dashboard's `tdc.css`; a module adds none.

### Tap sizes on touch screens (Ryan, 2026-12-22)

On touch screens every control is at least 44px tall to tap: buttons, links that stand alone, checkboxes and radio buttons (shown at 24px, with the whole label line tappable), and switches. `tdc.css` does this for the shared classes, bare checkboxes and radios, and labels holding one; a module doesn't add its own sizes. A link that stands on its own line (not inside a sentence) gets `class="tdc-tap"`.

### Page switch (Ryan, 2026-12-22)

When one tile holds a few pages (Practice Numbers: Production holds Production · Per doctor day · Hygiene; Money holds Collections · A/R and claims), a `.tdc-seg` of links under the tiles picks the page; the open one has `aria-current="page"`. Each page keeps its own address.

### Icons (issue #224)

One icon set, drawn in `shell.js` (24px grid, 2px stroke, round ends, no fill). Use an icon's name, never draw your own.

- **Where icons go:** status tiles, the Dashboard's module tiles, the Apps menu, page and group headings, section headings in a panel, and links or chips that open another module.
- **Not in running text:** no icons inside sentences, form labels, table cells or printouts, and never one on every mention of a word.
- **Icons name a thing, colour and words tell how it's going.** A status still needs its colour and word (§2): an icon alone never means "done" or "late".
- **One name, one meaning, in every app:**

| Icon | Means |
|---|---|
| `calendar` | The schedule, appointments, Dental Daysheet |
| `search` | Treatment Finder, search |
| `mic` | Dictation: the record button in Treatment Planner and Smart Notes (no longer a module's app icon) |
| `clipboard` | Treatment Planner, treatment plans (app icon in CONTRACT §4 since 2026-12-13, #65) |
| `note` | Smart Notes, clinical notes |
| `chart` | Practice Numbers, goals |
| `flask` | Lab cases, Lab Tracker |
| `box` | Supplies, Supply Room |
| `checklist` | Office Tasks (ticked boxes, so it isn't mistaken for Treatment Planner's `clipboard`) |
| `badge` | HR Portal: an ID badge on a lanyard, "people who work here" (app icon once CONTRACT §4 allows it, #557). Not `user-plus`, which is a new patient. |
| `certificate` | Licenses and certificates (CE, CPR, DEA, radiology permits) in HR Portal |
| `wrench` | Kept for the future equipment-maintenance app (Ryan, 2026-12-12); until then, equipment in Office Tasks |
| `dollar` | Treatment planned but not scheduled (and its value). Never a patient's balance |
| `xray` | X-rays due or to take |
| `phone-off` | Appointment not confirmed |
| `user-plus` | New patient |
| `home` | Dashboard home only (never a fallback for something else) |
| `settings` | Settings, Setup |
| `shield` | Insurance: the Insurance module, insurance tiles, headings and groups (Ryan, 2026-12-01) |
| `shield-check` | Insurance that has been **verified** (for example benefits checked in the last 30 days). Only then, never as decoration. It is in the CONTRACT §4 list, but a module's **app icon** stays `shield`: the app icon names the module, not a result. |
| `external` | A link that opens **outside the suite** in a new tab. After the words, never on its own. (Open in Flex uses Flex's mark instead.) |

- **A new icon** goes to Shared Design (`Design:` issue). The app icon list in CONTRACT §4 is a contract change on top of that.

### Status marks on schedule rows (issue #390, Ryan's pick 2026-12-11)

Schedule rows are dense and people scan dozens of them, so the **Daysheet day list and appointment book blocks** (only those) may show small **status marks** in place of chip words, the way Dentrix and Denticon mark appointments.
- **A mark** is `.tdc-mark` with `data-status` and an icon from the table above, inside `.tdc-marks` at the end of the row's first line: `role="img"`, `aria-label` and `title` with the word ("X-rays due").
- **Colour still carries the meaning:** `warn` for something to do (X-rays due, not confirmed, insurance to verify), `ok` when it's done (`shield-check` verified, lab case back), `info` for neutral facts, `accent` for new patient.
- **Never red as a mark.** Late, 911, overdue and anything `alert` keep their word chip, so a warning is never an icon alone.
- **At most 4 marks**, always in this order: lab (`flask`), insurance (`shield` / `shield-check`), X-rays (`xray`), confirmed (`phone-off`), new patient (`user-plus`), unscheduled treatment (`dollar`). More than 4 → the rest go in the patient's panel.
- **A key** is always shown above the list, under search and Group by and **before the first group heading** (inside a group it would take the group's card edge): `.tdc-markkey`, one line (wraps on phones) with each mark used on the page and its word. Tapping a row still opens the patient, where the words are spelled out.
  - **On phones** (#638, 2026-12-24) the key folds behind the page's **(i)**: one tap shows the page help and the key together. `shell.js` and `tdc.css` do it on any page that has a `.tdc-markkey` and an (i); a page without an (i) keeps the key showing. Each mark keeps its own spoken label.
- **Printouts** show the words (`tdc-shared.css` does it), never the icons.
- Every other row (lab cases, supplies, tasks, claims…) keeps word chips.

### Sounds and little celebrations (Ryan, 2026-12-14)

- **One on/off for each device**, **Sound off / Sound on** in the initials menu and the phone's More sheet. It's on by default at low volume and uses `localStorage` `tdc-sound`, the same key as Office Tasks' own button. Sounds are short tones made in the browser (no files), and they play only after the person's own tap.
- **Sounds** (`TDC.sound(kind)`):
  - `tick`: a checkbox or switch turned on;
  - `untick`: one turned off;
  - `chime`: something finished, like a note signed, a plan written, a lab case received or a call scheduled;
  - `finish`: a whole list done;
  - `whoosh`: undo;
  - `bonk`: a save failed.
- **Animations:** every checkbox pops when ticked. `TDC.celebrate(el, kind)` plays the sound and animates `el`: a small pop, a shake for `bonk`, a slide for `whoosh`, plus a little burst for `finish`. With reduced motion there are no animations.
- **A page reached by the person's own action** (a form that came back here; not a reload, not a page refreshing itself) marks its moment with `data-tdc-celebrate="chime"` on an element; the shell plays it once. A red `.tdc-msg-error` after a save gets the bonk.
- **Where they're used:**
  - every checkbox and switch;
  - Daysheet To do (`finish` for the last item);
  - Office Tasks (shared sounds);
  - Lab case messages;
  - Treatment Planner Written / Undone;
  - Smart Notes Signed;
  - Insurance Saved and checked;
  - Treatment Finder call status and call notes.
- Practice Numbers and anything a patient might watch stay silent.

### Moving around on phones and between modules (Ryan, 2026-12-13)

- **Bottom bar on pages without status tiles:** Home and the three modules the person's role uses most, then More. Defaults: front Daysheet · Finder · Insurance; doctor Daysheet · Planner · Notes; hygiene Daysheet · Notes · Planner; assistant Daysheet · Lab · Notes; admin Daysheet · Finder · Numbers; owner Daysheet · Numbers · Planner. People with several roles get their clinical role's choice first. Modules that are off or not allowed are skipped, and the office order fills the gap. Pages with status tiles keep the tiles as their bar.
- **More sheet:** **Apps** comes first (every module the person can open, in the office order), then the page's actions, Other apps and the account.
- **Patient-first links:** a patient in the Daysheet panel has **Start note** (Smart Notes) and **Plan treatment** (Treatment Planner). Those two have each other and **Open in Daysheet** under the patient. A link to another module carries `data-tdc-needs="<module id>"`; `shell.js` shows it only when that module is on and allowed for the person.
- **Calm home:** when the Lab module has a tile on Home, the Daysheet's "Lab cases due" tile is left out (one lab tile).

### Settings and other pages with many tabs (issues #105, #251; Ryan approved the Settings and Connections redesign 2026-12-01, Dashboard #52)

**Settings is a page of tiles, not a row of pills.** Four groups (Practice, Connections, Apps, System), each a `.tdc-gh` heading (`data-nofold`) over a grid of **settings tiles** (`.tdc-settiles` / `.tdc-settile` in `tdc-shared.css`):

| Group | Tiles |
|---|---|
| Practice | Office, Users, Modules (Ryan, 2026-12-14: no group with a single tile; "Users", not "People", #210) |
| Connections | Open Dental, AI, Web page services, QuickBooks Online, Other apps |
| Apps | One tile per switched-on module that has its own settings (manifest `settings`, CONTRACT §4), in the module order, with the module's icon and name |
| System | Status, Office address, Updates, Backup, History, Setup wizard (only until setup is done; then a quiet "Run the setup wizard again" link under the groups) |

- **Compact Settings** (Ryan, 2026-12-13): small tiles at every width (name, icon, badge; the description is the tooltip). Each Settings page's opening explanation sits behind the **(i)** in its header. **Connections:** each service is a small card with an **on/off switch**: off is just the name and the switch (switching on asks for the key); on shows name and status, and tapping opens the details and buttons. Group help (what it's for, QuickBooks setup steps) sits behind the group's (i). **Updates:** one small tile per part (version, status, last check, Update now; auto-update and roll back under More).
- **Every other Settings page** (Ryan, 2026-12-13): field hints hide behind a small (i) after the field's name. Office splits into folded cards (Practice and time zone, Clinic days, Closed dates, Logo) with one Save. Staff are small cards, with **+ Add a staff member** folded. Modules turn on and off with the same switch as Connections; Order and shortcuts, and Add a suite module, are folded. Add a provider, Make a backup (open until the first backup) and the Cloudflare token steps are folded too.

### Module settings pages (Ryan, 2026-12-14)

Every module's own Settings page (Settings → Apps → a module) looks and works the same, like the Dashboard's own Settings pages. Build it from these parts only (all in `/shared/tdc.css`):

0. **Only what is the module's own** (Ryan, 2026-12-15). Anything more than one module uses (practice name, tooth numbers, Claude model, office mic, office words, keys and Open Dental status, who is which provider, staff job titles and pay) is set once in the Dashboard's shared Settings (CONTRACT §8 "Shared office settings", §4 `settingsIn`). A module with nothing of its own left has no Settings page.
1. **Width:** `<main class="tdc-main">`, the full page width like the rest (never `tdc-narrow`).
2. **Header**, exactly this, with the module's name in `tdc-settings-here` and the opening explanation in the `<p>` (the shell turns it into the (i)):
   `<header class="tdc-pagehead"><h2><a class="tdc-back" href="/settings">‹ Settings</a><span data-icon="settings"></span><span class="tdc-settings-title">Settings</span><span class="tdc-settings-here">Lab Tracker</span></h2><p class="tdc-help">…</p></header>`
   shell.js shows the link as a **‹ Back** button (Ryan, 2026-12-16): it goes back to the Settings page you came from (a tab, Settings home, an app's Settings), or to Settings home otherwise. Keep `href="/settings"` so it works without script.
   No separate "← Settings" line, no "Settings › Name" text, no extra tint or bar. Tabs, when a module needs them, are `nav.tdc-tabs` right under the header. The saved / error message (`.tdc-callout`) comes after the header.
3. **Sections:** a group heading `h3.tdc-gh` (it folds) and one `section.tdc-card` under it. Most-used settings first; **Status** (a `dl.tdc-details`: Open Dental, keys set, versions) near the end; one-time and rarely used **Tools** (import, clean up, back to the standard list) last.
4. **One setting = one row:** `.tdc-setrow` with `.tdc-setrow-text` (`.tdc-setrow-name`, then a short `.tdc-setrow-help`, one or two lines) on the left and `.tdc-setrow-ctl` on the right. Rows sit in `.tdc-setrows` with thin lines between them, never loose fields stacked down the card.
   - **On/off is always a switch.** A switch that takes effect at once: `.tdc-switch` (`<button type="submit" role="switch" aria-checked="true|false" aria-label="Turn off …"><span></span></button>` in a small form that posts the new value). A switch inside a form with a Save button: `<label class="tdc-toggle"><input type="checkbox" name="…" role="switch"><span></span></label>`. Never a "Turn on" / "Turn off" button, never a bare checkbox. A list of things that each turn on or off (labs made here, case types) is one row each, or `.tdc-togglegrid` of toggles.
   - A choice: a `select` on the right (280px). A number: a short input with its unit (`.tdc-setrow-unit`, "days", "per hour").
   - A long control (word lists, steps, a group of ticks): `.tdc-setrow.tdc-setrow-wide`, with the control under the name, at most 720px wide.
   - A row that's off: add `is-off` (the name goes grey).
5. **Saving:** switches save at once. Other fields in a card share **one Save** at the bottom right of the card (`.tdc-setsave`); a row that saves on its own (one choice, one name) has a small Save right after its control. Removing or resetting asks first.
6. **Phones:** rows stack (name, then the control full width); a switch stays on the right of its name.

### Reordering (Ryan, 2026-12-15)

Anything that can be put in order is **dragged up and down by its grip (⠿)**, never moved with arrow or Move up / Move down buttons. Use the shared one in `shell.js`: a list with `data-tdc-sortable`, each item `data-tdc-sort="<id>"` with `<button type="button" class="tdc-grip" aria-label="Drag to reorder …">` (the dots are filled in). It works with a mouse or a finger, and from the keyboard (focus the grip, ↑ / ↓). When the order changes the list fires `tdc-sorted` (`detail.order`); with `data-tdc-sort-form="<form id>"` it fills that form's `order` field and sends it. The item being dragged lifts (shadow and outline); nothing else moves until it passes another item. Today: Settings → Modules and updates → Order and shortcuts, Customize my home, and Office Tasks' Edit tasks (its own grip, same look).
- **Shorter Settings** (Ryan, 2026-12-13): **People** (one list with an **Edit** pop-up; briefly called Users, #210) is one tile for each person (login, roles, module access, Open Dental provider), Providers and Login times; **Modules** is one tile for Modules and Home tiles. Each of those pages has the set's name as its title and its parts as **tabs** (`.tdc-tabs`, the current one `aria-current="page"`) under the header.

- **A settings tile** is one link: an icon and the name, a one-line description in muted text, and a **status badge** at the bottom.
- **The status badge** (`.tdc-sbadge[data-status]`) is a dot and a few words, coloured by §2 and the tile rule:
  - `ok`: set and working ("All running", "Colours set");
  - `info`: just a fact ("7 tiles", "12 h · PIN lock");
  - `new`: not set up yet;
  - `warn`: worth doing soon ("No backup yet");
  - `alert`: broken now ("Last test failed").
  - Always words, never a dot alone.
- **"Things need you" banner** (`.tdc-needs`) above the groups, only when at least one tile is `warn` or `alert`. It counts them ("2 things need you"), lists them in one line, most urgent first, and links to the first. It takes the colour of its **most urgent** item: `alert` if any is, otherwise `warn`. When nothing needs anyone, it isn't shown (no green "all good" banner).
- No pill row on top of the tiles, and no second copy of the groups. On phones (under 600px) the tiles sit **two to a row**, compact: icon, name and badge; the description hides. Each page opened from a tile has a "← Settings" back link above its title.
- **Connections page:**
  - It starts with **"Which Open Dental?"**: a **choice card** for each option (`.tdc-choices` / `.tdc-choice`). Each card is a real radio button inside a label: the name in bold, one muted line saying what it means, and a status badge ("In use · connected · tested 8:07 PM" / "Not in use"). The chosen card has a 2px accent border on `--tdc-sunk`, and keyboard focus shows a ring.
  - **Any either/or choice** (here, the setup wizard's demo-or-real step, and anywhere else) is numbered (Ryan, #287):
    - each card starts with a small **"Option 1" / "Option 2"** label (`.tdc-choice-step`: 12px, bold, capitals, muted);
    - picking a card shows **only what that option needs**, below the cards (fields for one, nothing for the other);
    - then one button named for the choice ("Use my Open Dental", "Use the demo");
    - one muted line says it can be changed later and where ("You can switch any time in Settings → Connections").
  - Then **one card per service** (Open Dental, Claude, other connections). Each has its title with a status badge, **detail rows** (`<dl class="tdc-details">`: label · value; they stack on phones), and buttons: the primary one filled ("Test connection", **"Test Claude"**), the others outlined.
  - Addresses and key starts are in mono. A key is never shown after it's entered.
  - Changing or removing a key asks for the password **once**, in a `.tdc-dialog`.
  - A blue info callout explains what a switch does ("Switching takes about a minute…").
- **One Settings door** (Ryan, 2026-12-12). There is one **Settings** button, the Dashboard's gear. Suite settings and each app's own settings are both reached from it, so nobody has to guess which "Settings" they're in:
  - An app's settings are a tile in the **Apps** group. The tile has the app's icon and name, its manifest `description`, and an `info` badge with the app's accent dot ("Treatment Planner settings").
  - Modules have **no Settings button** of their own (header, nav or phone sheet). A link inside a page may point to the module's settings page when it helps right there (for example "Change targets").
  - The module's settings page opens with a "← Settings" back link to `/settings` (the Dashboard's, so `/settings` at the site root, not the module's) and the title **"Settings › Treatment Planner"** (app name after the arrow). It stays the module's page, in the module's accent, with the module chip in the bar.
  - If a person can open an app's settings but not the suite's (none today), the gear shows only the Apps group.
- **Any page with more than 6 tabs** uses the same tiles (a page of tiles with status badges), not a row of more than 6 pills.

### Steps (setup wizard and other step-by-step flows; issue #105)

`.tdc-steps`: a row of steps, each a **28px numbered circle** with the step name under it (Figtree 600 13px), joined by a 2px line.
- **Current:** accent fill, white number, name in ink and bold, `aria-current="step"`.
- **Done:** `--ok` circle with ✓ instead of the number, line after it in `--ok`.
- **Skipped:** `--warn` outline circle with the number, and the word "skipped" under the name.
- **Still to do:** `--new` outline circle, muted name.
- Done and skipped steps can be tapped to go back.
- **Phone:** show only "Step 2 of 5 · Open Dental" and a `.tdc-meter` bar (done + skipped / total), not every step.
- Don't reuse `.tdc-tabs` for steps: tabs say "pick any", steps say "in this order".

### Empty, loading and error states

- Empty: a dashed-border card with a bold first line and one sentence ("All caught up", "No tasks match … Clear search").
- First-time "Who's logging?" (standalone apps): the same dashed card, shown until initials are picked.
- A module that doesn't answer: its tile says "Not responding" on a dashed card; the rest of the page keeps working.

## 6. Dark mode

Every page follows the device setting and has a theme button. Use the dark columns of §2 and the `-dark` logo files. Dark accents keep each app's hue, only lighter, so text reaches 4.5:1.

## 7. Words

- Same labels everywhere: **Logging as**, **Group by**, **Setup**, **Log**, **More**, **+ New …**, **Clear search**, **Not responding**.
- Sentence case for buttons and labels; capitals only for group headings.
- Dates as `Mon, Nov 16` in rows and `Monday, November 16, 2026` in the header.

## 8. Classes the Dashboard adds to `tdc.css`

Modules use these instead of writing their own:

| Class | What |
|---|---|
| `.tdc-stats` / `.tdc-stat[data-status]` (+ `aria-pressed`, or `role="tab"` + `aria-selected` inside `role="tablist"`) | Status tile row and tiles (become the phone tab bar); see §5 Status tiles |
| `.tdc-pagehead` | Page banner (`h2`, `.tdc-count`), with `.tdc-info` (the (i) button) and `.tdc-help` (the help line, hidden until the button is tapped) |
| `.tdc-find` | Search box + filters row |
| `.tdc-seg` | Segmented control (Group by), buttons with `aria-pressed` |
| `.tdc-list`, `.tdc-group`, `.tdc-row[data-status]` | List card, group heading, row with status stripe |
| `.tdc-gh` (+ `.tdc-gcount`, `.tdc-gsub`, `--gc`) | Group heading above its card, with the fold arrow (from `tdc-shared.css`, §9) |
| `.tdc-toast`, `.tdc-scrim`, `.tdc-dialog`, `.tdc-sheet`, `.tdc-form` | Pop-up message, dimmed page, dialog box, phone bottom sheet, form area (§11) |
| `.tdc-steps` (+ `.tdc-step[data-state="done|skipped|todo"]`, `aria-current="step"`, `.tdc-step-n`, `.tdc-step-name`, `.tdc-steps-now` for phones) | Step bar for the setup wizard (§5 Steps); in `tdc-shared.css`, markup in its comment |
| `.tdc-prov-swatch`, `.tdc-prov-chip`, `.tdc-prov-pick`, tokens `--tdc-prov-<name>` / `--tdc-prov-<name>-tint` | Provider colour dot (12px), name chip (tint background, colour text, pill), and picker (radio swatches, 44px tap area on touch). Names: blue, teal, purple, magenta, brown, slate (§2). In `tdc-shared.css` (§9), so the Daysheet and the Dashboard use the same chip (#105). |
| `.tdc-benefits` (+ `data-status="ok|warn"`, `.tdc-benefits-text`, `.tdc-benefits-left`, `.tdc-benefits-carrier`, `.tdc-benefits-bar` with `--tdc-pct`, `.tdc-benefits-compact`) | Benefits left: amount, "of $max left", bar (§5 Benefits left) |
| `.tdc-sbadge[data-status]` | Status badge: dot + words (settings tiles, connection cards, choice cards) |
| `.tdc-settiles` / `.tdc-settile` (+ `-head`, `-desc`) | Settings tile: icon + name, description, status badge; a link (§5 Settings) |
| `.tdc-needs[data-status]` (+ `.tdc-needs-list`) | "Things need you" banner, coloured by its most urgent item |
| `.tdc-choices` / `.tdc-choice` (+ `.tdc-choice-text`, `.tdc-choice-step`) | "Which one?" cards around real radio buttons |
| `<dl class="tdc-details">` | Label · value rows in a card; stack on phones |
| `.tdc-title-row`, `.tdc-demo-badge` | Page title with the Demo data badge after it (§5 Demo data badge); drawn only by the Dashboard shell |
| `.tdc-modbar.tdc-rail` (nav, `a[aria-current="page"]`, `.tdc-modbar-count`) | Side rail down the left (§5 Which module you're in) |
| `.tdc-modchip` | Module chip: accent square with the module icon, before the app name and in the switcher |
| `.tdc-marks` / `.tdc-mark` / `.tdc-markkey` | Status marks on schedule rows and their key (§5, #390) |
| `.tdc-goto` (a `.tdc-dialog`) | "Go to…" dialog: search, modules with Alt shortcuts, module pages, recent pages |
| `.tdc-modsheet` | Phone "Switch to…" sheet with the module grid |
| `.tdc-info`, `.tdc-compact` | Small round buttons that keep their size and get an invisible 44px tap area on touch screens |
| `.tdc-chip`, `.tdc-chip-911` | Small labels |
| `.tdc-meter` (`--value`, optional `--mark`) | Progress / stock bar |
| `.tdc-hbtn[data-kind="list|new|log|setup|money|warn|tool"]` | Colour-coded header buttons. A module puts them in `<nav class="tdc-actions">` and `shell.js` moves them into the header (and into More on phones) |

## 9. Shared files: `tdc-shared.css` and `tdc-shared.js`

The pieces every app shares live in two files in [`brand/`](brand/): [`tdc-shared.css`](brand/tdc-shared.css) and [`tdc-shared.js`](brand/tdc-shared.js). Each app keeps an **exact copy** next to its `index.html`, plus the fonts in `fonts/`:

```html
<link rel="preload" href="fonts/figtree.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="tdc-shared.css">
<script src="tdc-shared.js" defer></script>
```

They cover: the self-hosted fonts, group headings with the fold arrow, touch sizes and the iPhone fixes (§10), toasts, dialogs, form fields and printing (§11). They use the app's own colour variables, so light and dark follow the app.

- **Suite modules don't keep copies.** Their pages load the Dashboard's `/shared/tdc.css` (which `@import`s `tdc-shared.css` and the fonts) and `/shared/shell.js` (which loads `tdc-shared.js`), like the Daysheet. The only copies are in the Supply Room app on Hostinger and the Dashboard's `public/shared/`.

### When a standalone app becomes a module (phase 6; Lab Tracker first, Ryan 2026-12-05)

The look stays the same; only what's around it changes.
- **Same:** accent (the Lab is olive `#4E5833` / dark `#A8B680`, already in `/shared/tdc.css` as `[data-module="lab"]`; Supply navy, Office Tasks teal), tiles, rows with the status stripe and progress bars, chips, search, Group by, group headings and the phone tab bar with More. Staff should see no difference in the page itself.
- **CSS:** `<body data-module="lab">` and the Dashboard's `/shared/tdc.css` + `/shared/shell.js`. The module's own CSS (`lab.css`) is layout only: no colours, fonts, tile or row styles. If a piece the PHP app had is missing from `tdc.css`, open a `Design:` issue instead of restyling it in the module.
- **From the shell, not the module:** the module bar, the colour band header with the module chip, Go to (Ctrl/⌘ + K), the phone Switch to… sheet, the user's name, Lock and Log out. So the module drops its own login page, the "Logging as" box, the Apps button and Setup's logo upload (the Dashboard's logo is used, §4).
- **Names** follow §5 ("J. Smith" in lists).
- **While the Hostinger app is still in use,** both copies look the same, and the Hostinger app keeps its shared-file copies and its Design check. After the switch, the reference pictures (`brand/reference/`) are redone from the module. The Lab's Hostinger app is retired (Ryan, 2026-12-12), so the Lab pictures are next to be redone from `modules/lab/`.
- **Never edit an app's copy.** Change the file here (Shared Design agent or Ryan), then copy it into every app the same evening.
- Each app runs a **design check** on every pull request and push (`.github/workflows/design-check.yml`): it fails when the app's copy differs from this repo's, or when the app loads fonts from an outside site. To fix it, copy `brand/tdc-shared.css` and `brand/tdc-shared.js` from here into the app.
- After the file changes here, wait about 5 minutes before opening the app pull requests: GitHub serves the new copy to the Design check a few minutes late. If a check fails only for that reason, re-run it.
- A weekly scheduled design check (Shared Design agent) reads all the repos, compares them with this file, and opens an issue for anything that has drifted.
- The Dashboard's `/shared/tdc.css` follows the same rules; it may `@import` this file.

## 10. Phones and tablets: iPhone, iPad, Android

The office uses iPhones, iPads, Android phones and Android tablets. Design for all four:

- **Touch decides, not width.** Big targets switch on with `@media (pointer:coarse)`, so an iPad in landscape (1180–1366px wide, desktop layout) still gets them. Buttons, selects and tiles are at least **44px** tall on touch screens. Small round buttons (the banner (i)) keep their look and get an invisible 44px tap area (`.tdc-info`, `.tdc-compact`).
- **Widths to check:** 390 (iPhone), 412 (Android phone), 768–820 (iPad portrait, Android tablet portrait), 1024–1180 (iPad landscape, Android tablet landscape), 1366 (iPad Pro), plus desktop 1400. Check the tablet widths with touch on.
- **iPhone/iPad fixes (all in `tdc-shared.css`):** text fields, selects and text areas are at least 16px on touch screens, or iOS zooms the page when one is tapped; `viewport-fit=cover` with `env(safe-area-inset-*)` padding so nothing sits under the notch or the home bar (header, bottom tab bar, sheets, toasts); `touch-action: manipulation` so taps don't wait for a double-tap zoom.
- **Home screen:** every app has `manifest.webmanifest`, `apple-touch-icon.png` (180px), `apple-mobile-web-app-capable`, `mobile-web-app-capable` and a `theme-color` in the app's accent, so it installs as an app icon on iOS and Android.
- **No hover-only information.** Anything shown on hover (tooltips, hidden buttons) must also be reachable by a tap.
- Same breakpoints in every app, so a tablet in portrait looks the same in all of them.

## 11. Toasts, dialogs, form fields and printing

- **Toast** (`.tdc-toast`): a short dark pill at the bottom centre (ink background, page-colour text, 10px corners, Figtree 600 14px), above the phone tab bar and the iPhone home bar, gone after a few seconds. An action ("Undo") is a bold link-style button in the accent-soft colour.
- **Dialogs** (`.tdc-scrim` + `.tdc-dialog`): dimmed page `rgba(17,25,28,.55)`; a white box with 16px corners and a 4px top edge in the page colour; title in Archivo. On phones it slides up from the bottom as a sheet (`.tdc-sheet`) with the home-bar gap below. The browser's own `confirm()` is fine for rare Setup actions (reset, new code) only.
  - **Back closes it** (Ryan, 2026-12-16): while a `.tdc-scrim` is showing, the phone's or browser's Back closes it like Esc or its Close button, instead of leaving the page. `tdc-shared.js` does this for every app and module; an app only needs its dialogs to close on **Esc** (or carry a `[data-close]` button), and unsaved changes still ask first.
- **Form fields** (inside `.tdc-dialog` or `.tdc-form`): `--tdc-sunk` background, 1px `--tdc-line` border, 8px corners, at least 40px tall (44px on touch), 2px accent focus ring. Checkboxes and radios use the accent colour.
- **Printing** (lab slips, order lists): white page, black text, no shadows, 12mm margins, group headings kept with their rows, no buttons, toasts or header line. App-specific print layouts (the lab slip) build on this.

## 12. Checklist before a PR

- [ ] Looks like the pictures in `brand/reference/` at 1400px, 768px and 390px.
- [ ] Only `--tdc-*` colours and `.tdc-*` classes; no new fonts, no outside font links.
- [ ] Status colours mean what §2 says, and each has a word or icon too.
- [ ] App name in the shared spot; accent set by `data-module`.
- [ ] No critical or serious axe-core (WCAG 2 A/AA) findings at 1400, 820 and 390px, light and dark.
- [ ] Touch targets at least 44px on touch screens (check 390, 820 and 1180 with touch on); text at least 4.5:1.
- [ ] Text fields at least 16px on touch screens; nothing under the iPhone notch or home bar.
- [ ] Works in dark mode.
- [ ] `tdc-shared.css` and `tdc-shared.js` match this repo (the design check passes).

## Changes

- 2026-12-24: the **Office Tasks Hostinger app is gone** (#623, #630); Supply Room is the only standalone app that keeps copies of the shared files.
- 2026-12-24: **Phones, less above the first row** (#638): the mark key folds behind (i); date bars use ‹ › icon buttons and a short date; the banner count stays (beside the title or under it). Dashboard 0.63.2.
- 2026-12-24: **Phone header** (Ryan): one 52px line stays at the top and hides while scrolling down; page buttons, banner, search and tiles scroll away; shorter bottom bar. Pinned chrome on phones went from 243–308px to 52px (0 while scrolling down). Dashboard 0.63.1.
- 2026-12-23: **HR Portal** look (#557): dusty rose accent `#7E5370` (dark `#C990B6`); icons `badge` (app) and `certificate` (licenses). Dashboard 0.58.1.
- 2026-12-22: **Date bar, Patient menu, patient search in Go to, touch tap sizes** (Ryan, "do 1-5"), §5.
- 2026-12-20: **Uniform phone navigation** (Ryan, bug check): in the suite the bottom bar is always Home, three apps and More; status tiles stay on the page as a sideways row; page buttons show under the header. Tablets wrap tiles instead of cutting words; the module name in the header is never cut off (date goes first, hidden below 1200px). Dashboard 0.56.0 (#521). The standalone Hostinger apps keep their tiles-as-bottom-bar until they move into the suite.
- 2026-12-19: **Supply Room and Office Tasks** use the slim header line too; reference pictures 2, 5, 7 updated and 8 (Daysheet) added.
- 2026-12-19: **Show owner numbers** placeholder and pop-up (#441), §5.
- 2026-12-18: **Group headings stay headings** (#324): the fold arrow `.tdc-gchev` is a real button (group name as its label, `aria-expanded`); clicking anywhere on the heading still folds. `tdc-shared.js`/`.css`, Dashboard 0.54.2.
- 2026-12-18: **"Verify in Flex"** label on Insurance screens only (`.tdc-flex-label`; Ryan, #359/#493; Dashboard 0.54.1).
- 2026-12-17: **Back on a patient opened inside a main page** (`?pat=`, Smart Notes and Planner; `data-tdc-back` for others) (Ryan; Dashboard 0.52.2).
- 2026-12-17: **Compact status tiles** (`.tdc-stats-compact`, may sit in the search row; zero tiles may be left out) and **Group by folds behind Filters** on phones (Ryan, #453; Dashboard 0.52.1).
- 2026-12-17: **Slim header** (Ryan): one short line (name + date | practice logo in the true middle | Lock, initials) and a tab row with the page buttons; the suite mark moved to the top of the side rail (Dashboard 0.49.3).
- 2026-12-16: **Back closes an open dialog or sheet** (Ryan), in `tdc-shared.js` for every app and module.
- 2026-12-16: **Open in Flex on patient rows** too, at the end of the row after its own buttons (Ryan, #335; CONTRACT §8; #383).
- 2026-12-16: **Back inside a module** (Ryan): every page below a module's main pages gets "‹ Back" in its title, added by shell.js (Dashboard 0.47.4).
- 2026-12-16: **Flex in the module bar / side rail** (Ryan): last button, Flex's mark, new tab, only when the Flex address is set (Dashboard 0.47.3).
- 2026-12-15: **Open in Flex** (Ryan, #335): one standard button on an open patient with **Flex's small mark** (Ryan chose the mark over the word), `/shared/flex-mark.png` + `.tdc-flex`; only when `FLEX_URL` is set.
- 2026-12-15: **Home is one quiet list** (Ryan, option A): one row per tile (icon, title, one detail, number), red/amber dots only where something needs someone, one All clear line, no Needs-you banner, reminders as a small line, same list on phones. Replaces the calm-home cards.
- 2026-12-14: reference pictures 2 and 5 redone from the Lab Tracker **module** (the Hostinger app is retired), made-up data.
- 2026-12-14: Settings home, the Modules tile joins Office and People in Practice; no Modules group of its own (Ryan).
- 2026-12-14: suite pages up to **1600px** wide (was 1140px); forms and reading pages stay 1140px; Settings → Office › Page width: Standard or Full width (Ryan).
- 2026-12-13: status tiles, spaces between the count, label and badge so the spoken name matches (Lab, Office Tasks).
- 2026-12-13: Names of people: never a patient's name in the page title (browser history) or the address; one-patient pages use the patient number, "Pt #8133 · Lab Tracker" (Ryan).
- 2026-12-12: **suite header on one line** (Ryan): page buttons that don't fit go into More ▾; Settings, dark mode and Log out move into the initials ▾ menu; Lock stays visible. Hostinger apps unchanged.
- 2026-12-12: the maintenance app is renamed **Office Tasks** (Ryan): same teal, new icon `checklist`; `wrench` is kept for a future equipment-maintenance app. The Lab Tracker's Hostinger app is retired (Ryan, 2026-12-12); the standalone apps are Supply Room and Office Tasks, and the Lab Tracker is the module only.
- 2026-12-12: **Calm home** (Ryan): compact tiles (number + label, 3 lines, +N more), content height, red/amber first, one All clear line, Needs-you as links, per-role defaults and Customize my home, no names on Home by default, a one-line start. §5 "Home tiles".
- 2026-12-12: **One Settings door** (Ryan): the Dashboard's gear is the only Settings button; each app's own settings are a tile in a new **Apps** group (CONTRACT §4 manifest `settings`), and the app's page is titled "Settings › <app>" with a "← Settings" back link. Modules drop their own Settings buttons.
- 2026-12-12: Voice Charting splits into **Treatment Planner** (keeps magenta, icon `clipboard`) and **Smart Notes** (new ink indigo, icon `note`); `mic` now means dictation; module order and Alt numbers (#398).
- 2026-12-12: **status marks** on schedule rows only (`.tdc-mark`, key, never red, at most 4), new icons `xray`, `phone-off`, `user-plus`; `dollar` defined (#390).
- 2026-12-07: `.tdc-gh[hidden]` hides a group heading (the `!important` flex rule overrode `hidden`; Lab #363).
- 2026-12-05: §9 — suite modules use the Dashboard's `/shared/` files instead of their own copies; new "When a standalone app becomes a module" (phase 6, Lab Tracker first).
- 2026-12-04: group headings with `data-fold-phone` start folded on phones (`tdc-shared.js`; for the Daysheet's "At a glance" cards).
- 2026-12-16: the module bar became a **side rail** down the left (Ryan, after the top bar vs side rail canvas; Dashboard v0.48.0). Phones unchanged.
- 2026-12-03: the module bar sits at the very top of the page, above the header, and scrolls away (Ryan; Dashboard v0.24.1).
- 2026-12-02: module order is set in Settings → Modules, office-wide; Home stays Alt + 1; the bar, Go to and phone sheet follow it (Ryan).
- 2026-12-02: Alt + 1–9 are fixed per module (Lab is always Alt + 7); the Dashboard's build decisions for the module bar and Go to are recorded (#289).
- 2026-12-02: either/or choices are numbered "Option 1 / Option 2", show only what the picked option needs, and say it can be changed later (#287); `.tdc-choice-step` and the `.tdc-form .tdc-choice` layout fix in `tdc-shared.css`.
- 2026-12-02: which module you're in (header tinted in the module colour, 8px top bar, module chip) and switching (module bar, Go to… with Ctrl+K and Alt+1–9, phone module sheet, back to the last page), Ryan's pick on the canvas.
- 2026-12-01: Settings as tiles with status badges, a "Things need you" banner and "Which Open Dental?" choice cards (Ryan, Dashboard #52); `.tdc-sbadge`, `.tdc-settile`, `.tdc-needs`, `.tdc-choice`, `.tdc-details` in `tdc-shared.css`. The app name is never cut off at any width; loading tiles are grey; patient names are "J. Smith" (#251).
- 2026-12-01: §5 Benefits left: the Daysheet's design is the one design for every module (`.tdc-benefits` in `tdc-shared.css`).
- 2026-12-01: provider chips: ink text on the tint, colour in the dot (#218). New §5 Icons: where icons go, one meaning per name, `shield` and `shield-check` (#224).
- 2026-12-01: §4 covers both logos: the practice's own logo when set, otherwise the Dental Office Suite logo (`brand/suite/`, #185), with the same rules for both.
- 2026-12-01: Insurance accent: aubergine `#5B2A6E` (#199).
- 2026-12-01: status tiles: what makes a tile red, amber or green; markup (`aria-pressed`, or tabs); never fade the other tiles. The app name is never cut off at 1100px+. Checklist: axe-core with no critical or serious findings (issue #180).
- 2026-12-01: reference pictures 0–6 redone from the current apps (made-up data) and a new colour sheet.
- 2026-12-01: Demo data badge (§5, `.tdc-demo-badge` + `.tdc-title-row` in `tdc-shared.css`; #146).
- 2026-11-30: on phones the step progress bar (`.tdc-steps-now .tdc-meter`) is full width (#105).
- 2026-11-30: group headings with `data-nofold` get no fold arrow and don't fold (`tdc-shared.js`; for the Settings list page on phones, #105).
- 2026-11-30: provider colour tokens and classes and the `.tdc-steps` step bar are now in `tdc-shared.css` (#105).
- 2026-11-30: Settings with many tabs (grouped; a list page on phones), step bar `.tdc-steps` for the setup wizard, provider chip classes in the class table (issue #105). Modules keep their own copies of the shared files (§9).
- 2026-11-29: provider colours (six, §2; #54). Form fields 44px on touch screens (#44). Group headings may use a `.tdc-gicon` icon chip in place of the dot. Dark header-button colours in §2 confirmed (apps change to match).
- 2026-11-16: shared files `tdc-shared.css` and `tdc-shared.js` (§9) with a design check in every app; group headings above their card with a fold arrow in all apps; touch sizes and iPhone/iPad/Android rules (§10); toasts, dialogs, form fields and printing (§11); fonts served by each app (no Google); the three apps switched to the dark-mode values of §2.
- 2026-11-16 (issue #18): done-green is `#2C7638` and Tool cyan `#067590`/`#077D9A` so text passes 4.5:1; dark-mode values for status colours, accents and header buttons; phone "initials ▾" opens the More sheet. Lab Tracker, Supply Room and Office Tasks use the new light values.
- 2026-11-16: page banners get an (i) info button that shows and hides the page's help line (from Office Tasks), now in all three apps.
- 2026-11-16: the line under the header and the page banner follow the current page's colour; exactly one 4px line; plain page background (no tint). Search boxes and filter dropdowns use `--tdc-sunk`.
- 2026-11-16: first version, from the shared look Ryan approved for Lab Tracker, Supply Room and Office Tasks.
