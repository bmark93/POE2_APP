# PoE 2 Build Planner UI v2 — Exact Module & Asset Specification (`UI_V2_SPEC.md`)

All 5 workers MUST strictly follow these exact paths, schemas, and JS interfaces.

## 1. Backend Assets & Passive Tree Service (`app/assets_service.py` + `app/main.py` — Worker 1)

### `app/assets_service.py`:
- Constants:
  - `REPOE_BASE_URL = "https://repoe-fork.github.io/poe2"`
  - `DEFAULT_TREE_URL = "https://repoe-fork.github.io/poe2/passive_skill_trees/Default.json"`
- Class `PoE2AssetsService(data_dir: Path)`:
  - `art_cache_dir = data_dir / "art_cache"`
  - `tree_cache_file = data_dir / "tree_cache" / "default_tree_compact.json"`
  - `async def get_art_bytes(self, rel_path: str) -> tuple[bytes, str]`:
    - Strictly validates `rel_path`: must start with `"Art/"`, end with `".png"` or `".webp"`, contain ONLY `[A-Za-z0-9_./'-]` and NEVER contain `".."` or leading `"/"` (prevent path traversal!).
    - Checks disk cache `art_cache_dir / rel_path`; if missing, downloads from `f"{REPOE_BASE_URL}/{urllib.parse.quote(rel_path, safe='/')}"` with `httpx.AsyncClient(timeout=20.0, follow_redirects=True)`, saves to disk atomically, and returns `(bytes, "image/png" or "image/webp")`.
    - Raises `FileNotFoundError` on 404.
  - `async def get_compact_tree(self) -> dict[str, Any]`:
    - Returns cached compact tree JSON (loaded from memory or `tree_cache_file`; if missing, downloads `Default.json` once, computes exact `(x, y)` coordinates for every node in `groups`, and writes compact JSON to disk!).
    - Exact coordinate formula for RePoE `Default.json`:
      - `orbit_radii = raw["orbit_radii"]`
      - `skills_per_orbit = raw["skills_per_orbit"]`
      - For each `g` in `raw["groups"]`:
        - `gx, gy = float(g["x"]), float(g["y"])`
        - For each `gp` in `g.get("passives", [])`:
          - `nid = int(gp["hash"])`
          - `r_idx = int(gp.get("radius", 0))`
          - `pos = int(gp.get("position_clockwise", 0))`
          - `radius = orbit_radii[r_idx] if r_idx < len(orbit_radii) else 0`
          - `count = skills_per_orbit[r_idx] if r_idx < len(skills_per_orbit) else 1`
          - `angle = (2.0 * math.pi * pos) / max(1, count)`
          - `x = round(gx + radius * math.sin(angle), 1)`
          - `y = round(gy - radius * math.cos(angle), 1)`
          - Merge metadata from `raw["passives"].get(str(nid), {})`:
            - `name`, `is_notable`, `is_keystone`, `is_ascendancy = bool(meta.get("is_ascendancy_starting_node") or "Ascendancy" in str(meta.get("id", "")) or "Stormweaver" in str(meta.get("icon", "")))`
            - `icon = str(meta.get("icon") or "").replace(".dds", ".png")`
            - `stats = [f"{k.replace('_', ' ')}: {v}" for k, v in (meta.get("stats") or {}).items()]`
            - `connections = [int(c) for c in gp.get("connections", [])]`
      - Build undirected adjacency list so BFS works reliably even if `connections` is directional.
      - Return compact dict:
        ```json
        {
          "roots": [50459, 47175, 50986, 61525, 54447, 44683],
          "sorceress_root": 54447,
          "bounds": {"min_x": ..., "max_x": ..., "min_y": ..., "max_y": ...},
          "nodes": {
            "54447": {"id": 54447, "x": 0.0, "y": 0.0, "name": "WITCH", "n": false, "k": false, "a": false, "icon": "...", "stats": [...], "c": [123, 456]}
          }
        }
        ```
        (Short keys `n`=is_notable, `k`=is_keystone, `a`=is_ascendancy, `c`=connections keep JSON super fast!)
  - `def compute_leveling_steps_paths(self, tree: dict[str, Any], root_id: int, steps: list[dict[str, Any]]) -> list[dict[str, Any]]`:
    - Given `steps = [{"step": 1, "name": "Raw Power", "target_node_id": 51184, "is_ascendancy": false, ...}]`:
    - Maintains `allocated: set[int] = {root_id}` (for main tree steps).
    - For each step:
      - If `is_ascendancy` is true: just records `added_nodes = [target_node_id]`, `points_added = 2`.
      - Else: runs BFS from ANY node currently in `allocated` to `target_node_id` in `tree["nodes"]` (avoiding other class root nodes and ascendancy nodes), collects shortest path `new_nodes`, adds them to `allocated`, records `added_nodes`, `points_added = len(new_nodes)`, `total_points = len(allocated) - 1`, and `cumulative_nodes = list(allocated)`!

