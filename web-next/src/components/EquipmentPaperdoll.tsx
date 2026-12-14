'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

type Props = {
  variant: any | null;
};

type WeaponSetKey = 'I' | 'II';

type WeaponPair = {
  main_hand: any;
  off_hand: any;
};

type WeaponSets = {
  I: WeaponPair;
  II: WeaponPair;
};

type PriorityGroup = {
  title: string;
  stats: string[];
};

type SlotCardProps = {
  label: string;
  item: any | null;
  onSelect: (item: any) => void;
  className?: string;
  frameClassName?: string;
  weaponFrame?: boolean;
  compact?: boolean;
  headerRight?: ReactNode;
  centerOverride?: ReactNode;
  emptyText?: string;
};

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

const WEAPON_SET_KEYS: WeaponSetKey[] = ['I', 'II'];

const TABS: { id: 'equipment' | 'priority'; label: string }[] = [
  { id: 'equipment', label: 'Equipment' },
  { id: 'priority', label: 'Stat Priority' },
];

const TRAY_TILES: readonly { key: string; label: string }[] = [
  { key: 'mana_flask', label: 'MANA FLASK' },
  { key: 'charm_1', label: 'CHARM 1' },
  { key: 'charm_2', label: 'CHARM 2' },
  { key: 'charm_3', label: 'CHARM 3' },
  { key: 'life_flask', label: 'LIFE FLASK' },
];

const SLOT_ALIAS: Record<string, string> = {
  helmet: 'helmet',
  helm: 'helmet',
  head: 'helmet',
  body_armour: 'body_armour',
  body_armor: 'body_armour',
  bodyarmour: 'body_armour',
  bodyarmor: 'body_armour',
  body: 'body_armour',
  chest: 'body_armour',
  chest_armour: 'body_armour',
  chest_armor: 'body_armour',
  armour: 'body_armour',
  armor: 'body_armour',
  belt: 'belt',
  waist: 'belt',
  amulet: 'amulet',
  neck: 'amulet',
  ring_left: 'ring_left',
  left_ring: 'ring_left',
  ringleft: 'ring_left',
  ring_1: 'ring_left',
  ring1: 'ring_left',
  ring_right: 'ring_right',
  right_ring: 'ring_right',
  ringright: 'ring_right',
  ring_2: 'ring_right',
  ring2: 'ring_right',
  gloves: 'gloves',
  hands: 'gloves',
  boots: 'boots',
  feet: 'boots',
  mana_flask: 'mana_flask',
  manaflask: 'mana_flask',
  flask_mana: 'mana_flask',
  life_flask: 'life_flask',
  lifeflask: 'life_flask',
  flask_life: 'life_flask',
  charm_1: 'charm_1',
  charm1: 'charm_1',
  charm_2: 'charm_2',
  charm2: 'charm_2',
  charm_3: 'charm_3',
  charm3: 'charm_3',
};

const WEAPON_HAND_ALIAS: Record<string, { set: WeaponSetKey; hand: keyof WeaponPair }> = {
  main_hand: { set: 'I', hand: 'main_hand' },
  mainhand: { set: 'I', hand: 'main_hand' },
  weapon: { set: 'I', hand: 'main_hand' },
  primary_weapon: { set: 'I', hand: 'main_hand' },
  off_hand: { set: 'I', hand: 'off_hand' },
  offhand: { set: 'I', hand: 'off_hand' },
  shield: { set: 'I', hand: 'off_hand' },
  secondary_weapon: { set: 'I', hand: 'off_hand' },
  main_hand_2: { set: 'II', hand: 'main_hand' },
  mainhand2: { set: 'II', hand: 'main_hand' },
  main_hand_ii: { set: 'II', hand: 'main_hand' },
  weapon_2: { set: 'II', hand: 'main_hand' },
  off_hand_2: { set: 'II', hand: 'off_hand' },
  offhand2: { set: 'II', hand: 'off_hand' },
  off_hand_ii: { set: 'II', hand: 'off_hand' },
  shield_2: { set: 'II', hand: 'off_hand' },
};

const SET_ONE_KEYS = ['i', '1', 'set1', 'set_1', 'set_i', 'a', 'first', 'one'];
const SET_TWO_KEYS = ['ii', '2', 'set2', 'set_2', 'set_ii', 'b', 'second', 'two'];

