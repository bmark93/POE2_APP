"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Moon, Sun } from "lucide-react";
import RagSearchTab from "@/components/RagSearchTab";
import BuildsTab from "@/components/BuildsTab";
import PriceCheckerTab from "@/components/PriceCheckerTab";

type TabKey = "rag" | "builds" | "price";
type Theme = "dark" | "light";

interface ApiStatus {
  connected?: boolean;
  ok?: boolean;
  dbSize?: string | number;
  db_size?: string | number;
  db?: {
    connected?: boolean;
    size?: string | number;
    sizeBytes?: number;
    size_mb?: number;
  };
  database?: {
    connected?: boolean;
    size?: string | number;
    sizeBytes?: number;
    size_mb?: number;
  };
  embeddingModel?: string;
  embedding_model?: string;
  model?: string;
  embedding?: {
    model?: string;
  };
  config?: {
    embeddingModel?: string;
    model?: string;
  };
  stats?: {
    dbSize?: string | number;
    db_size?: string | number;
    embeddingModel?: string;
    embedding_model?: string;
  };
  sync?: {
    running?: boolean;
    status?: string;
    progress?: number;
  };
  [key: string]: unknown;
}

const TABS: ReadonlyArray<{ key: TabKey; label: string }> = [
  { key: "rag", label: "RAG & Indexelés" },
  { key: "builds", label: "Build Guide & Leveling" },
  { key: "price", label: "Price Checker" },
];

function isTheme(value: unknown): value is Theme {
  return value === "dark" || value === "light";
}

function readTabFromHash(): TabKey {
  const hash = window.location.hash.replace(/^#/, "").toLowerCase();
  if (hash === "rag" || hash === "builds" || hash === "price") {
    return hash;
  }
  return "rag";
}

function pickDisplayValue(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }
  return null;
}

