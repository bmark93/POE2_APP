---
name: poe2-meta-research
description: Researches what is currently strong, popular and viable in Path of Exile 2 using dated, independent sources (poe.ninja public builds page, Maxroll, Mobalytics, poe2db, user-supplied PoB codes), and separates data from opinion. Use whenever choosing what to build, answering "what is the best/strongest/most popular build/ascendancy/skill", comparing archetypes, or checking whether a build idea is still viable after a patch.
---

# PoE2 Meta Research

The Poe2 MCP knows rules, not popularity or performance. This skill supplies the "what actually works right now" layer.

## Sources and trust

| Source | Use for | Trust | Notes |
|---|---|---|---|
| poe.ninja public builds page (`https://poe.ninja/poe2/builds`) | Ascendancy/skill popularity, typical gear and passives | High for popularity, medium for strength | **Read only the public page.** The builds/profiles API is internal and closed to third parties: do not call it programmatically. |
| poe.ninja docs (`https://poe.ninja/docs`) | How DPS/PoB are computed for listed characters | High | Read "How is DPS calculated" before quoting ninja DPS. |
| Maxroll PoE2 (`maxroll.gg/poe2`) | Curated build guides, leveling | Medium-high | Guide = opinion + date. |
| Mobalytics PoE2 | Guides, tier lists | Medium | Check date. |
| poe2db.tw | Data cross-check, gem/passive lists | Medium-high | Not meta. |
| User-supplied PoB codes, pastebin, profile links | Exact build to analyse | High (as input) | Import via `poe2-pob-calc`. |
| Reddit / forums / streams | Early signals, bugs, tech | Low | Never the only source. |

## Procedure

1. Get the data stamp (`poe2-patch-awareness`). Meta is only meaningful for the current patch/league.
2. Collect **at least 3 independent data points**: e.g. ninja popularity, one curated guide, one more guide or user PoB.
3. For each candidate record: ascendancy, main skill, claimed strengths, claimed weaknesses, content tier it clears, budget, **source + date**.
4. **Separate** (a) measured/popularity data, (b) guide opinion, (c) your inference. Label each.
5. Cross-check core claims of each candidate with `poe2-mechanics-verifier` (a guide can be wrong or outdated).
6. Detect **survivorship bias**: popular != strong; high-level ladder != budget-friendly; early-league != late-league.
7. Produce a **shortlist of 3-5** with trade-offs, not a single "best".

## Rules

- Never call something "best" or "top tier" without dated sources. Say "popular (n=...)" or "recommended by X on <date>".
- Note when the source predates the current patch; discount it.
- Paraphrase; do not reproduce guides. Attribute by site name and date.
- If the web is unavailable, say so and ask for PoB codes/links instead of guessing the meta.
- Check for **nerf/buff news** since the source date (patch notes).

## Output

```
Candidates (patch <x>, league <id>)
1. <Asc> / <Skill> - evidence: [ninja: share ~x%, date] [Maxroll: rating, date] - strengths / weaknesses / budget
2. ...
Confidence: high/med/low - why
Gaps: what could not be checked
```