### New Routes in `app/main.py` (Worker 1):
- Mount `app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")` so `/static/js/equipment_view.js`, `/static/js/skills_view.js`, `/static/js/passive_tree.js` serve cleanly!
- `GET /api/art?path=Art/...png` -> returns `Response(content=data, media_type=mime, headers={"Cache-Control": "public, max-age=86400"})` (400 on invalid path, 404 if not found).
- `GET /api/tree/default` -> returns `await assets.get_compact_tree()` with `Cache-Control: public, max-age=3600`.
- `POST /api/tree/resolve-path` (`{"root_id": 54447, "steps": [...]}`) -> computes connected BFS node paths for each leveling step and returns `{"root_id": ..., "steps": [...]}`!

---

## 2. Verified RePoE Asset Paths (Worker 2 MUST use ONLY these exact paths!)

### Items (`art_path` -> served via `/api/art?path=...`):
- `Lifesprig`: `Art/2DItems/Weapons/OneHandWeapons/Wands/Uniques/Lifesprig.png`
- `Earthbound`: `Art/2DItems/Weapons/TwoHandWeapons/Staves/Uniques/Earthbound.png`
- `Attuned Wand`: `Art/2DItems/Weapons/OneHandWeapons/Wands/Basetypes/Wand03.png`
- `Siphoning Wand`: `Art/2DItems/Weapons/OneHandWeapons/Wands/Basetypes/Wand04.png`
- `Twig Focus`: `Art/2DItems/Offhand/Foci/Basetypes/Focus01.png`
- `Woven Focus`: `Art/2DItems/Offhand/Foci/Basetypes/Focus02.png`
- `Crystal Focus`: `Art/2DItems/Offhand/Foci/Basetypes/Focus06.png`
- `Goldrim`: `Art/2DItems/Armours/Helmets/Uniques/Goldrim.png`
- `Atziri's Disdain`: `Art/2DItems/Armours/Helmets/Uniques/AtzirisDisdain.png`
- `Feathered Tiara`: `Art/2DItems/Armours/Helmets/Basetypes/HelmetInt05.png`
- `Ghostwrithe`: `Art/2DItems/Armours/BodyArmours/Uniques/Ghostwrithe.png`
- `Silk Robe`: `Art/2DItems/Armours/BodyArmours/Basetypes/BodyInt05.png`
- `The Everlasting Gaze`: `Art/2DItems/Amulets/Uniques/TheEverlastingGaze.png`
- `Azure Amulet`: `Art/2DItems/Amulets/Basetypes/AzureAmulet.png`
- `Dream Fragments`: `Art/2DItems/Rings/Uniques/DreamFragments.png`
- `Sapphire Ring`: `Art/2DItems/Rings/Basetypes/SapphireRing.png`
- `Topaz Ring`: `Art/2DItems/Rings/Basetypes/TopazRing.png`
- `Kitoko's Current`: `Art/2DItems/Armours/Gloves/Uniques/GaruksCurrent.png`
- `Midnight Braid`: `Art/2DItems/Belts/Uniques/MidnightBraid.png`
- `Linen Belt`: `Art/2DItems/Belts/Basetypes/Belt02.png`
- `Wanderlust`: `Art/2DItems/Armours/Boots/Uniques/Wanderlust.png`
- `Lesser Life Flask`: `Art/2DItems/Flasks/Basetypes/FlaskLife01.png`
- `Ultimate Life Flask`: `Art/2DItems/Flasks/Basetypes/FlaskLife09.png`
- `Lesser Mana Flask`: `Art/2DItems/Flasks/Basetypes/FlaskMana01.png`
- `Ultimate Mana Flask`: `Art/2DItems/Flasks/Basetypes/FlaskMana09.png`
- `Thawing Charm`: `Art/2DItems/Charms/Basetypes/ThawingCharm.png`
- `Grounding Charm`: `Art/2DItems/Charms/Basetypes/GroundingCharm.png`
- `Stone Charm`: `Art/2DItems/Charms/Basetypes/StoneCharm.png`