const GENERIC_TYPES = new Set([
  'weapon',
  'armour',
  'armor',
  'equipment',
  'item',
  'gear',
  'accessory',
  'flask',
  'charm',
]);

const TWO_HANDED_RE =
  /(staff|quarterstaff|longbow|shortbow|warbow|crossbow|\bbows?\b|two[\s-]?hand|2h)/i;

/* ------------------------------------------------------------------ */
/* Normalization helpers                                               */
/* ------------------------------------------------------------------ */

function normalizeKey(input: unknown): string {
  return String(input ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '');
}

function normalizeSlotValue(value: any): any | null {
  if (!value) return null;
  if (typeof value === 'string') return value.trim() ? { name: value.trim() } : null;
  if (typeof value === 'object' && !Array.isArray(value)) return value;
  return null;
}

function getSlotsSource(source: any): any {
  if (!source) return null;
  if (Array.isArray(source)) return source;
  if (typeof source === 'object') {
    const nested = source.slots ?? source.slot;
    if (nested && typeof nested === 'object') return nested;
  }
  return source;
}

function normalizeSlots(source: any): Record<string, any> {
  const out: Record<string, any> = {};
  if (!source) return out;

  const assign = (rawKey: unknown, rawValue: any) => {
    if (rawKey == null) return;
    const canonical = SLOT_ALIAS[normalizeKey(rawKey)];
    if (!canonical || out[canonical]) return;
    const value = normalizeSlotValue(rawValue);
    if (value) out[canonical] = value;
  };

  if (Array.isArray(source)) {
    for (const entry of source) {
      if (!entry || typeof entry !== 'object') continue;
      const key =
        entry.slot ??
        entry.slot_name ??
        entry.slotName ??
        entry.equip_slot ??
        entry.type ??
        entry.key ??
        null;
      const value = entry.item ?? entry.equipment ?? entry.value ?? entry.data ?? entry;
      assign(key, value);
    }
    return out;
  }

  if (typeof source === 'object') {
    for (const [key, value] of Object.entries(source)) {
      assign(key, value);
    }
  }

  return out;
}

function extractWeaponPair(raw: any, base: WeaponPair): WeaponPair {
  const out: WeaponPair = {
    main_hand: base.main_hand ?? null,
    off_hand: base.off_hand ?? null,
  };
  if (!raw) return out;

  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (!entry || typeof entry !== 'object') continue;
      const role = normalizeKey(entry.slot ?? entry.hand ?? entry.slot_name ?? entry.type ?? '');
      const value = entry.item ?? entry.equipment ?? entry;
      if (role.includes('off') || role.includes('shield')) {
        if (!out.off_hand) out.off_hand = value;
      } else if (!out.main_hand) {
        out.main_hand = value;
      }
    }
    return out;
  }

  if (typeof raw === 'object') {
    const main = raw.main_hand ?? raw.mainHand ?? raw.main ?? raw.weapon ?? raw.primary ?? null;
    const off = raw.off_hand ?? raw.offHand ?? raw.off ?? raw.shield ?? raw.secondary ?? null;
    if (main && !out.main_hand) out.main_hand = main;
    if (off && !out.off_hand) out.off_hand = off;
  }

  return out;
}

