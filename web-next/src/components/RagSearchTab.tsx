"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  Search,
  Database,
  RefreshCw,
  Sparkles,
  BookOpen,
  Copy,
  Check,
  X,
} from "lucide-react";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type StatusResponse = {
  config?: any;
  index?: any;
  stats?: any;
  sync?: any;
  [key: string]: any;
};

export interface RagSearchTabProps {
  status: StatusResponse | null;
  onRefreshStatus: () => void;
}

type SearchResult = {
  title: string;
  doc_type: string | null;
  similarityPct: number | null;
  content: string;
  path: string | null;
};

type ArticleState = {
  title: string;
  doc_type: string | null;
  content: string;
  path: string | null;
  loading: boolean;
  error: string | null;
};

const DOC_TYPES = [
  "wiki_article",
  "skill_gem",
  "skill",
  "item",
  "passive_skill",
  "ascendancy",
  "augment",
  "liquid_emotion",
];

const TOP_K_OPTIONS = [5, 10, 20];

function pickNumber(...values: unknown[]): number | null {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
      return Number(value);
    }
  }
  return null;
}

function pickString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim() !== "") return value;
  }
  return null;
}

function formatNumber(n: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function formatBytes(bytes: number | null): string {
  if (bytes == null) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const rounded = unitIndex === 0 || value >= 100 ? Math.round(value) : value.toFixed(1);
  return `${rounded} ${units[unitIndex]}`;
}

function toEntries(raw: unknown): Array<[string, number]> {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((item) => {
      if (Array.isArray(item)) {
        return [String(item[0]), Number(item[1]) || 0] as [string, number];
      }
      const obj: any = item ?? {};
      const key = String(obj.doc_type ?? obj.type ?? obj.name ?? obj.label ?? "unknown");
      const count = Number(obj.count ?? obj.total ?? obj.value ?? obj.n ?? 0) || 0;
      return [key, count] as [string, number];
    });
  }
  if (typeof raw === "object") {
    return Object.entries(raw as Record<string, unknown>).map(([key, value]) => [
      key,
      Number(value) || 0,
    ]);
  }
  return [];
}

