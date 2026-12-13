"""
FastAPI web application and REST API server for PoE 2 Wiki & Cargo Hybrid RAG.
"""

import asyncio
import hmac
import logging
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import Body, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from starlette.routing import Route

from app.config import Settings, load_settings
from app.db import PoE2Database
from app.embeddings import EmbeddingService
from app.ingest import PoE2IngestService
from app.assets_service import PoE2AssetsService
from app.price_service import PoE2PriceService
from app.mcp_server import OptionalPinASGIWrapper, create_poe2_mcp_server
from fastapi.staticfiles import StaticFiles

logger = logging.getLogger(__name__)

STATIC_DIR = Path(__file__).parent / "static"


def create_app(
    custom_settings: Settings | None = None,
    enable_background: bool | None = None,
    db: Any = None,
    embedder: Any = None,
    ingest: Any = None,
    assets: Any = None,
    price: Any = None,
) -> FastAPI:
    """
    Creates and configures the FastAPI application with lifespan, MCP mounting, and REST endpoints.
    """
    settings = custom_settings or load_settings()
    run_bg = enable_background if enable_background is not None else True

    # Initialize services if not injected
    app_db = db or PoE2Database(settings.database_url, settings.embedding_dim)
    app_embedder = embedder or EmbeddingService(
        model_name=settings.embedding_model,
        cache_dir=settings.fastembed_cache_path,
        dim=settings.embedding_dim,
    )
    app_ingest = ingest or PoE2IngestService(app_db, app_embedder, settings)
    app_assets = assets or PoE2AssetsService(settings.data_dir)
    app_price = price or PoE2PriceService()

    # Create MCP server and Starlette app
    mcp, starlette_mcp = create_poe2_mcp_server(
        app_db, app_embedder, app_ingest, settings, price_service=app_price, assets_service=app_assets
    )

    scheduler: AsyncIOScheduler | None = None

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        nonlocal scheduler
        # 1. Init DB schema
        try:
            await asyncio.to_thread(app_db.init_schema)
        except Exception as e:
            logger.error(f"Failed to initialize database schema in lifespan: {e}")

        # Seed builds from app/seed_builds/*.json
        try:
            seed_dir = Path(__file__).parent / "seed_builds"
            if seed_dir.exists() and seed_dir.is_dir():
                import json
                for json_file in seed_dir.glob("*.json"):
                    try:
                        with open(json_file, "r", encoding="utf-8") as f:
                            data = json.load(f)
                        if isinstance(data, dict):
                            slug = str(data.get("slug") or "").strip()
                            if slug:
                                existing = await asyncio.to_thread(app_db.get_build, slug)
                                if existing is None:
                                    await asyncio.to_thread(app_db.upsert_build, data)
                                    logger.info(f"Seeded build '{slug}' from {json_file.name}")
                    except Exception as ex:
                        logger.error(f"Error seeding build from {json_file}: {ex}")
        except Exception as e:
            logger.error(f"Error loading seed builds folder: {e}")

        # 2. Enter Starlette MCP lifespan context
        async with starlette_mcp.router.lifespan_context(starlette_mcp):
            # 3. Background sync scheduler & auto-sync on empty
            if run_bg:
                scheduler = AsyncIOScheduler()
                scheduler.add_job(
                    app_ingest.start_background_sync,
                    "cron",
                    hour=settings.sync_cron_hour,
                    minute=15,
                    args=["incremental"],
                )
                scheduler.start()

                if settings.auto_sync_on_empty:
                    try:
                        stats = await asyncio.to_thread(app_db.get_stats)
                        if stats.get("total_documents", 0) == 0:
                            logger.info("Database is empty (total_documents=0). Triggering initial full sync...")
                            app_ingest.start_background_sync("full")
                    except Exception as e:
                        logger.error(f"Error checking empty db stats for auto-sync: {e}")

            yield

            # Shutdown cleanup
            if scheduler:
                try:
                    scheduler.shutdown(wait=False)
                except Exception:
                    pass
            try:
                await asyncio.to_thread(app_db.close)
            except Exception:
                pass

    app = FastAPI(
        title="Path of Exile 2 Wiki & Cargo Hybrid RAG",
        version="1.0.0",
        lifespan=lifespan,
    )

    # Attach services to app state for testing/inspection
    app.state.db = app_db
    app.state.embedder = app_embedder
    app.state.ingest = app_ingest
    app.state.assets = app_assets
    app.state.price = app_price
    app.state.settings = settings
    app.state.mcp = mcp

    # Mount static files if directory exists
    if STATIC_DIR.exists() and STATIC_DIR.is_dir():
        app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

    # Mount Stateless Streamable HTTP MCP endpoint on both /poe2-mcp and /mcp (with optional path token)
    mcp_routes = [
        "/poe2-mcp",
        "/poe2-mcp/",
        "/poe2-mcp/{pin}",
        "/poe2-mcp/{pin}/",
        "/mcp",
        "/mcp/",
        "/mcp/{pin}",
        "/mcp/{pin}/",
    ]
    for r in starlette_mcp.routes:
        if isinstance(r, Route) and r.path == "/mcp":
            wrapped_mcp_endpoint = OptionalPinASGIWrapper(r.endpoint, settings.mcp_access_token)
            for route_path in mcp_routes:
                app.router.routes.append(
                    Route(
                        route_path,
                        endpoint=wrapped_mcp_endpoint,
                        methods=["GET", "POST", "DELETE", "OPTIONS", "HEAD"],
                    )
                )
            break

    # REST Endpoints
    @app.get("/api/health")
    async def api_health() -> dict[str, Any]:
        return {"ok": True}

    @app.get("/api/art")
    async def api_get_art(path: str = Query(...)) -> Response:
        try:
            data, media_type = await app_assets.get_art_bytes(path)
            return Response(
                content=data,
                media_type=media_type,
                headers={"Cache-Control": "public, max-age=86400"},
            )
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))
        except FileNotFoundError as e:
            raise HTTPException(status_code=404, detail=str(e))
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Get art API error for {path}: {e}")
            raise HTTPException(status_code=500, detail=str(e))

    @app.get("/api/tree/default")
    async def api_get_default_tree() -> dict[str, Any]:
        try:
            tree = await app_assets.get_compact_tree()
            return tree
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Get default tree API error: {e}")
            raise HTTPException(status_code=500, detail=str(e))

    @app.post("/api/tree/resolve-path")
    async def api_resolve_path(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
        root_id = int(payload.get("root_id", 54447))
        steps = payload.get("steps", [])
        if not isinstance(steps, list):
            raise HTTPException(status_code=400, detail="steps must be a list.")
        try:
            tree = await app_assets.get_compact_tree()
            enriched_steps = await asyncio.to_thread(
                app_assets.compute_leveling_steps_paths, tree, root_id, steps
            )
            return {"root_id": root_id, "steps": enriched_steps}
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Resolve path API error: {e}")
            raise HTTPException(status_code=500, detail=str(e))

    @app.get("/api/builds")
    async def api_list_builds() -> dict[str, Any]:
        try:
            builds = await asyncio.to_thread(app_db.list_builds)
            return {"builds": builds}
        except Exception as e:
            logger.error(f"List builds API error: {e}")
            raise HTTPException(status_code=500, detail=str(e))

    @app.get("/api/builds/{slug}")
    async def api_get_build(slug: str) -> dict[str, Any]:
        s = slug.strip()
        if not s:
            raise HTTPException(status_code=400, detail="Slug is required.")
        try:
            build = await asyncio.to_thread(app_db.get_build, s)
            if not build:
                raise HTTPException(status_code=404, detail=f"Build '{s}' not found.")
            return build
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Get build API error for {s}: {e}")
            raise HTTPException(status_code=500, detail=str(e))

    @app.post("/api/builds")
    async def api_upsert_build(
        payload: dict[str, Any] = Body(...),
        x_app_pin: str | None = Header(None, alias="X-App-Pin"),
    ) -> dict[str, Any]:
        if settings.app_access_pin:
            if not x_app_pin or not hmac.compare_digest(x_app_pin.encode("utf-8"), settings.app_access_pin.encode("utf-8")):
                raise HTTPException(status_code=401, detail="Unauthorized: Invalid or missing App PIN.")

        slug = str(payload.get("slug") or "").strip()
        title = str(payload.get("title") or "").strip()
        character_class = str(payload.get("character_class") or "").strip()
        ascendancy = str(payload.get("ascendancy") or "").strip()

        if not slug or not title or not character_class or not ascendancy:
            raise HTTPException(status_code=400, detail="Missing required fields: slug, title, character_class, ascendancy.")

        import re
        if not re.fullmatch(r"[a-zA-Z0-9_-]+", slug):
            raise HTTPException(status_code=400, detail="Invalid slug format. Must be alphanumeric with hyphens or underscores.")

        try:
            saved = await asyncio.to_thread(app_db.upsert_build, payload)
            return saved
        except Exception as e:
            logger.error(f"Upsert build API error: {e}")
            raise HTTPException(status_code=500, detail=str(e))

    @app.delete("/api/builds/{slug}")
    async def api_delete_build(
        slug: str,
        x_app_pin: str | None = Header(None, alias="X-App-Pin"),
    ) -> dict[str, Any]:
        if settings.app_access_pin:
            if not x_app_pin or not hmac.compare_digest(x_app_pin.encode("utf-8"), settings.app_access_pin.encode("utf-8")):
                raise HTTPException(status_code=401, detail="Unauthorized: Invalid or missing App PIN.")

        s = slug.strip()
        if not s:
            raise HTTPException(status_code=400, detail="Slug is required.")

        try:
            deleted = await asyncio.to_thread(app_db.delete_build, s)
            if not deleted:
                raise HTTPException(status_code=404, detail=f"Build '{s}' not found.")
            return {"deleted": True, "slug": s}
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Delete build API error for {s}: {e}")
            raise HTTPException(status_code=500, detail=str(e))

    @app.get("/api/status")
    async def api_status() -> dict[str, Any]:
        try:
            stats = await asyncio.to_thread(app_db.get_stats)
        except Exception as e:
            stats = {"error": str(e)}
        sync_prog = app_ingest.get_progress()
        return {
            "stats": stats,
            "sync": sync_prog,
            "config": {
                "embedding_model": settings.embedding_model,
                "port": settings.port,
                "funnel_mcp_path": f"{settings.public_funnel_base_url}/poe2-mcp/<MCP_ACCESS_TOKEN>",
                "token_configured": bool(settings.mcp_access_token),
            },
        }

    @app.post("/api/search")
    async def api_search(payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        query = str(body.get("query") or "").strip()
        if not query:
            raise HTTPException(status_code=400, detail="Query string is required.")
        raw_doc_type = body.get("doc_type")
        doc_type = str(raw_doc_type).strip() if isinstance(raw_doc_type, str) and raw_doc_type.strip() else None
        raw_top_k = body.get("top_k")
        try:
            top_k = max(1, min(20, int(raw_top_k if raw_top_k is not None else 8)))
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="top_k must be an integer.")

        start_time = time.time()
        try:
            q_emb = await asyncio.to_thread(app_embedder.embed_query, query)
            results = await asyncio.to_thread(app_db.hybrid_search, query, q_emb, doc_type, top_k)
            elapsed_ms = round((time.time() - start_time) * 1000, 2)
            return {
                "query": query,
                "elapsed_ms": elapsed_ms,
                "results": results,
            }
        except Exception as e:
            logger.error(f"Search API error: {e}")
            raise HTTPException(status_code=500, detail=str(e))

    @app.get("/api/page")
    async def api_page(title: str = Query(..., description="Exact page title")) -> dict[str, Any]:
        t = title.strip()
        if not t:
            raise HTTPException(status_code=400, detail="Title parameter is required.")
        try:
            details = await asyncio.to_thread(app_db.get_page_details, t)
            if not details:
                # Only allow live write-through indexing on /api/page if no APP_ACCESS_PIN is required
                live_res = await app_ingest.fetch_live_wiki_page(
                    t, index_on_fly=not bool(settings.app_access_pin)
                )
                if live_res.get("found"):
                    resolved = live_res.get("title") or t
                    details = await asyncio.to_thread(app_db.get_page_details, resolved)
                    if not details:
                        return {
                            "title": resolved,
                            "url": live_res.get("url", ""),
                            "wiki_article": live_res.get("markdown"),
                            "cargo_records": [],
                        }
            if not details:
                raise HTTPException(status_code=404, detail=f"Page '{t}' not found.")
            return details
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Page API error for {t}: {e}")
            raise HTTPException(status_code=500, detail=str(e))

    @app.post("/api/sync")
    async def api_sync(
        payload: dict[str, Any] | None = Body(default=None),
        x_app_pin: str | None = Header(None, alias="X-App-Pin"),
    ) -> dict[str, Any]:
        # Check optional settings.app_access_pin via X-App-Pin header if configured
        if settings.app_access_pin:
            if not x_app_pin or not hmac.compare_digest(x_app_pin.encode("utf-8"), settings.app_access_pin.encode("utf-8")):
                raise HTTPException(status_code=401, detail="Unauthorized: Invalid or missing App PIN.")

        body = payload or {}
        mode = str(body.get("mode") or "incremental").strip() or "incremental"
        if mode not in ("incremental", "full"):
            raise HTTPException(status_code=400, detail="mode must be 'incremental' or 'full'.")
        max_pages = body.get("max_pages")
        if max_pages is not None:
            try:
                max_pages = int(max_pages)
            except (TypeError, ValueError):
                raise HTTPException(status_code=400, detail="max_pages must be an integer.")
            if max_pages < 1:
                raise HTTPException(status_code=400, detail="max_pages must be >= 1.")

        try:
            result = app_ingest.start_background_sync(mode=mode, max_pages=max_pages)
            return result
        except Exception as e:
            logger.error(f"Sync API error: {e}")
            raise HTTPException(status_code=500, detail=str(e))

    @app.get("/api/price/leagues")
    async def api_price_leagues() -> dict[str, Any]:
        leagues = await app_price.get_leagues()
        return {"leagues": leagues}

    @app.get("/api/price/economy")
    async def api_price_economy(
        league: str | None = Query(default=None),
        category: str = Query(default="Currency"),
    ) -> dict[str, Any]:
        try:
            return await app_price.get_economy_overview(league=league, category=category)
        except Exception as e:
            logger.error(f"Economy API error: {e}")
            raise HTTPException(status_code=500, detail=str(e))

    @app.post("/api/price/parse")
    async def api_price_parse(payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        try:
            raw_text = str(body.get("text") or "").strip()
            if raw_text:
                item = app_price.parse_clipboard_text(raw_text)
                result = {"provider": "clipboard-text", "item": item}
            else:
                result = await app_price.parse_item_image(
                    body.get("imageDataUrl") or body.get("image"),
                    demo=bool(body.get("demo", False)),
                    demo_preset=str(body.get("demoPreset") or "rare-ring"),
                )
            matched_mods = await app_price.match_item_mods(result["item"])
            return {**result, "matchedMods": matched_mods}
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))
        except Exception as e:
            logger.error(f"Price parse API error: {e}")
            raise HTTPException(status_code=500, detail=str(e))

    @app.post("/api/price/check")
    async def api_price_check(payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        item = body.get("item")
        if not isinstance(item, dict):
            raise HTTPException(status_code=400, detail="item object is required.")
        try:
            return await app_price.price_check_item(
                item,
                league=body.get("league"),
                roll_tolerance=float(body.get("rollTolerance", 0.8)),
                online_only=bool(body.get("onlineOnly", True)),
                match_base_type=bool(body.get("matchBaseType", False)),
                match_ilvl=bool(body.get("matchIlvl", body.get("matchItemLevel", False))),
                selected_mods=body.get("selectedMods"),
                prefer_ninja=bool(body.get("preferNinja", True)),
            )
        except Exception as e:
            logger.error(f"Price check API error: {e}")
            raise HTTPException(status_code=500, detail=str(e))

    @app.get("/")
    async def serve_index() -> FileResponse:
        index_file = STATIC_DIR / "index.html"
        if not index_file.exists():
            raise HTTPException(status_code=404, detail="UI index.html not found.")
        return FileResponse(index_file)

    return app
