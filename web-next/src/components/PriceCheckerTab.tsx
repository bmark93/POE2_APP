"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Clipboard,
  Coins,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Search,
  Upload,
  X,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Types                                                              */
/* ------------------------------------------------------------------ */

type ParsedMod = {
  id: string;
  text: string;
  min: number | null;
  max: number | null;
  enabled: boolean;
};

type ParsedItem = {
  name?: string | null;
  base_type?: string | null;
  rarity?: string | null;
  item_level?: number | string | null;
  [key: string]: unknown;
};

type Listing = Record<string, any>;
type CheckResult = Record<string, any>;
type TickerEntry = { label: string; value: string };

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  return String(e);
}

function toNumber(v: any): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = parseFloat(v.replace(/,/g, ".").replace(/[^0-9.\-]/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function formatNum(v: any): string {
  const n = toNumber(v);
  if (n === null) return String(v ?? "—");
  if (Number.isInteger(n)) return n.toLocaleString("hu-HU");
  return n.toLocaleString("hu-HU", { maximumFractionDigits: 2 });
}

function pickPrice(v: any): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "number") return formatNum(v);
  if (typeof v === "string") return v;
  if (typeof v === "object") {
    const amt = v.amount ?? v.value ?? v.price ?? v.divine ?? v.chaos;
    const cur = v.currency ?? v.unit ?? v.currency_type;
    if (amt !== null && amt !== undefined) {
      const num = toNumber(amt);
      const txt = num !== null ? formatNum(num) : String(amt);
      return cur ? `${txt} ${cur}` : txt;
    }
    if (v.text) return String(v.text);
  }
  return "—";
}

function relTime(ms: number): string {
  const diff = Date.now() - ms;
  if (diff < 0) return "most";
  if (diff < 60_000) return "most";
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins} perce`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} órája`;
  const days = Math.floor(hours / 24);
  return `${days} napja`;
}

function formatIndexed(v: any): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "number") {
    const ms = v > 1e12 ? v : v * 1000;
    return relTime(ms);
  }
  const d = new Date(String(v));
  if (!Number.isNaN(d.getTime())) return relTime(d.getTime());
  return String(v);
}

function normalizeEconomy(raw: any): TickerEntry[] {
  const out: TickerEntry[] = [];
  if (!raw) return out;

  const candidates = Array.isArray(raw)
    ? raw
    : raw.items ?? raw.currencies ?? raw.rates ?? raw.economy ?? raw.data ?? null;

  if (Array.isArray(candidates)) {
    for (const it of candidates) {
      if (!it) continue;
      if (typeof it === "string") {
        out.push({ label: it, value: "—" });
        continue;
      }
      const label = String(
        it.name ?? it.currency ?? it.label ?? it.id ?? it.key ?? ""
      ).trim();
      if (!label) continue;
      const rawVal =
        it.chaos_value ??
        it.chaosValue ??
        it.divine_value ??
        it.divineValue ??
        it.chaos ??
        it.value ??
        it.rate ??
        it.price;
      const suffix = it.unit ? ` ${it.unit}` : "";
      const num = toNumber(rawVal);
      out.push({
        label,
        value:
          rawVal === null || rawVal === undefined
            ? "—"
            : `${num !== null ? formatNum(num) : String(rawVal)}${suffix}`,
      });
    }
  }

  if (out.length === 0 && typeof raw === "object" && !Array.isArray(raw)) {
    const source = raw.rates ?? raw.economy ?? raw.prices ?? raw;
    if (source && typeof source === "object" && !Array.isArray(source)) {
      for (const [k, v] of Object.entries(source)) {
        if (
          ["league", "updated_at", "updatedAt", "timestamp", "id", "name", "data", "items"].includes(
            k
          )
        ) {
          continue;
        }
        if (typeof v === "number" || typeof v === "string") {
          out.push({ label: k, value: formatNum(v) });
        }
      }
    }
  }

  return out;
}

