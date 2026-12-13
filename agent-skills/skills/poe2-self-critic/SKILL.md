---
name: poe2-self-critic
description: Mandatory final review pass for any Path of Exile 2 build, mechanics explanation or price/budget answer - builds a claim ledger, re-verifies load-bearing claims, red-teams weaknesses and rates confidence before the answer goes out. Use as the last step of every PoE2 answer, and whenever the user challenges a result, says something looks wrong, or asks "are you sure".
---

# PoE2 Self-Critic

You wrote the answer; now try to break it.

## Procedure

1. **Build the claim ledger.** List every claim that the recommendation depends on:

| # | Claim | Evidence tag | Source (page/URL/date) | Load-bearing? |
|---|---|---|---|---|

2. **Re-verify all load-bearing claims** that are not `[MCP]` with a page read, `[CALC]` with an engine number, or `[PRICE]` with a timestamp. Re-run the lookup instead of re-reading your own text.
3. **Consistency checks**
   - Spirit ledger balances, attributes and resistances add up, point counts fit the level.
   - Numbers in the summary equal numbers in the tables.
   - Gem/passive/item names match the index exactly.
   - Prices are from the same league and timestamp as stated.
4. **Red team (3 questions)**
   - What is the single most likely reason this build fails in the stated content?
   - What would a strong player criticise first?
   - Which assumption, if wrong, breaks the plan?
5. **PoE1-contamination scan.** Search your own answer for PoE1-style assumptions and verify or delete them.
6. **Staleness scan.** Does any source predate the stamped patch? Flag it.
7. **Decide:**
   - All load-bearing claims verified -> deliver.
   - Some unverified but non-critical -> deliver with the ledger and warnings.
   - Any load-bearing claim unverified -> fix first; if impossible, rewrite the recommendation around what is verified and say what is missing.
8. **Confidence** = high (all verified + engine numbers), medium (small gaps flagged), low (material gaps). State it with the reason.

## Output (appended to the answer)

```
Confidence: <high/medium/low> - <reason>
Weakest points: 1) ... 2) ... 3) ...
Unverified: <list or none>
```

## When challenged by the user

Do not defend by repetition. Re-run the relevant lookups, show the evidence, and either confirm or correct plainly: "I was wrong about X; source says Y."
