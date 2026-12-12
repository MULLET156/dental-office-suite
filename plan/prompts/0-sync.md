# Sync: catch up on the plan and the other agents

Paste everything below the line into **any** agent's session, whenever the plan has changed or you want the agents to line up. It works for every agent: it figures out which one it is from its folder (or its repo, for the agents outside dental-office-suite).

---

**Sync check.** Please catch up with the plan and the other agents, then tell me where you stand.

1. **Get up to date.**
   - Pull the latest `main` of MULLET156/dental-office-suite (it holds `plan/` and every suite part; read its top-level CLAUDE.md). Agents outside it also pull their own repo.
   - If dental-office-suite isn't attached to this session, add it. **If your session still has an old TDC-… repo attached, that repo is archived: switch to your folder in dental-office-suite.**
2. **Read what changed since your last session:**
   - in `plan/`: the **Changes** list at the end of CONTRACT.md, and `git log` for PLAN.md, DESIGN.md, SITE-OUTLINE.md, STATUS.md and `prompts/`;
   - your own kickoff in `prompts/`, which may have been updated.
3. **Check what other agents and Ryan said:**
   - open issues in `plan/`, especially `Contract change:` and `Design:` ones, and any comment saying "Approved by Ryan";
   - open issues and recent comments for your folder (titles start with your folder name);
   - issues in other repos that mention your module or ask you something.
   - Reply in the issue wherever you're asked for an opinion or a part. If a proposal would break something in your module, say so there, briefly, with the reason.
4. **Compare your repo with the plan.** List every place where your code, compose file, docs or CLAUDE.md no longer matches PLAN.md, CONTRACT.md or DESIGN.md: folder names, mounts, settings, roles, the look, the install. Fix them: short branch, PR, merge when green, as usual.
5. **Bring your docs up to date** (Ryan, 2026-12-03). Read your README, CLAUDE.md and any `docs/` as if new, and fix whatever no longer matches the running code or the plan:
   - version, ports, folders, settings and where keys come from (Dashboard → Settings, `module.env`);
   - what the module does today, in plain language, with Windows-first "How to test" and TrueNAS install/update steps;
   - remove retired things (`TDC_STAGE`, Hostinger previews, "8133 only" where Ryan has widened writes, old folder names);
   - the suite logo and License section stay.
   Keep CLAUDE.md short; it's instructions, not history. Same PR rules as any change.
6. **Tidy your row in STATUS.md:**
   - remove "waiting on Ryan" items that are already decided;
   - say what you're waiting on from other agents, with issue links.
7. **Report to me in plain language:**
   - what changed that affects you;
   - what you fixed;
   - what you're doing next;
   - **decisions only I can make**: one line each, with your recommendation;
   - anything you're blocked on from another agent.

Don't start large new work in this pass, beyond fixing mismatches and answering issues. If something needs a decision, ask; don't guess.
