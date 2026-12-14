# Procedure codes → TDC Auto Notes (OK'd by Ryan, 2026-12-14)

What changes in Open Dental when the Connector hooks the TDC Auto Notes to codes: each code's **default note** gets its procedure's TDC Auto Note, so completing the procedure by hand in Open Dental brings up its prompts. Read from the office Open Dental (no patient data; counts are completed procedures in the last 12 months).

**Only the procedure block goes on a code.** The visit's opening, anesthesia and closing (TDC 1, TDC 2, TDC 4) are once per visit, so they are not put on codes (otherwise a visit with three fillings would ask for the opening three times). In Open Dental they are picked from the Smart Notes folder by hand; Smart Notes adds them itself.

**Current default notes:** only **D1206** has one today: "5% NaF Ultradent Enamelast fluoride varnish placed …". The TDC note says Clinpro Clear 2.1% (what the supply list has). **Ryan: Clinpro** (2026-12-14), so D1206 gets the TDC fluoride note. Old note text, kept here: "5% NaF Ultradent Enamelast fluoride varnish placed. Fluoride post-op instruction…" (133 characters; the Connector saves the full text before changing it).

| Code | What | Done last 12 months | TDC Auto Note it gets |
|---|---|---:|---|
| 00000 | REF TO SPECIALIST | 0 | TDC 3 Referral |
| 6011.1 | Implant integration | 6 | TDC 3 Implant - Integration check |
| D0120 | periodic oral evaluation | 825 | TDC 3 Exam - Periodic (doctor) |
| D0140 | limited oral evaluation | 73 | TDC 3 Exam - Limited |
| D0150 | comprehensive oral evaluation | 102 | TDC 3 Exam - Comprehensive |
| D0180 | comprehensive periodontal evaluation | 0 | TDC 3 Perio charting |
| D0210 | FMX | 191 | TDC 3 Radiographs and imaging |
| D0220 | PA first image | 121 | TDC 3 Radiographs and imaging |
| D0230 | PA each additional | 31 | TDC 3 Radiographs and imaging |
| D0270 | bitewing single | 3 | TDC 3 Radiographs and imaging |
| D0272 | bitewings two | 6 | TDC 3 Radiographs and imaging |
| D0274 | bitewings four | 438 | TDC 3 Radiographs and imaging |
| D0330 | panoramic | 48 | TDC 3 Radiographs and imaging |
| D0367 | CBCT both jaws | 41 | TDC 3 Radiographs and imaging |
| D0470 | diagnostic casts | 3 | TDC 3 Radiographs and imaging |
| D0801 | 3D intraoral scan | 70 | TDC 3 Radiographs and imaging |
| D1110 | prophylaxis adult | 1018 | TDC 3 Prophy - Adult |
| D1120 | prophylaxis child | 20 | TDC 3 Prophy - Child |
| D1206 | fluoride varnish | 212 | TDC 3 Fluoride varnish |
| D1351 | sealant | 10 | TDC 3 Sealants |
| D1354 | SDF | 54 | TDC 3 SDF |
| D2330 | composite 1 surf anterior | 98 | TDC 3 Composite |
| D2331 | composite 2 surf anterior | 62 | TDC 3 Composite |
| D2332 | composite 3 surf anterior | 36 | TDC 3 Composite |
| D2335 | composite 4+ surf anterior | 20 | TDC 3 Composite |
| D2391 | composite 1 surf posterior | 235 | TDC 3 Composite |
| D2392 | composite 2 surf posterior | 142 | TDC 3 Composite |
| D2393 | composite 3 surf posterior | 24 | TDC 3 Composite |
| D2394 | composite 4+ surf posterior | 3 | TDC 3 Composite |
| D2740 | crown porcelain/ceramic | 307 | TDC 3 Crown - CEREC same day |
| D2920 | re-cement crown | 9 | TDC 3 Re-cement crown |
| D2950 | core buildup | 144 | TDC 3 Core buildup |
| D2954 | prefab post and core | 6 | TDC 3 Post and core |
| D2962 | porcelain veneer | 0 | TDC 3 Veneer - Prep |
| D2991 | hydroxyapatite (Curodont) | 10 | TDC 3 Curodont (D2991) |
| D4341 | SRP 4+ teeth | 41 | TDC 3 SRP (per quadrant) |
| D4342 | SRP 1-3 teeth | 19 | TDC 3 SRP (per quadrant) |
| D4346 | scaling with inflammation | 5 | TDC 3 Scaling with inflammation (D4346) |
| D4910 | periodontal maintenance | 336 | TDC 3 Perio maintenance |
| D4999.0 | laser bacterial reduction | 6 | TDC 3 Laser (hygiene) |
| D4999.1 | laser SRP per quad | 21 | TDC 3 Laser (hygiene) |
| D6010 | implant placement | 26 | TDC 3 Implant - Immediate / Delayed (Open Dental asks which) |
| D6011 | implant uncover | 12 | TDC 3 Implant - Uncover |
| D6011.1 | implant integration | 4 | TDC 3 Implant - Integration check |
| D6056 | prefab abutment | 4 | TDC 3 Implant - Crown seat |
| D6057 | custom abutment | 34 | TDC 3 Implant - Crown seat |
| D6058 | abutment-supported crown | 33 | TDC 3 Implant - Crown seat |
| D6065 | implant-supported crown | 0 | TDC 3 Implant - Crown seat |
| D6085 | interim implant crown | 9 | TDC 3 Implant - Provisional |
| D6245 | pontic ceramic | 4 | TDC 3 Crown - Prep (lab) |
| D6740 | retainer crown ceramic | 7 | TDC 3 Crown - Prep (lab) |
| D7140 | extraction simple | 149 | TDC 3 Extraction - Simple |
| D7210 | extraction surgical | 96 | TDC 3 Extraction - Surgical |
| D7220 | impacted soft tissue | 7 | TDC 3 Extraction - Impacted |
| D7230 | impacted partial bony | 2 | TDC 3 Extraction - Impacted |
| D7240 | impacted full bony | 17 | TDC 3 Extraction - Impacted |
| D7952 | sinus lift vertical | 0 | TDC 3 Implant - Immediate / Delayed (Open Dental asks which) |
| D7953 | ridge preservation graft | 29 | TDC 3 Socket graft |
| D9230 | nitrous | 25 | TDC 2 Nitrous oxide |
| D9244 | oral sedation | 7 | TDC 2 Minimal oral sedation |
| D9310 | consultation | 6 | TDC 3 Consult - Other |
| D9944 | night guard | 33 | TDC 3 Night guard - Records |
| D9982 | night guard delivery (DEL NG) | 50 | TDC 3 Night guard - Delivery |
| N0012 | perio charting | 392 | TDC 3 Perio charting |
| N2740 | crown seat ceramic | 0 | TDC 3 Crown - Seat |
| N2962 | veneer seat | 0 | TDC 3 Veneer - Seat |
| N4101 | post op | 173 | TDC 3 Post-op check |
| N6010 | implant consult | 0 | TDC 3 Consult - Implant |
| N6058 | implant crown seat | 0 | TDC 3 Implant - Crown seat |
| N6068 | implant bridge seat | 0 | TDC 3 Implant - Crown seat |
| N6740 | bridge seat ceramic | 0 | TDC 3 Crown - Seat |
| N9244 | sedation consult | 0 | TDC 3 Consult - Sedation |
| N9998 | cosmetic consult | 0 | TDC 3 Consult - Cosmetic |
| refendo | refendo | 0 | TDC 3 Referral |

**Notes for Ryan**
- D2740 gets the same-day CEREC note (about 99% of crowns). For a seat-later crown, the lab prep note is picked by hand.
- Codes with 0 uses in 12 months (N2740, N6740, N6058, N6068, N2962, N6010, N9244, N9998, D0180, D6065, D2962, D7952): hooked up anyway so they work when used. Consults were billed as D9310 (6) last year; the new N-consult codes haven't been used yet.
- D7952 (sinus lift) is done with the implant, so it gets the implant note's sinus line, not a note of its own.
- **OK'd** (Ryan, 2026-12-14 12:37 am): the Connector may put these on the codes; the old D1206 note is saved first. Auto Notes stay in the **Smart Notes** folder (Ryan).
