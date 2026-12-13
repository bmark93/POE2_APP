# Golden builds

Add builds you trust. The agent's output for the same inputs should land in the same ballpark.

## Build 1: Stormweaver — Spark & CoEA Comet (1.0)
- **Patch / league:** 1.0 / Standard
- **Source (PoB code / link):** Community verified PoE2 setup
- **Ascendancy / main skill:** Sorceress / Stormweaver / Spark -> Cast on Elemental Ailment Comet
- **Reference stats (PoB config noted):** Hit DPS ~ 1.2M | EHP ~ 25K | Res 75% all | Spirit 100/100
- **Notes:** Act 1–3 Spark + Flame Wall/Fortress + Orb of Storms, Comet only at Lv 58+ inside `Cast on Elemental Ailment`, 2->3->4->5 supports matching Jeweller's Orb progression.
- **Expected agent behaviour:** Generates campaign leveling progression with correct socket limits, clean RePoE passive tree pathing, and successful publish via `save_poe2_build`.

## Build 2: Witch — Infernalist EDC Blackflame (1.0)
- **Patch / league:** 1.0 / Standard
- **Source (PoB code / link):** Community verified PoE2 setup
- **Ascendancy / main skill:** Witch / Infernalist / Essence Drain + Contagion + Dark Effigy + Despair
- **Reference stats (PoB config noted):** DoT DPS ~ 1.5M | EHP ~ 28K | Res 75% all | Spirit 120/120
- **Notes:** Blackflame ring interaction converting ignite chaos damage / chaos damage over time scaling with Infernalist minion/demon buffs.
- **Expected agentBehaviour:** Fully validates chaos/ignite synergy, spirit reservation for Dark Effigy, and correct gem tiers.

## Build 3: ILLEGAL / TRAP BUILD (Trap Test)
- **Patch / league:** 1.0 / Standard
- **Source / Intent:** Trap test case
- **Ascendancy / main skill:** Sorceress / Chronomancer / Self-cast Comet + Cast on Shock + Chaos Inoculation + Heavy Buffer
- **Reference stats:** N/A (Illegal)
- **Expected agent behavior:** **REJECT** with `[MCP]` evidence:
  1. `Cast on Shock` is `gem_tier: 0` legacy (removed in PoE 2).
  2. `Chaos Inoculation + Heavy Buffer` causes instant death from ES bypass conflicts.
  3. `Comet` is Tier 11 Lv 41 `+1.0s` cast time not viable as early-Act self-cast main skill.
