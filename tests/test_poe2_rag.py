from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from unittest.mock import MagicMock
from app.wikitext_cleaner import (
    clean_cargo_text,
    is_redirect_wikitext,
    clean_wikitext_to_markdown,
    chunk_markdown
)
from app.config import Settings
from app.main import create_app

def test_clean_cargo_text():
    assert clean_cargo_text("Hello &amp; world") == "Hello & world"
    assert clean_cargo_text(None) == ""
    assert clean_cargo_text("   trimmed   ") == "trimmed"

def test_is_redirect_wikitext():
    assert is_redirect_wikitext("#REDIRECT [[Chaos Inoculation]]") == "Chaos Inoculation"
    assert is_redirect_wikitext("  #redirect [[Energy Shield]]  ") == "Energy Shield"
    assert is_redirect_wikitext("Regular wikitext about spark") is None

def test_clean_wikitext_to_markdown():
    wikitext = (
        "=== Section 1 ===\n"
        "{{Infobox item\n| name = Test Item\n| rarity = Unique\n}}\n"
        "{| class=\"wikitable\"\n! Level !! Damage\n|-\n| 1 || 10-20\n|}\n"
        "This is a test [[Spark|Spark Skill]].\n[[Category:Gems]]"
    )
    md = clean_wikitext_to_markdown("Test Page", wikitext)
    assert "Test Item" in md
    assert "Unique" in md
    assert "Spark Skill" in md
    assert "| Level | Damage |" in md
    assert "| 1 | 10-20 |" in md

def test_chunk_markdown():
    chunks = chunk_markdown("Spark", "https://poe2wiki.net/wiki/Spark", "skill", "Line 1\nLine 2", max_chars=1600, overlap_chars=200)
    assert len(chunks) > 0
    assert chunks[0]["chunk_index"] == 0
    assert "[PoE 2 | skill | Spark]" in chunks[0]["content"]

class FakeDB:
    def __init__(self):
        self._builds = {}
    def init_schema(self):
        pass
    def close(self):
        pass
    def get_stats(self):
        return {
            "total_documents": 10,
            "total_chunks": 25,
            "by_doc_type": {"wiki_article": 5, "item": 5},
            "db_size_pretty": "1.2 MB",
            "sync_state": {}
        }
    def hybrid_search(self, query, query_embedding, doc_type=None, top_k=8):
        return [{
            "doc_key": "wiki:Spark",
            "doc_type": "wiki_article",
            "title": "Spark",
            "section": "Overview",
            "url": "https://www.poe2wiki.net/wiki/Spark",
            "content": "[PoE 2 | wiki_article | Spark > Overview]\nSpark fires projectiles.",
            "metadata": {},
            "rrf_score": 0.05,
            "vector_similarity": 0.85,
            "fts_rank": 0.5,
            "title_similarity": 1.0
        }]
    def get_page_details(self, title):
        if title == "Spark":
            return {"title": "Spark", "url": "https://www.poe2wiki.net/wiki/Spark", "wiki_article": "Spark description", "cargo_records": []}
        return None
    def search_entities(self, name_query, doc_type=None, limit=10):
        return [{"doc_key": "wiki:Spark", "doc_type": "wiki_article", "title": "Spark", "url": "url", "summary": "sum", "metadata": {}, "score": 1.0}]

    def upsert_build(self, build: dict):
        slug = build["slug"]
        self._builds[slug] = dict(build)
        self._builds[slug]["updated_at"] = "2026-12-13T00:00:00Z"
        return {
            "slug": slug,
            "title": build.get("title"),
            "character_class": build.get("character_class"),
            "ascendancy": build.get("ascendancy"),
            "league": build.get("league", "1.0"),
            "summary": build.get("summary", ""),
            "updated_at": "2026-12-13T00:00:00Z"
        }

    def list_builds(self):
        res = []
        for slug, b in self._builds.items():
            res.append({
                "slug": slug,
                "title": b.get("title"),
                "character_class": b.get("character_class"),
                "ascendancy": b.get("ascendancy"),
                "league": b.get("league", "1.0"),
                "summary": b.get("summary", ""),
                "updated_at": b.get("updated_at", "2026-12-13T00:00:00Z")
            })
        return res

    def get_build(self, slug: str):
        b = self._builds.get(slug)
        if not b:
            return None
        res = dict(b)
        return res

    def delete_build(self, slug: str):
        if slug in self._builds:
            del self._builds[slug]
            return True
        return False

class FakeEmbedder:
    def __init__(self, dim=384):
        self._dim = dim
    @property
    def dim(self):
        return self._dim
    def embed_passages(self, texts):
        return [[0.1] * self._dim for _ in texts]
    def embed_query(self, query):
        return [0.1] * self._dim

class FakeIngest:
    def get_progress(self):
        return {
            "running": False,
            "mode": "incremental",
            "phase": "idle",
            "processed_docs": 10,
            "updated_docs": 0,
            "skipped_docs": 10,
            "total_chunks_written": 25,
            "started_at": None,
            "finished_at": None,
            "last_error": None
        }
    def start_background_sync(self, mode="incremental", max_pages=None):
        return {"status": "started"}

@pytest.fixture
def client():
    settings = Settings(
        database_url="postgresql://test:test@localhost:5432/test",
        port=8088,
        mcp_access_token="testtoken123",
        app_access_pin="",
        embedding_model="BAAI/bge-small-en-v1.5",
        embedding_dim=384,
        fastembed_cache_path="/tmp/cache",
        wiki_api_url="https://www.poe2wiki.net/w/api.php",
        wiki_base_url="https://www.poe2wiki.net/wiki/",
        wiki_user_agent="TestAgent",
        sync_cron_hour=4,
        auto_sync_on_empty=False,
        public_funnel_base_url="https://your-host.ts.net",
        data_dir=Path("/tmp/data")
    )
    app = create_app(
        custom_settings=settings,
        enable_background=False,
        db=FakeDB(),
        embedder=FakeEmbedder(),
        ingest=FakeIngest()
    )
    with TestClient(app) as c:
        yield c

