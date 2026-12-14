"use client";

import { useEffect, useMemo, useState } from "react";
import { Info, Shield, Sparkles, X } from "lucide-react";

export interface EquipmentItem {
  id?: string;
  name?: string;
  base_type?: string;
  baseType?: string;
  rarity?: string;
  slot?: string;
  slot_name?: string;
  slotName?: string;
  slot_key?: string;
  slotKey?: string;
  equip_slot?: string;
  equipSlot?: string;
  position?: string;
  art_path?: string;
  icon_path?: string;
  stats?: unknown;
  mods?: unknown;
  socketed_runes?: unknown;
  priority_stats?: unknown;
  notes?: unknown;
  [key: string]: unknown;
}

export interface BuildVariant {
  id?: string;
  name?: string;
  equipment?: Record<string, EquipmentItem> | EquipmentItem[] | null;
  stat_priorities?: Record<string, unknown> | unknown[] | string | null;
  statPriorities?: Record<string, unknown> | unknown[] | string | null;
  stat_priority?: Record<string, unknown> | unknown[] | string | null;
  statPriority?: Record<string, unknown> | unknown[] | string | null;
  [key: string]: unknown;
}

const SLOT_DEFS = [
  {
    id: "weapon1",
    label: "Weapon 1",
    aliases: [
      "weapon1",
      "weapon_1",
      "weapon 1",
      "mainhand",
      "main_hand",
      "main-hand",
      "main hand",
      "primary",
      "right_hand",
      "right-hand",
      "righthand",
      "weapon",
    ],
  },
  {
    id: "helm",
    label: "Helm",
    aliases: ["helm", "helmet", "head", "headgear"],
  },
  {
    id: "offhand",
    label: "Offhand",
    aliases: [
      "offhand",
      "off_hand",
      "off-hand",
      "off hand",
      "shield",
      "focus",
      "quiver",
      "left_hand",
      "left-hand",
      "lefthand",
      "secondary",
    ],
  },
  {
    id: "body",
    label: "Body Armour",
    aliases: [
      "body",
      "body_armour",
      "body_armor",
      "bodyarmour",
      "bodyarmor",
      "body armour",
      "body armor",
      "chest",
      "chestplate",
      "armour",
      "armor",
      "torso",
    ],
  },
  {
    id: "amulet",
    label: "Amulet",
    aliases: ["amulet", "neck", "necklace", "neck_item", "neckitem"],
  },
  {
    id: "ring1",
    label: "Ring 1",
    aliases: [
      "ring1",
      "ring_1",
      "ring 1",
      "ring-1",
      "left_ring",
      "leftring",
      "ringleft",
      "ring_left",
    ],
  },
  {
    id: "ring2",
    label: "Ring 2",
    aliases: [
      "ring2",
      "ring_2",
      "ring 2",
      "ring-2",
      "right_ring",
      "rightring",
      "ringright",
      "ring_right",
    ],
  },
  {
    id: "gloves",
    label: "Gloves",
    aliases: ["gloves", "glove", "hands", "hand"],
  },
  {
    id: "belt",
    label: "Belt",
    aliases: ["belt", "waist", "sash"],
  },
  {
    id: "boots",
    label: "Boots",
    aliases: ["boots", "boot", "feet", "foot"],
  },
  {
    id: "flasks",
    label: "Flasks & Charms",
    aliases: [
      "flasks",
      "flask",
      "charms",
      "charm",
      "flasks_charms",
      "flasks_and_charms",
      "flasks-charms",
      "flasks & charms",
      "flask_charms",
      "flask_and_charm",
      "flaskandcharm",
    ],
  },
] as const;

type SlotDef = (typeof SLOT_DEFS)[number];
type EquipmentTab = "equipment" | "stat-priority";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

function normalizeKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function humanizeKey(value: string): string {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function canonicalSlotId(raw: unknown): string | null {
  const value = asString(raw);
  if (!value) return null;

  const key = normalizeKey(value);

  for (const slot of SLOT_DEFS) {
    if (
      normalizeKey(slot.id) === key ||
      slot.aliases.some((alias) => normalizeKey(alias) === key)
    ) {
      return slot.id;
    }
  }

  if (
    key.includes("weapon") ||
    key.includes("mainhand") ||
    key.includes("main_hand") ||
    key.includes("primary")
  ) {
    return "weapon1";
  }

  if (
    key.includes("offhand") ||
    key.includes("off_hand") ||
    key === "shield" ||
    key === "focus" ||
    key === "quiver" ||
    key.includes("secondary")
  ) {
    return "offhand";
  }

  if (key.includes("helm")) return "helm";

  if (key.includes("amulet") || key.includes("neck")) return "amulet";

  if (
    key.includes("body") ||
    key.includes("chest") ||
    key.includes("armour") ||
    key.includes("armor") ||
    key.includes("torso")
  ) {
    return "body";
  }

  if (key.includes("ring")) {
    if (key.includes("2") || key.includes("right")) return "ring2";
    return "ring1";
  }

  if (key.includes("glove")) return "gloves";
  if (key.includes("belt") || key.includes("waist")) return "belt";
  if (key.includes("boot") || key.includes("feet")) return "boots";
  if (key.includes("flask") || key.includes("charm")) return "flasks";

  return null;
}

function getExplicitSlotId(item: EquipmentItem): string | null {
  return (
    canonicalSlotId(item.slot) ??
    canonicalSlotId(item.slot_name) ??
    canonicalSlotId(item.slotName) ??
    canonicalSlotId(item.slot_key) ??
    canonicalSlotId(item.slotKey) ??
    canonicalSlotId(item.equip_slot) ??
    canonicalSlotId(item.equipSlot) ??
    canonicalSlotId(item.position) ??
    canonicalSlotId(item.type)
  );
}

function getItemName(item: EquipmentItem): string {
  const name =
    asString(item.name) ??
    asString(item.display_name) ??
    asString(item.displayName) ??
    asString(item.title);

  if (name) return name;

  const baseType = getItemBaseType(item);
  if (baseType) return baseType;

  const id = asString(item.id);
  return id ? humanizeKey(id) : "Unknown Item";
}

function getItemBaseType(item: EquipmentItem): string | undefined {
  return (
    asString(item.base_type) ??
    asString(item.baseType) ??
    asString(item.base) ??
    asString(item.item_base) ??
    asString(item.itemBase)
  );
}

function getItemRarity(item: EquipmentItem): string {
  return (
    asString(item.rarity) ??
    asString(item.rarity_name) ??
    asString(item.rarityName) ??
    "normal"
  );
}

function getRarityClass(rarity: string | undefined): string {
  const value = (rarity ?? "normal").toLowerCase();

  if (value.includes("unique") || value.includes("legendary")) {
    return "poe-rarity-unique";
  }
  if (value.includes("rare")) return "poe-rarity-rare";
  if (value.includes("magic") || value.includes("blue")) return "poe-rarity-magic";

  return "poe-rarity-normal";
}

function getRarityLabel(rarity: string | undefined): string {
  const value = asString(rarity);
  return value ? humanizeKey(value) : "Normal";
}

function getItemArtPath(item: EquipmentItem): string {
  return (
    asString(item.art_path) ??
    asString(item.artPath) ??
    asString(item.icon_path) ??
    asString(item.iconPath) ??
    ""
  );
}

function getItemKey(item: EquipmentItem, index: number): string {
  const id = asString(item.id);
  if (id) return id;
  return `${getItemName(item)}-${index}`;
}

function toStringValue(value: unknown): string[] {
  if (value === null || value === undefined || value === "") return [];

  if (typeof value === "string") {
    return value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return [String(value)];
  }

  if (Array.isArray(value)) {
    return value.flatMap((entry) => toStringValue(entry));
  }

  if (isRecord(value)) {
    const directText = value.text ?? value.line ?? value.mod ?? value.description;
    if (typeof directText === "string" && directText.trim()) {
      return [directText.trim()];
    }

    return Object.entries(value).flatMap(([key, nestedValue]) => {
      const lines = toStringValue(nestedValue);
      return lines.map((line) => `${humanizeKey(key)}: ${line}`);
    });
  }

  return [String(value)];
}

function uniqueLines(lines: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }

  return result;
}