function formatBytes(bytes: number): string | null {
  if (!Number.isFinite(bytes) || bytes < 0) return null;
  if (bytes < 1024) return `${bytes} B`;

  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[unitIndex]}`;
}

function getDbSize(status: ApiStatus | null): string | null {
  if (!status) return null;

  const explicit = pickDisplayValue(
    status.dbSize,
    status.db_size,
    status.db?.size,
    status.database?.size,
    status.stats?.dbSize,
    status.stats?.db_size
  );

  if (explicit) return explicit;

  const megabytes = status.db?.size_mb ?? status.database?.size_mb;
  if (typeof megabytes === "number" && Number.isFinite(megabytes)) {
    return `${megabytes.toFixed(megabytes >= 100 ? 0 : 1)} MB`;
  }

  const bytes = status.db?.sizeBytes ?? status.database?.sizeBytes;
  if (typeof bytes === "number" && Number.isFinite(bytes)) {
    return formatBytes(bytes);
  }

  return null;
}

function getEmbeddingModel(status: ApiStatus | null): string | null {
  if (!status) return null;

  return pickDisplayValue(
    status.embeddingModel,
    status.embedding_model,
    status.embedding?.model,
    status.config?.embeddingModel,
    status.config?.model,
    status.stats?.embeddingModel,
    status.stats?.embedding_model,
    status.model
  );
}

function applyTheme(nextTheme: Theme): void {
  document.documentElement.setAttribute("data-theme", nextTheme);
  document.documentElement.style.colorScheme = nextTheme;

  try {
    window.localStorage.setItem("poe2_theme", nextTheme);
  } catch {
    // localStorage can be unavailable in restricted browsing contexts.
  }

  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get("theme") !== nextTheme) {
      url.searchParams.set("theme", nextTheme);
      window.history.replaceState(
        window.history.state,
        "",
        `${url.pathname}${url.search}${url.hash}`
      );
    }
  } catch {
    // Ignore URL synchronization failures.
  }
}

export default function Page() {
  const [activeTab, setActiveTab] = useState<TabKey>("rag");
  const [theme, setTheme] = useState<Theme>("dark");
  const [themeReady, setThemeReady] = useState(false);
  const [status, setStatus] = useState<ApiStatus | null>(null);

  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const response = await fetch("/api/status", {
        method: "GET",
        cache: "no-store",
        headers: {
          Accept: "application/json",
        },
      });

      if (!response.ok) {
        throw new Error(`Status endpoint returned ${response.status}`);
      }

      const data = (await response.json()) as ApiStatus;
      if (mountedRef.current) {
        setStatus(data);
      }
    } catch (error) {
      if (mountedRef.current) {
        console.error("Failed to load /api/status", error);
      }
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  const isSyncing = status?.sync?.running === true;

  useEffect(() => {
    if (!isSyncing) return;

    const intervalId = window.setInterval(() => {
      void fetchStatus();
    }, 4000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [isSyncing, fetchStatus]);

  useEffect(() => {
    setActiveTab(readTabFromHash());

    const handleLocationChange = () => {
      setActiveTab(readTabFromHash());
    };

    window.addEventListener("hashchange", handleLocationChange);
    window.addEventListener("popstate", handleLocationChange);

    return () => {
      window.removeEventListener("hashchange", handleLocationChange);
      window.removeEventListener("popstate", handleLocationChange);
    };
  }, []);

  const selectTab = useCallback((tab: TabKey) => {
    setActiveTab(tab);

    const nextHash = `#${tab}`;
    if (window.location.hash !== nextHash) {
      try {
        window.history.replaceState(
          window.history.state,
          "",
          `${window.location.pathname}${window.location.search}${nextHash}`
        );
      } catch {
        window.location.hash = nextHash;
      }
    }
  }, []);

  useEffect(() => {
    let storedTheme: string | null = null;

    try {
      storedTheme = window.localStorage.getItem("poe2_theme");
    } catch {
      storedTheme = null;
    }

    const queryTheme = new URLSearchParams(window.location.search).get("theme");
    const attributeTheme = document.documentElement.getAttribute("data-theme");
    const nextTheme = [queryTheme, storedTheme, attributeTheme].find(isTheme) ?? "dark";

    setTheme(nextTheme);
    setThemeReady(true);
  }, []);

  useEffect(() => {
    if (!themeReady) return;
    applyTheme(theme);
  }, [theme, themeReady]);

  const toggleTheme = useCallback(() => {
    setTheme((currentTheme) => (currentTheme === "dark" ? "light" : "dark"));
  }, []);

  const dbSize = getDbSize(status);
  const embeddingModel = getEmbeddingModel(status);

  const isConnected = Boolean(
    status &&
      (status.connected ??
        status.ok ??
        status.db?.connected ??
        status.database?.connected ??
        true)
  );

  const connectionLabel =
    status === null ? "Kapcsolódás…" : isConnected ? "Kapcsolódva" : "Offline";

  return (
    <>
      <header className="poe-topbar">
        <div className="poe-topbar__brand">
          <span className="poe-emblem" aria-hidden="true">
            <svg
              viewBox="0 0 48 48"
              width="40"
              height="40"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <linearGradient
                  id="poe2-gold-emblem"
                  x1="8"
                  y1="5"
                  x2="41"
                  y2="44"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop stopColor="#FFF2B0" />
                  <stop offset="0.38" stopColor="#E8B84B" />
                  <stop offset="0.72" stopColor="#B77A1B" />
                  <stop offset="1" stopColor="#6E4309" />
                </linearGradient>
              </defs>
              <circle
                cx="24"
                cy="24"
                r="20.5"
                stroke="url(#poe2-gold-emblem)"
                strokeWidth="2.4"
              />
              <path
                d="M24 6.5L28.6 16.1L39.5 17.7L31.6 25.4L33.5 36.3L24 31.2L14.5 36.3L16.4 25.4L8.5 17.7L19.4 16.1L24 6.5Z"
                fill="url(#poe2-gold-emblem)"
              />
              <circle
                cx="24"
                cy="23.5"
                r="5"
                fill="#130F08"
                stroke="url(#poe2-gold-emblem)"
                strokeWidth="1.8"
              />
              <path
                d="M24 19.2V27.8M19.7 23.5H28.3"
                stroke="url(#poe2-gold-emblem)"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
          </span>

          <div className="poe-topbar__titles">
            <span className="poe-topbar__eyebrow">PoE 2</span>
            <h1 className="poe-topbar__title">
              Path of Exile 2 — Wiki &amp; Cargo Hybrid RAG
            </h1>
          </div>
        </div>

        <div className="poe-topbar__meta">
          <div
            className={`poe-status-pill${isConnected ? " is-connected" : ""}`}
            role="status"
            aria-live="polite"
            title={
              status
                ? [connectionLabel, dbSize, embeddingModel].filter(Boolean).join(" · ")
                : "Állapot lekérdezése…"
            }
          >
            <span
              className={`poe-status-pill__dot${isConnected ? " is-online" : " is-offline"}`}
              aria-hidden="true"
            />
            <span className="poe-status-pill__label">{connectionLabel}</span>

            {dbSize ? (
              <>
                <span className="poe-status-pill__separator" aria-hidden="true">
                  •
                </span>
                <span className="poe-status-pill__value">{dbSize}</span>
              </>
            ) : null}

            {embeddingModel ? (
              <>
                <span className="poe-status-pill__separator" aria-hidden="true">
                  •
                </span>
                <span className="poe-status-pill__value poe-status-pill__model">
                  {embeddingModel}
                </span>
              </>
            ) : null}
          </div>

          <button
            type="button"
            className="poe-theme-toggle"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Váltás világos témára" : "Váltás sötét témára"}
            title={theme === "dark" ? "Világos téma" : "Sötét téma"}
          >
            {theme === "dark" ? (
              <Sun size={18} strokeWidth={2.2} aria-hidden="true" />
            ) : (
              <Moon size={18} strokeWidth={2.2} aria-hidden="true" />
            )}
          </button>
        </div>

        <nav className="poe-nav" aria-label="Fő navigáció">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.key;

            return (
              <button
                key={tab.key}
                type="button"
                className={`poe-nav-pill${isActive ? " is-active" : ""}`}
                onClick={() => selectTab(tab.key)}
                aria-pressed={isActive}
                aria-current={isActive ? "page" : undefined}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="poe-main">
        {activeTab === "rag" ? (
          <RagSearchTab status={status} onRefreshStatus={fetchStatus} />
        ) : null}

        {activeTab === "builds" ? <BuildsTab theme={theme} /> : null}

        {activeTab === "price" ? <PriceCheckerTab /> : null}
      </main>
    </>
  );
}