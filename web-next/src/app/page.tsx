"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ComponentType } from "react";
import { Coins, Moon, Search, Sun, Zap } from "lucide-react";

import BuildsTab from "@/components/BuildsTab";
import PriceCheckerTab from "@/components/PriceCheckerTab";
import RagSearchTab from "@/components/RagSearchTab";

export type Theme = "light" | "dark";

export interface Status {
  stats?: {
    db_size_pretty?: string;
    [key: string]: unknown;
  };
  config?: {
    embedding_model?: string;
    [key: string]: unknown;
  };
  sync?: {
    running?: boolean;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

type TabId = "rag" | "builds" | "price";

interface TabDef {
  id: TabId;
  label: string;
  hash: string;
  Icon: ComponentType<{ size?: number | string; className?: string }>;
}

const GOLD = "var(--accent, #c8a24a)";
const POLL_INTERVAL_MS = 4000;
const THEME_KEY = "poe2_theme";
const FALLBACK_EMBEDDING = "BAAI/bge-small-en-v1.5";

const TABS: TabDef[] = [
  { id: "rag", label: "RAG & INDEXELÉS", hash: "#rag", Icon: Search },
  { id: "builds", label: "BUILD GUIDE & LEVELING", hash: "#builds", Icon: Zap },
  { id: "price", label: "PRICE CHECKER", hash: "#price", Icon: Coins },
];

const PILL_CLASS =
  "inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-[11px] font-medium leading-none text-[var(--text-secondary)]";

function isTheme(value: unknown): value is Theme {
  return value === "dark" || value === "light";
}

function tabFromHash(hash: string): TabId {
  const clean = hash.replace(/^#/, "").trim().toLowerCase();
  if (clean === "builds" || clean === "build" || clean === "build-guide") {
    return "builds";
  }
  if (clean === "price" || clean === "price-checker" || clean === "prices") {
    return "price";
  }
  return "rag";
}

function readHash(): TabId {
  if (typeof window === "undefined") return "rag";
  return tabFromHash(window.location.hash);
}

function readInitialTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  try {
    const fromQuery = new URLSearchParams(window.location.search).get("theme");
    if (isTheme(fromQuery)) return fromQuery;
  } catch {
    // ignore malformed query strings
  }
  try {
    const stored = window.localStorage.getItem(THEME_KEY);
    if (isTheme(stored)) return stored;
  } catch {
    // localStorage unavailable (private mode / SSR)
  }
  return "dark";
}

function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.style.colorScheme = theme;
}

function persistTheme(theme: Theme) {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore storage errors
  }
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<TabId>("rag");
  const [theme, setTheme] = useState<Theme>("dark");
  const [status, setStatus] = useState<Status | null>(null);
  const [connected, setConnected] = useState(false);

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);

  const fetchStatus = useCallback(async () => {
    if (typeof window === "undefined") return;
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const res = await fetch("/api/status", {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        throw new Error(`GET /api/status failed with ${res.status}`);
      }
      const data = (await res.json()) as Status;
      if (!mountedRef.current) return;
      setStatus(data);
      setConnected(true);
    } catch {
      if (!mountedRef.current) return;
      setConnected(false);
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  // Mount: theme init, hash sync, first status fetch, listeners.
  useEffect(() => {
    mountedRef.current = true;

    const initialTheme = readInitialTheme();
    setTheme(initialTheme);
    applyTheme(initialTheme);
    persistTheme(initialTheme);

    const syncFromLocation = () => {
      setActiveTab(readHash());
    };
    syncFromLocation();

    window.addEventListener("hashchange", syncFromLocation);
    window.addEventListener("popstate", syncFromLocation);

    void fetchStatus();

    return () => {
      mountedRef.current = false;
      window.removeEventListener("hashchange", syncFromLocation);
      window.removeEventListener("popstate", syncFromLocation);
    };
  }, [fetchStatus]);

  // Poll /api/status every 4s only while a sync is running.
  const isSyncing = status?.sync?.running === true;

  useEffect(() => {
    if (!isSyncing) return;
    const id = window.setInterval(() => {
      void fetchStatus();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [isSyncing, fetchStatus]);

  const toggleTheme = useCallback(() => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    applyTheme(next);
    persistTheme(next);
  }, [theme]);

  const selectTab = useCallback((tab: TabId) => {
    setActiveTab(tab);
    const target = TABS.find((t) => t.id === tab)?.hash ?? "#rag";
    if (typeof window !== "undefined" && window.location.hash !== target) {
      const url = `${window.location.pathname}${window.location.search}${target}`;
      try {
        window.history.pushState({ tab }, "", url);
      } catch {
        window.location.hash = target;
      }
    }
  }, []);

  const dbSize = status?.stats?.db_size_pretty || "—";
  const embeddingModel = status?.config?.embedding_model || FALLBACK_EMBEDDING;
  const themeLabel = theme === "dark" ? "Light" : "Dark";

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <header className="poe-topbar sticky top-0 z-50 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] backdrop-blur-md">
        {/* Row 1 */}
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-5 py-2">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[3px] text-[11px] font-black tracking-[0.02em] text-[#17130a] shadow-[0_0_0_1px_rgba(200,162,74,0.55),0_2px_10px_rgba(200,162,74,0.25)]"
              style={{
                fontFamily: "'Cinzel', Georgia, 'Times New Roman', serif",
                background:
                  "linear-gradient(140deg, #f0d68a 0%, var(--gold, #c8a24a) 45%, #8a6d24 100%)",
              }}
            >
              POE
            </span>

            <div className="min-w-0">
              <h1
                className="truncate text-[16px] font-semibold leading-tight tracking-wide md:text-[18px]"
                style={{ fontFamily: "'Cinzel', Georgia, 'Times New Roman', serif" }}
              >
                Path of Exile 2 <span style={{ color: GOLD }}>—</span> Wiki &amp; Cargo
                Hybrid RAG
              </h1>
              <p className="truncate text-[11px] leading-tight text-[var(--text-muted)]">
                pgvector + MCP Knowledge Base &amp; Interactive Build Guides
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            <span className={PILL_CLASS} title="Backend kapcsolat állapota">
              <span
                aria-hidden="true"
                className={
                  connected
                    ? "h-1.5 w-1.5 rounded-full bg-emerald-400"
                    : "h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400"
                }
              />
              {connected ? "Kapcsolódva" : "Kapcsolódás..."}
            </span>

            <span className={PILL_CLASS} title="Adatbázis méret">
              <span className="text-[var(--text-muted)]">Adatbázis:</span>
              <span className="font-semibold text-[var(--text-primary)]">{dbSize}</span>
            </span>

            <span className={PILL_CLASS} title="Aktív embedding modell">
              <span className="text-[var(--text-muted)]">Embedding:</span>
              <span className="font-semibold text-[var(--text-primary)]">
                {embeddingModel}
              </span>
            </span>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Váltás világos témára" : "Váltás sötét témára"}
              title={theme === "dark" ? "Váltás világos témára" : "Váltás sötét témára"}
              className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-[11px] font-medium leading-none text-[var(--text-secondary)] transition-colors hover:border-[color:var(--accent,#c8a24a)] hover:text-[color:var(--accent,#c8a24a)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent,#c8a24a)]"
            >
              {theme === "dark" ? <Sun size={13} /> : <Moon size={13} />}
              {themeLabel}
            </button>
          </div>
        </div>

        {/* Row 2 */}
        <div className="border-t border-[var(--border-subtle)]">
          <nav
            role="tablist"
            aria-label="Fő navigáció"
            className="mx-auto flex max-w-[1280px] items-center gap-6 overflow-x-auto px-5"
          >
            {TABS.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={`panel-${id}`}
                  onClick={() => selectTab(id)}
                  className={
                    active
                      ? "relative flex items-center gap-2 whitespace-nowrap py-3 text-[12px] font-semibold uppercase tracking-[0.08em] transition-colors focus:outline-none"
                      : "relative flex items-center gap-2 whitespace-nowrap py-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] focus:outline-none"
                  }
                  style={active ? { color: GOLD } : undefined}
                >
                  <Icon size={14} />
                  {label}
                  <span
                    aria-hidden="true"
                    className={
                      active
                        ? "pointer-events-none absolute inset-x-0 bottom-0 h-[2px] opacity-100 transition-opacity"
                        : "pointer-events-none absolute inset-x-0 bottom-0 h-[2px] opacity-0 transition-opacity"
                    }
                    style={{ background: GOLD }}
                  />
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="flex-1" id={`panel-${activeTab}`} role="tabpanel">
        <div className="mx-auto w-full max-w-[1280px] px-5 py-5">
          {activeTab === "rag" && (
            <RagSearchTab status={status} onRefreshStatus={fetchStatus} />
          )}
          {activeTab === "builds" && <BuildsTab theme={theme} />}
          {activeTab === "price" && <PriceCheckerTab />}
        </div>
      </main>
    </div>
  );
}