# PoE2 Build Agent - package

Knowledge-and-process layer for an agent that has the **Poe2 MCP** (poe2wiki + Cargo RAG) and builds Path of Exile 2 characters.

```
poe2-build-agent/
├── AGENT.md                      master prompt: rules, source map, pipeline, output contract
├── skills/
│   ├── poe2-patch-awareness/     session bootstrap + data stamp
│   ├── poe2-query-discipline/    how to query the MCP correctly
│   ├── poe2-mechanics-verifier/  formulas, scaling, interactions
│   ├── poe2-meta-research/       what is strong now (dated sources)
│   ├── poe2-build-generator/     build workflow + template + validation checklist
│   ├── poe2-pricing-budget/      poe.ninja economy API, trade spot checks, budget tiers
│   ├── poe2-pob-calc/            headless Path of Building 2 for real numbers
│   └── poe2-self-critic/         claim ledger, red team, confidence
└── evals/                        regression prompts + golden builds
```

## Install

- **AGENT.md** -> the agent's system prompt (or `CLAUDE.md` in the project root for Claude Code).
- **Antigravity Install** -> global skills path (`~/.gemini/config/skills/`) and workspace path (`.agents/skills/`).
- **skills/** -> `.claude/skills/` (Claude Code / Agent SDK) or upload each folder as a skill where your platform manages skills. Each folder is self-contained (`SKILL.md` + optional `references/`).
- Make sure the Poe2 MCP is configured and the agent has web fetch/search (for patch notes, poe.ninja, guides). Note the `:8088` Build Planner UI integration (`save_poe2_build`).

## What is still on you (honest gaps)

1. **Headless PoB2** (the single biggest accuracy gain). Run it in a container: LuaJIT + official PoB-PoE2 checkout pinned to the patch + a bridge MCP. Review third-party bridge code before running it. No look-alike forks.
2. **Meta data:** poe.ninja's builds/profiles API is closed to third parties. The agent reads public pages and guides, or you give it PoB codes/profile links.
3. **Trade API:** keep it to spot checks; strict rate limits.
4. **MCP freshness:** the index is a wiki snapshot. On patch day: sync (`poe2_rag_status` with `trigger_incremental_sync`), bump the PoB tag, re-run `evals/`.

## Maintenance cadence

- Patch day: sync index, update PoB pin, re-run evals, review patch notes against skills (rule changes may invalidate checklist items).
- Monthly: review source list in `AGENT.md` (URLs, API docs).
- Every time the agent is wrong: add a test to `evals/` and a rule to the relevant skill.

All files are UTF-8.
