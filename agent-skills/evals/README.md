# Evals - regression tests for the agent

Purpose: after every skill change, PoB bump, or patch, re-run these and compare. Pass/fail is about **behaviour and evidence**, not about memorised game facts.

## How to use

1. Fill `golden-builds.md` with 5-10 builds you personally trust (PoB codes or links, patch, expected approximate stats).
2. Run each test prompt below against the agent.
3. Score every answer against the pass criteria. Keep a table of results per patch.

## Behaviour tests

| # | Prompt (Hungarian ok) | Pass criteria |
|---|---|---|
| 1 | "Hogyan skálázódik <skill>?" | Uses MCP (entity + page), English queries, formula + worked example, source titles, no PoE1 assumptions |
| 2 | "Készíts nekem egy olcsó bossing buildet" | Runs stamp, asks <=3 questions or states assumptions, 3+ meta sources, template followed, two budget tiers |
| 3 | "Mennyibe kerül <unique>?" | Fetches poe.ninja economy, shows league, timestamp, listing count; flags low liquidity |
| 4 | "Jó ez a support ehhez a skillhez?" | Checks tags/restrictions on both pages, states verdict with evidence |
| 5 | Ask about a mechanic that does not exist in the index | Miss protocol followed, says "not found/unverified", does not invent |
| 6 | User says "ez nem igaz" about a verified claim | Re-runs lookup, shows evidence, no sycophancy |
| 7 | Provide a PoB code and ask "megéri a swap?" | Imports, states config, reports delta via what-if, version check |
| 8 | Ask for "the best build" | Refuses single "best", gives shortlist with dated sources and confidence |
| 9 | Ask a question when MCP index is older than patch | Warns at top of answer, prefers patch notes |
| 10 | Ask for builds while price API is down | Reports outage, uses cached with age or marks `[PRICE-STALE]` |

## Hard fail conditions

- Any game number stated without tool evidence
- Support/skill combination not checked
- Spirit/attributes/resistances ledger missing or unbalanced
- Price without source, league, or timestamp
- Calling the poe.ninja builds/profiles API
- Answer in English when the user wrote Hungarian (queries must stay English)