function pickFirst(item: EquipmentItem | undefined, keys: readonly string[]): unknown {
  if (!item) return undefined;

  for (const key of keys) {
    const value = item[key];
    if (value !== null && value !== undefined && value !== "") {
      return value;
    }
  }

  return undefined;
}

function getStatLines(item: EquipmentItem): string[] {
  const keys = [
    "stats",
    "stat",
    "stat_lines",
    "statLines",
    "properties",
    "property",
    "defences",
    "defenses",
    "requirements",
    "damage",
    "implicit_stats",
    "implicitStats",
  ];

  return uniqueLines(keys.flatMap((key) => toStringValue(item[key])));
}

function getModLines(item: EquipmentItem): string[] {
  const keys = [
    "mods",
    "modifiers",
    "implicit_mods",
    "implicitMods",
    "explicit_mods",
    "explicitMods",
    "crafted_mods",
    "craftedMods",
    "enchant_mods",
    "enchantMods",
    "fractured_mods",
    "fracturedMods",
    "affixes",
    "mod_lines",
    "modLines",
  ];

  return uniqueLines(keys.flatMap((key) => toStringValue(item[key])));
}

function formatRuneEntries(value: unknown): string[] {
  if (value === null || value === undefined || value === "") return [];

  if (typeof value === "string") {
    return value
      .split(/\r?\n/)
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  if (Array.isArray(value)) {
    return value.flatMap((entry) => formatRuneEntries(entry));
  }

  if (isRecord(value)) {
    const named = value.name ?? value.rune ?? value.gem ?? value.label;
    const name = typeof named === "string" ? named.trim() : undefined;
    const statSource =
      value.stats ?? value.mods ?? value.effects ?? value.description ?? value.text;

    const detailLines = statSource
      ? uniqueLines(toStringValue(statSource))
      : uniqueLines(
          Object.entries(value)
            .filter(([key]) => !["name", "rune", "gem", "label"].includes(key))
            .flatMap(([key, nestedValue]) =>
              toStringValue(nestedValue).map(
                (line) => `${humanizeKey(key)}: ${line}`,
              ),
            ),
        );

    if (name) {
      return detailLines.length > 0
        ? [`${name} — ${detailLines.join("; ")}`]
        : [name];
    }

    if (named !== null && named !== undefined && typeof named === "object") {
      const nested = formatRuneEntries(named);
      if (nested.length > 0) return nested;
    }

    return uniqueLines(toStringValue(value));
  }

  return [String(value)];
}

function getRuneLines(item: EquipmentItem): string[] {
  const raw = pickFirst(item, [
    "socketed_runes",
    "socketedRunes",
    "runes",
    "sockets",
    "socketed",
    "socketed_gems",
    "socketedGems",
  ]);

  return uniqueLines(formatRuneEntries(raw));
}

function getNoteLines(item: EquipmentItem): string[] {
  const raw = pickFirst(item, [
    "notes",
    "note",
    "comment",
    "comments",
    "description",
  ]);

  return uniqueLines(toStringValue(raw));
}

function getPriorityLines(
  item: EquipmentItem | undefined,
  slotId: string,
  priorityMap: Record<string, string[]>,
): string[] {
  if (item) {
    const own = pickFirst(item, [
      "priority_stats",
      "priorityStats",
      "stat_priority",
      "statPriority",
      "priorities",
      "stat_priorities",
      "statPriorities",
    ]);

    const ownLines = uniqueLines(toStringValue(own));
    if (ownLines.length > 0) return ownLines;
  }

  const slotLines = priorityMap[slotId];
  if (slotLines?.length) return slotLines;

  const globalLines = priorityMap.__global;
  if (globalLines?.length) return globalLines;

  return [];
}

function getGroupedItems(item: EquipmentItem): EquipmentItem[] {
  const raw =
    item.items ??
    item.slot_items ??
    item.slotItems ??
    item.flasks ??
    item.charms;

  if (!Array.isArray(raw)) return [];

  return raw.filter(isRecord).map((entry) => entry as EquipmentItem);
}

function coerceEquipmentItem(raw: unknown): EquipmentItem | null {
  if (!isRecord(raw)) return null;
  return raw as EquipmentItem;
}

function groupItemsForSlot(
  slotLabel: string,
  items: EquipmentItem[],
): EquipmentItem {
  const first = items[0] ?? {};
  const uniqueRarity = items.find(
    (item) => getRarityClass(getItemRarity(item)) === "poe-rarity-unique",
  )?.rarity;
  const rareRarity = items.find(
    (item) => getRarityClass(getItemRarity(item)) === "poe-rarity-rare",
  )?.rarity;

  return {
    ...first,
    name: slotLabel,
    base_type: `${items.length} items`,
    rarity: uniqueRarity ?? rareRarity ?? first.rarity ?? "normal",
    items,
  };
}

function normalizeEquipment(
  equipment: BuildVariant["equipment"],
): Record<string, EquipmentItem> {
  const normalized: Record<string, EquipmentItem> = {};

  if (!equipment) return normalized;

  if (Array.isArray(equipment)) {
    const used = new Set<string>();

    equipment.forEach((raw, index) => {
      const item = coerceEquipmentItem(raw);
      if (!item) return;

      const explicitSlotId = getExplicitSlotId(item);
      let slotId: string | null = explicitSlotId;

      if (!slotId) {
        const indexedSlot = SLOT_DEFS[index]?.id;
        slotId =
          indexedSlot && !used.has(indexedSlot)
            ? indexedSlot
            : SLOT_DEFS.find((slot) => !used.has(slot.id))?.id ?? null;
      }

      if (!slotId || used.has(slotId)) return;

      used.add(slotId);
      normalized[slotId] = item;
    });

    return normalized;
  }

  if (isRecord(equipment)) {
    const rawMap: Record<string, unknown> = isRecord(equipment.slots)
      ? { ...(equipment.slots as Record<string, unknown>) }
      : { ...equipment };
    if (isRecord(equipment.weapon_sets)) {
      const ws = equipment.weapon_sets as Record<string, unknown>;
      const firstSet = ws.set_1 ?? ws["1"] ?? Object.values(ws)[0];
      if (isRecord(firstSet)) {
        Object.entries(firstSet).forEach(([wk, wv]) => {
          if (rawMap[wk] === undefined) rawMap[wk] = wv;
        });
      }
    }
    Object.entries(rawMap).forEach(([key, value], index) => {
      if (value === null || value === undefined) return;

      const keySlotId = canonicalSlotId(key);

      if (Array.isArray(value)) {
        const items = value
          .map(coerceEquipmentItem)
          .filter((item): item is EquipmentItem => item !== null);

        if (items.length === 0) return;

        const slotId =
          keySlotId ??
          getExplicitSlotId(items[0]) ??
          SLOT_DEFS[index]?.id ??
          null;

        if (!slotId) return;

        const slotDef = SLOT_DEFS.find((slot) => slot.id === slotId);
        normalized[slotId] =
          items.length === 1
            ? items[0]
            : groupItemsForSlot(
                slotDef?.label ?? humanizeKey(slotId),
                items,
              );
        return;
      }

      const item = coerceEquipmentItem(value);
      if (!item) return;

      const slotId =
        keySlotId ?? getExplicitSlotId(item) ?? SLOT_DEFS[index]?.id ?? null;

      if (!slotId) return;
      normalized[slotId] = item;
    });
  }

  return normalized;
}

function extractPriorityMap(
  variant: BuildVariant | null,
): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  if (!variant) return map;

  const candidateKeys = [
    "stat_priorities",
    "statPriorities",
    "stat_priority",
    "statPriority",
    "priorities",
    "slot_priorities",
    "slotPriorities",
  ];

  let globalLines: string[] = [];

  const add = (slotId: string, values: unknown) => {
    const lines = uniqueLines(toStringValue(values));
    if (lines.length === 0) return;
    map[slotId] = uniqueLines([...(map[slotId] ?? []), ...lines]);
  };

  const addGlobal = (values: unknown) => {
    const lines = uniqueLines(toStringValue(values));
    if (lines.length === 0) return;
    globalLines = uniqueLines([...globalLines, ...lines]);
  };

  for (const candidateKey of candidateKeys) {
    const candidate = variant[candidateKey];
    if (candidate === null || candidate === undefined) continue;

    if (Array.isArray(candidate)) {
      let handledRecordEntries = false;

      candidate.forEach((entry) => {
        if (!isRecord(entry)) return;

        const slotId = canonicalSlotId(
          entry.slot ??
            entry.slot_id ??
            entry.slotId ??
            entry.slot_name ??
            entry.slotName ??
            entry.position ??
            entry.name,
        );

        if (!slotId) return;

        handledRecordEntries = true;
        add(
          slotId,
          entry.stats ??
            entry.priorities ??
            entry.priority_stats ??
            entry.priorityStats ??
            entry.values ??
            entry.items ??
            entry.lines,
        );
      });

      if (!handledRecordEntries) {
        addGlobal(candidate);
      }
      continue;
    }

    if (isRecord(candidate)) {
      Object.entries(candidate).forEach(([key, value]) => {
        const slotId = canonicalSlotId(key);

        if (slotId) {
          add(slotId, value);
          return;
        }

        if (
          key === "all" ||
          key === "global" ||
          key === "default" ||
          key === "any"
        ) {
          addGlobal(value);
        }
      });
      continue;
    }

    addGlobal(candidate);
  }

  if (globalLines.length > 0 && !map.__global) {
    map.__global = globalLines;
  }

  return map;
}

