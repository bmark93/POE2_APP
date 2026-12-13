import logging
import math
import threading
from typing import Any, Optional

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

logger = logging.getLogger(__name__)

class PoE2Database:
    def __init__(self, database_url: str, embedding_dim: int = 384) -> None:
        self.database_url = database_url
        self.embedding_dim = embedding_dim
        self._pool: Optional[ConnectionPool] = None
        self._pool_lock = threading.Lock()

    @property
    def pool(self) -> ConnectionPool:
        if self._pool is None:
            with self._pool_lock:
                if self._pool is None:
                    self._pool = ConnectionPool(
                        conninfo=self.database_url,
                        min_size=1,
                        max_size=8,
                        kwargs={"row_factory": dict_row},
                        open=True,
                    )
        return self._pool

    def close(self) -> None:
        with self._pool_lock:
            if self._pool is not None:
                self._pool.close()
                self._pool = None

    def _format_vector(self, vec: list[float]) -> str:
        if len(vec) != self.embedding_dim:
            raise ValueError(f"Expected vector of dim {self.embedding_dim}, got {len(vec)}")
        vals = []
        for x in vec:
            fx = float(x)
            if not math.isfinite(fx):
                fx = 0.0
            vals.append(f"{fx:.6f}")
        return "[" + ",".join(vals) + "]"

    def init_schema(self) -> None:
        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute("CREATE EXTENSION IF NOT EXISTS vector;")
                cur.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm;")
                
                cur.execute("""
                    CREATE TABLE IF NOT EXISTS poe2_documents (
                        doc_key TEXT PRIMARY KEY,
                        source_type TEXT NOT NULL,
                        doc_type TEXT NOT NULL,
                        title TEXT NOT NULL,
                        url TEXT NOT NULL,
                        full_markdown TEXT NOT NULL,
                        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
                        rev_id BIGINT,
                        content_hash TEXT NOT NULL,
                        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
                    );
                """)

                cur.execute(f"""
                    CREATE TABLE IF NOT EXISTS poe2_chunks (
                        id SERIAL PRIMARY KEY,
                        doc_key TEXT NOT NULL REFERENCES poe2_documents(doc_key) ON DELETE CASCADE,
                        chunk_index INT NOT NULL,
                        section TEXT NOT NULL DEFAULT '',
                        content TEXT NOT NULL,
                        metadata JSONB NOT NULL DEFAULT '{{}}'::jsonb,
                        embedding VECTOR({int(self.embedding_dim)}),
                        tsv TSVECTOR GENERATED ALWAYS AS (to_tsvector('english', content)) STORED
                    );
                """)

                cur.execute("""
                    CREATE TABLE IF NOT EXISTS poe2_sync_state (
                        key TEXT PRIMARY KEY,
                        value TEXT NOT NULL,
                        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
                    );
                """)

                cur.execute("""
                    CREATE TABLE IF NOT EXISTS poe2_builds (
                        slug TEXT PRIMARY KEY,
                        title TEXT NOT NULL,
                        character_class TEXT NOT NULL,
                        ascendancy TEXT NOT NULL,
                        league TEXT NOT NULL DEFAULT '1.0',
                        summary TEXT NOT NULL DEFAULT '',
                        payload JSONB NOT NULL,
                        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
                        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
                    );
                """)

                # Indexes
                cur.execute("CREATE INDEX IF NOT EXISTS idx_chunks_doc_key ON poe2_chunks(doc_key);")
                cur.execute("CREATE INDEX IF NOT EXISTS idx_docs_doc_type ON poe2_documents(doc_type);")
                cur.execute("CREATE INDEX IF NOT EXISTS idx_chunks_tsv ON poe2_chunks USING gin(tsv);")
                cur.execute("CREATE INDEX IF NOT EXISTS idx_docs_title_trgm ON poe2_documents USING gin(title gin_trgm_ops);")
                cur.execute("""
                    CREATE INDEX IF NOT EXISTS idx_chunks_embedding_hnsw 
                    ON poe2_chunks USING hnsw (embedding vector_cosine_ops)
                    WITH (m = 16, ef_construction = 64);
                """)
            conn.commit()

    def get_doc_hashes(self, source_type: str | None = None) -> dict[str, str]:
        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                if source_type:
                    cur.execute("SELECT doc_key, content_hash FROM poe2_documents WHERE source_type = %s;", (source_type,))
                else:
                    cur.execute("SELECT doc_key, content_hash FROM poe2_documents;")
                rows = cur.fetchall()
                return {row["doc_key"]: row["content_hash"] for row in rows}

    def upsert_document_with_chunks(
        self,
        doc: dict[str, Any],
        chunks: list[dict[str, Any]],
        embeddings: list[list[float]],
    ) -> bool:
        doc_key = doc["doc_key"]
        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO poe2_documents (doc_key, source_type, doc_type, title, url, full_markdown, metadata, rev_id, content_hash, updated_at)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
                    ON CONFLICT (doc_key) DO UPDATE SET
                        source_type = EXCLUDED.source_type,
                        doc_type = EXCLUDED.doc_type,
                        title = EXCLUDED.title,
                        url = EXCLUDED.url,
                        full_markdown = EXCLUDED.full_markdown,
                        metadata = EXCLUDED.metadata,
                        rev_id = EXCLUDED.rev_id,
                        content_hash = EXCLUDED.content_hash,
                        updated_at = CURRENT_TIMESTAMP;
                    """,
                    (
                        doc_key,
                        doc.get("source_type"),
                        doc.get("doc_type"),
                        doc.get("title"),
                        doc.get("url"),
                        doc.get("full_markdown"),
                        Jsonb(doc.get("metadata", {})),
                        doc.get("rev_id"),
                        doc.get("content_hash"),
                    ),
                )

                cur.execute("DELETE FROM poe2_chunks WHERE doc_key = %s;", (doc_key,))

                for i, chunk in enumerate(chunks):
                    vec_str = self._format_vector(embeddings[i]) if i < len(embeddings) else None
                    cur.execute(
                        """
                        INSERT INTO poe2_chunks (doc_key, chunk_index, section, content, metadata, embedding)
                        VALUES (%s, %s, %s, %s, %s, %s::vector);
                        """,
                        (
                            doc_key,
                            chunk.get("chunk_index", i),
                            chunk.get("section", ""),
                            chunk.get("content", ""),
                            Jsonb(chunk.get("metadata", {})),
                            vec_str,
                        ),
                    )
            conn.commit()
        return True

    def delete_document(self, doc_key: str) -> int:
        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM poe2_documents WHERE doc_key = %s;", (doc_key,))
                rowcount = cur.rowcount
            conn.commit()
        return rowcount

    def hybrid_search(
        self,
        query: str,
        query_embedding: list[float],
        doc_type: str | None = None,
        top_k: int = 8,
    ) -> list[dict[str, Any]]:
        clean_query = (query or "").strip()
        if not clean_query or not any(float(x) != 0.0 for x in query_embedding):
            return []
        q_vec_str = self._format_vector(query_embedding)
        clean_doc_type = (doc_type or "").strip() or None

        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                # Enable pgvector 0.8+ HNSW iterative scan so filtered doc_type queries never starve
                cur.execute("SET LOCAL hnsw.iterative_scan = relaxed_order;")

                # 3-way RRF query using named parameters and inner top-K subqueries
                # so PostgreSQL's generic plan always pushes ORDER BY ... LIMIT into HNSW and GIN indexes.
                sql = """
                WITH vector_top AS (
                    SELECT c.id
                    FROM poe2_chunks c
                    JOIN poe2_documents d ON c.doc_key = d.doc_key
                    WHERE c.embedding IS NOT NULL
                      AND (%(doc_type)s::text IS NULL OR d.doc_type = %(doc_type)s::text)
                    ORDER BY c.embedding <=> %(q_vec)s::vector
                    LIMIT 40
                ),
                vector_cte AS (
                    SELECT id, ROW_NUMBER() OVER () AS rank FROM vector_top
                ),
                fts_top AS (
                    SELECT c.id
                    FROM poe2_chunks c
                    JOIN poe2_documents d ON c.doc_key = d.doc_key
                    WHERE websearch_to_tsquery('english', %(query)s) != ''::tsquery
                      AND c.tsv @@ websearch_to_tsquery('english', %(query)s)
                      AND (%(doc_type)s::text IS NULL OR d.doc_type = %(doc_type)s::text)
                    ORDER BY ts_rank_cd(c.tsv, websearch_to_tsquery('english', %(query)s)) DESC
                    LIMIT 40
                ),
                fts_cte AS (
                    SELECT id, ROW_NUMBER() OVER () AS rank FROM fts_top
                ),
                title_top AS (
                    SELECT c.id
                    FROM poe2_chunks c
                    JOIN poe2_documents d ON c.doc_key = d.doc_key
                    WHERE (%(query)s <%% d.title OR word_similarity(%(query)s, d.title) >= 0.35)
                      AND (%(doc_type)s::text IS NULL OR d.doc_type = %(doc_type)s::text)
                    ORDER BY word_similarity(%(query)s, d.title) DESC, c.chunk_index ASC
                    LIMIT 25
                ),
                title_cte AS (
                    SELECT id, ROW_NUMBER() OVER () AS rank FROM title_top
                ),
                combined AS (
                    SELECT id,
                           COALESCE(1.0 / (60 + v.rank), 0.0) AS v_score,
                           COALESCE(1.0 / (60 + f.rank), 0.0) AS f_score,
                           COALESCE(1.0 / (60 + t.rank), 0.0) AS t_score
                    FROM (
                        SELECT id FROM vector_cte
                        UNION
                        SELECT id FROM fts_cte
                        UNION
                        SELECT id FROM title_cte
                    ) all_ids
                    LEFT JOIN vector_cte v USING (id)
                    LEFT JOIN fts_cte f USING (id)
                    LEFT JOIN title_cte t USING (id)
                ),
                scored AS (
                    SELECT id,
                           (v_score + f_score + t_score) AS rrf_score
                    FROM combined
                )
                SELECT
                    d.doc_key,
                    d.doc_type,
                    d.title,
                    c.section,
                    d.url,
                    c.content,
                    c.metadata,
                    s.rrf_score,
                    (1.0 - (c.embedding <=> %(q_vec)s::vector)) AS vector_similarity,
                    CASE
                        WHEN websearch_to_tsquery('english', %(query)s) != ''::tsquery
                        THEN ts_rank_cd(c.tsv, websearch_to_tsquery('english', %(query)s))
                        ELSE 0.0
                    END AS fts_rank,
                    word_similarity(%(query)s, d.title) AS title_similarity
                FROM scored s
                JOIN poe2_chunks c ON s.id = c.id
                JOIN poe2_documents d ON c.doc_key = d.doc_key
                ORDER BY s.rrf_score DESC
                LIMIT %(top_k)s;
                """

                params = {
                    "q_vec": q_vec_str,
                    "doc_type": clean_doc_type,
                    "query": clean_query,
                    "top_k": top_k,
                }

                cur.execute(sql, params)
                rows = cur.fetchall()
                results = []
                for row in rows:
                    results.append({
                        "doc_key": row["doc_key"],
                        "doc_type": row["doc_type"],
                        "title": row["title"],
                        "section": row["section"],
                        "url": row["url"],
                        "content": row["content"],
                        "metadata": row["metadata"],
                        "rrf_score": float(row["rrf_score"]),
                        "vector_similarity": float(row["vector_similarity"]) if row["vector_similarity"] is not None else None,
                        "fts_rank": float(row["fts_rank"]) if row["fts_rank"] is not None else None,
                        "title_similarity": float(row["title_similarity"]) if row["title_similarity"] is not None else None,
                    })
                return results

    def get_page_details(self, title: str) -> dict[str, Any] | None:
        clean_title = (title or "").strip()
        if not clean_title:
            return None
        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                # 1. Exact case-insensitive wiki article match, fallback to trigram similarity
                cur.execute(
                    "SELECT title, url, full_markdown FROM poe2_documents WHERE LOWER(title) = LOWER(%s) AND doc_type = 'wiki_article' LIMIT 1;",
                    (clean_title,),
                )
                wiki_row = cur.fetchone()
                if not wiki_row:
                    cur.execute(
                        """
                        SELECT title, url, full_markdown
                        FROM poe2_documents
                        WHERE doc_type = 'wiki_article' AND similarity(title, %s) >= 0.45
                        ORDER BY similarity(title, %s) DESC
                        LIMIT 1;
                        """,
                        (clean_title, clean_title),
                    )
                    wiki_row = cur.fetchone()

                lookup_title = wiki_row["title"] if wiki_row else clean_title
                lookup_slug = lookup_title.replace(" ", "_")
                escaped_slug = (
                    lookup_slug.replace("\\", "\\\\")
                    .replace("%", "\\%")
                    .replace("_", "\\_")
                )

                # 2. Find cargo records matching this exact title or originating from this exact wiki page
                cur.execute(
                    """
                    SELECT doc_type, title, url, full_markdown as markdown, metadata
                    FROM poe2_documents
                    WHERE doc_type != 'wiki_article'
                      AND (
                          LOWER(title) = LOWER(%s)
                          OR LOWER(COALESCE(metadata->>'pagename', '')) = LOWER(%s)
                          OR doc_key ILIKE %s ESCAPE '\\'
                          OR doc_key ILIKE %s ESCAPE '\\'
                      )
                    ORDER BY doc_type ASC, title ASC
                    LIMIT 25;
                    """,
                    (
                        lookup_title,
                        lookup_title,
                        f"cargo:%:{escaped_slug}",
                        f"cargo:%:{escaped_slug}:%",
                    ),
                )
                cargo_rows = cur.fetchall()

                if not wiki_row and not cargo_rows:
                    return None

                resolved_title = wiki_row["title"] if wiki_row else (cargo_rows[0]["title"] if cargo_rows else clean_title)
                url = wiki_row["url"] if wiki_row else (cargo_rows[0]["url"] if cargo_rows else "")
                wiki_article = wiki_row["full_markdown"] if wiki_row else None

                cargo_records = [
                    {
                        "doc_type": r["doc_type"],
                        "title": r["title"],
                        "markdown": r["markdown"],
                        "metadata": r["metadata"],
                    }
                    for r in cargo_rows
                ]

                return {
                    "title": resolved_title,
                    "url": url,
                    "wiki_article": wiki_article,
                    "cargo_records": cargo_records,
                }

    def search_entities(
        self,
        name_query: str,
        doc_type: str | None = None,
        limit: int = 10,
    ) -> list[dict[str, Any]]:
        clean_doc_type = (doc_type or "").strip() or None
        clean_name = (name_query or "").strip()
        if not clean_name:
            return []
        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                sql = """
                SELECT doc_key, doc_type, title, url, full_markdown, metadata,
                       GREATEST(similarity(%s, title), word_similarity(%s, title)) as score
                FROM poe2_documents
                WHERE (word_similarity(%s, title) >= 0.2 OR title ILIKE %s)
                  AND (%s::text IS NULL OR doc_type = %s::text)
                ORDER BY (LOWER(title) = LOWER(%s)) DESC, (doc_type != 'wiki_article') DESC, score DESC, title ASC
                LIMIT %s;
                """
                cur.execute(
                    sql,
                    (
                        clean_name,
                        clean_name,
                        clean_name,
                        f"%{clean_name}%",
                        clean_doc_type,
                        clean_doc_type,
                        clean_name,
                        limit,
                    ),
                )
                rows = cur.fetchall()
                results = []
                for row in rows:
                    fm = row["full_markdown"] or ""
                    summary = fm[:700]
                    results.append({
                        "doc_key": row["doc_key"],
                        "doc_type": row["doc_type"],
                        "title": row["title"],
                        "url": row["url"],
                        "summary": summary,
                        "metadata": row["metadata"],
                        "score": float(row["score"]),
                    })
                return results

    def get_stats(self) -> dict[str, Any]:
        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT COUNT(*) as cnt FROM poe2_documents;")
                total_documents = cur.fetchone()["cnt"]

                cur.execute("SELECT COUNT(*) as cnt FROM poe2_chunks;")
                total_chunks = cur.fetchone()["cnt"]

                cur.execute("SELECT doc_type, COUNT(*) as cnt FROM poe2_documents GROUP BY doc_type;")
                by_type_rows = cur.fetchall()
                by_doc_type = {row["doc_type"]: row["cnt"] for row in by_type_rows}

                cur.execute("SELECT pg_size_pretty(pg_database_size(current_database())) as sz;")
                db_size_pretty = cur.fetchone()["sz"]

                cur.execute("SELECT key, value FROM poe2_sync_state;")
                sync_rows = cur.fetchall()
                sync_state = {row["key"]: row["value"] for row in sync_rows}

                return {
                    "total_documents": total_documents,
                    "total_chunks": total_chunks,
                    "by_doc_type": by_doc_type,
                    "db_size_pretty": db_size_pretty,
                    "sync_state": sync_state,
                }

    def upsert_build(self, build: dict[str, Any]) -> dict[str, Any]:
        slug = str(build.get("slug") or "").strip()
        title = str(build.get("title") or "").strip()
        character_class = str(build.get("character_class") or "").strip()
        ascendancy = str(build.get("ascendancy") or "").strip()
        league = str(build.get("league") or "1.0").strip()
        summary = str(build.get("summary") or "").strip()
        if not slug or not title:
            raise ValueError("Build slug and title are required.")
        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO poe2_builds (slug, title, character_class, ascendancy, league, summary, payload, updated_at)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, CURRENT_TIMESTAMP)
                    ON CONFLICT (slug) DO UPDATE SET
                        title = EXCLUDED.title,
                        character_class = EXCLUDED.character_class,
                        ascendancy = EXCLUDED.ascendancy,
                        league = EXCLUDED.league,
                        summary = EXCLUDED.summary,
                        payload = EXCLUDED.payload,
                        updated_at = CURRENT_TIMESTAMP
                    RETURNING slug, title, character_class, ascendancy, league, summary, updated_at;
                    """,
                    (slug, title, character_class, ascendancy, league, summary, Jsonb(build)),
                )
                row = cur.fetchone()
            conn.commit()
        return {
            "slug": row["slug"] if row else slug,
            "title": row["title"] if row else title,
            "character_class": row["character_class"] if row else character_class,
            "ascendancy": row["ascendancy"] if row else ascendancy,
            "league": row["league"] if row else league,
            "summary": row["summary"] if row else summary,
            "updated_at": row["updated_at"].isoformat() if (row and row.get("updated_at")) else None,
        }

    def list_builds(self) -> list[dict[str, Any]]:
        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT slug, title, character_class, ascendancy, league, summary, updated_at
                    FROM poe2_builds
                    ORDER BY updated_at DESC;
                    """
                )
                rows = cur.fetchall()
                results = []
                for row in rows:
                    results.append({
                        "slug": row["slug"],
                        "title": row["title"],
                        "character_class": row["character_class"],
                        "ascendancy": row["ascendancy"],
                        "league": row["league"],
                        "summary": row["summary"],
                        "updated_at": row["updated_at"].isoformat() if hasattr(row["updated_at"], "isoformat") else str(row["updated_at"]),
                    })
                return results

    def get_build(self, slug: str) -> dict[str, Any] | None:
        clean_slug = (slug or "").strip()
        if not clean_slug:
            return None
        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT payload, updated_at FROM poe2_builds WHERE slug = %s;
                    """,
                    (clean_slug,),
                )
                row = cur.fetchone()
                if not row:
                    return None
                payload = row["payload"]
                if isinstance(payload, dict):
                    res = dict(payload)
                else:
                    res = {}
                res["updated_at"] = row["updated_at"].isoformat() if hasattr(row["updated_at"], "isoformat") else str(row["updated_at"])
                return res

    def delete_build(self, slug: str) -> bool:
        clean_slug = (slug or "").strip()
        if not clean_slug:
            return False
        with self.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM poe2_builds WHERE slug = %s;", (clean_slug,))
                deleted = cur.rowcount > 0
            conn.commit()
        return deleted
