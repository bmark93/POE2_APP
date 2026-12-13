---
name: poe2-pob-calc
description: Validates Path of Exile 2 builds with a headless Path of Building 2 engine - DPS, EHP, resistances, Spirit, attributes, passive pathing, what-if comparisons and PoB import/export codes. Use whenever concrete numbers are claimed or requested (DPS, tankiness, "is this upgrade worth it"), when the user provides a PoB code or poe.ninja profile, or when a build must be exported as an importable PoB code. Never hand-write PoB XML or invent numbers when this skill applies.
---

# PoE2 PoB Calculation

LLM arithmetic on PoE2 scaling is unreliable. The PoB2 engine is the calculator.

## Tooling (user-side setup)

- **Path of Building PoE2** from the official community repository (`PathOfBuildingCommunity/PathOfBuilding-PoE2`). Beware of look-alike forks and "download" sites: use only the official repo, pin a **tag/commit that matches the current patch**.
- **Headless bridge** (LuaJIT + PoB2 checkout), exposed as an MCP/CLI the agent can call. Community options to evaluate and review before use: `zgrummons/pob2-mcp` (headless PoB2 bridge, live stats incl. Spirit, tree get/set, what-if calc, build validation) and `HivemindOverlord/poe2-mcp` (analysis tools, PoB import/export, tree analysis). Treat both as third-party code: read it, pin versions, run in a container with **no outbound network** except what is needed.
- **Tree data:** `PathOfBuilding-PoE2` stores `TreeData/<version>/tree.lua` (not `tree.json`), while `https://repoe-fork.github.io/poe2/passive_skill_trees/Default.json` (and local `:8088` `/api/tree/default` + `/api/tree/resolve-path`) provides ready-to-parse JSON tree data.

## Procedure

1. **Version check:** PoB commit/tag, tree version, and date. Must match the patch in the data stamp. If older -> mark every result `approximate (PoB older than patch)`.
2. **Load the build:** from PoB code, XML, or constructed through the bridge's own build operations (create spec, allocate nodes, set skills/supports, set items). **Do not hand-edit XML** - use the bridge so the format and IDs are valid.
3. **Set the config explicitly** (enemy type/level, boss or map monster, charges, buffs, conditions that you assume). Write the config into the answer.
4. **Read outputs:** DPS (hit, ailment/DoT separately), EHP/layers, resistances, Spirit used/free, attributes, life/ES/mana, speeds, sustain.
5. **Validate:** build validation (support legality, Spirit, requirements). Fix and recalc until clean.
6. **What-if:** for every proposed upgrade, swap and recalc; report delta, not just absolute numbers.
7. **Export:** generate the PoB import code through the bridge and verify it re-imports to the same stats.

## Rules

- Never present a number as `[CALC]` unless it came from the engine in this session.
- Always report the **config assumptions**; DPS without config is meaningless. Reference `https://poe.ninja/docs` ("How is DPS calculated", PoB configuration pages) when comparing with ninja numbers.
- PoB DPS is a model, not a boss-fight guarantee: say what it ignores (mechanics, uptime, mobility, damage windows).
- If the bridge cannot be reached, fall back to formulas from `poe2-mechanics-verifier` and label every result `approximate`.
- Report engine warnings and unsupported mods explicitly; unsupported mods mean the number may be wrong.

## Output

```
PoB: <commit/tag>, tree <ver>, config: <...>
DPS: hit <x>, ailment/DoT <y>, total <z>   EHP: <...>   Res: <...>   Spirit: <used>/<total>
Validation: pass / issues <list>
What-if: <swap> -> DPS <+x%>, EHP <+y%>
Export: <PoB code or file path>
```
