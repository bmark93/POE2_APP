"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

/* ------------------------------------------------------------------ */
/* types                                                              */
/* ------------------------------------------------------------------ */

type InputTab = "text" | "image";

type ParsedMod = {
  id: string;
  text: string;
  enabled: boolean;
  min: string;
  max: string;
};

type ParsedItem = {
  name: string;
  baseType: string;
  rarity: string;
  itemLevel: number | null;
  mods: ParsedMod[];
};

type Listing = {
  id: string;
  amount: number | null;
  currency: string;
  account: string;
  indexed: string;
  whisper: string;
};

type PriceResult = {
  min: number | null;
  median: number | null;
  currency: string;
  count: number;
  source: string;
  tradeUrl: string;
  listings: Listing[];
};

type EconomyRow = { label: string; value: string };

/* ------------------------------------------------------------------ */
/* constants / styles                                                 */
/* ------------------------------------------------------------------ */

const PANEL_STYLE: React.CSSProperties = {
  background: "var(--bg-panel)",
  border: "1px solid var(--border-hairline)",
};

const NUM_INPUT_STYLE: React.CSSProperties = {
  background: "transparent",
  border: "1px solid var(--border-hairline)",
  color: "var(--text-primary)",
};

const DEMOS: Record<string, string> = {
  Ring: `Item Class: Rings
Rarity: Rare
Doom Loop
Amethyst Ring
--------
Requirements:
Level: 64
--------
Item Level: 84
--------
+13% to Chaos Resistance (implicit)
--------
+74 to maximum Life
+38% to Fire Resistance
+41% to Cold Resistance
+15% increased Attack Speed
--------
Corrupted`,
  Helm: `Item Class: Helmets
Rarity: Rare
Gale Crown
Hubris Circlet
--------
Requirements:
Level: 69
--------
Item Level: 86
--------
+42 to Intelligence (implicit)
--------
+89 to maximum Energy Shield
+35% to Cold Resistance
+28% to Lightning Resistance
+52 to maximum Life`,
  Currency: `Item Class: Stackable Currency
Rarity: Currency
Chaos Orb
--------
Stack Size: 180/10
--------
Reforges a rare item with new random modifiers`,
};

/* ------------------------------------------------------------------ */
/* helpers                                                            */
/* ------------------------------------------------------------------ */

function str(v: unknown): string {
  if (typeof v === "string") return v;
  if (v === null || v === undefined) return "";
  return String(v);
}

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const cleaned = v.replace(/[^0-9.\-]/g, "");
    if (!cleaned || cleaned === "-" || cleaned === ".") return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function formatNumber(n: number, decimals = 2): string {
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 1000) {
    return n.toLocaleString("hu-HU", { maximumFractionDigits: 0 });
  }
  return n.toLocaleString("hu-HU", { maximumFractionDigits: decimals });
}

