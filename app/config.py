from dataclasses import dataclass
from pathlib import Path
import os
from dotenv import load_dotenv

@dataclass(slots=True)
class Settings:
    database_url: str
    port: int
    mcp_access_token: str
    app_access_pin: str
    embedding_model: str
    embedding_dim: int
    fastembed_cache_path: str
    wiki_api_url: str
    wiki_base_url: str
    wiki_user_agent: str
    sync_cron_hour: int
    auto_sync_on_empty: bool
    public_funnel_base_url: str
    data_dir: Path

def load_settings() -> Settings:
    load_dotenv()
    return Settings(
        database_url=os.getenv("DATABASE_URL", "postgresql://poe2:poe2rag@poe2-pgvector:5432/poe2wiki"),
        port=int(os.getenv("PORT", "8088")),
        mcp_access_token=os.getenv("MCP_ACCESS_TOKEN", ""),
        app_access_pin=os.getenv("APP_ACCESS_PIN", ""),
        embedding_model=os.getenv("EMBEDDING_MODEL", "BAAI/bge-small-en-v1.5"),
        embedding_dim=int(os.getenv("EMBEDDING_DIM", "384")),
        fastembed_cache_path=os.getenv("FASTEMBED_CACHE_PATH", "/app/data/fastembed_cache"),
        wiki_api_url=os.getenv("WIKI_API_URL", "https://www.poe2wiki.net/w/api.php"),
        wiki_base_url=os.getenv("WIKI_BASE_URL", "https://www.poe2wiki.net/wiki/"),
        wiki_user_agent=os.getenv("WIKI_USER_AGENT", "PoE2PersonalRAG/1.0 (self-hosted personal MCP knowledge base)"),
        sync_cron_hour=int(os.getenv("SYNC_CRON_HOUR", "4")),
        auto_sync_on_empty=os.getenv("AUTO_SYNC_ON_EMPTY", "1") == "1",
        public_funnel_base_url=os.getenv("PUBLIC_FUNNEL_BASE_URL", "https://your-host.ts.net"),
        data_dir=Path(os.getenv("DATA_DIR", "./data")),
    )
