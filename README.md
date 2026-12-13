# Path of Exile 2 — Hybrid Wiki RAG + MCP Server + Build Planner & Price Checker (`POE2_APP`)

Önállóan hostolható (**Docker Compose**) **Path of Exile 2** tudásbázis, **Claude AI / Antigravity MCP szerver**, interaktív **Mobalytics-stílusú Build Planner UI** és **lokális OCR + poe.ninja + PoE 2 Trade Price Checker** egyetlen alkalmazásban.

---

## Fő funkciók

### 1. 🔍 PoE 2 Wiki & Cargo Hybrid RAG (`PostgreSQL 17 + pgvector`)
- Automatikusan letölti és indexeli a `poe2wiki.net` szócikkeit és mind a 7 strukturált **MediaWiki Cargo** táblát (`items`, `skill_gems`, `skills`, `passive_skills`, `ascendancies`, `augments`, `liquid_emotions` — ~12 400+ dokumentum, ~25 300+ vektor chunk).
- **100% lokális ONNX embedding** (`BAAI/bge-small-en-v1.5`, 384 dimenzió — nincs fizetős embedding API!).
- **3-utas Reciprocal Rank Fusion (RRF) keresés**: `pgvector` HNSW szemantikus keresés + PostgreSQL `tsvector` Full-Text Search + `pg_trgm` cím-hasonlóság.

### 2. ⚡ Interaktív Build Planner & Leveling UI (`/#builds`)
- **14 slotos Paper-Doll Equipment nézet**: Weapon Set I / II váltó, 3 build variáns (`League Starter`, `Mid-End Game`, `End-End Game`), Stat Priority nézet, valódi **RePoE** PNG/WebP item grafikák automatikus lokális cache-sel.
- **Skills & Gem Order**: Mobalytics-stílusú gem sorrend oldalsáv + 3 oszlopos fa-elágazásos skill/support kártyák, attribútum színkódolással (`INT` / `DEX` / `STR`).
- **Interaktív HTML5 Canvas Passzív Skill Tree**: valódi PoE 2 `Default.json` (5 600+ node), automatikus **BFS legrövidebb arany útvonal-kereső** (`/api/tree/resolve-path`), szintenkénti Leveling Path léptető, színkódolt `STR / DEX / INT` Attribute travel node-ok, node kereső és teljes képernyős mód.
- **Act 1–4 + Endgame Leveling útmutató & mentett Checklist** (`localStorage`).
- **Beépített starter buildek** (`app/seed_builds/`):
  - *Witch — EDC Blackflame Infernalist (1.0 CoW, Level 1 to Endgame)*
  - *Sorceress — Stormweaver Spark & CoEA Comet (1.0 CoW)*

### 3. 💰 PoE 2 Price Checker (`/#price`)
- **100% ingyenes, lokális Linux Tesseract 5.5 OCR + Pillow tooltip előfeldolgozás** (sötét PoE 2 tooltip felskálázás, invertálás, kontrasztosítás + automatikus RePoE Unique/Base szótáras tisztítás — külön API kulcs nélkül!). Opcionálisan `GEMINI_API_KEY` / `OPENAI_API_KEY` Cloud Vision is megadható.
- **In-game `Ctrl+C` szöveg beillesztés**, **`Cmd+V` kép beillesztés / Drag & Drop**, és Demo mód.
- **Hibrid árazás**:
  - `poe.ninja` Economy API (`Currency`, `Runes`, `Essences`, `SoulCores`, `Fragments`, `Idols`, 1 órás cache + élő `Divine / Exalted / Chaos` árfolyam-átszámítás).
  - Hivatalos **PoE 2 Trade API** (`explicit.stat_*` prioritásos Mod Matcher, Roll Tolerance csúszka, top 10 élő listing + 1-kattintásos `Megnyitás Trade-en ↗` link).

