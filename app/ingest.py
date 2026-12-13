import asyncio
import hashlib
import logging
import urllib.parse
from datetime import datetime, timezone
from typing import Any

import httpx

from app.config import Settings
from app.db import PoE2Database
from app.embeddings import EmbeddingService
from app.wikitext_cleaner import (
    clean_cargo_text,
    clean_wikitext_to_markdown,
    chunk_markdown,
    is_redirect_wikitext,
)

logger = logging.getLogger(__name__)

CARGO_TABLES = [
    {
        "table": "items",
        "fields": "_pageName=pagename,name,class,rarity,base_item,required_level,required_strength,required_dexterity,required_intelligence,implicit_stat_text,explicit_stat_text,stat_text,description,help_text,drop_text,tags,release_version",
        "doc_type": "item",
        "key_field": "name",
    },
    {
        "table": "skill_gems",
        "fields": "_pageName=pagename,gem_description,gem_tags,gem_tier,primary_attribute",
        "doc_type": "skill_gem",
        "key_field": "pagename",
    },
    {
        "table": "skill",
        "fields": "_pageName=pagename,active_skill_name,skill_id,description,stat_text,cast_time,max_level,item_class_restriction,radius_description",
        "doc_type": "skill",
        "key_field": "active_skill_name",
    },
    {
        "table": "passive_skills",
        "fields": "_pageName=pagename,main_page,name,ascendancy_class,is_keystone,is_notable,is_atlas_passive,stat_text,reminder_text",
        "where": "is_keystone=1 OR is_notable=1 OR (ascendancy_class IS NOT NULL AND ascendancy_class != '')",
        "doc_type": "passive_skill",
        "key_field": "name",
    },
    {
        "table": "ascendancy_classes",
        "fields": "_pageName=pagename,name,character_class,flavour_text",
        "doc_type": "ascendancy",
        "key_field": "pagename",
    },
    {
        "table": "augments",
        "fields": "_pageName=pagename,type_name,augment_limit,stat_text,stat_text_bonded",
        "doc_type": "augment",
        "key_field": "pagename",
    },
    {
        "table": "liquid_emotions",
        "fields": "_pageName=pagename,tier,modifier,stat_text",
        "doc_type": "liquid_emotion",
        "key_field": "pagename",
    },
]