### Skills & Support Gems (`icon_path` + attribute `color` `b`/`g`/`r`):
- `Spark` (`b`): `Art/2DArt/SkillIcons/4k/SorceressSpark.png`
- `Comet` (`b`): `Art/2DArt/SkillIcons/4k/SorceressComet.png`
- `Flame Wall` (`b`): `Art/2DArt/SkillIcons/4k/SorceressFlameWall.png`
- `Frost Bomb` (`b`): `Art/2DArt/SkillIcons/4k/SorceressFrostBomb.png`
- `Orb of Storms` (`b`): `Art/2DArt/SkillIcons/4k/SorceressOrbOfStorms.png`
- `Elemental Weakness` (`b`): `Art/2DArt/SkillIcons/4k/elementalweakness.png`
- `Cast on Elemental Ailment` (`b`): `Art/2DArt/SkillIcons/4k/CastonFreezeShockIgnite.png`
- `Archmage` (`b`): `Art/2DArt/SkillIcons/4k/ArchmageSkill.png`
- `Mana Tempest` (`b`): `Art/2DArt/SkillIcons/4k/SorceressManaTempest.png`
- `Projectile Acceleration` (`g`): `Art/2DArt/SkillIcons/Support/4k/FasterProjectilesSupport.png`
- `Considered Casting` (`b`): `Art/2DArt/SkillIcons/Support/4k/ConsideredCastingSupport.png`
- `Spell Echo` (`b`): `Art/2DArt/SkillIcons/Support/4k/SpellEchoSupport.png`
- `Arcane Surge` (`b`): `Art/2DArt/SkillIcons/Support/4k/ArcaneSurgeSupport.png`
- `Controlled Destruction` (`b`): `Art/2DArt/SkillIcons/Support/4k/ControlledDestructionSupport.png`
- `Lightning Mastery` (`b`): `Art/2DArt/SkillIcons/Support/4k/LightningMasterySupport.png`
- `Cold Mastery` (`b`): `Art/2DArt/SkillIcons/Support/4k/ColdMasterySupport.png`

### Verified Passive Tree Node IDs & Icons (`Default.json`, Sorceress Root = `54447`):
- `51184` `Raw Power` (`Art/2DArt/SkillIcons/passives/IncreasedManaCostNotable.png`)
- `59636` `Open Mind` (`Art/2DArt/SkillIcons/passives/manaregeneration.png`)
- `50498` `Brain Storm` (`Art/2DArt/SkillIcons/passives/LightningDamagenode.png`)
- `61027` `Mana Blessing` (`Art/2DArt/SkillIcons/passives/mana.png`)
- `26291` `Electrifying Nature` (`Art/2DArt/SkillIcons/passives/LightningDamagenode.png`)
- `55708` `Electric Amplification` (`Art/2DArt/SkillIcons/passives/LightningDamagenode.png`)
- `13738` `Lightning Quick` (`Art/2DArt/SkillIcons/passives/LightningDamagenode.png`)
- `28975` `Pure Power` (`Art/2DArt/SkillIcons/passives/LightningDamagenode.png`)
- `38535` `Stormcharged` (`Art/2DArt/SkillIcons/passives/elementaldamage.png`)
- `19044` `Arcane Intensity` (`Art/2DArt/SkillIcons/passives/mana.png`)
- `3894` `Eldritch Will` (`Art/2DArt/SkillIcons/passives/EnergyShieldNode.png`)
- `7809` `Wild Storm` (`Art/2DArt/SkillIcons/passives/LightningDamagenode.png`)
- `45918` `Mind Over Matter` (Keystone, `Art/2DArt/SkillIcons/passives/heroicspirit.png`)
- Ascendancy (`is_ascendancy: true`):
  - `8867` `Constant Gale` (`Art/2DArt/SkillIcons/passives/Stormweaver/GrantsArcaneSurge.png`)
  - `39640` `Shaper of Storms` (`Art/2DArt/SkillIcons/passives/Stormweaver/AllDamageCanShock.png`)
  - `18849` `Shaper of Winter` (`Art/2DArt/SkillIcons/passives/Stormweaver/AllDamageCanChill.png`)
  - `42522` `Refracted Infusion` (`Art/2DArt/SkillIcons/passives/Stormweaver/StormweaverRemnant1.png`)

---

## 3. Extended Build JSON Schema (`variants` + `passive_tree_plan`)