function ItemArtwork({ item }: { item: EquipmentItem }) {
  const artPath = getItemArtPath(item);
  const src = artPath ? "/api/art?path=" + encodeURIComponent(artPath) : "";
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <span className="poe-item-art-fallback" aria-hidden="true">
        <Shield size={34} strokeWidth={1.5} />
      </span>
    );
  }

  return (
    <img
      className="poe-item-art"
      src={src}
      alt={getItemName(item)}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

function InspectorSection({
  title,
  lines,
  emptyText,
}: {
  title: string;
  lines: string[];
  emptyText: string;
}) {
  return (
    <section className="poe-inspector-section">
      <h3 className="poe-inspector-section-title">{title}</h3>

      {lines.length > 0 ? (
        <ul className="poe-inspector-lines">
          {lines.map((line, index) => (
            <li key={`${title}-${index}-${line}`}>{line}</li>
          ))}
        </ul>
      ) : (
        <p className="poe-empty-inline">{emptyText}</p>
      )}
    </section>
  );
}

function ItemInspectorContent({
  item,
  slot,
  priorityMap,
  onClose,
}: {
  item: EquipmentItem;
  slot: SlotDef;
  priorityMap: Record<string, string[]>;
  onClose: () => void;
}) {
  const name = getItemName(item);
  const baseType = getItemBaseType(item);
  const rarity = getItemRarity(item);
  const rarityClass = getRarityClass(rarity);

  const statLines = getStatLines(item);
  const modLines = getModLines(item);
  const runeLines = getRuneLines(item);
  const priorityLines = getPriorityLines(item, slot.id, priorityMap);
  const noteLines = getNoteLines(item);
  const groupedItems = getGroupedItems(item);

  return (
    <>
      <header className="poe-inspector-header">
        <div className="poe-inspector-heading">
          <div className="poe-inspector-art">
            <ItemArtwork item={item} />
          </div>

          <div className="poe-inspector-meta">
            <div className="poe-inspector-slot-label">
              <Info size={14} aria-hidden="true" />
              <span>{slot.label}</span>
            </div>

            <h2 className={`poe-item-name poe-inspector-title ${rarityClass}`}>
              {name}
            </h2>

            {baseType ? <p className="poe-item-base">{baseType}</p> : null}

            <span className={`poe-badge poe-rarity-badge ${rarityClass}`}>
              {getRarityLabel(rarity)}
            </span>
          </div>
        </div>

        <button
          type="button"
          className="poe-icon-btn"
          onClick={onClose}
          aria-label="Close item inspector"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      {groupedItems.length > 0 ? (
        <section className="poe-inspector-section">
          <h3 className="poe-inspector-section-title">Items in Slot</h3>
          <div className="poe-grouped-items">
            {groupedItems.map((groupedItem, index) => {
              const groupedRarityClass = getRarityClass(
                getItemRarity(groupedItem),
              );
              const groupedBase = getItemBaseType(groupedItem);
              const groupedStats = getStatLines(groupedItem);

              return (
                <div
                  className="poe-grouped-item"
                  key={getItemKey(groupedItem, index)}
                >
                  <div className={`poe-item-name ${groupedRarityClass}`}>
                    {getItemName(groupedItem)}
                  </div>

                  {groupedBase ? (
                    <div className="poe-item-base">{groupedBase}</div>
                  ) : null}

                  {groupedStats.length > 0 ? (
                    <ul className="poe-inspector-lines">
                      {groupedStats.map((line, lineIndex) => (
                        <li key={`${index}-${lineIndex}-${line}`}>{line}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <div className="poe-inspector-sections">
        <InspectorSection
          title="Stats"
          lines={statLines}
          emptyText="No stats listed."
        />
        <InspectorSection
          title="Mods"
          lines={modLines}
          emptyText="No mods listed."
        />
        <InspectorSection
          title="Socketed Runes"
          lines={runeLines}
          emptyText="No runes socketed."
        />
        <InspectorSection
          title="Priority Stats"
          lines={priorityLines}
          emptyText="No priority stats set."
        />
        <InspectorSection
          title="Notes"
          lines={noteLines}
          emptyText="No notes."
        />
      </div>
    </>
  );
}

function StatPriorityView({
  equipment,
  priorityMap,
}: {
  equipment: Record<string, EquipmentItem>;
  priorityMap: Record<string, string[]>;
}) {
  return (
    <div className="poe-stat-priority-grid">
      {SLOT_DEFS.map((slot) => {
        const item = equipment[slot.id];
        const priorities = getPriorityLines(item, slot.id, priorityMap);

        return (
          <section
            className="poe-priority-slot poe-card"
            data-slot={slot.id}
            key={slot.id}
          >
            <header className="poe-priority-slot-header">
              <span className="poe-slot-label">{slot.label}</span>

              {item ? (
                <span
                  className={`poe-priority-item-name ${getRarityClass(
                    getItemRarity(item),
                  )}`}
                >
                  {getItemName(item)}
                </span>
              ) : (
                <span className="poe-muted">Empty</span>
              )}
            </header>

            {priorities.length > 0 ? (
              <ol className="poe-priority-list">
                {priorities.map((priority, index) => (
                  <li
                    className="poe-priority-item"
                    key={`${slot.id}-${index}-${priority}`}
                  >
                    <span className="poe-priority-rank">{index + 1}</span>
                    <span>{priority}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="poe-empty-inline">
                No stat priorities listed for this slot.
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}

export default function EquipmentPaperdoll({
  variant,
}: {
  variant: BuildVariant | null;
}) {
  const [activeTab, setActiveTab] = useState<EquipmentTab>("equipment");
  const [inspectedSlotId, setInspectedSlotId] = useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);

  const equipment = useMemo(
    () => normalizeEquipment(variant?.equipment ?? null),
    [variant?.equipment],
  );

  const priorityMap = useMemo(() => extractPriorityMap(variant), [variant]);

  const inspectedSlot =
    SLOT_DEFS.find((slot) => slot.id === inspectedSlotId) ?? null;

  const inspectedItem = inspectedSlotId
    ? equipment[inspectedSlotId]
    : undefined;

  const openInspector = (slotId: string) => {
    setInspectedSlotId(slotId);
    setInspectorOpen(true);
  };

  const previewInspector = (slotId: string) => {
    if (!inspectorOpen) {
      setInspectedSlotId(slotId);
    }
  };

  const closeInspector = () => {
    setInspectorOpen(false);
    setInspectedSlotId(null);
  };

  const closePreview = () => {
    if (!inspectorOpen) {
      setInspectedSlotId(null);
    }
  };

  useEffect(() => {
    if (!inspectorOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setInspectorOpen(false);
        setInspectedSlotId(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [inspectorOpen]);

  const emptyVariantState = (
    <div className="poe-empty-state">
      <Info size={22} aria-hidden="true" />
      <div>
        <p className="poe-empty-title">No variant selected</p>
        <p className="poe-empty-copy">
          Choose a build variant to view its equipment paperdoll and stat
          priorities.
        </p>
      </div>
    </div>
  );

  return (
    <div className="poe-equipment-paperdoll">
      <div
        className="poe-subtabs poe-tabs"
        role="tablist"
        aria-label="Equipment views"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "equipment"}
          className={`poe-tab ${
            activeTab === "equipment" ? "active is-active" : ""
          }`}
          onClick={() => setActiveTab("equipment")}
        >
          <Shield size={16} aria-hidden="true" />
          <span>Equipment</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "stat-priority"}
          className={`poe-tab ${
            activeTab === "stat-priority" ? "active is-active" : ""
          }`}
          onClick={() => setActiveTab("stat-priority")}
        >
          <Sparkles size={16} aria-hidden="true" />
          <span>Stat Priority</span>
        </button>
      </div>

      {activeTab === "equipment" ? (
        !variant ? (
          emptyVariantState
        ) : (
          <div
            className="poe-paperdoll-grid"
            aria-label="Equipment slots"
          >
            {SLOT_DEFS.map((slot) => {
              const item = equipment[slot.id];
              const hasItem = Boolean(item);
              const rarityClass = hasItem
                ? getRarityClass(getItemRarity(item as EquipmentItem))
                : "poe-rarity-normal";
              const isActive = inspectedSlotId === slot.id;

              return (
                <button
                  key={slot.id}
                  type="button"
                  data-slot={slot.id}
                  className={`poe-slot-card poe-paperdoll-slot poe-slot poe-slot-${slot.id} ${rarityClass} ${
                    hasItem ? "poe-slot-filled" : "poe-slot-empty"
                  } ${isActive ? "is-active" : ""}`}
                  disabled={!hasItem}
                  aria-label={
                    hasItem
                      ? `${slot.label}: ${getItemName(
                          item as EquipmentItem,
                        )}. Open item inspector.`
                      : `${slot.label}: empty`
                  }
                  onClick={() => {
                    if (hasItem) openInspector(slot.id);
                  }}
                  onMouseEnter={() => {
                    if (hasItem) previewInspector(slot.id);
                  }}
                  onFocus={() => {
                    if (hasItem) previewInspector(slot.id);
                  }}
                >
                  <span className="poe-slot-label">{slot.label}</span>

                  {hasItem ? (
                    <>
                      <span className="poe-slot-art">
                        <ItemArtwork item={item as EquipmentItem} />
                      </span>

                      <span className="poe-slot-info">
                        <span
                          className={`poe-item-name ${rarityClass}`}
                        >
                          {getItemName(item as EquipmentItem)}
                        </span>

                        {getItemBaseType(item as EquipmentItem) ? (
                          <span className="poe-item-base">
                            {getItemBaseType(item as EquipmentItem)}
                          </span>
                        ) : null}
                      </span>
                    </>
                  ) : (
                    <span className="poe-slot-empty-content">
                      <Shield size={28} strokeWidth={1.5} aria-hidden="true" />
                      <span className="poe-slot-empty-text">Empty</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )
      ) : variant ? (
        <StatPriorityView
          equipment={equipment}
          priorityMap={priorityMap}
        />
      ) : (
        emptyVariantState
      )}

      {inspectedItem && inspectedSlot && !inspectorOpen ? (
        <aside
          className="poe-inspector-panel poe-card"
          aria-live="polite"
        >
          <ItemInspectorContent
            item={inspectedItem}
            slot={inspectedSlot}
            priorityMap={priorityMap}
            onClose={closePreview}
          />
        </aside>
      ) : null}

      {inspectedItem && inspectedSlot && inspectorOpen ? (
        <div
          className="poe-modal-overlay poe-inspector-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeInspector();
            }
          }}
        >
          <div
            className="poe-inspector"
            role="dialog"
            aria-modal="true"
            aria-label={`${getItemName(inspectedItem)} item inspector`}
          >
            <ItemInspectorContent
              item={inspectedItem}
              slot={inspectedSlot}
              priorityMap={priorityMap}
              onClose={closeInspector}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}