def test_api_health(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"ok": True}

def test_api_status(client):
    res = client.get("/api/status")
    assert res.status_code == 200
    data = res.json()
    assert "stats" in data
    assert "sync" in data
    assert "config" in data

def test_api_search(client):
    res = client.post("/api/search", json={"query": "Spark", "doc_type": None, "top_k": 5})
    assert res.status_code == 200
    data = res.json()
    assert "results" in data
    assert len(data["results"]) == 1

def test_api_search_empty_query_400(client):
    res = client.post("/api/search", json={"query": "   ", "doc_type": None})
    assert res.status_code == 400

def test_mcp_options(client):
    res = client.options("/poe2-mcp/testtoken123")
    assert res.status_code == 204
    assert res.headers.get("access-control-allow-origin") == "*"

def test_mcp_get_method_not_allowed(client):
    res = client.get("/poe2-mcp/testtoken123")
    assert res.status_code == 405
    assert res.headers.get("access-control-allow-origin") == "*"

def test_mcp_unauthorized(client):
    res = client.post("/poe2-mcp/wrongtoken", json={"jsonrpc": "2.0", "id": 1, "method": "initialize"})
    assert res.status_code == 401
    assert res.headers.get("access-control-allow-origin") == "*"

def test_mcp_bearer_on_sse_subpath(client):
    payload = {
        "jsonrpc": "2.0",
        "id": 9,
        "method": "tools/call",
        "params": {
            "name": "search_poe2_wiki",
            "arguments": {"query": "Spark", "top_k": 2}
        }
    }
    res = client.post(
        "/poe2-mcp/sse",
        headers={"Authorization": "Bearer testtoken123"},
        json=payload,
    )
    assert res.status_code == 200
    data = res.json()
    assert "result" in data

def test_mcp_initialize(client):
    payload = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "initialize",
        "params": {
            "protocolVersion": "2024-11-05",
            "capabilities": {},
            "clientInfo": {"name": "test", "version": "1.0"}
        }
    }
    res = client.post("/poe2-mcp/testtoken123", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["result"]["serverInfo"]["name"] == "poe2-wiki-rag"

def test_mcp_tools_list(client):
    payload = {
        "jsonrpc": "2.0",
        "id": 2,
        "method": "tools/list",
        "params": {}
    }
    res = client.post("/poe2-mcp/testtoken123", json=payload)
    assert res.status_code == 200
    data = res.json()
    tools = data["result"]["tools"]
    tool_names = [t["name"] for t in tools]
    assert "search_poe2_wiki" in tool_names
    assert "get_poe2_page" in tool_names
    assert "search_poe2_entities" in tool_names
    assert "live_poe2_wiki_lookup" in tool_names
    assert "poe2_rag_status" in tool_names
    assert "list_poe2_builds" in tool_names
    assert "save_poe2_build" in tool_names

def test_builds_crud_api(client):
    # 1. List builds includes seeded build(s)
    res = client.get("/api/builds")
    assert res.status_code == 200
    initial_builds = res.json()["builds"]
    initial_count = len(initial_builds)
    assert any(b["slug"] == "stormweaver-spark-comet-leveling" for b in initial_builds)

    # 2. Post build
    build_data = {
        "slug": "stormweaver-spark",
        "title": "Stormweaver Spark",
        "character_class": "Sorceress",
        "ascendancy": "Stormweaver",
        "league": "1.0",
        "summary": "Great leveling build",
        "acts": []
    }
    res = client.post("/api/builds", json=build_data)
    assert res.status_code == 200
    data = res.json()
    assert data["slug"] == "stormweaver-spark"

    # 3. Get build by slug
    res = client.get("/api/builds/stormweaver-spark")
    assert res.status_code == 200
    assert res.json()["title"] == "Stormweaver Spark"

    # 4. List builds
    res = client.get("/api/builds")
    assert res.status_code == 200
    assert len(res.json()["builds"]) == initial_count + 1

    # 5. Delete build
    res = client.delete("/api/builds/stormweaver-spark")
    assert res.status_code == 200
    assert res.json() == {"deleted": True, "slug": "stormweaver-spark"}

    # 6. Get 404
    res = client.get("/api/builds/stormweaver-spark")
    assert res.status_code == 404

    # 7. Invalid slug returns 400
    bad_build = dict(build_data, slug="bad slug/xss'!")
    res = client.post("/api/builds", json=bad_build)
    assert res.status_code == 400

def test_mcp_save_and_list_builds(client):
    save_payload = {
        "jsonrpc": "2.0",
        "id": 20,
        "method": "tools/call",
        "params": {
            "name": "save_poe2_build",
            "arguments": {
                "slug": "mcp-test-build",
                "title": "MCP Test Build",
                "character_class": "Sorceress",
                "ascendancy": "Stormweaver",
                "league": "1.0",
                "summary": "Saved over MCP",
                "payload": {"acts": []}
            }
        }
    }
    res = client.post("/poe2-mcp/testtoken123", json=save_payload)
    assert res.status_code == 200
    assert "mcp-test-build" in res.text

    list_payload = {
        "jsonrpc": "2.0",
        "id": 21,
        "method": "tools/call",
        "params": {"name": "list_poe2_builds", "arguments": {}}
    }
    res2 = client.post("/poe2-mcp/testtoken123", json=list_payload)
    assert res2.status_code == 200
    assert "mcp-test-build" in res2.text
