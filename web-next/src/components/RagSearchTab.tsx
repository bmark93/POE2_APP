"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";

export interface StatusResponse {
  status?: string | null;
  state?: string | null;
  phase?: string | null;
  processed?: number | null;
  updated?: number | null;
  skipped?: number | null;
  chunks_written?: number | null;
  last_error?: string | null;
  total_documents?: number | null;
  total_chunks?: number | null;
  by_doc_type?: Record<string, number> | null;
  config?: { funnel_mcp_path?: string | null; [key: string]: unknown } | null;
  [key: string]: unknown;
}

type Props = {
  status: StatusResponse | null;
  onRefreshStatus: () => void;
};

type SyncKind = "incremental" | "test" | "full";

type SearchResult = {
  title: string;
  docType: string;
  score: number | null;
  snippet: string;
};

const SYNC_ENDPOINTS: Record<SyncKind, string> = {
  incremental: "/api/sync?mode=incremental",
  test: "/api/sync?mode=incremental&limit=50",
  full: "/api/sync?mode=full",
};

const SAMPLE_QUERIES = [
  "Chaos Inoculation stun threshold",
  "Spark",
  "Blood Mage",
  "Spirit reservation",
];

const TOP_K_OPTIONS = ["5", "8", "12", "20"];

const DOC_TYPE_LABELS: Record<string, string> = {
  wiki_article: "Wiki cikk",
  item: "Tárgy (Item)",
  skill: "Képzettség (Skill)",
  skill_gem: "Skill Gem",
  passive_skill: "Passzív képzettség",
  ascendancy: "Ascendancy",
  augment: "Augment",
  liquid_emotion: "Liquid Emotion",
};

const FALLBACK_DOC_TYPES = Object.keys(DOC_TYPE_LABELS);

function pick<T = unknown>(obj: unknown, keys: string[]): T | undefined {
  if (!obj || typeof obj !== "object") return undefined;
  const rec = obj as Record<string, unknown>;
  for (const key of keys) {
    const value = rec[key];
    if (value !== undefined && value !== null) return value as T;
  }
  return undefined;
}

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value.replace(/\s/g, ""));
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function toCount(value: unknown): number {
  return Math.max(0, Math.round(toNumber(value, 0)));
}

function fmt(value: unknown, fallback = "–"): string {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "number" && !Number.isFinite(value)) return fallback;
  const n = typeof value === "number" ? value : Number(String(value).replace(/\s/g, ""));
  if (!Number.isFinite(n)) return String(value);
  return n.toLocaleString("hu-HU");
}

function scorePercent(score: number | null): string {
  if (score === null) return "–";
  const pct = score <= 1 ? score * 100 : score;
  return `${Math.max(0, Math.min(100, Math.round(pct)))}%`;
}

function normalizeScore(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n;
}