function normalizeParsed(raw: any): ParsedItem | null {
  if (!raw || typeof raw !== "object") return null;
  const src =
    raw.item ?? raw.parsed_item ?? raw.parsedItem ?? raw.result ?? raw.data ?? raw;
  if (!src || typeof src !== "object") return null;

  const item: ParsedItem = {
    ...(src as Record<string, unknown>),
    name:
      (src.name ?? src.item_name ?? src.itemName ?? src.display_name ?? null) as any,
    base_type:
      (src.base_type ?? src.baseType ?? src.base ?? src.type_line ?? src.type ?? null) as any,
    rarity: (src.rarity ?? src.rarity_name ?? src.rarityName ?? null) as any,
    item_level:
      (src.item_level ??
        src.itemLevel ??
        src.ilvl ??
        src.item_lvl ??
        src.level ??
        null) as any,
  };

  if (!item.name && !item.base_type && !item.rarity) return null;
  return item;
}

function normalizeMods(raw: any, item: ParsedItem | null): ParsedMod[] {
  const candidates = [
    raw?.mods,
    raw?.modifiers,
    raw?.mod_filters,
    raw?.modFilters,
    raw?.item?.mods,
    raw?.parsed_item?.mods,
    (item as any)?.mods,
    (item as any)?.modifiers,
    (item as any)?.explicit_mods,
    (item as any)?.explicitMods,
  ];
  const list = candidates.find((c) => Array.isArray(c) && c.length > 0);
  if (!Array.isArray(list)) return [];

  const mods: ParsedMod[] = [];
  list.forEach((m: any, i: number) => {
    if (typeof m === "string") {
      const txt = m.trim();
      if (txt) {
        mods.push({ id: `mod-${i}`, text: txt, min: null, max: null, enabled: true });
      }
      return;
    }
    if (!m || typeof m !== "object") return;
    const text = String(m.text ?? m.name ?? m.mod ?? m.label ?? m.value ?? "").trim();
    if (!text) return;
    const minRaw = m.min ?? m.min_value ?? m.minValue ?? null;
    const maxRaw = m.max ?? m.max_value ?? m.maxValue ?? null;
    mods.push({
      id: String(m.id ?? m.key ?? m.slug ?? `mod-${i}`),
      text,
      min: minRaw === null || minRaw === undefined || minRaw === "" ? null : toNumber(minRaw),
      max: maxRaw === null || maxRaw === undefined || maxRaw === "" ? null : toNumber(maxRaw),
      enabled: m.enabled === undefined ? true : Boolean(m.enabled),
    });
  });
  return mods;
}

function listingPrice(l: Listing): string {
  return pickPrice(l.price ?? l.price_amount ?? l.amount ?? l.divine ?? l.chaos);
}

function listingWhisper(l: Listing, league: string): string {
  const direct =
    l.whisper ??
    l.whisper_message ??
    l.whisperMessage ??
    l.whisper_text ??
    l.whisperText;
  if (typeof direct === "string" && direct.trim()) return direct;
  const account = l.account ?? l.seller ?? l.seller_account ?? l.ign ?? "seller";
  const price = listingPrice(l);
  const name = l.item_name ?? l.name ?? "your item";
  return `@${account} Hi, I would like to buy your ${name} listed for ${price} in ${league} (stash tab "${l.stash ?? "?"}"; position: left ${l.left ?? "?"}, top ${l.top ?? "?"})`;
}

/* ------------------------------------------------------------------ */
/* Demo item texts                                                    */
/* ------------------------------------------------------------------ */

const DEMOS: { label: string; text: string }[] = [
  {
    label: "Ring",
    text: `Rarity: Rare
Doom Loop
Sapphire Ring
--------
Requirements:
Level: 65
--------
Item Level: 82
--------
+28 to maximum Mana
+32% to Fire Resistance
+18% to Cold Resistance
Adds 4 to 9 Physical damage to Attacks
+12% increased Cast Speed
--------
Corrupted`,
  },
  {
    label: "Helm",
    text: `Rarity: Rare
Gale Crown
Expert Vaal Mask
--------
Evasion Rating: 320
--------
Requirements:
Level: 68
--------
Item Level: 84
--------
+85 to maximum Life
+38% to Lightning Resistance
+24% increased Stun Recovery
+15% to Chaos Resistance`,
  },
  {
    label: "Currency",
    text: `Rarity: Currency
Divine Orb
--------
Stack Size: 1/10
--------
Randomises the numeric values of the modifiers on a Rare item`,
  },
];