class PoE2IngestService:
    def __init__(self, db: PoE2Database, embedder: EmbeddingService, settings: Settings) -> None:
        self.db = db
        self.embedder = embedder
        self.settings = settings
        self._lock = asyncio.Lock()
        self._active_tasks: set[asyncio.Task[Any]] = set()
        self._progress = {
            "running": False,
            "mode": "incremental",
            "phase": "idle",
            "processed_docs": 0,
            "updated_docs": 0,
            "skipped_docs": 0,
            "total_chunks_written": 0,
            "started_at": None,
            "finished_at": None,
            "last_error": None,
        }

    def get_progress(self) -> dict[str, Any]:
        return dict(self._progress)

    def start_background_sync(self, mode: str = "incremental", max_pages: int | None = None) -> dict[str, Any]:
        if self._progress["running"] or self._lock.locked():
            return {"status": "already_running", "progress": self.get_progress()}

        self._progress["running"] = True
        self._progress["mode"] = mode
        self._progress["phase"] = "queued"
        task = asyncio.create_task(self.run_sync(mode=mode, max_pages=max_pages))
        self._active_tasks.add(task)
        task.add_done_callback(self._active_tasks.discard)
        return {"status": "started", "progress": self.get_progress()}

    async def _http_get_with_retry(self, client: httpx.AsyncClient, params: dict[str, Any]) -> dict[str, Any]:
        url = self.settings.wiki_api_url
        for attempt in range(3):
            try:
                await asyncio.sleep(0.12) # polite rate limiting
                response = await client.get(url, params=params)
                if response.status_code == 429 or response.status_code >= 500:
                    if attempt < 2:
                        await asyncio.sleep(2 ** attempt)
                        continue
                response.raise_for_status()
                return response.json()
            except Exception as e:
                if attempt == 2:
                    raise e
                await asyncio.sleep(2 ** attempt)
        return {}

    async def run_sync(self, mode: str = "incremental", max_pages: int | None = None) -> dict[str, Any]:
        async with self._lock:
            self._progress = {
                "running": True,
                "mode": mode,
                "phase": "initializing",
                "processed_docs": 0,
                "updated_docs": 0,
                "skipped_docs": 0,
                "total_chunks_written": 0,
                "started_at": datetime.now(timezone.utc).isoformat(),
                "finished_at": None,
                "last_error": None,
            }

            try:
                stats = await asyncio.to_thread(self.db.get_stats)
                total_docs = stats.get("total_documents", 0)
                wiki_count = stats.get("by_doc_type", {}).get("wiki_article", 0)

                async with httpx.AsyncClient(
                    timeout=30.0,
                    headers={"User-Agent": self.settings.wiki_user_agent},
                    follow_redirects=True,
                ) as client:
                    # 1. Cargo Ingestion Phase (run on full sync, empty DB, or incremental Cargo hash-delta check)
                    self._progress["phase"] = "cargo_ingestion"
                    await self._ingest_cargo_tables(client, max_pages)

                    # 2. Wiki Articles Ingestion Phase
                    self._progress["phase"] = "wiki_ingestion"
                    if mode == "incremental" and wiki_count > 0:
                        await self._ingest_recent_changes(client, max_pages)
                    else:
                        await self._ingest_all_wiki_articles(client, max_pages)

                    # Sync state
                    now_str = datetime.now(timezone.utc).isoformat()
                    if mode == "full":
                        await asyncio.to_thread(self.db.set_sync_state, "last_full_sync", now_str)
                    else:
                        await asyncio.to_thread(self.db.set_sync_state, "last_incremental_sync", now_str)

                self._progress["phase"] = "completed"
                self._progress["running"] = False
                self._progress["finished_at"] = datetime.now(timezone.utc).isoformat()
            except Exception as e:
                logger.exception("Error during sync")
                self._progress["phase"] = "error"
                self._progress["running"] = False
                self._progress["last_error"] = str(e)
                self._progress["finished_at"] = datetime.now(timezone.utc).isoformat()

            return self.get_progress()

    async def _ingest_cargo_tables(self, client: httpx.AsyncClient, max_pages: int | None) -> None:
        existing_hashes = await asyncio.to_thread(self.db.get_doc_hashes, "cargo")

        for table_cfg in CARGO_TABLES:
            table_name = table_cfg["table"]
            fields = table_cfg["fields"]
            doc_type = table_cfg["doc_type"]
            where = table_cfg.get("where")

            offset = 0
            table_records_grouped: dict[str, list[dict[str, Any]]] = {}

            while True:
                params = {
                    "action": "cargoquery",
                    "format": "json",
                    "tables": table_name,
                    "fields": fields,
                    "limit": 500,
                    "offset": offset,
                }
                if where:
                    params["where"] = where

                data = await self._http_get_with_retry(client, params)
                if "error" in data:
                    logger.warning("Cargo query error on table %s: %s", table_name, data["error"])
                    break
                cargoquery = data.get("cargoquery", [])
                if not cargoquery:
                    break

                for row in cargoquery:
                    raw_title = row.get("title", {})
                    norm_row = {
                        k.strip().lstrip("_").replace(" ", "_").lower(): v
                        for k, v in raw_title.items()
                        if v is not None and str(v).strip() != ""
                    }
                    if not norm_row:
                        continue

                    pagename = norm_row.get("pagename") or norm_row.get("name") or "unknown"
                    pagename_clean = str(pagename).strip().replace(" ", "_")

                    if doc_type == "item":
                        doc_key = f"cargo:item:{pagename_clean}"
                    elif doc_type == "skill_gem":
                        doc_key = f"cargo:skill_gem:{pagename_clean}"
                    elif doc_type == "skill":
                        skill_id = norm_row.get("skill_id", "1")
                        doc_key = f"cargo:skill:{pagename_clean}:{skill_id}"
                    elif doc_type == "passive_skill":
                        skill_name = norm_row.get("name", pagename_clean)
                        doc_key = f"cargo:passive:{pagename_clean}:{str(skill_name).strip().replace(' ', '_')}"
                    elif doc_type == "ascendancy":
                        asc_name = norm_row.get("pagename") or norm_row.get("name", pagename_clean)
                        doc_key = f"cargo:ascendancy:{str(asc_name).strip().replace(' ', '_')}"
                    elif doc_type == "augment":
                        doc_key = f"cargo:augment:{pagename_clean}"
                    elif doc_type == "liquid_emotion":
                        doc_key = f"cargo:emotion:{pagename_clean}"
                    else:
                        doc_key = f"cargo:{doc_type}:{pagename_clean}"

                    if doc_key not in table_records_grouped:
                        table_records_grouped[doc_key] = []
                    table_records_grouped[doc_key].append(norm_row)

                if len(cargoquery) < 500:
                    break
                offset += 500
                if max_pages and offset >= max_pages * 10:
                    break

            # Process grouped records with multi-doc batch embedding for high CPU throughput
            pending_items: list[tuple[dict[str, Any], list[dict[str, Any]]]] = []
            pending_chunk_count = 0

            async def flush_cargo_batch() -> None:
                nonlocal pending_items, pending_chunk_count
                if not pending_items:
                    return
                all_texts = [c["content"] for _, chs in pending_items for c in chs]
                all_vecs = await asyncio.to_thread(self.embedder.embed_passages, all_texts)
                idx = 0
                for d_obj, chs in pending_items:
                    n = len(chs)
                    vecs = all_vecs[idx : idx + n]
                    idx += n
                    await asyncio.to_thread(self.db.upsert_document_with_chunks, d_obj, chs, vecs)
                    self._progress["updated_docs"] += 1
                    self._progress["total_chunks_written"] += n
                pending_items = []
                pending_chunk_count = 0

            table_count = 0
            for doc_key, rows in table_records_grouped.items():
                self._progress["processed_docs"] += 1
                table_count += 1
                raw_page = str(rows[0].get("pagename") or "").replace("_", " ").strip()
                if doc_type == "ascendancy":
                    title = raw_page or str(rows[0].get("name") or doc_key.split(":")[-1]).replace("_", " ").strip()
                else:
                    title = str(rows[0].get("name") or rows[0].get("active_skill_name") or raw_page or doc_key.split(":")[-1]).replace("_", " ").strip()
                page_for_url = str(rows[0].get("main_page") or raw_page or title).replace("_", " ").strip()

                # Format clean Markdown Fact Card
                card_lines = [f"# {title}", f"**Type**: {doc_type}"]
                if raw_page and raw_page.lower() != title.lower():
                    card_lines.append(f"**Wiki Page**: {raw_page}")
                combined_metadata: dict[str, Any] = {}

                for variant_idx, r in enumerate(rows):
                    if len(rows) > 1:
                        card_lines.append(f"\n## Variant {variant_idx + 1}")
                    combined_metadata.update(r)
                    for k, v in r.items():
                        if k in ("pagename", "name"):
                            continue
                        cleaned_val = clean_cargo_text(str(v))
                        if cleaned_val:
                            card_lines.append(f"- **{k.replace('_', ' ').title()}**: {cleaned_val}")

                markdown = "\n".join(card_lines) + "\n"
                content_hash = hashlib.sha256(markdown.encode("utf-8")).hexdigest()

                if existing_hashes.get(doc_key) == content_hash:
                    self._progress["skipped_docs"] += 1
                    if max_pages and table_count >= max_pages:
                        break
                    continue

                url = f"{self.settings.wiki_base_url}{urllib.parse.quote(page_for_url.replace(' ', '_'), safe='/:()')}"
                chunks = chunk_markdown(title, url, doc_type, markdown)
                if not chunks:
                    if max_pages and table_count >= max_pages:
                        break
                    continue

                doc = {
                    "doc_key": doc_key,
                    "source_type": "cargo",
                    "doc_type": doc_type,
                    "title": title,
                    "url": url,
                    "full_markdown": markdown,
                    "metadata": combined_metadata,
                    "rev_id": None,
                    "content_hash": content_hash,
                }
                pending_items.append((doc, chunks))
                pending_chunk_count += len(chunks)
                if pending_chunk_count >= 64:
                    await flush_cargo_batch()

                if max_pages and table_count >= max_pages:
                    break

            await flush_cargo_batch()

    async def _ingest_all_wiki_articles(self, client: httpx.AsyncClient, max_pages: int | None) -> None:
        existing_hashes = await asyncio.to_thread(self.db.get_doc_hashes, "wiki")
        continue_params: dict[str, Any] = {}
        processed_count = 0
        seen_titles: set[str] = set()
        pending_items: list[tuple[dict[str, Any], list[dict[str, Any]]]] = []
        pending_chunk_count = 0

        async def flush_wiki_batch() -> None:
            nonlocal pending_items, pending_chunk_count
            if not pending_items:
                return
            all_texts = [c["content"] for _, chs in pending_items for c in chs]
            all_vecs = await asyncio.to_thread(self.embedder.embed_passages, all_texts)
            idx = 0
            for d_obj, chs in pending_items:
                n = len(chs)
                vecs = all_vecs[idx : idx + n]
                idx += n
                await asyncio.to_thread(self.db.upsert_document_with_chunks, d_obj, chs, vecs)
                self._progress["updated_docs"] += 1
                self._progress["total_chunks_written"] += n
            pending_items = []
            pending_chunk_count = 0

        while True:
            params: dict[str, Any] = {
                "action": "query",
                "generator": "allpages",
                "gapnamespace": 0,
                "gapfilterredir": "nonredirects",
                "gaplimit": 50,
                "prop": "revisions",
                "rvprop": "ids|timestamp|content",
                "rvslots": "main",
                "formatversion": 2,
                "format": "json",
            }
            params.update(continue_params)

            data = await self._http_get_with_retry(client, params)
            query = data.get("query", {})
            pages = query.get("pages", [])

            if not pages:
                break

            for page in pages:
                title = page.get("title")
                if not title or title in seen_titles:
                    continue

                revisions = page.get("revisions", [])
                if not revisions:
                    continue

                seen_titles.add(title)
                rev = revisions[0]
                rev_id = rev.get("revid")
                slots = rev.get("slots", {})
                wikitext = slots.get("main", {}).get("content") or rev.get("content", "")

                if not wikitext or is_redirect_wikitext(wikitext):
                    continue

                processed_count += 1
                self._progress["processed_docs"] += 1

                markdown = clean_wikitext_to_markdown(title, wikitext)
                content_hash = hashlib.sha256(markdown.encode("utf-8")).hexdigest()
                doc_key = f"wiki:{title}"

                if existing_hashes.get(doc_key) == content_hash:
                    self._progress["skipped_docs"] += 1
                    if max_pages and processed_count >= max_pages:
                        await flush_wiki_batch()
                        return
                    continue

                url = f"{self.settings.wiki_base_url}{urllib.parse.quote(title.replace(' ', '_'), safe='/:()')}"
                chunks = chunk_markdown(title, url, "wiki_article", markdown)
                if not chunks:
                    if max_pages and processed_count >= max_pages:
                        await flush_wiki_batch()
                        return
                    continue

                doc = {
                    "doc_key": doc_key,
                    "source_type": "wiki",
                    "doc_type": "wiki_article",
                    "title": title,
                    "url": url,
                    "full_markdown": markdown,
                    "metadata": {"rev_id": rev_id},
                    "rev_id": rev_id,
                    "content_hash": content_hash,
                }
                pending_items.append((doc, chunks))
                pending_chunk_count += len(chunks)
                if pending_chunk_count >= 64:
                    await flush_wiki_batch()

                if max_pages and processed_count >= max_pages:
                    await flush_wiki_batch()
                    return

            continue_data = data.get("continue")
            if not continue_data:
                break
            continue_params = dict(continue_data)

        await flush_wiki_batch()

    async def _ingest_recent_changes(self, client: httpx.AsyncClient, max_pages: int | None) -> None:
        params = {
            "action": "query",
            "list": "recentchanges",
            "rcnamespace": 0,
            "rclimit": 500,
            "rcprop": "title|ids|timestamp",
            "rctype": "edit|new",
            "format": "json",
        }
        data = await self._http_get_with_retry(client, params)
        rc = data.get("query", {}).get("recentchanges", [])
        
        titles = []
        seen_titles = set()
        for entry in rc:
            t = entry.get("title")
            if t and t not in seen_titles:
                seen_titles.add(t)
                titles.append(t)

        if max_pages:
            titles = titles[:max_pages]

        if not titles:
            return

        existing_hashes = await asyncio.to_thread(self.db.get_doc_hashes, "wiki")

        # Fetch revisions in batches of 50
        for i in range(0, len(titles), 50):
            batch_titles = titles[i:i+50]
            titles_str = "|".join(batch_titles)

            rev_params = {
                "action": "query",
                "titles": titles_str,
                "prop": "revisions",
                "rvprop": "ids|timestamp|content",
                "rvslots": "main",
                "formatversion": 2,
                "format": "json",
            }
            rev_data = await self._http_get_with_retry(client, rev_params)
            pages = rev_data.get("query", {}).get("pages", [])

            for page in pages:
                title = page.get("title")
                if not title or page.get("missing"):
                    continue

                revisions = page.get("revisions", [])
                if not revisions:
                    continue

                rev = revisions[0]
                rev_id = rev.get("revid")
                slots = rev.get("slots", {})
                wikitext = slots.get("main", {}).get("content") or rev.get("content", "")

                if not wikitext or is_redirect_wikitext(wikitext):
                    continue

                self._progress["processed_docs"] += 1
                markdown = clean_wikitext_to_markdown(title, wikitext)
                content_hash = hashlib.sha256(markdown.encode("utf-8")).hexdigest()
                doc_key = f"wiki:{title}"

                if existing_hashes.get(doc_key) == content_hash:
                    self._progress["skipped_docs"] += 1
                    continue

                url = f"{self.settings.wiki_base_url}{urllib.parse.quote(title.replace(' ', '_'), safe='/:()')}"
                chunks = chunk_markdown(title, url, "wiki_article", markdown)
                if not chunks:
                    continue

                texts = [c["content"] for c in chunks]
                vectors = await asyncio.to_thread(self.embedder.embed_passages, texts)

                doc = {
                    "doc_key": doc_key,
                    "source_type": "wiki",
                    "doc_type": "wiki_article",
                    "title": title,
                    "url": url,
                    "full_markdown": markdown,
                    "metadata": {"rev_id": rev_id},
                    "rev_id": rev_id,
                    "content_hash": content_hash,
                }

                await asyncio.to_thread(self.db.upsert_document_with_chunks, doc, chunks, vectors)
                self._progress["updated_docs"] += 1
                self._progress["total_chunks_written"] += len(chunks)

    async def fetch_live_wiki_page(self, title_or_query: str, index_on_fly: bool = True) -> dict[str, Any]:
        async with httpx.AsyncClient(
            timeout=30.0,
            headers={"User-Agent": self.settings.wiki_user_agent},
            follow_redirects=True,
        ) as client:
            # 1. Try exact/normalized fetch with redirects=1
            params = {
                "action": "query",
                "redirects": 1,
                "titles": title_or_query,
                "prop": "revisions",
                "rvprop": "ids|timestamp|content",
                "rvslots": "main",
                "formatversion": 2,
                "format": "json",
            }
            data = await self._http_get_with_retry(client, params)
            pages = data.get("query", {}).get("pages", [])

            page = pages[0] if pages else {}
            if page and not page.get("missing"):
                title = page.get("title", title_or_query)
                revisions = page.get("revisions", [])
                if revisions:
                    rev = revisions[0]
                    rev_id = rev.get("revid")
                    wikitext = rev.get("slots", {}).get("main", {}).get("content") or rev.get("content", "")
                    if wikitext and not is_redirect_wikitext(wikitext):
                        markdown = clean_wikitext_to_markdown(title, wikitext)
                        url = f"{self.settings.wiki_base_url}{urllib.parse.quote(title.replace(' ', '_'), safe='/:()')}"
                        indexed = False

                        if index_on_fly:
                            content_hash = hashlib.sha256(markdown.encode("utf-8")).hexdigest()
                            doc_key = f"wiki:{title}"
                            chunks = chunk_markdown(title, url, "wiki_article", markdown)
                            if chunks:
                                texts = [c["content"] for c in chunks]
                                vectors = await asyncio.to_thread(self.embedder.embed_passages, texts)
                                doc = {
                                    "doc_key": doc_key,
                                    "source_type": "wiki",
                                    "doc_type": "wiki_article",
                                    "title": title,
                                    "url": url,
                                    "full_markdown": markdown,
                                    "metadata": {"rev_id": rev_id},
                                    "rev_id": rev_id,
                                    "content_hash": content_hash,
                                }
                                await asyncio.to_thread(self.db.upsert_document_with_chunks, doc, chunks, vectors)
                                indexed = True

                        return {
                            "found": True,
                            "title": title,
                            "url": url,
                            "markdown": markdown,
                            "indexed": indexed,
                        }

            # 2. If missing, run search
            search_params = {
                "action": "query",
                "list": "search",
                "srsearch": title_or_query,
                "srlimit": 3,
                "format": "json",
            }
            search_data = await self._http_get_with_retry(client, search_params)
            search_results = search_data.get("query", {}).get("search", [])

            if not search_results:
                return {"found": False, "query": title_or_query}

            top_title = search_results[0].get("title")
            if not top_title:
                return {"found": False, "query": title_or_query}

            # Fetch revision for top search hit
            params["titles"] = top_title
            data = await self._http_get_with_retry(client, params)
            pages = data.get("query", {}).get("pages", [])
            page = pages[0] if pages else {}

            if page and not page.get("missing"):
                title = page.get("title", top_title)
                revisions = page.get("revisions", [])
                if revisions:
                    rev = revisions[0]
                    rev_id = rev.get("revid")
                    wikitext = rev.get("slots", {}).get("main", {}).get("content") or rev.get("content", "")
                    if wikitext and not is_redirect_wikitext(wikitext):
                        markdown = clean_wikitext_to_markdown(title, wikitext)
                        url = f"{self.settings.wiki_base_url}{urllib.parse.quote(title.replace(' ', '_'), safe='/:()')}"
                        indexed = False

                        if index_on_fly:
                            content_hash = hashlib.sha256(markdown.encode("utf-8")).hexdigest()
                            doc_key = f"wiki:{title}"
                            chunks = chunk_markdown(title, url, "wiki_article", markdown)
                            if chunks:
                                texts = [c["content"] for c in chunks]
                                vectors = await asyncio.to_thread(self.embedder.embed_passages, texts)
                                doc = {
                                    "doc_key": doc_key,
                                    "source_type": "wiki",
                                    "doc_type": "wiki_article",
                                    "title": title,
                                    "url": url,
                                    "full_markdown": markdown,
                                    "metadata": {"rev_id": rev_id},
                                    "rev_id": rev_id,
                                    "content_hash": content_hash,
                                }
                                await asyncio.to_thread(self.db.upsert_document_with_chunks, doc, chunks, vectors)
                                indexed = True

                        return {
                            "found": True,
                            "title": title,
                            "url": url,
                            "markdown": markdown,
                            "indexed": indexed,
                        }

        return {"found": False, "query": title_or_query}
