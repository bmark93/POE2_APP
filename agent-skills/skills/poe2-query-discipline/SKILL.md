---
name: poe2-query-discipline
description: Disciplined way to query the Poe2 MCP (poe2wiki + Cargo RAG) for Path of Exile 2 data. Use whenever you need ANY PoE2 fact - skill gems, support gems, passives, ascendancies, items, runes/soul cores, liquid emotions, mechanics. Make sure to use this skill before answering any PoE2 game-data question, even if you think you already know the answer, and before building anything.
---

# PoE2 Query Discipline

The Poe2 MCP is hybrid RAG (vector + keyword + title) over the PoE2 wiki and Cargo records. It is only as good as your queries. Sloppy queries return plausible but wrong chunks.

## Tools

- `search_poe2_entities(name_query, category?, limit?)` - structured entities: items, skill gems, skills, passives, ascendancies, augments, liquid emotions. Best for **exact names and stats**.
- `get_poe2_page(title)` - full article + Cargo records for an **exact page title**. Falls back to live fetch from poe2wiki.net.
- `search_poe2_wiki(query, doc_type?, top_k?)` - semantic + keyword search. Best for **mechanics and concepts**. `doc_type` values seen in the index: `ascendancy`, `augment`, `item`, `liquid_emotion`, `passive_skill`, `skill`, `skill_gem`, `wiki_article`.
- `live_poe2_wiki_lookup(query)` - live fetch from poe2wiki.net, indexes on the fly. Use when the local index misses or looks stale.
- `poe2_rag_status(trigger_incremental_sync?)` - index size and sync state.
- `save_poe2_build(slug, title, character_class, ascendancy, league, summary, payload)` - publishes a validated build directly to the `:8088` interactive Build Planner UI.
- `list_poe2_builds()` - lists published builds in the `:8088` Build Planner UI.

## Rules

1. **Always English.** Translate Hungarian terms to the exact English game term before querying.
2. **Legacy / Test-Page Filter Rule:** If a Cargo record has `gem_tier == 0` (removed/legacy gems like `Cast on Freeze`, `Cast on Shock`, `Conductivity`) or `pagename` starting with `User:`, treat it as invalid/legacy and search for the current PoE 2 replacement (e.g. `Cast on Elemental Ailment`, `Elemental Weakness`).
3. **RePoE JSON Priority Rule:** For exact gem tiers, colors, support text, unique art paths, and passive tree node coordinates, cross-check `https://repoe-fork.github.io/poe2/` before calling `live_poe2_wiki_lookup` (avoids `poe2wiki.net` 429 rate limits).
2. **One concept per query.** "Spark Chaos Inoculation spirit" is three queries.
3. **Resolve the exact name first** with `search_poe2_entities`, then fetch it with `get_poe2_page`. Do not guess titles.
4. **Mechanics = `search_poe2_wiki` with `doc_type=wiki_article`, `top_k` 8-12**, then open the best 1-3 pages with `get_poe2_page`. Read the page, not just the snippet.
5. **Numbers need the page.** Gem level scaling, passive values, mod ranges and costs must come from the full page or Cargo record, not from a search snippet.
6. **Decisive facts need two looks.** If a build decision depends on a fact (a support interaction, a conversion rule, a Spirit cost), confirm it from a second record (e.g. the support gem page AND the skill gem page, or MCP AND PoB data).
7. **Miss protocol:** alternate spelling -> `search_poe2_wiki` without `doc_type` -> `live_poe2_wiki_lookup` -> `get_poe2_page` exact title -> report "not found". Never invent a stat.
8. **Stale protocol:** if page text contradicts patch notes or the data stamp is old, prefer patch notes and flag the conflict.
9. **Record sources** as you go: page title + URL pattern `https://www.poe2wiki.net/wiki/<Title_With_Underscores>`.
10. Do not paste long wiki text into answers. Paraphrase.

## Standard lookup recipes

- **Skill gem:** entity search -> page -> read: tags, base stats, level scaling, Spirit/mana cost, what it can be supported by, quality effect.
- **Support gem:** entity search -> page -> read: which skills/tags it supports, restrictions, the exact multiplier type (more / increased / added), cost.
- **Passive/keystone:** entity search (`passive_skill`) -> page -> read exact text and any hidden conditions.
- **Ascendancy:** entity search (`ascendancy`) -> page -> list every node with exact text. Check point count.
- **Item/unique:** entity search (`item`) -> page -> base type, implicit, mod ranges, requirements.
- **Rune / soul core / augment:** entity search (`augment`) -> page -> slot restrictions and values per item type.
- **Mechanic:** wiki search -> 2 articles -> note formula, caps, exceptions.

## Output of this skill

A short **source list** you can reuse in the claim ledger: `claim -> page title -> evidence level`.