function extractWeaponSets(source: any): WeaponSets {
  const sets: WeaponSets = {
    I: { main_hand: null, off_hand: null },
    II: { main_hand: null, off_hand: null },
  };
  if (!source) return sets;

  const container = !Array.isArray(source) && typeof source === 'object' ? source : null;
  const rawSets = container
    ? container.weapon_sets ?? container.weaponSets ?? container.weaponsets ?? container.weapon_set ?? null
    : null;

  if (Array.isArray(rawSets)) {
    if (rawSets[0]) sets.I = extractWeaponPair(rawSets[0], sets.I);
    if (rawSets[1]) sets.II = extractWeaponPair(rawSets[1], sets.II);
  } else if (rawSets && typeof rawSets === 'object') {
    for (const [key, value] of Object.entries(rawSets)) {
      const nk = normalizeKey(key);
      if (SET_ONE_KEYS.includes(nk)) {
        sets.I = extractWeaponPair(value, sets.I);
      } else if (SET_TWO_KEYS.includes(nk)) {
        sets.II = extractWeaponPair(value, sets.II);
      }
    }
  }

  const flatSources: any[] = [];
  if (container) {
    flatSources.push(container);
    if (container.slots && typeof container.slots === 'object') flatSources.push(container.slots);
  } else if (Array.isArray(source)) {
    flatSources.push(source);
  }

  for (const flat of flatSources) {
    if (!flat) continue;

    if (Array.isArray(flat)) {
      for (const entry of flat) {
        if (!entry || typeof entry !== 'object') continue;
        const canonical = WEAPON_HAND_ALIAS[normalizeKey(entry.slot ?? entry.slot_name ?? entry.type ?? '')];
        if (!canonical) continue;
        const value = entry.item ?? entry;
        if (value && !sets[canonical.set][canonical.hand]) {
          sets[canonical.set][canonical.hand] = value;
        }
      }
      continue;
    }

    if (typeof flat !== 'object') continue;

    for (const [key, value] of Object.entries(flat)) {
      const canonical = WEAPON_HAND_ALIAS[normalizeKey(key)];
      if (!canonical || !value) continue;
      if (Array.isArray(value)) {
        sets[canonical.set] = extractWeaponPair(value, sets[canonical.set]);
      } else if (!sets[canonical.set][canonical.hand]) {
        sets[canonical.set][canonical.hand] = value;
      }
    }
  }

  return sets;
}

function getPrioritiesSource(variant: any, equipment: any): any {
  if (equipment && typeof equipment === 'object' && !Array.isArray(equipment)) {
    const direct = equipment.stat_priorities ?? equipment.statPriorities ?? equipment.priorities;
    if (direct != null) return direct;
  }
  if (variant && typeof variant === 'object') {
    return (
      variant.stat_priorities ??
      variant.statPriorities ??
      variant.stat_priority ??
      variant.priorities ??
      null
    );
  }
  return null;
}

function priorityText(value: any): string {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return String(value);
  if (typeof value === 'object') {
    const text = value.stat ?? value.name ?? value.label ?? value.text ?? value.value ?? '';
    return typeof text === 'string' ? text.trim() : '';
  }
  return '';
}

function prettyKey(key: string): string {
  return String(key)
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function normalizePriorities(source: any): PriorityGroup[] {
  if (!source) return [];

  if (typeof source === 'string') {
    const value = source.trim();
    return value ? [{ title: 'Stat Priority', stats: [value] }] : [];
  }

  if (Array.isArray(source)) {
    if (source.length === 0) return [];

    if (source.every((entry) => typeof entry === 'string')) {
      const stats = source.map(priorityText).filter(Boolean);
      return stats.length ? [{ title: 'Stat Priority', stats }] : [];
    }

    const groups: PriorityGroup[] = [];
    for (const entry of source) {
      if (!entry || typeof entry !== 'object') continue;
      const title = String(entry.title ?? entry.name ?? entry.label ?? entry.category ?? 'Stats');
      const rawValues = entry.stats ?? entry.values ?? entry.items ?? entry.entries ?? [];
      const stats = Array.isArray(rawValues)
        ? rawValues.map(priorityText).filter(Boolean)
        : typeof rawValues === 'string'
          ? [rawValues.trim()].filter(Boolean)
          : [];
      if (stats.length) groups.push({ title: prettyKey(title), stats });
    }

    if (groups.length) return groups;

    const fallback = source.map(priorityText).filter(Boolean);
    return fallback.length ? [{ title: 'Stat Priority', stats: fallback }] : [];
  }

  if (typeof source === 'object') {
    return Object.entries(source)
      .map(([key, value]) => {
        const stats = Array.isArray(value)
          ? value.map(priorityText).filter(Boolean)
          : typeof value === 'string'
            ? [value.trim()].filter(Boolean)
            : [];
        return { title: prettyKey(key), stats };
      })
      .filter((group) => group.stats.length > 0);
  }

  return [];
}

/* ------------------------------------------------------------------ */
/* Item helpers                                                        */
/* ------------------------------------------------------------------ */

function itemName(item: any): string {
  const name = item?.name ?? item?.item_name ?? item?.itemName ?? item?.title ?? '';
  return typeof name === 'string' && name.trim() ? name.trim() : 'Unknown Item';
}

function itemBase(item: any): string | null {
  const candidates = [
    item?.base,
    item?.base_type,
    item?.baseType,
    item?.base_type_line,
    item?.type_line,
    item?.typeLine,
    item?.type,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string') {
      const value = candidate.trim();
      if (value && !GENERIC_TYPES.has(value.toLowerCase())) return value;
    }
  }
  return null;
}

