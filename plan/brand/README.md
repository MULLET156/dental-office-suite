# Brand files

Logos, fonts and reference pictures for every TDC Office page. The Dental Dashboard copies these into `/shared/`. Supply Room and Office Tasks, the apps on Hostinger, keep their own exact copies of `tdc-shared.css`, `tdc-shared.js` and `fonts/` (DESIGN.md §9). The full design rules are in [DESIGN.md](../DESIGN.md).

## Logos

| File | Use | Dashboard serves it as |
|---|---|---|
| `logo-horizontal.png` | Header on desktop and tablet (mark + TOLEDO DENTAL CARE), transparent background | `/shared/logo-horizontal.png` |
| `logo-mark.png` | Header on phones: circle, trees and tooth only, no words | `/shared/logo-mark.png` |
| `logo-horizontal-dark.png`, `logo-mark-dark.png` | The same for dark mode | `/shared/logo-horizontal-dark.png`, `/shared/logo-mark-dark.png` |
| `stacked2.png` | Login page and Dashboard home | `/shared/logo-stacked.png` |
| `horizontal1.png` | Original horizontal logo on white (source for the files above) | — |

Never stretch, squash or crop a logo: set the height, keep `width: auto`.

The originals are in Ryan's Google Drive folder **TDC LOGOS**, with PDF versions in its PDF subfolder. Agents can't reach that Drive, so the copies used by the site live here.

## Colours

The logo gives the base: slate navy `#23333D` and forest olive `#51573D`. All colours, including each module's accent and the status colours, are in [DESIGN.md §2](../DESIGN.md#2-colours). The Dashboard turns them into the `--tdc-*` CSS variables in `/shared/tdc.css`.

## Fonts

`fonts/`: Figtree, Archivo and JetBrains Mono as `.woff2` files, with their licences (SIL Open Font License). The Dashboard serves them from `/shared/fonts/`.

## Reference pictures

`reference/`: what the finished design looks like. Agents compare their pages with these. Pictures 0–6 were updated on 2026-12-01: colour sheet, group headings above their card, provider colours, step bar, Demo data badge. They show made-up test data only. Pictures 2, 5, 7 and 8 are from 2026-12-19 (Dashboard 0.54.3), taken from the real Dashboard and modules with made-up data. The practice logo in the middle of the header is a made-up "Sample Dental".

| File | Shows |
|---|---|
| `0-shared-kit.png` | Colours, accents, status colours and fonts |
| `1-desktop-maintenance.png`, `3-desktop-supply.png` | Hostinger apps' desktop list pages (Office Tasks, was Maintenance Tracker; Supply Room): header, status tiles, banner, search, group by, rows |
| `2-desktop-lab.png` | A **suite module** list page (the Lab Tracker module at 1180px, 2026-12-19): side rail with the suite mark, slim header with the practice logo in the middle, page buttons in the tab row, tiles, banner, search, Group by, 911 group, rows with steps |
| `4-phone-maintenance.png`, `6-phone-supply.png` | Hostinger apps' phone layout: mark, slim banner, search, tiles as the bottom tab bar with More (they keep this until they move into the suite) |
| `5-phone-lab.png` | A suite module on a phone (the Lab Tracker module at 390px, 2026-12-22, uniform phone navigation): mark, module name ▾, initials; page buttons in a row under the header; banner, search + Filters; **status tiles as a sideways row on the page**; Group by; bottom bar = Home, three apps, More. (The second New case beside Group by is a Lab bug, #527.) |
| `7-desktop-dashboard.png` | Dental Dashboard home: one quiet list (DESIGN §5 Home) with the side rail and slim header, 1400px (2026-12-19) |
| `8-desktop-daysheet.png` | Daysheet Day at 1400px (2026-12-19): three page buttons, **compact status tiles in the search row**, Group by, legend, groups with rows |

The pictures use sample numbers and made-up names. The editable originals are on Ryan's design canvas ("TDC apps – design options").

## Partners

`partners/flex-mark.png`: Flex Dental Solutions' small mark (from flex.dental), 96×96 with a clear background. It belongs to Flex and is used only for the **Open in Flex** button (DESIGN §5, Ryan 2026-12-15). The Dashboard serves it as `/shared/flex-mark.png`.
