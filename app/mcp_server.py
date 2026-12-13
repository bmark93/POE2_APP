"""
MCP Server implementation for PoE 2 Wiki & Cargo Hybrid RAG.
"""

import asyncio
import hmac
import logging
import urllib.parse
from typing import Any

from mcp.server.mcpserver import MCPServer
from mcp.server.transport_security import TransportSecuritySettings
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.types import ASGIApp, Receive, Scope, Send

logger = logging.getLogger(__name__)


class OptionalPinASGIWrapper:
    """
    ASGI middleware / wrapper that enforces optional PIN / token security,
    handles CORS headers, translates GET/DELETE/HEAD to 405 Method Not Allowed
    for SSE stability over Tailscale Funnel, and rewrites paths to /mcp for POST requests.
    """

    def __init__(self, app: ASGIApp, expected_token: str) -> None:
        self.app = app
        self.expected_token = expected_token or ""

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        method = scope.get("method", "GET").upper()
        path = scope.get("path", "")
        headers = dict(scope.get("headers", []))

        # Helper for CORS headers
        def add_cors_headers(response_headers: list[tuple[bytes, bytes]]) -> list[tuple[bytes, bytes]]:
            cors = [
                (b"access-control-allow-origin", b"*"),
                (b"access-control-allow-methods", b"POST, OPTIONS, GET, DELETE, HEAD"),
                (b"access-control-allow-headers", b"Content-Type, Accept, Authorization, X-App-Pin, Mcp-Session-Id, MCP-Protocol-Version"),
            ]
            filtered = [h for h in response_headers if h[0].lower() not in {b"access-control-allow-origin", b"access-control-allow-methods", b"access-control-allow-headers"}]
            return filtered + cors

        if method == "OPTIONS":
            res = Response(status_code=204)
            res.headers["Access-Control-Allow-Origin"] = "*"
            res.headers["Access-Control-Allow-Methods"] = "POST, OPTIONS"
            res.headers["Access-Control-Allow-Headers"] = "Content-Type, Accept, Authorization, X-App-Pin, Mcp-Session-Id, MCP-Protocol-Version"
            await res(scope, receive, send)
            return

        # Token verification if expected_token is set
        if self.expected_token:
            path_params = scope.get("path_params", {})
            raw_pin_param = str(path_params.get("pin", "") or "").strip("/")
            path_token = "" if raw_pin_param in ("sse", "messages") else raw_pin_param

            if not path_token:
                parts = [p for p in path.split("/") if p]
                if len(parts) >= 2 and parts[0] in ("poe2-mcp", "mcp") and parts[1] not in ("sse", "messages", ""):
                    path_token = parts[1]

            auth_header = headers.get(b"authorization", b"").decode("utf-8", errors="ignore")
            bearer_token = ""
            if auth_header.lower().startswith("bearer "):
                bearer_token = auth_header[7:].strip()

            x_app_pin = headers.get(b"x-app-pin", b"").decode("utf-8", errors="ignore").strip()

            query_string = scope.get("query_string", b"").decode("utf-8", errors="ignore")
            query_token = ""
            if query_string:
                parsed_qs = urllib.parse.parse_qs(query_string, keep_blank_values=False)
                if "pin" in parsed_qs and parsed_qs["pin"]:
                    query_token = parsed_qs["pin"][0].strip()

            provided_token = path_token or bearer_token or x_app_pin or query_token

            if not provided_token or not hmac.compare_digest(provided_token.encode("utf-8"), self.expected_token.encode("utf-8")):
                res = JSONResponse(
                    {"error": "Unauthorized: Invalid or missing access token/PIN"},
                    status_code=401,
                    headers={
                        "Access-Control-Allow-Origin": "*",
                        "Access-Control-Allow-Methods": "POST, OPTIONS",
                        "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, X-App-Pin, Mcp-Session-Id, MCP-Protocol-Version",
                    },
                )
                await res(scope, receive, send)
                return

        if method in ("GET", "DELETE", "HEAD"):
            res = JSONResponse(
                {"error": f"Method {method} not allowed for SSE stream endpoint. Use POST for MCP JSON-RPC."},
                status_code=405,
                headers={
                    "Allow": "POST, OPTIONS",
                    "Access-Control-Allow-Origin": "*",
                    "Access-Control-Allow-Methods": "POST, OPTIONS",
                    "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, X-App-Pin, Mcp-Session-Id, MCP-Protocol-Version",
                },
            )
            await res(scope, receive, send)
            return

        new_scope = dict(scope)
        new_scope["path"] = "/mcp"

        new_headers = []
        has_accept = False
        for k, v in scope.get("headers", []):
            if k.lower() == b"accept":
                new_headers.append((k, b"application/json, text/event-stream"))
                has_accept = True
            else:
                new_headers.append((k, v))
        if not has_accept:
            new_headers.append((b"accept", b"application/json, text/event-stream"))
        new_scope["headers"] = new_headers

        async def wrapped_send(message):
            if message["type"] == "http.response.start":
                resp_headers = list(message.get("headers", []))
                resp_headers = add_cors_headers(resp_headers)
                message = dict(message)
                message["headers"] = resp_headers
            await send(message)

        await self.app(new_scope, receive, wrapped_send)