function itemArtSrc(item: any): string | null {
  const raw = item?.art_path ?? item?.artPath ?? item?.icon_path ?? item?.iconPath;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const value = raw.trim();
  if (value.startsWith('/api/art')) return value;
  return `/api/art?path=${encodeURIComponent(value)}`;
}

function rarityKey(item: any): 'unique' | 'rare' | 'magic' | '' {
  const raw =
    item?.rarity ?? item?.rarity_name ?? item?.rarityName ?? item?.item_rarity ?? '';
  const value = String(raw).toLowerCase();
  if (value.includes('unique') || value.includes('legendary')) return 'unique';
  if (value.includes('rare')) return 'rare';
  if (value.includes('magic')) return 'magic';
  return '';
}

function rarityHex(item: any): string | null {
  const key = rarityKey(item);
  if (key === 'unique') return '#d97706';
  if (key === 'rare') return '#eab308';
  if (key === 'magic') return '#3b82f6';
  return null;
}

function flattenText(value: any): string[] {
  if (value == null) return [];
  if (typeof value === 'string') {
    return value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }
  if (typeof value === 'number') return [String(value)];
  if (Array.isArray(value)) return value.flatMap(flattenText);
  if (typeof value === 'object') {
    const candidates = [
      value.text,
      value.line,
      value.mod,
      value.description,
      value.stat,
      value.name,
      value.label,
    ].filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);

    if (!candidates.length) return [];

    const primary = candidates[0].trim();
    const amount = value.value ?? value.amount ?? value.tier ?? null;
    if (amount != null && !String(primary).includes(String(amount))) {
      return [`${primary} ${amount}`.trim()];
    }
    return [primary];
  }
  return [];
}

function itemSections(item: any): { stats: string[]; mods: string[]; runes: string[] } {
  const stats = flattenText(
    item?.stats ?? item?.stats_lines ?? item?.properties ?? item?.requirements ?? null,
  );
  const mods = flattenText(
    item?.mods ??
      item?.explicit_mods ??
      item?.explicitMods ??
      item?.implicit_mods ??
      item?.implicits ??
      item?.affixes ??
      item?.enchant_mods ??
      null,
  );
  const runes = flattenText(
    item?.runes ?? item?.rune_mods ?? item?.sockets ?? item?.socketed ?? null,
  );
  return { stats, mods, runes };
}

