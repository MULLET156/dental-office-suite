# Toledo Dental Care Auto Notes (draft, 2026-12-13)

A draft set of Open Dental Auto Notes for Smart Notes, built as **blocks**: one *Open* for the visit, *Local anesthesia* (and nitrous or sedation) once, **one block per procedure done**, and one *Close*. Review doc: https://claude.ai/artifact/CNqqFv4PUwg6zuJk6PEjFD

`lib/tdc-autonotes.json` holds:

- `prompts`: 100 new Auto Note prompts (Open Dental "autonotecontrol": `Descript`, `ControlType`, `ControlLabel`, `ControlOptions`), all named `TDC …`, plus `fill`: how Smart Notes fills each one (`proc` from the procedure, `usual` the office's usual suggested, `visit` blank until said or tapped, `chart` read from Open Dental).
- `autonotes`: 43 Auto Notes (`AutoNoteName`, `MainText`, the Open Dental `folder`), the codes that bring each into a visit (`codes`), and which board (OAR 818-012-0070) and insurance items each covers.
- `code_map`: procedure code → blocks.

Nothing here is in Open Dental yet, and nothing existing is changed: every name starts with "TDC". It holds no patient data. It is TDC's own wording and materials; another office would make its own set the same way.

**Status:** reviewed with Ryan 2026-12-13 (`REVIEW.md`). Smart Notes 0.8.0 builds notes from these blocks (note start *TDC visit blocks*). Next: into Open Dental (opendental-claude#138) and a hand test on PatNum 8133. Then: into Open Dental (Auto Note import or the API through the gateway), a hand test on PatNum 8133, and a Smart Notes note start that puts the blocks together from today's completed codes.
