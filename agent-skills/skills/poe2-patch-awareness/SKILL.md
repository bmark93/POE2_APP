---
name: poe2-patch-awareness
description: Establishes the data stamp for a Path of Exile 2 session - index freshness, current league, latest patch notes, and known data staleness. Use at the START of every PoE2 session and before any build, price, or "what is the current meta/league mechanic" answer. Also use when the user mentions a new patch, league, hotfix, nerf or buff, or when the answer could be outdated.
---

# PoE2 Patch Awareness

Wiki data lags patches. This skill makes staleness visible instead of silent.

## Session bootstrap (run in order)

1. `poe2_rag_status`
   - Record: total documents/chunks, counts per `doc_type`, sync state, last error, DB size.
   - If `phase` is idle and you suspect staleness, ONLY call with `trigger_incremental_sync=true` if `last_incremental_sync` is > 24h old or a new patch dropped (prevent `poe2wiki.net` 429 throttling).
2. **Current league**
   - `GET https://poe.ninja/poe2/api/economy/leagues` -> first entry is the current temporary challenge league. Record `id` and `name`. (Use web_fetch or curl; do not hardcode league names.)
3. **Latest patch notes**
   - Web search for the latest official Path of Exile 2 patch notes / league launch notes. Prefer pathofexile.com and pathofexile2.com. Record: version, date, URL.
   - Skim for: skill/gem changes, passive/ascendancy changes, itemisation changes, Spirit/defence rule changes, new league mechanics.
4. **League mechanics**
   - Identify new/changed league mechanics and any build-relevant rewards. Look them up with `poe2-query-discipline`; if the wiki lacks them, say so and use patch notes only.
5. **Write the stamp**

```
DATA STAMP
Patch: <version> (<date>, <source URL>)
League: <id>
MCP: <docs> docs / <chunks> chunks, sync <state>, checked <date/time>
Known staleness: <list or none>
```

## Staleness heuristics

- MCP counts did not change after a patch that added content -> likely stale.
- A gem/passive named in patch notes is missing from MCP -> stale or renamed.
- Page text contradicts patch notes -> trust patch notes, flag it.
- League id changed since last stamp -> prices and meta from before are invalid.

## Rules

- Every build/price answer repeats the stamp (short form).
- When the patch is newer than the index, say it in the first lines of the answer.
- Hotfix/balance news after the stamp can invalidate builds: tell the user to re-run the stamp on patch day.
- Do not claim "current meta" without dated sources (see `poe2-meta-research`).