### 4. 🤖 13-Toolos MCP Szerver (Claude AI / Claude Desktop / Antigravity)
Streamable HTTP MCP végpont (`/poe2-mcp` vagy `/poe2-mcp/<MCP_ACCESS_TOKEN>`):
- **Wiki & Cargo RAG**: `search_poe2_wiki`, `get_poe2_page`, `search_poe2_entities`, `live_poe2_wiki_lookup`, `poe2_rag_status`
- **Build DB & Guide generálás**: `list_poe2_builds`, `get_poe2_build`, `save_poe2_build`, `delete_poe2_build`, `lookup_poe2_build_assets`, `fetch_poe2_guide_url` *(adj meg Claude-nak egy build linket vagy leírást, és közvetlenül legenerálja + elmenti a `:8088/#builds` felületre!)*
- **Fotós Ár-ellenőrzés**: `price_check_poe2_item`, `poe2_economy_overview` *(fotózz le egy tárgyat Claude-ban telefonról vagy gépről → Claude Vision kiolvassa a modokat és lekéri az élő árat!)*

### 5. 🧠 `agent-skills/` — 8 PoE 2 Build Agent Skill
A `agent-skills/` mappában megtalálható a teljes, validált 8-skilles PoE 2 Agent csomag (`poe2-patch-awareness`, `poe2-query-discipline`, `poe2-mechanics-verifier`, `poe2-meta-research`, `poe2-build-generator`, `poe2-pricing-budget`, `poe2-pob-calc`, `poe2-self-critic`).

---

## Gyors telepítés (Docker Compose — 3 parancs)

```bash
git clone https://github.com/bmark93/POE2_APP.git
cd POE2_APP
cp .env.example .env
```

*(Opcionális)* Nyisd meg a `.env` fájlt és állíts be egy erős `MCP_ACCESS_TOKEN`-t, ha publikus Tailscale Funnel / Cloudflare Tunnel mögé teszed:

```bash
# Generálj egy véletlen tokent:
openssl rand -base64 24
```

Indítás:

```bash
docker compose up -d --build
```

Nyisd meg böngészőben: **`http://localhost:8088`**
- Első induláskor (`AUTO_SYNC_ON_EMPTY=1`) a háttérben automatikusan elindul a PoE 2 Wiki + Cargo táblák indexelése (a haladás élőben követhető a `RAG & Indexelés` fülön).
- A **Build Guide & Leveling** (`/#builds`) és a **Price Checker** (`/#price`) azonnal használható!

---

## Claude AI / Claude Desktop / Antigravity MCP csatlakoztatás

### A) Lokális hálózaton / ugyanazon a gépen (`mcp_config.json`)
```json
{
  "mcpServers": {
    "poe2-wiki-rag": {
      "serverUrl": "http://localhost:8088/poe2-mcp/<MCP_ACCESS_TOKEN>"
    }
  }
}
```
*(Ha a `MCP_ACCESS_TOKEN` üresen maradt lokális használatra, a végpont: `http://localhost:8088/poe2-mcp`.)*

### B) Távoli elérés Claude.ai web / mobil klienshez (Tailscale Funnel)
```bash
sudo tailscale funnel --bg --set-path /poe2-mcp http://127.0.0.1:8088/poe2-mcp
```
Ezután Claude.ai **Settings → Integrations (Connectors) → Add Custom MCP** alatt add meg:
```text
https://<tailscale-gepnev>.<tailnet>.ts.net/poe2-mcp/<MCP_ACCESS_TOKEN>
```

### C) `agent-skills/` telepítése Antigravity / Claude Code alá
```bash
mkdir -p ~/.gemini/config/skills
cp -R agent-skills/skills/* ~/.gemini/config/skills/
```

---

## Tesztek futtatása

```bash
# Unit tesztek a konténerben (23 pytest teszt)
docker exec poe2-wiki-rag python -m pytest -q

# Playwright E2E UI teszt (telepített playwright mellett)
BASE_URL=http://localhost:8088 python3 tests/e2e_playwright.py
```
