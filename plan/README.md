<p><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/MULLET156/TDC-Office-Plan/main/brand/suite/logo-horizontal-dark.svg"><img src="https://raw.githubusercontent.com/MULLET156/TDC-Office-Plan/main/brand/suite/logo-horizontal.svg" alt="Dental Office Suite" height="56"></picture></p>

# TDC Office — shared plan

This repo is the **big plan** for Toledo Dental Care's office web apps. Every agent working on any TDC Office module reads it first.

| File | What's in it |
|---|---|
| [PLAN.md](PLAN.md) | The goal, the modules, who owns what, the rules, build order |
| [CONTRACT.md](CONTRACT.md) | The technical contract every module must follow (ports, login, manifest, tiles, shared look) |
| [DESIGN.md](DESIGN.md) | The shared look: colours, fonts, logo, header, tiles, rows, phone layout. Pictures in [brand/reference/](brand/reference/) |
| [SITE-OUTLINE.md](SITE-OUTLINE.md) | Every page of the site and what's on it |
| [STATUS.md](STATUS.md) | Where each module stands. Each agent updates only its own row |
| [CLAUDE.md](CLAUDE.md) | Short instructions that load automatically for agents |
| [TDC-CHECKLIST.md](TDC-CHECKLIST.md) | Ryan's checklist: repos to create, agents to start, in what order |
| [prompts/](prompts/) | The kickoff message to paste into each agent, plus `0-sync.md`: the catch-up message for any agent |

Agents change this repo by pull request and merge it themselves (their own STATUS row, or what Ryan asked for). **Contract and design changes** need Ryan's OK first: open an issue titled `Contract change: ...`.

## License

Copyright © 2026 Ryan A. Millet. **All rights reserved.** The code is public so it can be read, but it may not be copied, changed, sold or used without written permission. See [LICENSE](LICENSE).