function prettifyLabel(key: string): string {
  const cleaned = key.replace(/[_-]+/g, " ").trim();
  if (!cleaned) return "";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function medianOf(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function rarityColor(rarity: string): string {
  const r = rarity.toLowerCase();
  if (r.includes("unique")) return "var(--rarity-unique, #b26a00)";
  if (r.includes("rare")) return "var(--rarity-rare, #a16207)";
  if (r.includes("magic")) return "var(--rarity-magic, #6366f1)";
  if (r.includes("currency")) return "var(--rarity-currency, #a16207)";
  if (r.includes("gem")) return "var(--rarity-gem, #0891b2)";
  return "var(--rarity-normal, #6b7280)";
}

function formatIndexed(value: string): string {
  if (!value) return "—";
  const trimmed = value.trim();
  if (/^\d{10}$/.test(trimmed)) {
    return new Date(Number(trimmed) * 1000).toLocaleString("hu-HU");
  }
  if (/^\d{13}$/.test(trimmed)) {
    return new Date(Number(trimmed)).toLocaleString("hu-HU");
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return trimmed;
  return parsed.toLocaleString("hu-HU");
}

function priceLabel(listing: Listing): string {
  if (listing.amount === null && !listing.currency) return "—";
  const amount = listing.amount !== null ? formatNumber(listing.amount) : "?";
  return `${amount} ${listing.currency}`.trim();
}

/* ------------------------------------------------------------------ */
/* normalizers                                                        */
/* ------------------------------------------------------------------ */

function normalizeEconomy(payload: any): EconomyRow[] {
  const rows: EconomyRow[] = [];
  const seen = new Set<string>();

  const push = (label: string, raw: unknown) => {
    const pretty = prettifyLabel(str(label));
    if (!pretty) return;
    const n = num(raw);
    if (n === null || !Number.isFinite(n)) return;
    const key = pretty.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ label: pretty, value: formatNumber(n) });
  };

  const visit = (node: any, depth: number) => {
    if (!node || depth > 3) return;
    if (Array.isArray(node)) {
      for (const entry of node) {
        if (entry && typeof entry === "object") {
          const label = str(
            entry.name ?? entry.currency ?? entry.key ?? entry.label ?? entry.icon ?? ""
          );
          const value =
            entry.value ??
            entry.rate ??
            entry.chaos ??
            entry.chaosValue ??
            entry.amount ??
            entry.price;
          if (label) push(label, value);
        }
      }
      return;
    }
    if (typeof node !== "object") return;

    for (const [key, value] of Object.entries(node)) {
      const lower = key.toLowerCase();
      if (
        lower === "league" ||
        lower === "updated" ||
        lower === "timestamp" ||
        lower === "success" ||
        lower === "ok" ||
        lower === "error"
      ) {
        continue;
      }
      if (value === null || value === undefined) continue;

      if (typeof value === "number" || typeof value === "string") {
        if (typeof value === "string" && Number.isNaN(Number(value))) continue;
        push(key, value);
        continue;
      }

      if (typeof value === "object" && !Array.isArray(value)) {
        const direct =
          (value as any).value ??
          (value as any).rate ??
          (value as any).chaos ??
          (value as any).chaosValue ??
          (value as any).amount ??
          (value as any).price;
        if (
          direct !== undefined &&
          direct !== null &&
          (typeof direct === "number" || typeof direct === "string") &&
          !Number.isNaN(Number(direct))
        ) {
          push(key, direct);
        } else if (depth < 2) {
          visit(value, depth + 1);
        }
        continue;
      }

      if (Array.isArray(value)) {
        visit(value, depth + 1);
      }
    }
  };

  const root = payload?.economy ?? payload?.data ?? payload;
  visit(root, 0);
  return rows.slice(0, 8);
}

function normalizeItem(payload: any): ParsedItem {
  const root = payload ?? {};
  const candidates: any[] = [
    root.item,
    root.parsedItem,
    root.parsed,
    root.result,
    root.data && typeof root.data === "object" ? (root.data as any).item : undefined,
    root.data,
    root,
  ];
  const src: any =
    candidates.find(
      (c) =>
        c &&
        typeof c === "object" &&
        !Array.isArray(c) &&
        (c.name ||
          c.itemName ||
          c.base_type ||
          c.baseType ||
          c.typeLine ||
          c.mods ||
          c.rarity)
    ) ?? root;

  const name = str(src.name ?? src.itemName ?? src.title ?? src.displayName ?? "");
  const baseType = str(
    src.base_type ?? src.baseType ?? src.typeLine ?? src.baseTypeName ?? src.type ?? ""
  );
  const rarity = str(src.rarity ?? src.rarityName ?? src.frameType ?? "");
  const itemLevel = num(src.item_level ?? src.itemLevel ?? src.ilvl ?? src.level);

  let rawMods: any = src.mods ?? src.modifiers ?? src.modList ?? src.explicitMods ?? src.stats ?? [];
  if (typeof rawMods === "string") {
    rawMods = rawMods
      .split(/\r?\n/)
      .map((line: string) => line.trim())
      .filter(Boolean);
  }
  if (!Array.isArray(rawMods)) rawMods = [];

  const mods: ParsedMod[] = rawMods
    .map((m: any, i: number) => {
      if (typeof m === "string") {
        return { id: `mod-${i}`, text: m, enabled: true, min: "", max: "" };
      }
      const text = str(m?.text ?? m?.name ?? m?.mod ?? m?.line ?? m?.label ?? "");
      return {
        id: str(m?.id ?? `mod-${i}`) || `mod-${i}`,
        text,
        enabled: m?.enabled !== false,
        min: m?.min !== null && m?.min !== undefined ? String(m.min) : "",
        max: m?.max !== null && m?.max !== undefined ? String(m.max) : "",
      };
    })
    .filter((m: ParsedMod) => m.text.length > 0);

  return { name, baseType, rarity, itemLevel, mods };
}

function normalizeListing(raw: any, index: number): Listing {
  const l = raw ?? {};
  const priceRaw = l.price ?? l.priceValue ?? l.cost ?? l.amount ?? null;

  let amount: number | null = null;
  let currency = "";

  if (priceRaw && typeof priceRaw === "object") {
    amount = num(priceRaw.amount ?? priceRaw.value ?? priceRaw.min);
    currency = str(priceRaw.currency ?? priceRaw.currencyType ?? priceRaw.type ?? "");
  } else if (typeof priceRaw === "string") {
    const match = priceRaw.trim().match(/^([\d.,]+)\s*(.*)$/);
    if (match) {
      amount = num(match[1]);
      currency = str(match[2]);
    } else {
      currency = priceRaw.trim();
    }
  } else if (typeof priceRaw === "number") {
    amount = priceRaw;
  }

  if (amount === null) {
    amount = num(l.amount ?? l.value ?? l.priceValue);
  }
  if (!currency) {
    currency = str(l.currency ?? l.currencyType ?? l.priceCurrency ?? "");
  }

  const account = str(
    l.account ?? l.accountName ?? l.seller ?? l.ign ?? l.player ?? l.character ?? ""
  );
  const indexed = str(
    l.indexed ?? l.indexedAt ?? l.indexedTime ?? l.listedAt ?? l.time ?? l.date ?? ""
  );

  let whisper = str(
    l.whisper ?? l.whisperMessage ?? l.tradeWhisper ?? l.message ?? l.whisper_text ?? ""
  );
  if (!whisper && account) {
    const priceText = amount !== null ? `${formatNumber(amount)} ${currency}`.trim() : "your price";
    whisper = `@${account} Hi, I would like to buy your item listed for ${priceText}.`;
  }

  const id = `${str(l.id ?? "") || "listing"}-${index}`;

  return { id, amount, currency, account, indexed, whisper };
}

function normalizeResult(payload: any): PriceResult {
  const root = payload ?? {};
  const src: any = root.result ?? root.price ?? root.data ?? root;

  const rawListings = src?.listings ?? src?.results ?? src?.items ?? root?.listings ?? [];
  const listings: Listing[] = (Array.isArray(rawListings) ? rawListings : []).map(
    (entry: any, i: number) => normalizeListing(entry, i)
  );

  const currency = str(
    src?.currency ??
      src?.primaryCurrency ??
      listings.find((l) => l.currency)?.currency ??
      ""
  );

  const amounts = listings
    .filter(
      (l) =>
        l.amount !== null &&
        (!currency || !l.currency || l.currency === currency) &&
        Number.isFinite(l.amount)
    )
    .map((l) => l.amount as number);

  const min =
    num(src?.min ?? src?.minPrice ?? src?.lowest ?? src?.lowestPrice ?? src?.minChaos) ??
    (amounts.length ? Math.min(...amounts) : null);

  const median =
    num(src?.median ?? src?.medianPrice ?? src?.medianChaos ?? src?.average ?? src?.mean) ??
    medianOf(amounts);

  const count =
    num(src?.count ?? src?.total ?? src?.listingCount ?? src?.matchCount) ?? listings.length;

  const source = str(src?.source ?? src?.origin ?? src?.provider ?? root?.source ?? "");
  const tradeUrl = str(
    src?.tradeUrl ??
      src?.trade_url ??
      src?.trade?.url ??
      root?.tradeUrl ??
      root?.trade_url ??
      ""
  );

  return { min, median, currency, count, source, tradeUrl, listings };
}

/* ------------------------------------------------------------------ */
/* tiny presentational helpers                                        */
/* ------------------------------------------------------------------ */

function CardHeader({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h3
        className="text-[11px] font-bold uppercase tracking-[0.18em]"
        style={{ color: "var(--text-muted)" }}
      >
        {title}
      </h3>
      {right}
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  accentValue,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  accentValue?: boolean;
}) {
  return (
    <div className="rounded-xl p-4" style={PANEL_STYLE}>
      <div
        className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em]"
        style={{ color: "var(--text-muted)" }}
      >
        {label}
      </div>
      <div
        className="truncate text-lg font-bold leading-tight"
        style={{ color: accentValue ? "var(--accent)" : "var(--text-primary)" }}
      >
        {value}
      </div>
      {sub ? (
        <div className="mt-1 truncate text-[11px]" style={{ color: "var(--text-muted)" }}>
          {sub}
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* component                                                          */
/* ------------------------------------------------------------------ */

export default function PriceCheckerTab() {
  /* league + economy */
  const [leagues, setLeagues] = useState<string[]>([]);
  const [league, setLeague] = useState<string>("");
  const [economy, setEconomy] = useState<any>(null);
  const [ecoLoading, setEcoLoading] = useState<boolean>(false);
  const [ecoError, setEcoError] = useState<string | null>(null);
  const ecoReqRef = useRef(0);

  /* input */
  const [inputTab, setInputTab] = useState<InputTab>("text");
  const [rawText, setRawText] = useState<string>("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  /* flow */
  const [parsing, setParsing] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* results */
  const [item, setItem] = useState<ParsedItem | null>(null);
  const [mods, setMods] = useState<ParsedMod[]>([]);
  const [result, setResult] = useState<PriceResult | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const busy = parsing || checking;

  /* ---------------------------------------------------------------- */
  /* leagues                                                          */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch("/api/price/leagues", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const rawList: unknown = data?.leagues ?? data?.data ?? data;
        const list = (Array.isArray(rawList) ? rawList : [])
          .map((entry: any) =>
            typeof entry === "string"
              ? entry
              : str(entry?.name ?? entry?.id ?? entry?.league ?? "")
          )
          .filter((l: string) => l.length > 0);

        if (cancelled) return;
        const finalList = list.length ? list : ["Standard"];
        setLeagues(finalList);
        setLeague((prev) => {
          if (prev) return prev;
          let stored: string | null = null;
          try {
            stored = window.localStorage.getItem("pc_league");
          } catch {
            stored = null;
          }
          if (stored && finalList.includes(stored)) return stored;
          return finalList[0];
        });
      } catch {
        if (cancelled) return;
        const fallback = ["Standard"];
        setLeagues(fallback);
        setLeague((prev) => prev || fallback[0]);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  /* ---------------------------------------------------------------- */
  /* economy                                                          */
  /* ---------------------------------------------------------------- */

  const loadEconomy = useCallback(async (targetLeague: string) => {
    if (!targetLeague) return;
    const seq = ++ecoReqRef.current;
    setEcoLoading(true);
    setEcoError(null);
    try {
      const res = await fetch(
        `/api/price/economy?league=${encodeURIComponent(targetLeague)}`,
        { cache: "no-store" }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (seq !== ecoReqRef.current) return;
      if (data?.error) throw new Error(String(data.error));
      setEconomy(data);
    } catch (e: any) {
      if (seq !== ecoReqRef.current) return;
      setEconomy(null);
      setEcoError(e?.message ? String(e.message) : "Nem elérhető");
    } finally {
      if (seq === ecoReqRef.current) setEcoLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!league) return;
    try {
      window.localStorage.setItem("pc_league", league);
    } catch {
      /* ignore */
    }
    void loadEconomy(league);
  }, [league, loadEconomy]);

  const ecoRows = useMemo(() => normalizeEconomy(economy), [economy]);

  /* ---------------------------------------------------------------- */
  /* image preview cleanup                                            */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  /* ---------------------------------------------------------------- */
  /* image accept + paste                                             */
  /* ---------------------------------------------------------------- */

  const acceptImage = useCallback((file: File) => {
    if (!file.type.startsWith("image/")) {
      setError("Csak képfájlt lehet feltölteni (PNG / JPG).");
      return;
    }
    setError(null);
    setImageFile(file);
    const url = URL.createObjectURL(file);
    setImagePreview(url);
  }, []);

  useEffect(() => {
    if (inputTab !== "image") return;

    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const entry of Array.from(items)) {
        if (entry.type && entry.type.startsWith("image/")) {
          const file = entry.getAsFile();
          if (file) {
            event.preventDefault();
            acceptImage(file);
            break;
          }
        }
      }
    };

    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [inputTab, acceptImage]);

  /* ---------------------------------------------------------------- */
  /* actions                                                          */
  /* ---------------------------------------------------------------- */

  const applyDemo = useCallback((key: string) => {
    setInputTab("text");
    setRawText(DEMOS[key] ?? "");
    setImageFile(null);
    setImagePreview(null);
    setError(null);
  }, []);

  const toggleMod = useCallback((id: string) => {
    setMods((prev) =>
      prev.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m))
    );
  }, []);

  const setModRange = useCallback(
    (id: string, field: "min" | "max", value: string) => {
      setMods((prev) =>
        prev.map((m) => (m.id === id ? { ...m, [field]: value } : m))
      );
    },
    []
  );

  const runCheck = useCallback(
    async (parsed: ParsedItem, filterMods: ParsedMod[]) => {
      if (!parsed) return;
      setChecking(true);
      setError(null);
      try {
        const payload = {
          league,
          item: {
            name: parsed.name,
            base_type: parsed.baseType,
            rarity: parsed.rarity,
            item_level: parsed.itemLevel,
          },
          mods: filterMods
            .filter((m) => m.enabled)
            .map((m) => ({
              text: m.text,
              min: m.min.trim() === "" ? null : Number(m.min),
              max: m.max.trim() === "" ? null : Number(m.max),
            })),
        };

        const res = await fetch("/api/price/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error(`Ár lekérés sikertelen (HTTP ${res.status})`);
        const data = await res.json();
        if (data?.error) throw new Error(String(data.error));
        setResult(normalizeResult(data));
      } catch (e) {
        setResult(null);
        setError(
          e instanceof Error ? e.message : "Ismeretlen hiba az ár lekérésekor."
        );
      } finally {
        setChecking(false);
      }
    },
    [league]
  );

  const analyze = useCallback(async () => {
    if (parsing || checking) return;
    setError(null);
    setResult(null);

    if (inputTab === "text" && !rawText.trim()) {
      setError("Illessz be egy tárgy szövegét (Ctrl+C), vagy használj Demót.");
      return;
    }
    if (inputTab === "image" && !imageFile) {
      setError("Illessz be (Cmd/Ctrl+V) vagy húzz be egy képet.");
      return;
    }

    setParsing(true);
    try {
      let res: Response;

      if (inputTab === "image" && imageFile) {
        const imageDataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("Nem sikerült beolvasni a képet."));
          reader.readAsDataURL(imageFile);
        });
        res = await fetch("/api/price/parse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageDataUrl, league }),
        });
      } else {
        res = await fetch("/api/price/parse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: rawText, league }),
        });
      }

      if (!res.ok) throw new Error(`Feldolgozás sikertelen (HTTP ${res.status})`);
      const data = await res.json();
      if (data?.error) throw new Error(String(data.error));

      const parsed = normalizeItem(data);
      if (!parsed.name && !parsed.baseType && parsed.mods.length === 0) {
        throw new Error("Nem sikerült tárgyat felismerni a bemenetből.");
      }

      setItem(parsed);
      setMods(parsed.mods);
      setParsing(false);
      await runCheck(parsed, parsed.mods);
    } catch (e) {
      setParsing(false);
      setError(
        e instanceof Error ? e.message : "Ismeretlen hiba a feldolgozáskor."
      );
    }
  }, [inputTab, rawText, imageFile, league, parsing, checking, runCheck]);

  const copyWhisper = useCallback(async (listing: Listing) => {
    if (!listing.whisper) return;
    try {
      await navigator.clipboard.writeText(listing.whisper);
      setCopiedId(listing.id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === listing.id ? null : current));
      }, 1600);
    } catch {
      setError("Nem sikerült a vágólapra másolni.");
    }
  }, []);

  /* ---------------------------------------------------------------- */
  /* derived                                                          */
  /* ---------------------------------------------------------------- */

  const currencyLabel = result?.currency || "";
  const minText =
    result && result.min !== null
      ? `${formatNumber(result.min)} ${currencyLabel}`.trim()
      : "—";
  const medianText =
    result && result.median !== null
      ? `${formatNumber(result.median)} ${currencyLabel}`.trim()
      : "—";
  const countText = result ? formatNumber(result.count, 0) : "—";
  const sourceText = result?.source || (result ? "piaci elemzés" : "");
  const tradeUrl = result?.tradeUrl || "";
  const listings = result?.listings ?? [];

  /* ---------------------------------------------------------------- */
  /* render                                                           */
  /* ---------------------------------------------------------------- */

  return (
    <div className="w-full" style={{ color: "var(--text-primary)" }}>
      {/* ============================ TOP BAR ============================ */}
      <div
        className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3"
        style={PANEL_STYLE}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className="text-[10px] font-bold uppercase tracking-[0.2em]"
            style={{ color: "var(--text-muted)" }}
          >
            Gazdasági adatok
          </span>

          {ecoLoading && ecoRows.length === 0 ? (
            <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Betöltés…
            </span>
          ) : ecoRows.length > 0 ? (
            ecoRows.map((row) => (
              <span
                key={row.label}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px]"
                style={{ border: "1px solid var(--border-hairline)" }}
              >
                <span style={{ color: "var(--text-muted)" }}>{row.label}</span>
                <span
                  className="font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  {row.value}
                </span>
              </span>
            ))
          ) : (
            <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              {ecoError ? "Nem elérhető" : "Nincs adat"}
            </span>
          )}

          <button
            type="button"
            onClick={() => league && void loadEconomy(league)}
            disabled={!league || ecoLoading}
            title="Economy frissítése"
            className="rounded-md px-2 py-1 text-[11px] leading-none disabled:opacity-40"
            style={{
              border: "1px solid var(--border-hairline)",
              color: "var(--text-muted)",
              background: "transparent",
            }}
          >
            ⟳
          </button>
        </div>

        <label
          className="flex items-center gap-2 text-[11px]"
          style={{ color: "var(--text-muted)" }}
        >
          <span className="font-bold uppercase tracking-[0.18em]">Liga</span>
          <select
            value={league}
            onChange={(e) => setLeague(e.target.value)}
            className="rounded-md px-2 py-1.5 text-xs outline-none"
            style={{
              background: "var(--bg-panel)",
              border: "1px solid var(--border-hairline)",
              color: "var(--text-primary)",
            }}
          >
            {league && !leagues.includes(league) ? (
              <option value={league}>{league}</option>
            ) : null}
            {leagues.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* ============================ MAIN GRID ============================ */}
      <div className="grid grid-cols-1 lg:grid-cols-[430px_1fr] gap-5 items-start">
        {/* ---------------------------- LEFT COLUMN ---------------------------- */}
        <div className="flex min-w-0 flex-col gap-5">
          {/* 1. INPUT CARD */}
          <section className="rounded-xl p-4" style={PANEL_STYLE}>
            <div
              className="mb-3 grid grid-cols-2 gap-1 rounded-lg p-1"
              style={{ border: "1px solid var(--border-hairline)" }}
            >
              {(["text", "image"] as InputTab[]).map((tab) => {
                const active = inputTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setInputTab(tab)}
                    className="rounded-md px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider transition"
                    style={{
                      background: active ? "var(--accent)" : "transparent",
                      color: active
                        ? "var(--accent-contrast, #101010)"
                        : "var(--text-muted)",
                      border: "1px solid transparent",
                    }}
                  >
                    {tab === "text" ? "Ctrl+C Szöveg" : "Kép / Cmd+V"}
                  </button>
                );
              })}
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span
                className="text-[10px] font-bold uppercase tracking-[0.18em]"
                style={{ color: "var(--text-muted)" }}
              >
                Demo
              </span>
              {Object.keys(DEMOS).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyDemo(key)}
                  className="rounded-md px-2.5 py-1 text-[11px] font-semibold transition"
                  style={{
                    border: "1px solid var(--border-hairline)",
                    color: "var(--text-primary)",
                    background: "transparent",
                  }}
                >
                  {key}
                </button>
              ))}
            </div>

            {inputTab === "text" ? (
              <textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                spellCheck={false}
                placeholder={
                  "Illeszd be a tárgy szövegét (Ctrl+C a játékban)...\n\nItem Class: ...\nRarity: Rare\n...\n--------\nItem Level: 84\n--------\n+74 to maximum Life"
                }
                className="h-56 w-full resize-y rounded-lg px-3 py-2.5 font-mono text-[11.5px] leading-relaxed outline-none"
                style={{
                  background: "transparent",
                  border: "1px solid var(--border-hairline)",
                  color: "var(--text-primary)",
                }}
              />
            ) : (
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const file = e.dataTransfer?.files?.[0];
                  if (file) acceptImage(file);
                }}
                className="flex h-56 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg px-4 text-center"
                style={{
                  border: `1px dashed ${
                    dragging ? "var(--accent)" : "var(--border-hairline)"
                  }`,
                  background: dragging ? "rgba(127,127,127,0.08)" : "transparent",
                }}
              >
                {imagePreview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={imagePreview}
                    alt="Tárgy előnézet"
                    className="max-h-36 w-auto rounded-md object-contain"
                    style={{ border: "1px solid var(--border-hairline)" }}
                  />
                ) : (
                  <span className="text-2xl" aria-hidden>
                    🖼
                  </span>
                )}
                <div
                  className="text-xs font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  {imageFile
                    ? imageFile.name
                    : "Kattints, húzz be vagy illessz be képet (Cmd/Ctrl+V)"}
                </div>
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  PNG / JPG – a kép OCR-rel lesz feldolgozva
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                if (file) acceptImage(file);
                e.currentTarget.value = "";
              }}
            />

            <button
              type="button"
              onClick={() => void analyze()}
              disabled={busy}
              className="mt-3 w-full rounded-lg px-4 py-2.5 text-[13px] font-extrabold uppercase tracking-wider transition disabled:cursor-not-allowed disabled:opacity-60"
              style={{
                background: "var(--accent)",
                color: "var(--accent-contrast, #101010)",
                border: "1px solid var(--accent)",
              }}
            >
              {parsing
                ? inputTab === "image"
                  ? "OCR folyamatban…"
                  : "Elemzés…"
                : checking
                  ? "Ár lekérése…"
                  : inputTab === "image"
                    ? "Kép Elemzése (OCR)"
                    : "Elemzés & Ár Lekérése"}
            </button>

            {error ? (
              <div
                className="mt-3 rounded-lg px-3 py-2 text-[11px] leading-snug"
                style={{
                  border: "1px solid var(--border-hairline)",
                  color: "var(--danger, #dc2626)",
                  background: "rgba(224,82,74,0.08)",
                }}
              >
                {error}
              </div>
            ) : null}
          </section>

          {/* 2. FELISMERT TÁRGY */}
          <section className="rounded-xl p-4" style={PANEL_STYLE}>
            <CardHeader title="Felismert tárgy" />

            {item ? (
              <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div
                      className="truncate text-base font-bold leading-tight"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {item.name || "—"}
                    </div>
                    <div
                      className="truncate text-xs"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {item.baseType || "—"}
                    </div>
                  </div>

                  {item.rarity ? (
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                      style={{
                        border: "1px solid var(--border-hairline)",
                        color: rarityColor(item.rarity),
                        background: "transparent",
                      }}
                    >
                      {item.rarity}
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span
                    className="rounded-md px-2 py-1"
                    style={{
                      border: "1px solid var(--border-hairline)",
                      color: "var(--text-muted)",
                    }}
                  >
                    Tárgyszint{" "}
                    <strong style={{ color: "var(--text-primary)" }}>
                      {item.itemLevel !== null ? item.itemLevel : "—"}
                    </strong>
                  </span>
                  <span
                    className="rounded-md px-2 py-1"
                    style={{
                      border: "1px solid var(--border-hairline)",
                      color: "var(--text-muted)",
                    }}
                  >
                    Módok{" "}
                    <strong style={{ color: "var(--text-primary)" }}>
                      {item.mods.length}
                    </strong>
                  </span>
                </div>
              </div>
            ) : (
              <div
                className="py-4 text-center text-xs leading-relaxed"
                style={{ color: "var(--text-muted)" }}
              >
                Még nincs felismert tárgy. Illessz be szöveget vagy képet, majd
                kattints az elemzésre.
              </div>
            )}
          </section>

          {/* 3. MOD MATCHER SZŰRŐK */}
          <section className="rounded-xl p-4" style={PANEL_STYLE}>
            <CardHeader
              title="Módosító szűrők"
              right={
                <button
                  type="button"
                  onClick={() => {
                    if (item) void runCheck(item, mods);
                  }}
                  disabled={!item || busy}
                  className="rounded-md px-2.5 py-1 text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-40"
                  style={{
                    border: "1px solid var(--border-hairline)",
                    color: item ? "var(--text-primary)" : "var(--text-muted)",
                    background: "transparent",
                  }}
                >
                  {checking ? "Ellenőrzés…" : "Újraellenőrzés"}
                </button>
              }
            />

            {mods.length === 0 ? (
              <div
                className="py-4 text-center text-xs leading-relaxed"
                style={{ color: "var(--text-muted)" }}
              >
                Nincs felismert módosító. Az elemzés után itt tudod szűrni a
                modokat minimum / maximum értékekkel.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {mods.map((mod) => (
                  <div
                    key={mod.id}
                    className="flex items-start gap-2 rounded-lg px-2.5 py-2"
                    style={{
                      border: "1px solid var(--border-hairline)",
                      opacity: mod.enabled ? 1 : 0.5,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={mod.enabled}
                      onChange={() => toggleMod(mod.id)}
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer"
                      style={{ accentColor: "var(--accent)" }}
                      aria-label={`Mod engedélyezése: ${mod.text}`}
                    />
                    <div className="min-w-0 flex-1">
                      <div
                        className="break-words text-[11px] leading-snug"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {mod.text}
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <input
                          type="number"
                          inputMode="decimal"
                          value={mod.min}
                          onChange={(e) =>
                            setModRange(mod.id, "min", e.target.value)
                          }
                          placeholder="min"
                          disabled={!mod.enabled}
                          className="w-16 rounded-md px-2 py-1 text-[11px] outline-none disabled:opacity-40"
                          style={NUM_INPUT_STYLE}
                        />
                        <span
                          className="text-[11px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          –
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          value={mod.max}
                          onChange={(e) =>
                            setModRange(mod.id, "max", e.target.value)
                          }
                          placeholder="max"
                          disabled={!mod.enabled}
                          className="w-16 rounded-md px-2 py-1 text-[11px] outline-none disabled:opacity-40"
                          style={NUM_INPUT_STYLE}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* ---------------------------- RIGHT COLUMN ---------------------------- */}
        <div className="flex min-w-0 flex-col gap-5">
          {/* 1. KPI CARDS */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
            <KpiCard
              label="Minimum ár"
              value={minText}
              sub={
                result
                  ? `${listings.length} megjelenített ajánlat`
                  : "Nincs még elemzés"
              }
            />

            <KpiCard
              label="Medián ár (fő)"
              value={medianText}
              accentValue
              sub={result ? `${currencyLabel || "fő valuta"}` : "Nincs még elemzés"}
            />

            <KpiCard
              label="Találatok & forrás"
              value={countText}
              sub={sourceText || "—"}
            />

            <div
              className="flex flex-col rounded-xl p-4"
              style={PANEL_STYLE}
            >
              <div
                className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em]"
                style={{ color: "var(--text-muted)" }}
              >
                Kereskedés
              </div>
              <a
                href={tradeUrl || undefined}
                target="_blank"
                rel="noreferrer"
                aria-disabled={!tradeUrl}
                onClick={(e) => {
                  if (!tradeUrl) e.preventDefault();
                }}
                className="mt-auto flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold"
                style={{
                  background: tradeUrl ? "var(--accent)" : "transparent",
                  color: tradeUrl
                    ? "var(--accent-contrast, #101010)"
                    : "var(--text-muted)",
                  border: `1px solid ${
                    tradeUrl ? "var(--accent)" : "var(--border-hairline)"
                  }`,
                  pointerEvents: tradeUrl ? "auto" : "none",
                  textDecoration: "none",
                }}
              >
                Official Trade Link
                <span aria-hidden>↗</span>
              </a>
            </div>
          </div>

          {/* 2. ÉLŐ LISTINGEK & PIACI ELEMZÉS */}
          <section className="rounded-xl p-4" style={PANEL_STYLE}>
            <CardHeader
              title="Élő listingek & piaci elemzés"
              right={
                result ? (
                  <span
                    className="text-[11px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {listings.length} találat
                    {currencyLabel ? ` · ${currencyLabel}` : ""}
                  </span>
                ) : null
              }
            />

            <div className="overflow-x-auto">
              <table
                className="poe-table w-full text-left text-xs"
                style={{ borderCollapse: "collapse", width: "100%" }}
              >
                <thead>
                  <tr>
                    <th
                      className="pb-2 pr-3 text-[10px] font-bold uppercase tracking-wider"
                      style={{
                        color: "var(--text-muted)",
                        borderBottom: "1px solid var(--border-hairline)",
                      }}
                    >
                      Ár
                    </th>
                    <th
                      className="pb-2 pr-3 text-[10px] font-bold uppercase tracking-wider"
                      style={{
                        color: "var(--text-muted)",
                        borderBottom: "1px solid var(--border-hairline)",
                      }}
                    >
                      Account
                    </th>
                    <th
                      className="pb-2 pr-3 text-[10px] font-bold uppercase tracking-wider"
                      style={{
                        color: "var(--text-muted)",
                        borderBottom: "1px solid var(--border-hairline)",
                      }}
                    >
                      Indexed
                    </th>
                    <th
                      className="pb-2 text-right text-[10px] font-bold uppercase tracking-wider"
                      style={{
                        color: "var(--text-muted)",
                        borderBottom: "1px solid var(--border-hairline)",
                      }}
                    >
                      Whisper
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {listings.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="py-6 text-center text-xs"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {checking
                          ? "Ár lekérése folyamatban…"
                          : "Nincs megjeleníthető listing. Elemezz egy tárgyat a bal oldalon."}
                      </td>
                    </tr>
                  ) : (
                    listings.map((listing) => (
                      <tr key={listing.id}>
                        <td
                          className="whitespace-nowrap py-2 pr-3 font-semibold"
                          style={{
                            color: "var(--accent)",
                            borderBottom: "1px solid var(--border-hairline)",
                          }}
                        >
                          {priceLabel(listing)}
                        </td>
                        <td
                          className="max-w-[200px] truncate py-2 pr-3"
                          style={{
                            color: "var(--text-primary)",
                            borderBottom: "1px solid var(--border-hairline)",
                          }}
                          title={listing.account}
                        >
                          {listing.account || "—"}
                        </td>
                        <td
                          className="whitespace-nowrap py-2 pr-3"
                          style={{
                            color: "var(--text-muted)",
                            borderBottom: "1px solid var(--border-hairline)",
                          }}
                        >
                          {formatIndexed(listing.indexed)}
                        </td>
                        <td
                          className="py-2 text-right"
                          style={{
                            borderBottom: "1px solid var(--border-hairline)",
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => void copyWhisper(listing)}
                            disabled={!listing.whisper}
                            className="rounded-md px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider transition disabled:cursor-not-allowed disabled:opacity-40"
                            style={{
                              border: "1px solid var(--border-hairline)",
                              color:
                                copiedId === listing.id
                                  ? "var(--accent)"
                                  : "var(--text-primary)",
                              background: "transparent",
                            }}
                          >
                            {copiedId === listing.id
                              ? "Másolva ✓"
                              : "Copy Whisper"}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}