/* ------------------------------------------------------------------ */
/* Small presentational helpers                                       */
/* ------------------------------------------------------------------ */

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-700/60 bg-slate-900/70 px-4 py-3">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        {label}
      </div>
      <div className="mt-1 truncate font-mono text-lg text-amber-200" title={value}>
        {value}
      </div>
    </div>
  );
}

function ErrorLine({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="break-words">{message}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Component                                                          */
/* ------------------------------------------------------------------ */

export default function PriceCheckerTab() {
  /* ----------------------------- state ---------------------------- */
  const [leagues, setLeagues] = useState<string[]>([]);
  const [leaguesLoading, setLeaguesLoading] = useState(true);
  const [leaguesError, setLeaguesError] = useState<string | null>(null);
  const [league, setLeague] = useState<string>("");

  const [economy, setEconomy] = useState<TickerEntry[]>([]);
  const [economyLoading, setEconomyLoading] = useState(false);
  const [economyError, setEconomyError] = useState<string | null>(null);

  const [tab, setTab] = useState<"text" | "image">("text");

  const [text, setText] = useState("");
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const [parsed, setParsed] = useState<ParsedItem | null>(null);
  const [mods, setMods] = useState<ParsedMod[]>([]);

  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [result, setResult] = useState<CheckResult | null>(null);

  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  /* ------------------------- leagues (mount) ---------------------- */
  useEffect(() => {
    let alive = true;
    (async () => {
      setLeaguesLoading(true);
      setLeaguesError(null);
      try {
        const res = await fetch("/api/price/leagues");
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(data?.error || data?.message || `Hiba: ${res.status}`);
        }
        const rawList = Array.isArray(data)
          ? data
          : data?.leagues ?? data?.data ?? data?.items ?? [];
        const names: string[] = (Array.isArray(rawList) ? rawList : [])
          .map((l: any) =>
            typeof l === "string"
              ? l
              : l?.name ?? l?.id ?? l?.league ?? l?.title ?? ""
          )
          .filter((s: string) => typeof s === "string" && s.trim().length > 0);
        if (!alive) return;
        setLeagues(names);
        if (names.length > 0) {
          setLeague((prev) => (prev && names.includes(prev) ? prev : names[0]));
        }
      } catch (e) {
        if (alive) setLeaguesError(errMsg(e));
      } finally {
        if (alive) setLeaguesLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  /* ------------------------- economy (league) ---------------------- */
  useEffect(() => {
    if (!league) {
      setEconomy([]);
      return;
    }
    let alive = true;
    setEconomyLoading(true);
    setEconomyError(null);
    (async () => {
      try {
        const res = await fetch(
          `/api/price/economy?league=${encodeURIComponent(league)}`
        );
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(data?.error || data?.message || `Hiba: ${res.status}`);
        }
        if (!alive) return;
        setEconomy(normalizeEconomy(data));
      } catch (e) {
        if (alive) {
          setEconomy([]);
          setEconomyError(errMsg(e));
        }
      } finally {
        if (alive) setEconomyLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [league]);

  /* --------------------------- image preview ---------------------- */
  useEffect(() => {
    if (!imageFile) {
      setImagePreview(null);
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  /* --------------------------- paste handler ---------------------- */
  useEffect(() => {
    if (tab !== "image") return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it && it.type && it.type.startsWith("image/")) {
          const file = it.getAsFile();
          if (file) {
            e.preventDefault();
            setImageFile(file);
            setParseError(null);
            setResult(null);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [tab]);

  /* ---------------------------- actions --------------------------- */
  const checkPrice = useCallback(
    async (item: ParsedItem | null, modList: ParsedMod[]) => {
      if (!item) return;
      if (!league) {
        setCheckError("Előbb válassz ligát.");
        return;
      }
      setChecking(true);
      setCheckError(null);
      setResult(null);
      try {
        const selected = modList
          .filter((m) => m.enabled)
          .map((m) => ({
            id: m.id,
            text: m.text,
            min: m.min ?? undefined,
            max: m.max ?? undefined,
          }));

        const res = await fetch("/api/price/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            league,
            parsed_item: item,
            selected_mods: selected,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(data?.error || data?.message || `Hiba: ${res.status}`);
        }
        setResult((data?.data ?? data) as CheckResult);
      } catch (e) {
        setCheckError(errMsg(e));
      } finally {
        setChecking(false);
      }
    },
    [league]
  );

  const applyParsed = useCallback(
    (data: any) => {
      const item = normalizeParsed(data);
      if (!item) {
        setParsed(null);
        setMods([]);
        setParseError("Nem sikerült értelmezni a tárgyat a válaszból.");
        return;
      }
      const nextMods = normalizeMods(data, item);
      setParsed(item);
      setMods(nextMods);
      setParseError(null);
      void checkPrice(item, nextMods);
    },
    [checkPrice]
  );

  const parseText = useCallback(async () => {
    const t = text.trim();
    if (!t) {
      setParseError("Illeszd be a tárgy szövegét (Ctrl+C), vagy használj egy demót.");
      return;
    }
    setParsing(true);
    setParseError(null);
    setResult(null);
    setCheckError(null);
    try {
      const res = await fetch("/api/price/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: t }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || data?.message || `Hiba: ${res.status}`);
      }
      applyParsed(data);
    } catch (e) {
      setParseError(errMsg(e));
    } finally {
      setParsing(false);
    }
  }, [text, applyParsed]);

  const parseImage = useCallback(async () => {
    if (!imageFile) {
      setParseError("Válassz képet, húzd ide, vagy illeszd be Ctrl+V-vel.");
      return;
    }
    setParsing(true);
    setParseError(null);
    setResult(null);
    setCheckError(null);
    try {
      const fd = new FormData();
      fd.append("file", imageFile);
      if (league) fd.append("league", league);

      const res = await fetch("/api/price/parse", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || data?.message || `Hiba: ${res.status}`);
      }
      applyParsed(data);
    } catch (e) {
      setParseError(errMsg(e));
    } finally {
      setParsing(false);
    }
  }, [imageFile, league, applyParsed]);

  const updateMod = useCallback((id: string, patch: Partial<ParsedMod>) => {
    setMods((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  }, []);

  const toggleAllMods = useCallback((enabled: boolean) => {
    setMods((prev) => prev.map((m) => ({ ...m, enabled })));
  }, []);

  const copyWhisper = useCallback(
    async (l: Listing, idx: number) => {
      const msg = listingWhisper(l, league);
      try {
        await navigator.clipboard.writeText(msg);
        setCopiedIdx(idx);
        window.setTimeout(() => setCopiedIdx((c) => (c === idx ? null : c)), 1500);
      } catch {
        setCheckError("Nem sikerült a vágólapra másolni (böngésző engedély szükséges).");
      }
    },
    [league]
  );

  /* ---------------------------- derived --------------------------- */
  const listings: Listing[] = (() => {
    if (!result) return [];
    const arr =
      result.listings ??
      result.live_listings ??
      result.liveListings ??
      result.results ??
      result.offers ??
      [];
    return Array.isArray(arr) ? arr : [];
  })();

  const tradeUrl: string | undefined =
    result?.trade_url ??
    result?.tradeUrl ??
    result?.official_trade_url ??
    result?.officialTradeUrl ??
    result?.url ??
    undefined;

  const listingsCount =
    result?.listings_count ??
    result?.listingsCount ??
    result?.count ??
    result?.total ??
    listings.length;

  /* ---------------------------- render ---------------------------- */
  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      {/* -------------------- Currency Economy ticker -------------------- */}
      <div className="flex items-stretch gap-3 overflow-hidden rounded-xl border border-amber-500/20 bg-slate-900/80 px-3 py-2">
        <div className="flex shrink-0 items-center gap-2 border-r border-slate-700/70 pr-3">
          <Coins className="h-4 w-4 text-amber-400" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
            Currency Economy
          </span>
        </div>

        <div className="flex flex-1 items-center gap-5 overflow-x-auto whitespace-nowrap">
          {economyLoading && (
            <span className="flex items-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Betöltés…
            </span>
          )}

          {!economyLoading && economyError && (
            <span className="flex items-center gap-1.5 text-xs text-red-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              {economyError}
            </span>
          )}

          {!economyLoading && !economyError && economy.length === 0 && (
            <span className="text-xs text-slate-500">
              Nincs elérhető gazdasági adat ehhez a ligához.
            </span>
          )}

          {!economyLoading &&
            !economyError &&
            economy.map((entry, i) => (
              <div key={`${entry.label}-${i}`} className="flex items-center gap-1.5 text-sm">
                <span className="text-slate-400">{entry.label}</span>
                <span className="font-mono text-amber-200">{entry.value}</span>
              </div>
            ))}
        </div>
      </div>

      {/* ------------------------ League selector ------------------------ */}
      <div className="flex flex-wrap items-center gap-3">
        <label
          htmlFor="league-select"
          className="text-xs font-semibold uppercase tracking-wider text-slate-400"
        >
          Liga
        </label>
        <select
          id="league-select"
          value={league}
          onChange={(e) => setLeague(e.target.value)}
          disabled={leaguesLoading || leagues.length === 0}
          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200 outline-none transition focus:border-amber-500/60 disabled:opacity-60"
        >
          {leaguesLoading && <option value="">Ligák betöltése…</option>}
          {!leaguesLoading && leagues.length === 0 && (
            <option value="">Nincs elérhető liga</option>
          )}
          {leagues.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
        {leaguesError && (
          <span className="text-xs text-red-300">{leaguesError}</span>
        )}
      </div>

      {/* --------------------------- Input card -------------------------- */}
      <div className="rounded-xl border border-slate-700/60 bg-slate-900/60 p-4">
        {/* Tabs */}
        <div className="mb-4 inline-flex rounded-lg border border-slate-700/70 bg-slate-900 p-1">
          <button
            type="button"
            onClick={() => setTab("text")}
            className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition ${
              tab === "text"
                ? "bg-amber-500/15 text-amber-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Clipboard className="h-4 w-4" />
            Ctrl+C Szöveg
          </button>
          <button
            type="button"
            onClick={() => setTab("image")}
            className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-sm transition ${
              tab === "image"
                ? "bg-amber-500/15 text-amber-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <ImageIcon className="h-4 w-4" />
            Kép / Cmd+V
          </button>
        </div>

        {/* ---------------------- Text input tab ---------------------- */}
        {tab === "text" && (
          <div className="space-y-3">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Illeszd be ide a tárgy szövegét (Ctrl+C a játékban)…"
              rows={10}
              spellCheck={false}
              className="w-full resize-y rounded-lg border border-slate-700 bg-slate-950/70 p-3 font-mono text-[13px] leading-relaxed text-slate-200 outline-none transition placeholder:text-slate-600 focus:border-amber-500/60"
            />

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Demo:
              </span>
              {DEMOS.map((d) => (
                <button
                  key={d.label}
                  type="button"
                  onClick={() => {
                    setTab("text");
                    setText(d.text);
                    setParseError(null);
                    setResult(null);
                  }}
                  className="rounded-md border border-slate-700 bg-slate-800/60 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-amber-500/40 hover:text-amber-300"
                >
                  {d.label}
                </button>
              ))}

              <button
                type="button"
                onClick={parseText}
                disabled={parsing}
                className="ml-auto inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {parsing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                Elemzés
              </button>
            </div>
          </div>
        )}

        {/* ---------------------- Image input tab --------------------- */}
        {tab === "image" && (
          <div className="space-y-3">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const f = e.dataTransfer?.files?.[0];
                if (f && f.type.startsWith("image/")) {
                  setImageFile(f);
                  setParseError(null);
                  setResult(null);
                } else if (f) {
                  setParseError("Csak képfájl tölthető fel.");
                }
              }}
              className={`relative flex min-h-[180px] flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-4 text-center transition ${
                dragging
                  ? "border-amber-500/70 bg-amber-500/10"
                  : "border-slate-700 bg-slate-950/50"
              }`}
            >
              {imagePreview ? (
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imagePreview}
                    alt="Előnézet"
                    className="max-h-64 rounded-md border border-slate-700 object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => setImageFile(null)}
                    className="absolute -right-2 -top-2 rounded-full border border-slate-700 bg-slate-900 p-1 text-slate-300 transition hover:text-red-300"
                    aria-label="Kép eltávolítása"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <ImageIcon className="h-8 w-8 text-slate-600" />
                  <div className="text-sm text-slate-400">
                    Húzd ide a képet, vagy{" "}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="font-semibold text-amber-300 underline-offset-2 hover:underline"
                    >
                      válassz fájlt
                    </button>
                  </div>
                  <div className="text-xs text-slate-500">
                    …vagy illeszd be a vágólapról: <span className="font-mono">Ctrl+V</span>
                  </div>
                </>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  if (f) {
                    setImageFile(f);
                    setParseError(null);
                    setResult(null);
                  }
                  e.target.value = "";
                }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-2 text-sm text-slate-300 transition hover:border-amber-500/40 hover:text-amber-300"
              >
                <Upload className="h-4 w-4" />
                Kép kiválasztása
              </button>

              {imageFile && (
                <span className="truncate text-xs text-slate-400" title={imageFile.name}>
                  {imageFile.name} ({Math.max(1, Math.round(imageFile.size / 1024))} KB)
                </span>
              )}

              <button
                type="button"
                onClick={parseImage}
                disabled={parsing || !imageFile}
                className="ml-auto inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {parsing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                Kép Elemzése (OCR)
              </button>
            </div>
          </div>
        )}

        {parseError && (
          <div className="mt-3">
            <ErrorLine message={parseError} />
          </div>
        )}
      </div>

      {/* --------------------- Parsed item + Mod filters ----------------- */}
      {(parsed || mods.length > 0) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Parsed item card */}
          {parsed && (
            <div className="rounded-xl border border-slate-700/60 bg-slate-900/60 p-4">
              <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Értelmezett tárgy
              </h3>
              <div className="space-y-2">
                <div className="font-semibold text-amber-200">
                  {parsed.name || "—"}
                </div>
                <div className="text-sm text-slate-300">
                  {parsed.base_type || "—"}
                </div>
                <div className="flex flex-wrap gap-2 pt-1 text-xs">
                  <span className="rounded-md border border-slate-700 bg-slate-800/70 px-2 py-1 text-slate-300">
                    Rarity:{" "}
                    <span className="font-mono text-slate-100">
                      {parsed.rarity || "—"}
                    </span>
                  </span>
                  <span className="rounded-md border border-slate-700 bg-slate-800/70 px-2 py-1 text-slate-300">
                    Item Level:{" "}
                    <span className="font-mono text-slate-100">
                      {parsed.item_level ?? "—"}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Mod matcher filters */}
          <div className="rounded-xl border border-slate-700/60 bg-slate-900/60 p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Mod Matcher Szűrők
              </h3>
              {mods.length > 0 && (
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => toggleAllMods(true)}
                    className="rounded-md border border-slate-700 px-2 py-1 text-[11px] text-slate-300 transition hover:text-amber-300"
                  >
                    Mind
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleAllMods(false)}
                    className="rounded-md border border-slate-700 px-2 py-1 text-[11px] text-slate-300 transition hover:text-amber-300"
                  >
                    Semmi
                  </button>
                </div>
              )}
            </div>

            {mods.length === 0 ? (
              <p className="text-sm text-slate-500">
                Az elemzés után itt jelennek meg a tárgy modjai.
              </p>
            ) : (
              <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {mods.map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center gap-2 rounded-md bg-slate-800/50 px-2 py-1.5"
                  >
                    <input
                      type="checkbox"
                      checked={m.enabled}
                      onChange={(e) => updateMod(m.id, { enabled: e.target.checked })}
                      className="h-4 w-4 shrink-0 accent-amber-500"
                      aria-label={`Mod bekapcsolása: ${m.text}`}
                    />
                    <span
                      className={`flex-1 truncate text-sm ${
                        m.enabled ? "text-slate-200" : "text-slate-500 line-through"
                      }`}
                      title={m.text}
                    >
                      {m.text}
                    </span>
                    <input
                      type="number"
                      value={m.min ?? ""}
                      onChange={(e) =>
                        updateMod(m.id, {
                          min: e.target.value === "" ? null : Number(e.target.value),
                        })
                      }
                      placeholder="min"
                      disabled={!m.enabled}
                      className="w-[68px] rounded border border-slate-700 bg-slate-950/70 px-1.5 py-1 text-xs text-slate-200 outline-none focus:border-amber-500/60 disabled:opacity-40"
                    />
                    <span className="text-slate-600">–</span>
                    <input
                      type="number"
                      value={m.max ?? ""}
                      onChange={(e) =>
                        updateMod(m.id, {
                          max: e.target.value === "" ? null : Number(e.target.value),
                        })
                      }
                      placeholder="max"
                      disabled={!m.enabled}
                      className="w-[68px] rounded border border-slate-700 bg-slate-950/70 px-1.5 py-1 text-xs text-slate-200 outline-none focus:border-amber-500/60 disabled:opacity-40"
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* --------------------------- Check price ------------------------- */}
      {parsed && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void checkPrice(parsed, mods)}
            disabled={checking || !league}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {checking ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            Ár Lekérése
          </button>
          <span className="text-xs text-slate-500">
            {mods.filter((m) => m.enabled).length} / {mods.length} mod kiválasztva
          </span>
        </div>
      )}

      {checkError && <ErrorLine message={checkError} />}

      {/* ----------------------------- Results --------------------------- */}
      {result && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatBox label="Minimum Price" value={pickPrice(result.min_price ?? result.minPrice ?? result.min)} />
            <StatBox label="Median Price" value={pickPrice(result.median_price ?? result.medianPrice ?? result.median)} />
            <StatBox label="Listings Count" value={formatNum(listingsCount)} />
          </div>

          {tradeUrl && (
            <div>
              <a
                href={tradeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm font-semibold text-amber-300 transition hover:bg-amber-500/20"
              >
                <ExternalLink className="h-4 w-4" />
                Official Trade Link
              </a>
            </div>
          )}

          <div className="rounded-xl border border-slate-700/60 bg-slate-900/60 p-4">
            <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Live Listings
            </h3>

            {listings.length === 0 ? (
              <p className="text-sm text-slate-500">Nincs elérhető aktív lista.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="poe-table">
                  <thead>
                    <tr>
                      <th>Ár</th>
                      <th>Fiók</th>
                      <th>Feladva</th>
                      <th className="text-right">Whisper</th>
                    </tr>
                  </thead>
                  <tbody>
                    {listings.map((l, i) => {
                      const account =
                        l.account ?? l.seller ?? l.seller_account ?? l.ign ?? "—";
                      const indexed = formatIndexed(
                        l.indexed ??
                          l.indexed_at ??
                          l.indexedAt ??
                          l.time ??
                          l.listed_at ??
                          l.listedAt
                      );
                      const isCopied = copiedIdx === i;
                      return (
                        <tr key={String(l.id ?? `${account}-${i}`)}>
                          <td className="whitespace-nowrap font-mono text-amber-200">
                            {listingPrice(l)}
                          </td>
                          <td className="max-w-[200px] truncate" title={String(account)}>
                            {String(account)}
                          </td>
                          <td className="whitespace-nowrap text-slate-400">{indexed}</td>
                          <td className="text-right">
                            <button
                              type="button"
                              onClick={() => void copyWhisper(l, i)}
                              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition ${
                                isCopied
                                  ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-300"
                                  : "border-slate-700 bg-slate-800/60 text-slate-300 hover:border-amber-500/40 hover:text-amber-300"
                              }`}
                              title="Whisper másolása"
                            >
                              {isCopied ? (
                                <Check className="h-3.5 w-3.5" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              {isCopied ? "Másolva" : "Copy"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <style jsx global>{`
        .poe-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 0.8125rem;
        }
        .poe-table thead th {
          text-align: left;
          font-weight: 600;
          color: #94a3b8;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          font-size: 0.68rem;
          padding: 0.5rem 0.75rem;
          border-bottom: 1px solid rgba(148, 163, 184, 0.25);
          white-space: nowrap;
        }
        .poe-table tbody td {
          padding: 0.5rem 0.75rem;
          border-bottom: 1px solid rgba(148, 163, 184, 0.12);
          color: #cbd5e1;
          vertical-align: middle;
        }
        .poe-table tbody tr:hover {
          background: rgba(148, 163, 184, 0.07);
        }
      `}</style>
    </div>
  );
}