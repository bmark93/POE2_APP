# UI Build Schema (`save_poe2_build`)

This document defines the exact JSON payload structure required by the `:8088` interactive Build Planner UI `save_poe2_build` tool.

## Payload Structure

```json
{
  "slug": "stormweaver-spark-coea-comet",
  "title": "Stormweaver — Spark & CoEA Comet",
  "character_class": "Sorceress",
  "ascendancy": "Stormweaver",
  "league": "Standard",
  "summary": "High-mobility lightning caster transitioning into Cast on Elemental Ailment Comet in endgame.",
  "ascendancy_order": ["Node1", "Node2", "Node3"],
  "acts": {
    "act_1": "Use Spark + Orb of Storms. Get 2 socket supports.",
    "act_2_3": "Upgrade to 3 support sockets (Lesser). Add Flame Wall.",
    "act_4": "Upgrade to 4 support sockets (Greater).",
    "endgame": "Transition to 5-link setup and CoEA Comet."
  },
  "variants": [
    {
      "name": "Endgame Mapping",
      "equipment": {
        "helmet": { "base": "Circlet", "mods": ["Life", "Resistances"] },
        "body_armour": { "base": "Silken Garb", "mods": ["Life", "ES", "Resistances"] },
        "gloves": { "base": "Silk Gloves", "mods": ["Cast Speed", "Life"] },
        "boots": { "base": "Silk Slippers", "mods": ["Movement Speed", "Life"] },
        "weapon_1": { "base": "Wand", "mods": ["Spell Damage", "Critical Strike Chance"] },
        "offhand_1": { "base": "Focus", "mods": ["Mana Regeneration", "Cast Speed"] },
        "ring_1": { "base": "Gold Ring", "mods": ["Resistances", "Life"] },
        "ring_2": { "base": "Ruby Ring", "mods": ["Resistances", "Life"] },
        "amulet": { "base": "Jade Amulet", "mods": ["Attributes", "Critical Strike Multiplier"] },
        "belt": { "base": "Cloth Belt", "mods": ["Life", "Flask Charges"] }
      },
      "skills": [
        {
          "group": 1,
          "gem_order": ["Spark", "Faster Projectiles Support", "Controlled Destruction Support", "Lightning Penetration Support", "Elemental Focus Support"]
        },
        {
          "group": 2,
          "gem_order": ["Cast on Elemental Ailment", "Comet", "Concentrated Effect Support", "Increased Critical Damage Support"]
        }
      ]
    }
  ],
  "passive_tree_plan": {
    "root_id": 1,
    "steps": [
      { "node_id": 105, "name": "Lightning Damage", "art": "Art/2DArt/SkillIcons/passives/lightningdamage.png" },
      { "node_id": 204, "name": "Spell Casting Speed", "art": "Art/2DArt/SkillIcons/passives/castspeed.png" }
    ]
  }
}
```