function wikiUrl(item: any): string {
  const direct = item?.wiki_url ?? item?.wikiUrl ?? item?.wiki ?? item?.url;
  if (typeof direct === 'string' && /^https?:\/\//i.test(direct)) return direct;
  const query = itemName(item).replace(/\s+/g, '_');
  return `https://www.poe2wiki.net/wiki/Special:Search?search=${encodeURIComponent(query)}`;
}

function isTwoHanded(item: any): boolean {
  if (!item || typeof item !== 'object') return false;
  const haystack = [
    item.name,
    item.base,
    item.base_type,
    item.baseType,
    item.type,
    item.type_line,
    item.category,
    item.weapon_class,
    item.weaponClass,
  ]
    .filter((value) => typeof value === 'string')
    .join(' ');
  return TWO_HANDED_RE.test(haystack);
}

function twoHandLabel(item: any): string {
  const haystack = [
    item?.name,
    item?.base,
    item?.base_type,
    item?.baseType,
    item?.type,
    item?.type_line,
  ]
    .filter((value) => typeof value === 'string')
    .join(' ');
  return /(staff|quarterstaff)/i.test(haystack) ? '2H Staff Equipped' : '2H Weapon Equipped';
}

/* ------------------------------------------------------------------ */
/* Sub-components                                                      */
/* ------------------------------------------------------------------ */

function SlotCard({
  label,
  item,
  onSelect,
  className = '',
  frameClassName,
  weaponFrame = false,
  compact = false,
  headerRight,
  centerOverride,
  emptyText = 'Empty',
}: SlotCardProps) {
  const frameClass =
    frameClassName ??
    (weaponFrame ? 'min-h-[192px] flex-1' : compact ? 'h-20' : 'min-h-[56px] flex-1');

  const filled = Boolean(item);
  const name = filled ? itemName(item) : '';
  const base = filled ? itemBase(item) : null;
  const accent = filled ? rarityHex(item) : null;
  const src = filled ? itemArtSrc(item) : null;
  const frameBorder = accent ?? (weaponFrame ? 'var(--accent)' : 'var(--border-hairline)');
  const nameColor = accent ?? 'var(--text-primary)';

  return (
    <div
      className={`flex min-h-0 flex-col overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-2.5 ${className}`}
    >
      <div className="flex shrink-0 items-center justify-between gap-1">
        <span className="truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
          {label}
        </span>
        {headerRight}
      </div>

      <div className={`relative mt-2 ${frameClass}`}>
        {centerOverride ?? (
          filled ? (
            <button
              type="button"
              onClick={() => onSelect(item)}
              title={name}
              className="absolute inset-0 flex items-center justify-center overflow-hidden rounded-lg border bg-[var(--bg-panel-2)] p-1.5 transition-colors hover:bg-[var(--bg-panel)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              style={{ borderColor: frameBorder }}
            >
              {src ? (
                <img
                  src={src}
                  alt={name}
                  loading="lazy"
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <span className="px-1 text-center text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  No Art
                </span>
              )}
            </button>
          ) : (
            <div
              className="absolute inset-0 rounded-lg border border-dashed bg-[var(--bg-panel-2)]"
              style={{ borderColor: 'var(--border-hairline)' }}
            />
          )
        )}
      </div>

      <div className="mt-auto flex min-h-[32px] shrink-0 flex-col items-center justify-end gap-0.5 pt-2 text-center">
        {filled ? (
          <>
            <span
              className="line-clamp-2 text-[11px] font-semibold leading-tight"
              style={{ color: nameColor }}
            >
              {name}
            </span>
            {base && base !== name ? (
              <span className="line-clamp-1 text-[10px] leading-tight text-[var(--text-muted)]">
                {base}
              </span>
            ) : null}
          </>
        ) : (
          <span className="text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            {emptyText}
          </span>
        )}
      </div>
    </div>
  );
}

function ModalSection({ title, lines }: { title: string; lines: string[] }) {
  if (!lines.length) return null;
  return (
    <div className="mt-4">
      <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
        {title}
      </h3>
      <ul className="space-y-1">
        {lines.map((line, index) => (
          <li
            key={`${line}-${index}`}
            className="rounded-md bg-[var(--bg-inset)] px-2.5 py-1.5 text-xs leading-relaxed text-[var(--text-primary)]"
          >
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ItemModal({ item, onClose }: { item: any; onClose: () => void }) {
  const name = itemName(item);
  const base = itemBase(item);
  const rarity = rarityKey(item);
  const accent = rarityHex(item);
  const src = itemArtSrc(item);
  const { stats, mods, runes } = itemSections(item);
  const href = wikiUrl(item);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={name}
    >
      <div
        className="relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                className="truncate text-base font-semibold"
                style={{ color: accent ?? 'var(--text-primary)' }}
              >
                {name}
              </h2>
              {rarity ? (
                <span
                  className="rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em]"
                  style={{
                    borderColor: accent ?? undefined,
                    color: accent ?? undefined,
                  }}
                >
                  {rarity}
                </span>
              ) : null}
            </div>
            {base && base !== name ? (
              <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">{base}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-2 py-1 text-sm leading-none text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div
            className="flex h-56 items-center justify-center rounded-xl border bg-[var(--bg-inset)] p-3"
            style={{ borderColor: accent ?? 'var(--border-hairline)' }}
          >
            {src ? (
              <img src={src} alt={name} className="max-h-full max-w-full object-contain" />
            ) : (
              <span className="text-xs uppercase tracking-[0.14em] text-[var(--text-muted)]">
                No Art
              </span>
            )}
          </div>

          <ModalSection title="Stats" lines={stats} />
          <ModalSection title="Mods" lines={mods} />
          <ModalSection title="Runes" lines={runes} />

          <div className="mt-6 flex items-center justify-end">
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)]"
            >
              Wiki ↗
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main component                                                      */
/* ------------------------------------------------------------------ */

export default function EquipmentPaperdoll({ variant }: Props) {
  const [tab, setTab] = useState<'equipment' | 'priority'>('equipment');
  const [weaponSet, setWeaponSet] = useState<WeaponSetKey>('I');
  const [selected, setSelected] = useState<any | null>(null);

  const equipment = variant?.equipment ?? null;
  const rootSource = equipment ?? variant ?? null;

  const slots = useMemo(() => normalizeSlots(getSlotsSource(rootSource)), [rootSource]);
  const weaponSets = useMemo(() => extractWeaponSets(rootSource), [rootSource]);
  const priorities = useMemo(
    () => normalizePriorities(getPrioritiesSource(variant, equipment)),
    [variant, equipment],
  );

  const hasWeaponSets = Boolean(
    weaponSets.I.main_hand ||
      weaponSets.I.off_hand ||
      weaponSets.II.main_hand ||
      weaponSets.II.off_hand,
  );

  const activePair = weaponSet === 'II' ? weaponSets.II : weaponSets.I;
  const mainHand = activePair.main_hand ?? null;
  const offHand = activePair.off_hand ?? null;
  const twoHanded = !offHand && isTwoHanded(mainHand);

  useEffect(() => {
    if (!selected) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected]);

  useEffect(() => {
    setSelected(null);
  }, [variant]);

  useEffect(() => {
    if (weaponSet !== 'II') return;
    const hasSetII = Boolean(weaponSets.II.main_hand || weaponSets.II.off_hand);
    const hasSetI = Boolean(weaponSets.I.main_hand || weaponSets.I.off_hand);
    if (!hasSetII && hasSetI) {
      setWeaponSet('I');
    }
  }, [weaponSets, weaponSet]);

  const weaponBadges = hasWeaponSets ? (
    <div className="flex items-center gap-0.5">
      {WEAPON_SET_KEYS.map((key) => (
        <button
          key={key}
          type="button"
          onClick={() => setWeaponSet(key)}
          aria-pressed={weaponSet === key}
          className={`rounded px-1.5 py-[3px] text-[9px] font-bold leading-none transition-colors ${
            weaponSet === key
              ? 'bg-[var(--accent)] text-black'
              : 'border border-[var(--border-hairline)] bg-[var(--bg-panel-2)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          {key}
        </button>
      ))}
    </div>
  ) : null;

  const offHandOverride = twoHanded ? (
    <div className="absolute inset-0 flex items-center justify-center rounded-lg border border-dashed border-[var(--border-hairline)] bg-[var(--bg-panel-2)] px-2 text-center">
      <span className="text-[11px] font-semibold leading-tight text-amber-400">
        {twoHandLabel(mainHand)}
      </span>
    </div>
  ) : undefined;

  return (
    <div className="w-full">
      <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-panel)]">
        {/* Header */}
        <div className="flex flex-wrap items-stretch justify-between gap-3 border-b border-[var(--border-hairline)] px-4">
          <div className="flex items-stretch gap-4" role="tablist" aria-label="Equipment views">
            {TABS.map((entry) => {
              const active = tab === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(entry.id)}
                  className={`relative px-1 py-3 text-sm font-medium transition-colors ${
                    active
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {entry.label}
                  {active ? (
                    <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-[var(--accent)]" />
                  ) : null}
                </button>
              );
            })}
          </div>

          {hasWeaponSets ? (
            <div className="flex items-center gap-2 py-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
                SET {weaponSet === 'II' ? 2 : 1}/2
              </span>
              <div className="flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-1">
                {WEAPON_SET_KEYS.map((key, index) => {
                  const active = weaponSet === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setWeaponSet(key)}
                      aria-pressed={active}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[var(--accent)] text-black'
                          : 'text-[var(--text-muted)] hover:bg-[var(--bg-panel-2)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Set {index + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        {/* Body */}
        <div className="p-4">
          {tab === 'equipment' ? (
            <>
              <div className="mx-auto grid max-w-[820px] grid-cols-1 items-stretch gap-3 md:grid-cols-[165px_132px_176px_132px_165px] md:justify-center">
                {/* Column 1 — Main Hand */}
                <SlotCard
                  label="MAIN HAND"
                  item={mainHand}
                  onSelect={setSelected}
                  weaponFrame
                  headerRight={weaponBadges}
                  emptyText="None"
                  className="h-full min-h-[300px] md:min-h-0"
                />

                {/* Column 2 — Left Ring / Gloves */}
                <div className="flex flex-col gap-3">
                  <SlotCard
                    label="LEFT RING"
                    item={slots.ring_left ?? null}
                    onSelect={setSelected}
                    className="flex-1"
                  />
                  <SlotCard
                    label="GLOVES"
                    item={slots.gloves ?? null}
                    onSelect={setSelected}
                    className="flex-[1.3]"
                  />
                </div>

                {/* Column 3 — Helmet / Body Armour / Belt */}
                <div className="flex flex-col gap-3">
                  <SlotCard
                    label="HELMET"
                    item={slots.helmet ?? null}
                    onSelect={setSelected}
                    className="flex-1"
                  />
                  <SlotCard
                    label="BODY ARMOUR"
                    item={slots.body_armour ?? null}
                    onSelect={setSelected}
                    className="flex-[1.4]"
                  />
                  <SlotCard
                    label="BELT"
                    item={slots.belt ?? null}
                    onSelect={setSelected}
                    className="flex-1"
                  />
                </div>

                {/* Column 4 — Amulet / Right Ring / Boots */}
                <div className="flex flex-col gap-3">
                  <SlotCard
                    label="AMULET"
                    item={slots.amulet ?? null}
                    onSelect={setSelected}
                    className="flex-1"
                  />
                  <SlotCard
                    label="RIGHT RING"
                    item={slots.ring_right ?? null}
                    onSelect={setSelected}
                    className="flex-1"
                  />
                  <SlotCard
                    label="BOOTS"
                    item={slots.boots ?? null}
                    onSelect={setSelected}
                    className="flex-[1.2]"
                  />
                </div>

                {/* Column 5 — Off-Hand */}
                <SlotCard
                  label="OFF-HAND"
                  item={offHand}
                  onSelect={setSelected}
                  weaponFrame
                  headerRight={weaponBadges}
                  centerOverride={offHandOverride}
                  emptyText="None"
                  className="h-full min-h-[300px] md:min-h-0"
                />
              </div>

              {/* Tray — Flasks & Charms */}
              <div className="mx-auto mt-4 max-w-[820px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-panel-2)] p-3">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {TRAY_TILES.map((tile) => (
                    <SlotCard
                      key={tile.key}
                      label={tile.label}
                      item={slots[tile.key] ?? null}
                      onSelect={setSelected}
                      compact
                    />
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div>
              {priorities.length === 0 ? (
                <div className="mx-auto max-w-[820px] rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-inset)] px-4 py-10 text-center text-xs uppercase tracking-[0.14em] text-[var(--text-muted)]">
                  No stat priorities available
                </div>
              ) : (
                <div className="mx-auto grid max-w-[820px] grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {priorities.map((group, groupIndex) => (
                    <div
                      key={`${group.title}-${groupIndex}`}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-inset)] p-3"
                    >
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-primary)]">
                        {group.title}
                      </h3>
                      <ol className="flex flex-wrap gap-1.5">
                        {group.stats.map((stat, statIndex) => (
                          <li
                            key={`${stat}-${statIndex}`}
                            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel-2)] px-2 py-1 text-xs text-[var(--text-primary)]"
                          >
                            <span
                              className="text-[10px] font-bold"
                              style={{ color: 'var(--accent)' }}
                            >
                              {statIndex + 1}
                            </span>
                            <span>{stat}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {selected ? <ItemModal item={selected} onClose={() => setSelected(null)} /> : null}
    </div>
  );
}