def create_poe2_mcp_server(db, embedder, ingest, settings, price_service=None, assets_service=None) -> tuple[MCPServer, Any]:
    """
    Creates and configures the PoE 2 Wiki & Cargo Hybrid RAG MCPServer and its Starlette transport app.
    """
    if price_service is None:
        from app.price_service import PoE2PriceService
        price_service = PoE2PriceService()
    if assets_service is None:
        from app.assets_service import PoE2AssetsService
        assets_service = PoE2AssetsService(settings.data_dir)

    instructions = (
        "Path of Exile 2 (PoE 2) Wiki & Cargo Game Database Hybrid RAG (`poe2wiki.net`) + Live Price Checker (`poe.ninja` & PoE 2 Trade API) + Interactive Build Planner DB (`:8088/#builds`). "
        "IMPORTANT: All indexed articles, items, skill gems, support gems, passives, ascendancies, runes/soul cores, and distilled emotions are in English. "
        "Even when the user writes in Hungarian (or any non-English language), ALWAYS translate PoE 2 concepts into English queries/entity names when calling these tools "
        "(e.g. 'Chaos Inoculation stun threshold', 'Spark', 'Blood Mage', 'Temporalis', 'Spirit reservation'), "
        "then answer the user in their own language with exact stats, mechanics, and wiki source URLs. "
        "PRICE CHECKING FROM PHOTOS: When the user uploads a photo/screenshot of a PoE 2 item (or pastes Ctrl+C item text) and asks for its price, "
        "extract the exact visible name, base_type, rarity (Normal/Magic/Rare/Unique/Currency/Gem), item_level, implicits, explicits, and enchants from the image and call `price_check_poe2_item` directly. "
        "CREATING BUILDS FROM A LINK (Mobalytics/Maxroll/etc.) FOR THE :8088 UI: "
        "1) Call `fetch_poe2_guide_url(url)` (or your own web reader) to extract the build's variants, skills, supports, equipment, ascendancy order, passive notables, and leveling notes. "
        "2) Call `get_poe2_build('edc-blackflame-infernalist')` (or `list_poe2_builds`) to inspect the exact UI v2 JSON schema (`variants`, `equipment`, `skills`, `passive_tree_plan`, `acts`). "
        "3) Call `lookup_poe2_build_assets(item_names, skill_names, passive_names, character_class)` to get 100% verified RePoE `art_path`, `icon_path`, `target_node_id`, and `class_root_id` (NEVER invent art paths or node IDs!). "
        "4) Call `save_poe2_build(...)` to write the complete build directly into PostgreSQL `poe2_builds` so it immediately appears on the Build Planner UI (/#builds)."
    )

    mcp = MCPServer(
        name="poe2-wiki-rag",
        title="Path of Exile 2 Wiki & Cargo Hybrid RAG MCP",
        instructions=instructions,
        version="1.0.0",
    )

    @mcp.tool()
    async def list_poe2_builds() -> dict[str, Any]:
        """
        List all saved Path of Exile 2 build guides available on the :8088 Build Planner dashboard (PostgreSQL `poe2_builds`).
        """
        builds = await asyncio.to_thread(db.list_builds)
        return {"builds": builds}

    @mcp.tool()
    async def get_poe2_build(slug: str) -> dict[str, Any]:
        """
        Read a full saved Path of Exile 2 build JSON from PostgreSQL `poe2_builds` by slug.
        Use this to inspect the exact UI v2 build schema before calling `save_poe2_build`, or to edit an existing build.
        """
        clean_slug = (slug or "").strip()
        if not clean_slug:
            return {"error": "slug must not be empty"}
        build = await asyncio.to_thread(db.get_build, clean_slug)
        if not build:
            return {"error": f"Build '{clean_slug}' not found."}
        return {"build": build}

    @mcp.tool()
    async def delete_poe2_build(slug: str) -> dict[str, Any]:
        """
        Delete a saved Path of Exile 2 build guide from PostgreSQL `poe2_builds` by slug.
        """
        clean_slug = (slug or "").strip()
        if not clean_slug:
            return {"error": "slug must not be empty"}
        deleted = await asyncio.to_thread(db.delete_build, clean_slug)
        return {"deleted": bool(deleted), "slug": clean_slug}

    @mcp.tool()
    async def lookup_poe2_build_assets(
        item_names: list[str] | None = None,
        skill_names: list[str] | None = None,
        passive_names: list[str] | None = None,
        character_class: str = "",
    ) -> dict[str, Any]:
        """
        Resolve exact RePoE art paths (`art_path` for items/uniques, `icon_path` for skills/supports/passives),
        exact `Default.json` passive `target_node_id` integers, and `class_root_id` before calling `save_poe2_build`.
        Never invent art paths or passive node IDs — always resolve them with this tool first!
        """
        return await assets_service.lookup_build_assets(
            item_names=item_names or [],
            skill_names=skill_names or [],
            passive_names=passive_names or [],
            character_class=character_class or "",
        )

    @mcp.tool()
    async def fetch_poe2_guide_url(url: str) -> dict[str, Any]:
        """
        Fetch and extract clean text/data from an external Path of Exile 2 build guide URL
        (allowed domains: mobalytics.gg, maxroll.gg, poe2db.tw, poe2wiki.net, pobb.in)
        so you can convert it into a structured build and save it to the :8088 dashboard via `save_poe2_build`.
        """
        return await assets_service.fetch_guide_url((url or "").strip())

    @mcp.tool()
    async def save_poe2_build(
        slug: str,
        title: str,
        character_class: str,
        ascendancy: str,
        league: str,
        summary: str,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        """
        Save or update a structured Path of Exile 2 build guide directly into PostgreSQL so it immediately appears on the Build Guide UI.
        Merges top-level fields into the payload.
        """
        import re
        clean_slug = (slug or "").strip()
        clean_title = (title or "").strip()
        clean_class = (character_class or "").strip()
        clean_asc = (ascendancy or "").strip()
        clean_league = (league or "1.0").strip()
        clean_summary = (summary or "").strip()
        if not clean_slug or not clean_title or not clean_class or not clean_asc:
            return {"error": "slug, title, character_class, and ascendancy must not be empty"}
        if not re.fullmatch(r"[a-zA-Z0-9_-]+", clean_slug):
            return {"error": "slug must match [a-zA-Z0-9_-]+"}

        full_build = dict(payload or {})
        full_build["slug"] = clean_slug
        full_build["title"] = clean_title
        full_build["character_class"] = clean_class
        full_build["ascendancy"] = clean_asc
        full_build["league"] = clean_league
        full_build["summary"] = clean_summary

        saved = await asyncio.to_thread(db.upsert_build, full_build)
        return {"success": True, "build": saved}

    @mcp.tool()
    async def search_poe2_wiki(query: str, doc_type: str = "", top_k: int = 8) -> dict[str, Any]:
        """
        Perform a hybrid semantic (vector) + keyword (FTS) + title search across all indexed PoE 2 wiki articles and game database records.
        """
        clean_q = (query or "").strip()
        if not clean_q:
            return {"error": "query must not be empty", "query": "", "results": []}
        clamped_top_k = max(1, min(20, top_k))
        dt = doc_type.strip() if doc_type else None

        q_emb = await asyncio.to_thread(embedder.embed_query, clean_q)
        results = await asyncio.to_thread(db.hybrid_search, clean_q, q_emb, dt, clamped_top_k)
        return {
            "query": clean_q,
            "doc_type": dt or "all",
            "top_k": clamped_top_k,
            "results": results,
        }

    @mcp.tool()
    async def get_poe2_page(title: str) -> dict[str, Any]:
        """
        Retrieve full details, wiki article markdown, and associated Cargo records for a specific PoE 2 page by exact title.
        If not found in the local database, automatically fetches live from poe2wiki.net and indexes on the fly.
        """
        details = await asyncio.to_thread(db.get_page_details, title)
        if not details:
            try:
                live_res = await ingest.fetch_live_wiki_page(title, index_on_fly=True)
                if live_res.get("found"):
                    resolved = live_res.get("title") or title
                    details = await asyncio.to_thread(db.get_page_details, resolved)
                    if not details:
                        return {
                            "title": resolved,
                            "url": live_res.get("url", ""),
                            "wiki_article": live_res.get("markdown"),
                            "cargo_records": [],
                        }
            except Exception as e:
                logger.error(f"Live fetch fallback failed for {title}: {e}")

        if not details:
            return {"error": f"Page '{title}' not found in database or live wiki.", "title": title}
        return details

    @mcp.tool()
    async def search_poe2_entities(name_query: str, category: str = "", limit: int = 10) -> dict[str, Any]:
        """
        Search structured PoE 2 game database entities (items, skill gems, skills, passives, ascendancies, augments/runes, liquid emotions).
        """
        cat_map = {
            "items": "item",
            "item": "item",
            "gems": "skill_gem",
            "skill_gem": "skill_gem",
            "skills": "skill",
            "skill": "skill",
            "passives": "passive_skill",
            "passive_skill": "passive_skill",
            "ascendancies": "ascendancy",
            "ascendancy": "ascendancy",
            "runes": "augment",
            "augments": "augment",
            "augment": "augment",
            "emotions": "liquid_emotion",
            "liquid_emotion": "liquid_emotion",
        }
        mapped_doc_type = cat_map.get(category.strip().lower(), category.strip() or None)
        clamped_limit = max(1, min(50, limit))

        entities = await asyncio.to_thread(db.search_entities, name_query, mapped_doc_type, clamped_limit)
        return {
            "name_query": name_query,
            "category": mapped_doc_type or "all",
            "limit": clamped_limit,
            "entities": entities,
        }

    @mcp.tool()
    async def live_poe2_wiki_lookup(query: str) -> dict[str, Any]:
        """
        Fetch a live wiki page or search result directly from poe2wiki.net API and index it into the local database on the fly.
        """
        result = await ingest.fetch_live_wiki_page(query, index_on_fly=True)
        return result

    @mcp.tool()
    async def poe2_rag_status(trigger_incremental_sync: bool = False) -> dict[str, Any]:
        """
        Get current PoE 2 RAG database statistics, document counts, storage size, and ingestion progress.
        Optionally trigger an incremental background sync.
        """
        if trigger_incremental_sync:
            ingest.start_background_sync("incremental")

        stats = await asyncio.to_thread(db.get_stats)
        progress = ingest.get_progress()
        return {
            "stats": stats,
            "sync_progress": progress,
        }

    @mcp.tool()
    async def price_check_poe2_item(
        name: str = "",
        base_type: str = "",
        rarity: str = "Rare",
        item_level: int | None = None,
        implicits: list[str] | None = None,
        explicits: list[str] | None = None,
        enchants: list[str] | None = None,
        raw_text: str = "",
        league: str = "",
        roll_tolerance: float = 0.8,
        online_only: bool = True,
        match_base_type: bool = False,
        match_ilvl: bool = False,
    ) -> dict[str, Any]:
        """
        Price check a Path of Exile 2 item using poe.ninja (for Currency, Runes, Soul Cores, Essences, Fragments, Idols)
        and the official PoE 2 Trade API (for Rare, Unique, Magic, Gem items) with unified Exalted/Divine conversion.
        Pass EITHER `raw_text` (Ctrl+C copied item tooltip) OR structured fields (`name`, `base_type`, `rarity`, `implicits`, `explicits`, `enchants`) extracted from an item screenshot/photo.
        """
        if raw_text and raw_text.strip():
            item = price_service.parse_clipboard_text(raw_text)
        else:
            item = {
                "name": (name or "").strip(),
                "baseType": (base_type or name or "").strip(),
                "rarity": (rarity or "Rare").strip(),
                "itemLevel": item_level,
                "implicits": [{"text": str(m)} for m in (implicits or []) if str(m).strip()],
                "explicits": [{"text": str(m)} for m in (explicits or []) if str(m).strip()],
                "enchants": [{"text": str(m)} for m in (enchants or []) if str(m).strip()],
            }
        matched_mods = await price_service.match_item_mods(item)
        result = await price_service.price_check_item(
            item,
            league=league.strip() or None,
            roll_tolerance=max(0.5, min(1.0, float(roll_tolerance))),
            online_only=bool(online_only),
            match_base_type=bool(match_base_type),
            match_ilvl=bool(match_ilvl),
            selected_mods=matched_mods,
            prefer_ninja=True,
        )
        result["parsed_item"] = item
        result["matched_mods"] = matched_mods
        return result

    @mcp.tool()
    async def poe2_economy_overview(league: str = "", category: str = "Currency") -> dict[str, Any]:
        """
        Fetch live Path of Exile 2 economy rates (Divine/Exalted/Chaos) and category prices from poe.ninja.
        Supported categories: Currency, Runes, Essences, SoulCores, Fragments, Idols.
        """
        return await price_service.get_economy_overview(
            league=league.strip() or None,
            category=(category or "Currency").strip(),
        )

    starlette_mcp = mcp.streamable_http_app(
        streamable_http_path="/mcp",
        json_response=True,
        stateless_http=True,
        host="0.0.0.0",
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
    )

    return mcp, starlette_mcp