function truncate(text: string, max = 320): string {
  const clean = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max).trimEnd()}…`;
}

export default function RagSearchTab({ status, onRefreshStatus }: Props) {
  const [syncing, setSyncing] = useState<SyncKind | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [queryInput, setQueryInput] = useState("");
  const [docType, setDocType] = useState("all");
  const [topK, setTopK] = useState("8");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const [pageOpen, setPageOpen] = useState(false);
  const [pageLoading, setPageLoading] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [pageTitle, setPageTitle] = useState("");
  const [pageContent, setPageContent] = useState("");

  const [copied, setCopied] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") setOrigin(window.location.origin);
  }, []);

  // Poll status while a sync is running
  useEffect(() => {
    const raw = String(
      pick<unknown>(status, ["status", "state", "stage_status"]) ?? ""
    ).toLowerCase();
    const running =
      syncing !== null ||
      /(run|fut|progress|sync|index|process|working|busy)/.test(raw);
    if (!running) return;
    const id = window.setInterval(() => onRefreshStatus(), 2000);
    return () => window.clearInterval(id);
  }, [syncing, status, onRefreshStatus]);

  // Escape closes the wiki modal
  useEffect(() => {
    if (!pageOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPageOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [pageOpen]);

  const copyText = useCallback(async (text: string, key: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error("clipboard unavailable");
      }
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        /* ignore */
      }
    }
    setCopied(key);
    window.setTimeout(() => {
      setCopied((cur) => (cur === key ? null : cur));
    }, 1800);
  }, []);

  const runSync = useCallback(
    async (kind: SyncKind) => {
      if (syncing) return;
      setSyncError(null);
      setSyncing(kind);
      try {
        const res = await fetch(SYNC_ENDPOINTS[kind], {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        });
        if (!res.ok) {
          let detail = "";
          try {
            const data = await res.json();
            detail = String(
              pick<unknown>(data, ["error", "detail", "message"]) ?? ""
            );
          } catch {
            /* ignore */
          }
          throw new Error(`HTTP ${res.status}${detail ? ` – ${detail}` : ""}`);
        }
        let payload: unknown = null;
        try {
          payload = await res.json();
        } catch {
          /* ignore */
        }
        const errDetail = pick<unknown>(payload, ["error"]);
        if (errDetail) throw new Error(String(errDetail));
      } catch (err) {
        setSyncError(
          err instanceof Error ? err.message : "A szinkronizáció indítása nem sikerült."
        );
      } finally {
        setSyncing(null);
        onRefreshStatus();
      }
    },
    [syncing, onRefreshStatus]
  );

  const runSearch = useCallback(
    async (rawQuery?: string) => {
      const q = (rawQuery ?? queryInput).trim();
      if (!q) {
        setSearchError("Adj meg egy keresési kifejezést.");
        return;
      }
      setSearching(true);
      setSearchError(null);
      setHasSearched(true);
      try {
        const payload: Record<string, unknown> = {
          query: q,
          top_k: Number(topK),
          limit: Number(topK),
        };
        if (docType !== "all") payload.doc_type = docType;

        const res = await fetch("/api/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          let detail = "";
          try {
            const data = await res.json();
            detail = String(
              pick<unknown>(data, ["error", "detail", "message"]) ?? ""
            );
          } catch {
            /* ignore */
          }
          throw new Error(`HTTP ${res.status}${detail ? ` – ${detail}` : ""}`);
        }
        const data: unknown = await res.json();
        const errDetail = pick<unknown>(data, ["error"]);
        if (errDetail) throw new Error(String(errDetail));
        const listRaw: unknown = Array.isArray(data)
          ? data
          : pick<unknown>(data, ["results", "hits", "matches", "documents", "items"]);
        const list = Array.isArray(listRaw) ? listRaw : [];

        const mapped: SearchResult[] = list.map((entry, idx) => {
          const title =
            String(
              pick<unknown>(entry, [
                "title",
                "page_title",
                "doc_title",
                "name",
                "heading",
                "id",
              ]) ?? `Találat #${idx + 1}`
            ) || `Találat #${idx + 1}`;
          const type =
            String(
              pick<unknown>(entry, ["doc_type", "type", "category", "kind", "source"]) ??
                "ismeretlen"
            ) || "ismeretlen";
          const score = normalizeScore(
            pick<unknown>(entry, [
              "score",
              "similarity",
              "rank",
              "confidence",
              "relevance",
            ])
          );
          const snippetRaw = String(
            pick<unknown>(entry, [
              "snippet",
              "text",
              "content",
              "chunk",
              "chunk_text",
              "preview",
              "body",
            ]) ?? ""
          );
          return {
            title,
            docType: type,
            score,
            snippet: truncate(snippetRaw),
          };
        });

        setResults(mapped);
      } catch (err) {
        setResults([]);
        setSearchError(
          err instanceof Error
            ? err.message
            : "A keresés nem sikerült. Próbáld újra."
        );
      } finally {
        setSearching(false);
      }
    },
    [queryInput, docType, topK]
  );

  const handleSampleClick = useCallback(
    (sample: string) => {
      setQueryInput(sample);
      void runSearch(sample);
    },
    [runSearch]
  );

  const openPage = useCallback(async (title: string) => {
    const clean = title.trim();
    if (!clean) return;
    setPageTitle(clean);
    setPageContent("");
    setPageError(null);
    setPageLoading(true);
    setPageOpen(true);
    try {
      const res = await fetch(`/api/page?title=${encodeURIComponent(clean)}`, {
        method: "GET",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: unknown = await res.json();
      const errDetail = pick<unknown>(data, ["error"]);
      if (errDetail) throw new Error(String(errDetail));
      const content =
        typeof data === "string"
          ? data
          : String(
              pick<unknown>(data, [
                "content",
                "text",
                "markdown",
                "body",
                "page_content",
                "wiki_text",
              ]) ?? ""
            );
      const resolvedTitle =
        typeof data === "object" && data !== null
          ? String(
              pick<unknown>(data, ["title", "page_title", "name"]) ?? clean
            )
          : clean;
      setPageTitle(resolvedTitle || clean);
      setPageContent(content);
    } catch (err) {
      setPageError(
        err instanceof Error
          ? `A wiki oldal betöltése nem sikerült (${err.message}).`
          : "A wiki oldal betöltése nem sikerült."
      );
    } finally {
      setPageLoading(false);
    }
  }, []);

  // ---------- Derived status values ----------

  const rawStatus = String(
    pick<unknown>(status, ["status", "state", "stage_status"]) ?? ""
  ).toLowerCase();
  const statusRunning =
    syncing !== null ||
    /(run|fut|progress|sync|index|process|working|busy)/.test(rawStatus);

  const phase = pick<unknown>(status, ["phase", "stage", "step"]);
  const processed = pick<unknown>(status, [
    "processed",
    "processed_documents",
    "processed_docs",
    "processed_items",
    "done_count",
  ]);
  const updated = pick<unknown>(status, [
    "updated",
    "updated_documents",
    "updated_docs",
    "changed",
  ]);
  const skipped = pick<unknown>(status, [
    "skipped",
    "skipped_documents",
    "skipped_docs",
  ]);
  const chunksWritten = pick<unknown>(status, [
    "chunks_written",
    "chunks_indexed",
    "chunks",
  ]);
  const lastErrorRaw = pick<unknown>(status, [
    "last_error",
    "lastError",
    "error",
    "failure",
  ]);
  const lastErrorText =
    lastErrorRaw === undefined || lastErrorRaw === null || lastErrorRaw === ""
      ? ""
      : String(lastErrorRaw);

  const stripCells: {
    label: string;
    value: string;
    title?: string;
    danger?: boolean;
    accent?: boolean;
  }[] = [
    {
      label: "Állapot",
      value: statusRunning ? "Fut" : "Kész",
      accent: statusRunning,
    },
    { label: "Fázis", value: phase ? String(phase) : "–" },
    { label: "Feldolgozva", value: processed !== undefined ? fmt(processed) : "–" },
    { label: "Frissítve", value: updated !== undefined ? fmt(updated) : "–" },
    { label: "Kihagyva", value: skipped !== undefined ? fmt(skipped) : "–" },
    {
      label: "Chunkok írva",
      value: chunksWritten !== undefined ? fmt(chunksWritten) : "–",
    },
    {
      label: "Utolsó hiba",
      value: lastErrorText || "—",
      title: lastErrorText || undefined,
      danger: Boolean(lastErrorText),
    },
  ];

  const byDocType = useMemo(() => {
    const statsObj = (status as { stats?: unknown } | null)?.stats ?? status;
    const fallback = pick<Record<string, unknown>>(statsObj, [
      "by_doc_type",
      "doc_types",
      "counts",
      "documents_by_type",
    ]);
    const raw = (status?.by_doc_type ?? fallback) as
      | Record<string, unknown>
      | null
      | undefined;
    const out: Record<string, number> = {};
    if (raw && typeof raw === "object") {
      for (const [key, value] of Object.entries(raw)) {
        out[key] = toCount(value);
      }
    }
    return out;
  }, [status]);

  const totalDocs = useMemo(() => {
    const statsObj = (status as { stats?: unknown } | null)?.stats ?? status;
    const explicit = pick<unknown>(statsObj, [
      "total_documents",
      "documents_total",
      "total_docs",
      "doc_count",
    ]);
    if (explicit !== undefined && explicit !== null) return toCount(explicit);
    return Object.values(byDocType).reduce((sum, n) => sum + n, 0);
  }, [status, byDocType]);

  const totalChunks = useMemo(() => {
    const statsObj = (status as { stats?: unknown } | null)?.stats ?? status;
    const explicit = pick<unknown>(statsObj, [
      "total_chunks",
      "chunks_total",
      "total_vectors",
    ]);
    return explicit !== undefined && explicit !== null ? toCount(explicit) : 0;
  }, [status]);

  const wikiCount = byDocType.wiki_article ?? 0;
  const itemsCount =
    (byDocType.item ?? 0) + (byDocType.skill ?? 0) + (byDocType.skill_gem ?? 0);
  const othersCount =
    (byDocType.passive_skill ?? 0) +
    (byDocType.ascendancy ?? 0) +
    (byDocType.augment ?? 0) +
    (byDocType.liquid_emotion ?? 0);

  const docTypeOptions = useMemo(() => {
    const keys = Object.keys(byDocType);
    return Array.from(new Set([...FALLBACK_DOC_TYPES, ...keys]));
  }, [byDocType]);

  // ---------- MCP connection info ----------

  const funnelPath =
    pick<string>(status?.config, [
      "funnel_mcp_path",
      "funnel_url",
      "mcp_path",
      "mcp_url",
    ]) ?? "";

  const mcpUrl = useMemo(() => {
    const raw = String(funnelPath || "").trim();
    if (!raw) return "";
    if (/^https?:\/\//i.test(raw)) return raw;
    const base = origin || "";
    return `${base}${raw.startsWith("/") ? "" : "/"}${raw}`;
  }, [funnelPath, origin]);

  const desktopConfig = useMemo(
    () =>
      JSON.stringify(
        {
          mcpServers: {
            "poe2-rag": {
              url: mcpUrl || "https://<tailscale-funnel-url>/api/mcp",
              transport: "http",
            },
          },
        },
        null,
        2
      ),
    [mcpUrl]
  );

  const panelStyle: React.CSSProperties = {
    background: "var(--bg-panel)",
    borderColor: "var(--border-hairline)",
    color: "var(--text-primary)",
  };

  const insetStyle: React.CSSProperties = {
    background: "rgba(127,127,127,0.07)",
    borderColor: "var(--border-hairline)",
  };

  const secondaryBtn =
    "inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* ================= 1. TOP CARD: SYNC & CONTROL ================= */}
      <section
        className="poe-card rounded-2xl border p-5 sm:p-6"
        style={panelStyle}
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <h2
              className="text-base font-bold tracking-wide sm:text-lg"
              style={{ color: "var(--text-primary)" }}
            >
              ⚡ SZINKRONIZÁCIÓ &amp; VEZÉRLÉS
            </h2>
            <p
              className="mt-1 text-sm leading-relaxed"
              style={{ color: "var(--text-muted)" }}
            >
              Wiki cikkek és Cargo táblák letöltése, tisztítása és pgvector
              indexelése.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            <button
              type="button"
              onClick={() => void runSync("incremental")}
              disabled={syncing !== null}
              className={secondaryBtn}
              style={{
                borderColor: "var(--border-hairline)",
                color: "var(--text-primary)",
                background: "transparent",
              }}
            >
              {syncing === "incremental" ? "⏳ Fut…" : "Gyors frissítés (inkrementális)"}
            </button>

            <button
              type="button"
              onClick={() => void runSync("test")}
              disabled={syncing !== null}
              className={secondaryBtn}
              style={{
                borderColor: "var(--border-hairline)",
                color: "var(--text-primary)",
                background: "transparent",
              }}
            >
              {syncing === "test" ? "⏳ Fut…" : "Gyors teszt (50 lap)"}
            </button>

            <button
              type="button"
              onClick={() => void runSync("full")}
              disabled={syncing !== null}
              className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-60"
              style={{ background: "var(--accent)", color: "var(--accent-contrast, #14100a)" }}
            >
              {syncing === "full"
                ? "⏳ Teljes indexelés fut…"
                : "Teljes Wiki + Cargo Indexelés"}
            </button>
          </div>
        </div>

        {syncError && (
          <div
            className="mt-4 rounded-xl border px-4 py-3 text-sm"
            style={{
              borderColor: "rgba(239,68,68,0.45)",
              background: "rgba(239,68,68,0.10)",
              color: "var(--danger, #dc2626)",
            }}
            role="alert"
          >
            {syncError}
          </div>
        )}

        {/* 7-column status strip */}
        <div
          className="mt-5 grid grid-cols-2 gap-3 rounded-xl border p-4 sm:grid-cols-4 lg:grid-cols-7"
          style={insetStyle}
        >
          {stripCells.map((cell) => (
            <div key={cell.label} className="min-w-0">
              <div
                className="truncate text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--text-muted)" }}
                title={cell.label}
              >
                {cell.label}
              </div>
              <div
                className="mt-1 truncate text-sm font-bold"
                style={{
                  color: cell.danger
                    ? "var(--danger, #dc2626)"
                    : cell.accent
                    ? "var(--accent)"
                    : "var(--text-primary)",
                }}
                title={cell.title ?? cell.value}
              >
                {cell.value}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ================= 2. KPI CARDS ================= */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <article
          className="poe-card rounded-2xl border p-5"
          style={panelStyle}
        >
          <h3
            className="text-[11px] font-bold uppercase tracking-wider"
            style={{ color: "var(--text-muted)" }}
          >
            DOKUMENTUMOK &amp; CHUNKOK
          </h3>
          <div className="mt-3 text-3xl font-extrabold leading-none">
            {fmt(totalDocs, "0")}
          </div>
          <p
            className="mt-2 text-xs"
            style={{ color: "var(--text-muted)" }}
          >
            Összes pgvector chunk: {fmt(totalChunks, "0")}
          </p>
        </article>

        <article
          className="poe-card rounded-2xl border p-5"
          style={panelStyle}
        >
          <h3
            className="text-[11px] font-bold uppercase tracking-wider"
            style={{ color: "var(--text-muted)" }}
          >
            WIKI CIKKEK
          </h3>
          <div
            className="mt-3 text-3xl font-extrabold leading-none"
            style={{ color: "var(--accent)" }}
          >
            {fmt(wikiCount, "0")}
          </div>
          <p
            className="mt-2 text-xs"
            style={{ color: "var(--text-muted)" }}
          >
            Teljes PoE 2 wiki tudástár
          </p>
        </article>

        <article
          className="poe-card rounded-2xl border p-5"
          style={panelStyle}
        >
          <h3
            className="text-[11px] font-bold uppercase tracking-wider"
            style={{ color: "var(--text-muted)" }}
          >
            TÁRGYAK &amp; KÉSZSÉGEK
          </h3>
          <div className="mt-3 text-3xl font-extrabold leading-none">
            {fmt(itemsCount, "0")}
          </div>
          <p
            className="mt-2 text-xs"
            style={{ color: "var(--text-muted)" }}
          >
            Itemek, Gemek &amp; Skillek
          </p>
        </article>

        <article
          className="poe-card rounded-2xl border p-5"
          style={panelStyle}
        >
          <h3
            className="text-[11px] font-bold uppercase tracking-wider"
            style={{ color: "var(--text-muted)" }}
          >
            PASSZÍVOK &amp; EGYEBEK
          </h3>
          <div className="mt-3 text-3xl font-extrabold leading-none">
            {fmt(othersCount, "0")}
          </div>
          <p
            className="mt-2 text-xs"
            style={{ color: "var(--text-muted)" }}
          >
            Passzívok, Ascendancy, Augmentek, Liquid Emotions
          </p>
        </article>
      </section>

      {/* ================= 3. SEARCH CARD ================= */}
      <section
        className="poe-card rounded-2xl border p-5 sm:p-6"
        style={panelStyle}
      >
        <h2 className="text-base font-bold tracking-wide sm:text-lg">
          🔍 INTERAKTÍV HYBRID RAG KERESŐ
        </h2>

        {/* Quick sample pills */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span
            className="text-xs font-semibold"
            style={{ color: "var(--text-muted)" }}
          >
            Gyors minták:
          </span>
          {SAMPLE_QUERIES.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => handleSampleClick(sample)}
              disabled={searching}
              className="rounded-full border px-3 py-1 text-xs font-medium transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
              style={{
                borderColor: "var(--border-hairline)",
                color: "var(--text-primary)",
                background: "rgba(127,127,127,0.07)",
              }}
            >
              {sample}
            </button>
          ))}
        </div>

        {/* Horizontal form row */}
        <form
          className="mt-4 grid grid-cols-1 items-end gap-3 md:grid-cols-[minmax(0,1fr)_200px_150px_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch();
          }}
        >
          <div className="min-w-0">
            <label
              htmlFor="rag-query"
              className="mb-1 block text-[11px] font-bold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              Keresési kifejezés
            </label>
            <input
              id="rag-query"
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Írd be mit keresel..."
              autoComplete="off"
              className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:border-[var(--accent)]"
              style={{
                background: "rgba(127,127,127,0.07)",
                borderColor: "var(--border-hairline)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          <div>
            <label
              htmlFor="rag-doctype"
              className="mb-1 block text-[11px] font-bold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              Dokumentum típus
            </label>
            <select
              id="rag-doctype"
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none transition focus:border-[var(--accent)]"
              style={{
                background: "var(--bg-panel)",
                borderColor: "var(--border-hairline)",
                color: "var(--text-primary)",
              }}
            >
              <option value="all" style={{ background: "var(--bg-panel)" }}>
                Összes típus
              </option>
              {docTypeOptions.map((key) => (
                <option
                  key={key}
                  value={key}
                  style={{ background: "var(--bg-panel)" }}
                >
                  {DOC_TYPE_LABELS[key] ?? key}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="rag-topk"
              className="mb-1 block text-[11px] font-bold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              Top K
            </label>
            <select
              id="rag-topk"
              value={topK}
              onChange={(e) => setTopK(e.target.value)}
              className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none transition focus:border-[var(--accent)]"
              style={{
                background: "var(--bg-panel)",
                borderColor: "var(--border-hairline)",
                color: "var(--text-primary)",
              }}
            >
              {TOP_K_OPTIONS.map((opt) => (
                <option
                  key={opt}
                  value={opt}
                  style={{ background: "var(--bg-panel)" }}
                >
                  {opt} találat
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={searching}
            className="rounded-xl px-5 py-2.5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-60"
            style={{ background: "var(--accent)", color: "var(--accent-contrast, #14100a)" }}
          >
            {searching ? "Keresés…" : "Keresés"}
          </button>
        </form>

        {searchError && (
          <div
            className="mt-4 rounded-xl border px-4 py-3 text-sm"
            style={{
              borderColor: "rgba(239,68,68,0.45)",
              background: "rgba(239,68,68,0.10)",
              color: "var(--danger, #dc2626)",
            }}
            role="alert"
          >
            {searchError}
          </div>
        )}

        {/* Results */}
        {hasSearched && !searching && !searchError && (
          <div className="mt-5">
            <div
              className="mb-2 text-xs font-semibold"
              style={{ color: "var(--text-muted)" }}
            >
              {results.length > 0
                ? `${results.length} találat`
                : "Nincs találat a megadott feltételekre."}
            </div>

            {results.length > 0 && (
              <ul className="space-y-3">
                {results.map((item, idx) => (
                  <li key={`${item.title}-${idx}`}>
                    <button
                      type="button"
                      onClick={() => void openPage(item.title)}
                      className="w-full rounded-xl border p-4 text-left transition hover:border-[var(--accent)]"
                      style={insetStyle}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="rounded-md px-2 py-0.5 text-xs font-bold"
                          style={{
                            background: "var(--accent)",
                            color: "var(--accent-contrast, #14100a)",
                          }}
                        >
                          {scorePercent(item.score)}
                        </span>
                        <span
                          className="rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide"
                          style={{
                            borderColor: "var(--border-hairline)",
                            color: "var(--text-muted)",
                          }}
                        >
                          {DOC_TYPE_LABELS[item.docType] ?? item.docType}
                        </span>
                        <span
                          className="ml-auto text-[11px] font-medium"
                          style={{ color: "var(--text-muted)" }}
                        >
                          Wiki oldal megnyitása ↗
                        </span>
                      </div>

                      <div
                        className="mt-2 text-sm font-bold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {item.title}
                      </div>

                      {item.snippet && (
                        <p
                          className="mt-1 whitespace-pre-wrap text-sm leading-relaxed"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {item.snippet}
                        </p>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {searching && (
          <div
            className="mt-5 text-sm"
            style={{ color: "var(--text-muted)" }}
          >
            Keresés folyamatban…
          </div>
        )}
      </section>

      {/* ================= 4. CLAUDE AI + TAILSCALE FUNNEL MCP ================= */}
      <section
        className="poe-card rounded-2xl border p-5 sm:p-6"
        style={panelStyle}
      >
        <h2 className="text-base font-bold tracking-wide sm:text-lg">
          🔌 CLAUDE AI + TAILSCALE FUNNEL MCP CSATLAKOZÁSI ÚTMUTATÓ
        </h2>

        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Left: Claude.ai Custom Connector */}
          <div
            className="rounded-xl border p-4"
            style={insetStyle}
          >
            <h3
              className="text-sm font-bold"
              style={{ color: "var(--text-primary)" }}
            >
              1. Claude.ai Custom Connector beállítás
            </h3>
            <p
              className="mt-1 text-xs leading-relaxed"
              style={{ color: "var(--text-muted)" }}
            >
              Nyisd meg a Claude.ai-t → Settings → Connectors → Add custom
              connector, majd illeszd be az alábbi MCP végpont URL-t.
            </p>

            <div
              className="mt-3 flex items-center gap-2 rounded-lg border px-3 py-2"
              style={{
                background: "rgba(127,127,127,0.07)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <code
                className="min-w-0 flex-1 truncate font-mono text-xs"
                style={{ color: "var(--text-primary)" }}
                title={mcpUrl || undefined}
              >
                {mcpUrl || "– (frissítsd a státuszt a végpont betöltéséhez)"}
              </code>
              <button
                type="button"
                onClick={() => void copyText(mcpUrl, "mcp-url")}
                disabled={!mcpUrl}
                className="shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                style={{
                  borderColor: "var(--border-hairline)",
                  color: "var(--text-primary)",
                }}
              >
                {copied === "mcp-url" ? "Másolva!" : "Másolás"}
              </button>
            </div>

            <p
              className="mt-2 text-[11px] leading-relaxed"
              style={{ color: "var(--text-muted)" }}
            >
              A végpont a Tailscale Funnel-en keresztül érhető el, és a Claude.ai
              connector handlerként használja a hybrid RAG keresőt.
            </p>
          </div>

          {/* Right: Claude Desktop config */}
          <div
            className="rounded-xl border p-4"
            style={insetStyle}
          >
            <h3
              className="text-sm font-bold"
              style={{ color: "var(--text-primary)" }}
            >
              2. Claude Desktop Konfiguráció (claude_desktop_config.json)
            </h3>
            <p
              className="mt-1 text-xs leading-relaxed"
              style={{ color: "var(--text-muted)" }}
            >
              Illeszd be az alábbi JSON-t a{" "}
              <code className="font-mono">claude_desktop_config.json</code>{" "}
              fájlba, majd indítsd újra a Claude Desktopot.
            </p>

            <pre
              className="mt-3 max-h-56 overflow-auto rounded-lg border p-3 font-mono text-xs leading-relaxed"
              style={{
                background: "rgba(127,127,127,0.07)",
                borderColor: "var(--border-hairline)",
                color: "var(--text-primary)",
              }}
            >
              {desktopConfig}
            </pre>

            <div className="mt-3">
              <button
                type="button"
                onClick={() => void copyText(desktopConfig, "desktop-config")}
                className="rounded-lg border px-3 py-1.5 text-xs font-semibold transition hover:border-[var(--accent)]"
                style={{
                  borderColor: "var(--border-hairline)",
                  color: "var(--text-primary)",
                }}
              >
                {copied === "desktop-config" ? "Másolva!" : "Másolás"}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ================= WIKI PAGE MODAL ================= */}
      {pageOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={pageTitle || "Wiki oldal"}
        >
          <div
            className="absolute inset-0 bg-black/70"
            onClick={() => setPageOpen(false)}
          />

          <div
            className="poe-card relative z-10 flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border"
            style={panelStyle}
          >
            <div
              className="flex items-center gap-3 border-b px-5 py-4"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              <h3
                className="min-w-0 flex-1 truncate text-base font-bold"
                style={{ color: "var(--text-primary)" }}
                title={pageTitle}
              >
                {pageTitle || "Wiki oldal"}
              </h3>
              <button
                type="button"
                onClick={() => setPageOpen(false)}
                className="shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition hover:border-[var(--accent)]"
                style={{
                  borderColor: "var(--border-hairline)",
                  color: "var(--text-primary)",
                }}
                aria-label="Bezárás"
              >
                ✕ Bezárás
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              {pageLoading && (
                <div
                  className="text-sm"
                  style={{ color: "var(--text-muted)" }}
                >
                  Wiki oldal betöltése…
                </div>
              )}

              {!pageLoading && pageError && (
                <div
                  className="rounded-xl border px-4 py-3 text-sm"
                  style={{
                    borderColor: "rgba(239,68,68,0.45)",
                    background: "rgba(239,68,68,0.10)",
                    color: "var(--danger, #dc2626)",
                  }}
                  role="alert"
                >
                  {pageError}
                </div>
              )}

              {!pageLoading && !pageError && (
                <div
                  className="whitespace-pre-wrap text-sm leading-relaxed"
                  style={{ color: "var(--text-primary)" }}
                >
                  {pageContent || "Nincs megjeleníthető tartalom ehhez az oldalhoz."}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}