function truncate(text: string, max: number): string {
  const clean = (text ?? "").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max).trimEnd()}…`;
}

function normalizeResult(raw: any): SearchResult {
  const title = pickString(raw?.title, raw?.name, raw?.page_title, raw?.heading) ?? "(untitled)";
  const docType = pickString(raw?.doc_type, raw?.docType, raw?.type, raw?.metadata?.doc_type);
  const similarityRaw = pickNumber(
    raw?.similarity,
    raw?.score,
    raw?.similarity_score,
    raw?.rerank_score
  );
  let similarityPct: number | null = null;
  if (similarityRaw != null) {
    similarityPct = similarityRaw >= -1 && similarityRaw <= 1 ? similarityRaw * 100 : similarityRaw;
  }
  const content =
    pickString(raw?.content, raw?.text, raw?.body, raw?.preview, raw?.snippet, raw?.markdown) ?? "";
  const path = pickString(raw?.path, raw?.file, raw?.file_path, raw?.url, raw?.source);
  return { title, doc_type: docType, similarityPct, content, path };
}

function KpiCard({
  icon,
  label,
  value,
  hint,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div
      className="poe-card"
      style={{
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 6,
        minHeight: 96,
        minWidth: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, opacity: 0.75 }}>
        {icon}
        <span>{label}</span>
      </div>
      <div
        style={{
          fontSize: 21,
          fontWeight: 700,
          lineHeight: 1.25,
          wordBreak: "break-word",
        }}
      >
        {value}
      </div>
      {hint ? <div style={{ fontSize: 11, opacity: 0.6 }}>{hint}</div> : null}
    </div>
  );
}

export default function RagSearchTab({ status, onRefreshStatus }: RagSearchTabProps) {
  const [query, setQuery] = useState("");
  const [docType, setDocType] = useState("");
  const [topK, setTopK] = useState(10);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const [article, setArticle] = useState<ArticleState | null>(null);

  const [syncingMode, setSyncingMode] = useState<"incremental" | "full" | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshRef = useRef(onRefreshStatus);

  useEffect(() => {
    refreshRef.current = onRefreshStatus;
  }, [onRefreshStatus]);

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    []
  );

  const derived = useMemo(() => {
    const root: any = status ?? {};
    const idx: any = root.index ?? root.stats ?? root.index_stats ?? root;

    const entries = toEntries(
      idx?.by_doc_type ?? idx?.doc_types ?? idx?.docTypes ?? root?.by_doc_type ?? root?.doc_types ?? root?.docTypes ?? root?.index_stats?.doc_types
    ).sort((a, b) => b[1] - a[1]);

    const docCountFromTypes = entries.reduce((acc, [, count]) => acc + count, 0);

    const totalDocs =
      pickNumber(
        idx?.total_documents,
        idx?.documents,
        idx?.doc_count,
        idx?.num_documents,
        root?.total_documents,
        root?.total_docs
      ) ?? (entries.length ? docCountFromTypes : null);

    const totalChunks = pickNumber(
      idx?.total_chunks,
      idx?.chunks,
      idx?.chunk_count,
      idx?.num_chunks,
      root?.total_chunks,
      root?.chunks
    );

    const dbSizeRaw =
      idx?.db_size_pretty ??
      idx?.db_size_bytes ??
      idx?.db_size ??
      idx?.size_bytes ??
      idx?.database_size ??
      root?.db_size_bytes ??
      root?.db_size ??
      root?.database_size;

    const dbSize =
      typeof dbSizeRaw === "string" && !Number.isFinite(Number(dbSizeRaw))
        ? dbSizeRaw
        : formatBytes(pickNumber(dbSizeRaw));

    const embeddingModel =
      pickString(
        root?.config?.embedding_model,
        root?.config?.embeddingModel,
        idx?.embedding_model,
        idx?.embeddingModel,
        root?.embedding_model,
        root?.embeddingModel
      ) ?? "—";

    const mcpPath =
      pickString(
        root?.config?.funnel_mcp_path,
        root?.config?.mcp_path,
        root?.funnel_mcp_path,
        root?.mcp?.path,
        root?.mcp_endpoint
      ) ?? "";

    const syncRunning = Boolean(
      root?.sync?.running ?? root?.sync?.is_running ?? root?.sync_running ?? root?.syncing
    );
    const syncModeLabel = pickString(root?.sync?.mode, root?.sync?.current_mode, root?.sync?.type);

    return {
      entries,
      totalDocs,
      totalChunks,
      dbSize,
      embeddingModel,
      mcpPath,
      syncRunning,
      syncModeLabel,
    };
  }, [status]);

  const {
    entries: docTypeEntries,
    totalDocs,
    totalChunks,
    dbSize,
    embeddingModel,
    mcpPath,
    syncRunning,
    syncModeLabel,
  } = derived;

  const docTypeOptions = useMemo(() => {
    const list = [...DOC_TYPES];
    for (const [type] of docTypeEntries) {
      if (!list.includes(type)) list.push(type);
    }
    return list;
  }, [docTypeEntries]);

  /* Poll status while a sync is running */
  useEffect(() => {
    if (!syncRunning) return;
    const id = window.setInterval(() => {
      refreshRef.current();
    }, 1500);
    return () => window.clearInterval(id);
  }, [syncRunning]);

  /* Modal: escape key + body scroll lock */
  const articleOpen = article !== null;
  useEffect(() => {
    if (!articleOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setArticle(null);
    };
    window.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [articleOpen]);

  const handleSearch = async (event?: FormEvent) => {
    event?.preventDefault();
    const q = query.trim();
    if (!q) {
      setSearchError("Enter a query to search the knowledge base.");
      return;
    }

    setSearching(true);
    setSearchError(null);
    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: q,
          doc_type: docType || null,
          top_k: topK,
        }),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(text || `Search failed (${res.status})`);
      }

      const data = await res.json();
      const list = Array.isArray(data)
        ? data
        : data?.results ?? data?.hits ?? data?.matches ?? data?.data ?? [];
      const normalized = (Array.isArray(list) ? list : []).map(normalizeResult);
      setResults(normalized);
    } catch (err) {
      setResults([]);
      setSearchError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setSearching(false);
      setHasSearched(true);
    }
  };

  const openArticle = async (result: SearchResult) => {
    setArticle({
      title: result.title,
      doc_type: result.doc_type,
      content: result.content,
      path: result.path,
      loading: true,
      error: null,
    });

    try {
      const res = await fetch(`/api/page?title=${encodeURIComponent(result.title)}`);
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(text || `Request failed (${res.status})`);
      }
      const data = await res.json();
      const page = data?.page ?? data?.result ?? data?.data ?? data;
      setArticle({
        title: pickString(page?.title, result.title) ?? "Untitled document",
        doc_type: pickString(page?.doc_type, page?.docType, result.doc_type),
        content:
          pickString(page?.content, page?.text, page?.body, page?.markdown, result.content) ?? "",
        path: pickString(page?.path, page?.file, page?.file_path, page?.url, result.path),
        loading: false,
        error: null,
      });
    } catch (err) {
      setArticle((prev) =>
        prev
          ? {
              ...prev,
              loading: false,
              error: err instanceof Error ? err.message : "Failed to load page",
            }
          : prev
      );
    }
  };

  const runSync = async (mode: "incremental" | "full") => {
    if (syncRunning || syncingMode) return;
    setSyncingMode(mode);
    setSyncError(null);
    try {
      const res = await fetch(`/api/sync?mode=${mode}`, { method: "POST" });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(text || `Sync failed (${res.status})`);
      }
      await res.json().catch(() => null);
      onRefreshStatus();
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncingMode(null);
    }
  };

  const handleCopy = async () => {
    if (!mcpPath) return;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(mcpPath);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = mcpPath;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }

    setCopied(ok);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 1800);
  };

  const syncBusy = syncRunning || syncingMode !== null;
  const busySpin = { animation: "poeRagSpin 1s linear infinite" } as const;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <style>{`@keyframes poeRagSpin{to{transform:rotate(360deg)}}`}</style>

      {/* KPI GRID */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
          gap: 12,
        }}
      >
        <KpiCard
          icon={<BookOpen size={16} />}
          label="Total Documents"
          value={totalDocs != null ? formatNumber(totalDocs) : "—"}
        />
        <KpiCard
          icon={<Database size={16} />}
          label="Total Chunks"
          value={totalChunks != null ? formatNumber(totalChunks) : "—"}
        />
        <KpiCard icon={<Database size={16} />} label="DB Size" value={dbSize} />
        <KpiCard
          icon={<Sparkles size={16} />}
          label="Embedding Model"
          value={embeddingModel}
        />
      </div>

      {/* DOC TYPE BREAKDOWN */}
      <div className="poe-card" style={{ padding: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <Database size={16} />
          <strong>Document Types</strong>
          {docType ? (
            <button
              type="button"
              className="poe-btn"
              onClick={() => setDocType("")}
              style={{ marginLeft: "auto" }}
            >
              <X size={14} />
              <span style={{ marginLeft: 6 }}>Clear filter</span>
            </button>
          ) : null}
        </div>

        {docTypeEntries.length === 0 ? (
          <div style={{ opacity: 0.7, fontSize: 13 }}>
            No document type breakdown available from the status endpoint.
          </div>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {docTypeEntries.map(([type, count]) => {
              const active = docType === type;
              return (
                <button
                  key={type}
                  type="button"
                  className="poe-badge"
                  title={`Filter search by ${type}`}
                  onClick={() => setDocType(active ? "" : type)}
                  aria-pressed={active}
                  style={{
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    ...(active
                      ? { outline: "2px solid currentColor", fontWeight: 700 }
                      : null),
                  }}
                >
                  <span>{type}</span>
                  <span style={{ opacity: 0.75 }}>{formatNumber(count)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* SEARCH FORM */}
      <form
        className="poe-card"
        onSubmit={handleSearch}
        style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12 }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Sparkles size={16} />
          <strong>Hybrid Semantic Search</strong>
          <span style={{ marginLeft: "auto", opacity: 0.65, fontSize: 12 }}>
            vector + keyword fusion
          </span>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            className="poe-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search the knowledge base…"
            aria-label="Search query"
            style={{ flex: "1 1 300px", minWidth: 220 }}
          />

          <select
            className="poe-select"
            value={docType}
            onChange={(e) => setDocType(e.target.value)}
            aria-label="Document type filter"
            style={{ minWidth: 170 }}
          >
            <option value="">all types</option>
            {docTypeOptions.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>

          <select
            className="poe-select"
            value={topK}
            onChange={(e) => {
              const n = Number(e.target.value);
              setTopK(Number.isFinite(n) && n > 0 ? n : 10);
            }}
            aria-label="Number of results"
            style={{ minWidth: 110 }}
          >
            {TOP_K_OPTIONS.map((k) => (
              <option key={k} value={k}>
                top {k}
              </option>
            ))}
          </select>

          <button
            type="submit"
            className="poe-btn poe-btn-primary"
            disabled={searching}
            style={{ display: "inline-flex", alignItems: "center" }}
          >
            {searching ? <RefreshCw size={16} style={busySpin} /> : <Search size={16} />}
            <span style={{ marginLeft: 6 }}>{searching ? "Searching…" : "Search"}</span>
          </button>
        </div>

        {searchError ? (
          <div role="alert" style={{ color: "#f87171", fontSize: 13 }}>
            {searchError}
          </div>
        ) : null}
      </form>

      {/* RESULTS */}
      {hasSearched ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Search size={16} />
            <strong>Results</strong>
            <span style={{ opacity: 0.65, fontSize: 12 }}>
              {results ? `${results.length} result${results.length === 1 ? "" : "s"}` : ""}
            </span>
          </div>

          {results && results.length === 0 && !searching && !searchError ? (
            <div className="poe-card" style={{ padding: 14, opacity: 0.8, fontSize: 13 }}>
              No matches found. Try a broader query or clear the document type filter.
            </div>
          ) : null}

          {results?.map((result, index) => (
            <button
              key={`${result.title}-${index}`}
              type="button"
              className="poe-card"
              onClick={() => openArticle(result)}
              style={{
                textAlign: "left",
                cursor: "pointer",
                padding: 14,
                display: "flex",
                flexDirection: "column",
                gap: 8,
                width: "100%",
              }}
            >
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                  width: "100%",
                }}
              >
                <strong style={{ fontSize: 15, wordBreak: "break-word" }}>{result.title}</strong>
                {result.doc_type ? <span className="poe-badge">{result.doc_type}</span> : null}
                {result.similarityPct != null ? (
                  <span className="poe-badge" style={{ marginLeft: "auto" }}>
                    {Math.round(result.similarityPct)}%
                  </span>
                ) : null}
              </span>

              <span
                style={{
                  opacity: 0.85,
                  fontSize: 13,
                  lineHeight: 1.55,
                  whiteSpace: "pre-wrap",
                  display: "block",
                }}
              >
                {truncate(result.content, 260) || "No preview available."}
              </span>

              {result.path ? (
                <span style={{ opacity: 0.5, fontSize: 11, wordBreak: "break-all" }}>
                  {result.path}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}

      {/* SYNC & MCP */}
      <div
        className="poe-card"
        style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12 }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Database size={16} />
          <strong>Sync &amp; MCP</strong>
          <span className="poe-badge" style={{ marginLeft: "auto" }}>
            {syncRunning
              ? syncModeLabel
                ? `sync running (${syncModeLabel})`
                : "sync running…"
              : "idle"}
          </span>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="poe-btn poe-btn-primary"
            onClick={() => runSync("incremental")}
            disabled={syncBusy}
            style={{ display: "inline-flex", alignItems: "center" }}
          >
            <RefreshCw size={16} style={syncBusy ? busySpin : undefined} />
            <span style={{ marginLeft: 6 }}>
              {syncingMode === "incremental" ? "Starting…" : "Incremental Sync"}
            </span>
          </button>

          <button
            type="button"
            className="poe-btn"
            onClick={() => runSync("full")}
            disabled={syncBusy}
            style={{ display: "inline-flex", alignItems: "center" }}
          >
            <RefreshCw size={16} />
            <span style={{ marginLeft: 6 }}>
              {syncingMode === "full" ? "Starting…" : "Full Sync"}
            </span>
          </button>

          <button
            type="button"
            className="poe-btn"
            onClick={() => onRefreshStatus()}
            style={{ display: "inline-flex", alignItems: "center", marginLeft: "auto" }}
          >
            <RefreshCw size={16} />
            <span style={{ marginLeft: 6 }}>Refresh Status</span>
          </button>
        </div>

        {syncError ? (
          <div role="alert" style={{ color: "#f87171", fontSize: 13 }}>
            {syncError}
          </div>
        ) : null}

        {syncRunning ? (
          <div style={{ fontSize: 12, opacity: 0.8 }}>
            Sync in progress — status is polled every 1.5s until it completes.
          </div>
        ) : null}

        <div>
          <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 6 }}>MCP Endpoint</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "stretch" }}>
            <input
              className="poe-input"
              readOnly
              value={mcpPath}
              placeholder="MCP endpoint not configured"
              aria-label="MCP endpoint"
              onFocus={(e) => e.currentTarget.select()}
              style={{
                flex: "1 1 280px",
                minWidth: 200,
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                fontSize: 12,
              }}
            />
            <button
              type="button"
              className="poe-btn"
              onClick={handleCopy}
              disabled={!mcpPath}
              style={{ display: "inline-flex", alignItems: "center" }}
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
              <span style={{ marginLeft: 6 }}>{copied ? "Copied" : "Copy"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ARTICLE MODAL */}
      {article ? (
        <div
          role="presentation"
          onClick={() => setArticle(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.6)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 1000,
          }}
        >
          <div
            className="poe-modal"
            role="dialog"
            aria-modal="true"
            aria-label={article.title}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 880,
              maxHeight: "86vh",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "14px 16px",
                borderBottom: "1px solid rgba(148, 163, 184, 0.25)",
              }}
            >
              <BookOpen size={18} />
              <strong
                style={{
                  fontSize: 16,
                  flex: 1,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {article.title}
              </strong>
              {article.doc_type ? <span className="poe-badge">{article.doc_type}</span> : null}
              <button
                type="button"
                className="poe-btn"
                onClick={() => setArticle(null)}
                aria-label="Close article"
                style={{ display: "inline-flex", alignItems: "center" }}
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                padding: 16,
                overflowY: "auto",
                flex: 1,
                lineHeight: 1.65,
                fontSize: 14,
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
              }}
            >
              {article.path ? (
                <div
                  style={{
                    opacity: 0.55,
                    fontSize: 12,
                    marginBottom: 10,
                    whiteSpace: "normal",
                    wordBreak: "break-all",
                  }}
                >
                  {article.path}
                </div>
              ) : null}

              {article.loading ? (
                <div style={{ display: "flex", alignItems: "center", gap: 8, opacity: 0.8 }}>
                  <RefreshCw size={16} style={busySpin} />
                  <span>Loading full article…</span>
                </div>
              ) : (
                <>
                  {article.error ? (
                    <div
                      role="alert"
                      style={{ color: "#f87171", marginBottom: 10, whiteSpace: "normal" }}
                    >
                      Could not load the full page: {article.error} (showing indexed snippet)
                    </div>
                  ) : null}
                  {article.content ? (
                    article.content
                  ) : (
                    <span style={{ opacity: 0.7 }}>No content returned for this page.</span>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}