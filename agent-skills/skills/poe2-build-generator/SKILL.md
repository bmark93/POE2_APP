---
name: poe2-build-generator
description: Generates complete, validated Path of Exile 2 builds - ascendancy, main skill and supports, passive tree plan, gear, charms, runes/soul cores, Spirit budget, defences, leveling phases and budget tiers. Use whenever the user asks for a build, a rebuild, a leveling guide, a gear plan, "what should I play", or an upgrade path. Use it even for partial requests (e.g. only supports or only passives) so the result is validated against the checklist.
---

# PoE2 Build Generator

> [!NOTE]
> **Mode Selector**:
> - **Quick Mode** (single support swap, 1 item or mechanics question): run `poe2-query-discipline` + `poe2-mechanics-verifier` + 3-line mini self-critic (no full 11-section template).
> - **Full Build Mode** (full build, leveling guide, rebuild): run all 10 phases + `validation-checklist.md` + publish to `:8088` UI via `save_poe2_build` (referencing `references/ui-build-schema.md` for interactive Paper-doll / Skills / Passive Tree UI publishing and RePoE + `/api/tree/resolve-path` for verified passive pathing).

Read `references/build-template.md` (output format), `references/validation-checklist.md` (hard gates), and `references/ui-build-schema.md` (UI publish schema) before producing a build.

## Workflow

1. **Stamp** - make sure `poe2-patch-awareness` has run. No stamp -> run it now.
2. **Intake (max 3 questions).** Needed: ascendancy/playstyle preference, content goal, mode (SC/HC/SSF), budget, current gear/level. If the user is vague, state assumptions explicitly and continue. If a tappable-choice tool exists, use it for the questions.
3. **Candidate generation.** Use `poe2-meta-research` to get 3-5 candidate (ascendancy, main skill) pairs that currently perform. Add 1 off-meta option only if the user asked for something unusual.
4. **Verify the core.** For the chosen main skill, ascendancy, and key passives use `poe2-query-discipline` and `poe2-mechanics-verifier`. Reject candidates whose core interaction cannot be verified.
5. **Supports.** For each candidate support: confirm compatibility with the skill (tags/restrictions), exact effect type, cost impact. Prefer fewer, verified supports over many guessed ones.
6. **Passives.** Define the path in phases (early / mid / end). Identify keystones, notables, ascendancy order. Use tree data from the PoB checkout when available for pathing and point counts; otherwise list notables by exact verified name and mark pathing approximate.
7. **Gear plan.** For each slot: base type, required implicit/mods (verified ranges), runes/soul cores/augments, alternatives by budget tier. Charms and utility skills included.
8. **Resource ledger.** Spirit sources vs costs, attribute totals vs requirements, resistance totals, mana/life sustain. Must balance.
9. **Defences.** Name 2-3 concrete threats for the content goal and how each is answered.
10. **Progression phases.** Campaign -> early maps -> mid -> endgame/pinnacle, with milestone gear and passive/gem swaps. Include respec-free path if possible.
11. **Pricing.** Run `poe2-pricing-budget` for every item beyond trivial.
12. **Calculation.** Run `poe2-pob-calc`; paste results into the sheet.
13. **Critique.** Run `poe2-self-critic`. Fix, then deliver.

## Rules

- Never fill a slot with a guessed unique or mod. If you cannot verify, leave it as a stat-priority line and mark it `[UNVERIFIED]`.
- Every build lists its **weaknesses** and **the content it should not attempt**.
- Provide **two budget tiers** minimum (starter, and a realistic upgrade) with upgrade order by value-per-cost.
- If the user's idea is weak, say so, explain with numbers, and offer a better variant.
- Keep the final answer scannable on a phone: short sections, tables only where they carry data.

## Output

Use `references/build-template.md` verbatim as the structure.
