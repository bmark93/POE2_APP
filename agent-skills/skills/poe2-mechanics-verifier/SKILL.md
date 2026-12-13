---
name: poe2-mechanics-verifier
description: Verifies Path of Exile 2 mechanics, damage scaling, defences, Spirit, resistances and support/skill interactions with sources and explicit formulas. Use for any "how does X work", "does X scale Y", "is X + Y compatible", conversion, scaling, or damage-calculation question, and during build design. Use this even when the question looks simple - PoE1 assumptions are the main source of errors.
---

# PoE2 Mechanics Verifier

Goal: every mechanics statement has a formula or rule, a source, and a worked number. No "I think it works like this".

## Procedure

1. **State the question as a testable claim.** ("Support S applies a more multiplier to skill K's hit damage.")
2. **Collect rules** via `poe2-query-discipline` (skill page, support page, mechanic article, relevant passive/item text).
3. **Write the rule in your own words with the exact numbers** and the source title.
4. **Work an example** with real values from the pages (level of the gem, passive values, item mods).
5. **Check edge cases** from the list below.
6. **Verdict:** `Confirmed [MCP]`, `Confirmed [CALC]`, `Contradicted`, or `Cannot verify` (+ what would settle it).

## Always check these for any damage plan

- Is each bonus **increased**, **more**, **added**, **gained as extra**, or **converted**? Which bucket does it land in? Do not merge buckets.
- Does the bonus apply to this **skill type / tag / damage type / hit vs ailment/DoT / projectile vs area / attack vs spell**? Check the tags on the gem and the wording on the source.
- **Conversion order** and what gets converted; whether extra-as damage is affected by increases of the new type.
- Whether the effect is **conditional** (on hit, recently, per charge, while X, vs enemy state) and how often the condition is realistically true.
- **Added damage** scaling (spell vs attack, weapon dependency).
- Skill **speed vs cooldown vs charges** and how they interact.
- Whether a **support's restrictions** exclude the chosen skill; whether two supports are mutually exclusive or share a slot cost.

## Always check these for any defence plan

- Layers and how they interact: life, energy shield, evasion/deflect, armour, block, resistances, damage reduction, recovery. Verify each layer's exact PoE2 rule - do not reuse PoE1 intuition.
- **Resistance caps and penalties** by content tier, and how to reach them.
- Stun, freeze, ailment **threshold** rules and what raises them.
- Recovery sources: leech, regen, recoup-style effects - verify names and numbers.
- One-shot protection for the content target (map mods, boss mechanics): name the specific threats and how the build answers them.

## Always check these for resources

- **Spirit** budget: total sources vs costs of every permanent skill/aura/minion; keep a running ledger (see build template).
- Mana/Life/ES costs and sustain for the main skill at the intended speed.
- Attribute requirements of gems, items, passives (sum them).
- Level requirements of gems/items vs the progression phase.
- Skill slot limits, gem socket rules, weapon-set rules and charm slots - verify limits from sources, do not assume.

## Red flags that force a re-check

- You are citing a number you did not read on a page this session.
- The same effect is claimed from two sources with different numbers.
- A synergy "sounds right" but no page states it.
- A guide's claim contradicts the gem/passive text.

## Output format

```
Claim: ...
Rule (source): ...
Worked example: ...
Edge cases checked: ...
Verdict: Confirmed [MCP]/[CALC] | Contradicted | Cannot verify
```