In `stormweaver-spark-comet-leveling.json`, KEEP all existing top-level fields (`slug`, `title`, `character_class`, `ascendancy`, `league`, `summary`, `ascendancy_order`, `acts`) AND ADD:
```json
{
  "variants": [
    {
      "id": "league-starter",
      "label": "League Starter",
      "equipment": {
        "weapon_sets": {
          "I": {
            "main_hand": {"name": "Lifesprig", "base": "Attuned Wand", "rarity": "unique", "req_level": 2, "art_path": "Art/2DItems/Weapons/OneHandWeapons/Wands/Uniques/Lifesprig.png", "stats": ["+(10-20) to maximum Mana", "+(1-3) to Level of all Spell Skills", "(5-10)% increased Cast Speed"], "runes": ["Storm Rune"], "wiki_url": "https://www.poe2wiki.net/wiki/Lifesprig"},
            "off_hand": {"name": "Twig Focus (Rare)", "base": "Twig Focus", "rarity": "rare", "req_level": 4, "art_path": "Art/2DItems/Offhand/Foci/Basetypes/Focus01.png", "stats": ["+1 to Level of all Spell Skills", "+45% increased Spell Damage", "+20% to Cold Resistance"], "runes": [], "wiki_url": "https://www.poe2wiki.net/wiki/Twig_Focus"}
          },
          "II": {
            "main_hand": {"name": "Earthbound", "base": "Voltaic Staff", "rarity": "unique", "req_level": 1, "art_path": "Art/2DItems/Weapons/TwoHandWeapons/Staves/Uniques/Earthbound.png", "stats": ["(80-120)% increased Spell Damage", "(10-20)% increased Cast Speed", "Trigger Spark on killing a Shocked Enemy"], "runes": ["Storm Rune"], "wiki_url": "https://www.poe2wiki.net/wiki/Earthbound"},
            "off_hand": null
          }
        },
        "slots": {
          "helmet": {...},
          "body_armour": {...},
          "amulet": {...},
          "ring_left": {...},
          "ring_right": {...},
          "gloves": {...},
          "belt": {...},
          "boots": {...},
          "mana_flask": {...},
          "life_flask": {...},
          "charm_1": {...},
          "charm_2": {...},
          "charm_3": {...}
        },
        "stat_priorities": [
          {"slot": "Wand & Focus", "priorities": ["+Level of Lightning / All Spell Skills", "Increased Spell / Lightning Damage", "Cast Speed", "Mana Regeneration"]}
        ]
      },
      "skills": {
        "rotation_summary": "ROTATION: Frost Bomb (Cold Infusion) -> Flame Wall -> Cold-Infused Spark -> Bossra Elemental Weakness + Comet",
        "gem_order": {
          "skills": [{"name": "Spark", "icon_path": "Art/2DArt/SkillIcons/4k/SorceressSpark.png", "color": "b"}],
          "supports": [{"name": "Projectile Acceleration", "icon_path": "Art/2DArt/SkillIcons/Support/4k/FasterProjectilesSupport.png", "color": "g"}]
        },
        "groups": [
          {
            "name": "Spark",
            "subtitle": "Elemental Skill",
            "color": "b",
            "icon_path": "Art/2DArt/SkillIcons/4k/SorceressSpark.png",
            "wiki_url": "https://www.poe2wiki.net/wiki/Spark",
            "supports": [
              {"name": "Projectile Acceleration", "color": "g", "icon_path": "Art/2DArt/SkillIcons/Support/4k/FasterProjectilesSupport.png", "note": "Gyorsabb lövedéksebesség", "wiki_url": "https://www.poe2wiki.net/wiki/Projectile_Acceleration"}
            ]
          }
        ]
      }
    }
  ],
  "passive_tree_plan": {
    "root_id": 54447,
    "class_name": "Sorceress",
    "steps": [
      {"step": 1, "name": "Raw Power", "target_node_id": 51184, "is_ascendancy": false, "icon_path": "Art/2DArt/SkillIcons/passives/IncreasedManaCostNotable.png", "level_hint": "Lv 1–8", "note": "Korai Spell Damage + Intelligence start"},
      {"step": 2, "name": "Open Mind", "target_node_id": 59636, "is_ascendancy": false, "icon_path": "Art/2DArt/SkillIcons/passives/manaregeneration.png", "level_hint": "Lv 8–14", "note": "25% Mana Regeneration a Spark spamhez"}
    ]
  }
}
```

---

## 4. Frontend JS Module Interfaces (Workers 3, 4, 5)

- `app/static/js/equipment_view.js` exposes `window.PoE2EquipmentView = { render(containerEl, buildData, utils) }`
  - `utils = { escapeHtml, safeHttpUrl, artUrl: (p) => '/api/art?path=' + encodeURIComponent(p) }`
- `app/static/js/skills_view.js` exposes `window.PoE2SkillsView = { render(containerEl, buildData, utils) }`
- `app/static/js/passive_tree.js` exposes `window.PoE2PassiveTree = { render(containerEl, buildData, utils) }`
  - Fetches `GET /api/tree/default` (cached in `window.__POE2_TREE_CACHE__`) and `POST /api/tree/resolve-path` with `buildData.passive_tree_plan`.
  - Renders the interactive HTML5 `<canvas>` + `Leveling Path` sidebar + `< current/total >` controls + Search + Fullscreen + `+`/`-`/`⌖` zoom controls!
