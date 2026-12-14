"use client";

import type { CSSProperties } from "react";
import { ExternalLink, Sparkles, Zap } from "lucide-react";

type LooseRecord = Record<string, unknown>;

export type BuildVariant = {
  gem_order?: unknown;
  skills?: unknown;
  spirit_ledger?: unknown;
};

export interface SkillsSectionProps {
  variant: BuildVariant | null;
}

type GemKind = "active" | "support";

interface NormalizedSupportGem {
  id: string;
  name: string;
  icon?: string;
  tier?: string | number;
  color?: string;
  description?: string;
}

interface NormalizedSkill {
  id: string;
  name: string;
  icon?: string;
  category?: string;
  spirit?: string | number;
  description?: string;
  wikiUrl?: string;
  color?: string;
  tags: string[];
  supports: NormalizedSupportGem[];
}

interface NormalizedGemOrderItem {
  id: string;
  name: string;
  icon?: string;
  kind: GemKind;
  color?: string;
  tier?: string | number;
  parentName?: string;
}

interface LedgerStat {
  id: string;
  label: string;
  value: number | string;
  tone?: "total" | "reserved" | "available" | "neutral";
}

interface NormalizedLedger {
  total?: number;
  reserved?: number;
  available?: number;
  progress?: number;
  stats: LedgerStat[];
  breakdown: LedgerStat[];
}

interface SupportAccent {
  name: "red" | "green" | "blue" | "white" | "yellow" | "purple" | "neutral" | "custom";
  hex: string;
}

const SKILL_NAME_KEYS = [
  "name",
  "skill",
  "skill_name",
  "title",
  "label",
  "active_skill_name",
  "gem",
];

const SUPPORT_NAME_KEYS = [
  "name",
  "gem",
  "gem_name",
  "support",
  "support_name",
  "title",
  "label",
];

const ORDER_ITEM_NAME_KEYS = [
  "name",
  "gem",
  "gem_name",
  "skill",
  "skill_name",
  "title",
  "label",
  "id",
];

const CONTAINER_KEYS = [
  "items",
  "entries",
  "list",
  "gems",
  "skills",
  "supports",
  "support_gems",
  "supportGems",
  "groups",
  "nodes",
];

function isRecord(value: unknown): value is LooseRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): LooseRecord {
  return isRecord(value) ? value : {};
}

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug || "gem";
}

function humanize(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function pickString(record: LooseRecord, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];

    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }

    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }

  return undefined;
}

function pickNumberish(
  record: LooseRecord,
  keys: string[],
): string | number | undefined {
  for (const key of keys) {
    const value = record[key];

    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }

    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return undefined;
}

function pickStringArray(record: LooseRecord, keys: string[]): string[] {
  for (const key of keys) {
    const value = record[key];

    if (Array.isArray(value)) {
      const items: string[] = [];

      for (const item of value) {
        if (typeof item === "string" && item.trim()) {
          items.push(item.trim());
          continue;
        }

        if (isRecord(item)) {
          const nested = pickString(item, ["name", "label", "title", "tag"]);
          if (nested) items.push(nested);
        }
      }

      return items;
    }

    if (typeof value === "string" && value.trim()) {
      return value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
    }
  }

  return [];
}

function toFiniteNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(/[^0-9.-]/g, ""));
    if (Number.isFinite(parsed)) return parsed;
  }

  return undefined;
}

function getList(value: unknown): Array<{ key?: string; value: unknown }> {
  if (Array.isArray(value)) {
    return value.map((item) => ({ value: item }));
  }

  if (typeof value === "string") {
    return value.trim() ? [{ value }] : [];
  }

  if (isRecord(value)) {
    const hasOwnName = Boolean(
      pickString(value, [
        "name",
        "title",
        "label",
        "gem",
        "gem_name",
        "support",
        "support_name",
        "skill",
        "skill_name",
        "active_skill_name",
      ]),
    );

    if (!hasOwnName) {
      for (const key of CONTAINER_KEYS) {
        const nested = value[key];
        if (Array.isArray(nested)) {
          return nested.map((item) => ({ value: item }));
        }
      }
    }

    return Object.entries(value).map(([key, val]) => ({
      key,
      value: val,
    }));
  }

  return [];
}

function listFromValue(
  value: unknown,
  itemNameKeys: string[],
): Array<{ key?: string; value: unknown }> {
  if (isRecord(value) && pickString(value, itemNameKeys)) {
    return [{ value }];
  }

  return getList(value);
}

function normalizeSupport(
  raw: unknown,
  index: number,
  fallbackName?: string,
  idPrefix = "support",
): NormalizedSupportGem | null {
  if (typeof raw === "string") {
    const name = raw.trim();
    if (!name) return null;

    return {
      id: `${idPrefix}-${index}-${slugify(name)}`,
      name,
    };
  }

  if (!isRecord(raw)) return null;

  const name =
    pickString(raw, [
      "name",
      "gem",
      "gem_name",
      "support",
      "support_name",
      "title",
      "label",
    ]) ?? fallbackName?.trim();

  if (!name) return null;

  const icon = pickString(raw, [
    "icon",
    "icon_path",
    "iconPath",
    "art",
    "image",
    "img",
    "gem_icon",
    "support_icon",
  ]);

  const tier = pickNumberish(raw, [
    "tier",
    "level",
    "rank",
    "support_tier",
    "gem_tier",
  ]);

  const color = pickString(raw, [
    "color",
    "accent",
    "gem_color",
    "attribute",
    "support_color",
  ]);

  const description = pickString(raw, [
    "description",
    "desc",
    "effect",
    "summary",
  ]);

  const providedId = pickString(raw, ["id", "slug", "key"]);

  return {
    id: providedId
      ? `${idPrefix}-${slugify(providedId)}`
      : `${idPrefix}-${index}-${slugify(name)}`,
    name,
    icon,
    tier,
    color,
    description,
  };
}

function normalizeSupports(
  raw: unknown,
  skillIndex: number,
  skillName: string,
): NormalizedSupportGem[] {
  const idPrefix = `support-${skillIndex}-${slugify(skillName)}`;

  return listFromValue(raw, SUPPORT_NAME_KEYS)
    .map(({ key, value }, index) => {
      let item: unknown = value;

      if (key && isRecord(value) && !pickString(value, SUPPORT_NAME_KEYS)) {
        item = { ...value, name: key };
      } else if (key && (typeof value === "number" || typeof value === "string")) {
        const stringValue = String(value).trim();

        if (/^\d+$/.test(stringValue)) {
          item = { name: key, tier: value };
        } else if (/^tier\s*\d+$/i.test(stringValue)) {
          item = { name: key, tier: stringValue };
        } else if (
          /(red|green|blue|white|yellow|purple|chaos|fire|lightning|strength|dexterity|intelligence)/i.test(
            stringValue,
          )
        ) {
          item = { name: key, color: stringValue };
        } else if (
          stringValue.includes("/") ||
          /\.(png|webp|jpg|jpeg|svg)$/i.test(stringValue)
        ) {
          item = { name: key, icon: stringValue };
        } else {
          item = { name: key };
        }
      }

      return normalizeSupport(item, index, key, idPrefix);
    })
    .filter((support): support is NormalizedSupportGem => support !== null);
}

function normalizeSkill(
  raw: unknown,
  index: number,
  fallbackName?: string,
): NormalizedSkill | null {
  if (typeof raw === "string") {
    const name = raw.trim();
    if (!name) return null;

    return {
      id: `skill-${index}-${slugify(name)}`,
      name,
      tags: [],
      supports: [],
    };
  }

  if (!isRecord(raw)) return null;

  const primary = isRecord(raw.active_skill)
    ? raw.active_skill
    : isRecord(raw.skill)
      ? raw.skill
      : {};

  const rawActiveSkill =
    typeof raw.active_skill === "string" ? raw.active_skill.trim() : undefined;

  const name =
    pickString(raw, [
      "name",
      "skill",
      "skill_name",
      "title",
      "label",
      "active_skill_name",
      "gem",
    ]) ??
    pickString(primary, [
      "name",
      "skill",
      "skill_name",
      "title",
      "label",
      "gem",
    ]) ??
    rawActiveSkill ??
    fallbackName?.trim();

  if (!name) return null;

  const providedId =
    pickString(raw, ["id", "slug", "key"]) ??
    pickString(primary, ["id", "slug", "key"]);

  const icon =
    pickString(raw, [
      "icon",
      "icon_path",
      "iconPath",
      "art",
      "image",
      "img",
      "skill_icon",
      "gem_icon",
    ]) ??
    pickString(primary, [
      "icon",
      "icon_path",
      "iconPath",
      "art",
      "image",
      "img",
      "skill_icon",
      "gem_icon",
    ]);

  const category =
    pickString(raw, [
      "category",
      "type",
      "skill_type",
      "gem_type",
      "kind",
    ]) ??
    pickString(primary, [
      "category",
      "type",
      "skill_type",
      "gem_type",
      "kind",
    ]);

  const spirit =
    pickNumberish(raw, [
      "spirit",
      "spirit_cost",
      "spiritCost",
      "spirit_reserved",
      "reserved_spirit",
      "reservation",
      "cost",
    ]) ??
    pickNumberish(primary, [
      "spirit",
      "spirit_cost",
      "spiritCost",
      "spirit_reserved",
      "reserved_spirit",
      "reservation",
      "cost",
    ]);

  const description =
    pickString(raw, ["description", "desc", "summary", "effect", "details"]) ??
    pickString(primary, [
      "description",
      "desc",
      "summary",
      "effect",
      "details",
    ]);

  const wikiUrl =
    pickString(raw, [
      "wiki_url",
      "wikiUrl",
      "wiki",
      "url",
      "link",
      "poe_wiki",
    ]) ??
    pickString(primary, [
      "wiki_url",
      "wikiUrl",
      "wiki",
      "url",
      "link",
      "poe_wiki",
    ]);

  const color =
    pickString(raw, [
      "color",
      "accent",
      "gem_color",
      "attribute",
      "element",
    ]) ??
    pickString(primary, [
      "color",
      "accent",
      "gem_color",
      "attribute",
      "element",
    ]);

  const tags = pickStringArray(raw, ["tags", "keywords"]);

  const supportsRaw =
    raw.supports ??
    raw.support_gems ??
    raw.supportGems ??
    raw.support ??
    raw.linked_supports ??
    raw.links ??
    raw.gems ??
    primary.supports ??
    primary.support_gems ??
    primary.supportGems ??
    primary.support ??
    primary.links;

  const supports = normalizeSupports(supportsRaw, index, name);

  return {
    id: `skill-${index}-${slugify(providedId ?? name)}`,
    name,
    icon,
    category,
    spirit,
    description,
    wikiUrl,
    color,
    tags,
    supports,
  };
}

function normalizeSkills(raw: unknown): NormalizedSkill[] {
  return listFromValue(raw, SKILL_NAME_KEYS)
    .map(({ key, value }, index) => {
      let item: unknown = value;

      if (key && isRecord(value) && !pickString(value, SKILL_NAME_KEYS)) {
        item = { ...value, name: key };
      } else if (key && typeof value === "string") {
        const stringValue = value.trim();

        if (
          stringValue.includes("/") ||
          /\.(png|webp|jpg|jpeg|svg)$/i.test(stringValue)
        ) {
          item = { name: key, icon: stringValue };
        } else {
          item = { name: key };
        }
      }

      return normalizeSkill(item, index, key);
    })
    .filter((skill): skill is NormalizedSkill => skill !== null);
}

function normalizeGemKind(
  value?: string,
  record?: LooseRecord,
): GemKind | undefined {
  if (record?.support === true || record?.is_support === true) {
    return "support";
  }

  if (!value) return undefined;

  const lower = value.toLowerCase();

  if (lower.includes("support")) return "support";
  if (lower.includes("active") || lower.includes("skill")) return "active";

  return undefined;
}

function inferGemKind(
  name: string,
  record: LooseRecord | undefined,
  activeByName: Map<string, NormalizedSkill>,
  supportByName: Map<string, NormalizedSupportGem>,
  hasNestedSupports: boolean,
): GemKind {
  const explicit = record
    ? normalizeGemKind(
        pickString(record, [
          "kind",
          "type",
          "role",
          "gem_type",
          "category",
        ]),
        record,
      )
    : undefined;

  if (explicit) return explicit;
  if (hasNestedSupports) return "active";

  const lower = name.toLowerCase();

  if (supportByName.has(lower) && !activeByName.has(lower)) {
    return "support";
  }

  if (activeByName.has(lower)) {
    return "active";
  }

  if (
    record &&
    (record.tier != null ||
      record.support_tier != null ||
      record.is_support === true ||
      record.support === true)
  ) {
    return "support";
  }

  return "active";
}

function normalizeKeyedOrderValue(
  key: string | undefined,
  value: unknown,
): unknown {
  if (!key) return value;

  if (typeof value === "string") {
    const stringValue = value.trim();

    if (/^(active|support|skill|gem)/i.test(stringValue)) {
      return { name: key, kind: stringValue };
    }

    if (
      stringValue.includes("/") ||
      /\.(png|webp|jpg|jpeg|svg)$/i.test(stringValue)
    ) {
      return { name: key, icon: stringValue };
    }

    if (/^\d+$/.test(stringValue)) {
      return { name: key, tier: value };
    }

    return { name: key };
  }

  if (typeof value === "number") {
    return { name: key, tier: value };
  }

  if (isRecord(value)) {
    if (!pickString(value, ORDER_ITEM_NAME_KEYS)) {
      return { ...value, name: key };
    }

    return value;
  }

  return value;
}

function deriveGemOrder(skills: NormalizedSkill[]): NormalizedGemOrderItem[] {
  const result: NormalizedGemOrderItem[] = [];
  let counter = 0;

  for (const skill of skills) {
    result.push({
      id: `gem-order-${counter++}`,
      name: skill.name,
      icon: skill.icon,
      kind: "active",
      color: skill.color,
    });

    for (const support of skill.supports) {
      result.push({
        id: `gem-order-${counter++}`,
        name: support.name,
        icon: support.icon,
        kind: "support",
        color: support.color,
        tier: support.tier,
        parentName: skill.name,
      });
    }
  }

  return result;
}

function flattenOrderEntries(
  entries: unknown[],
  skills: NormalizedSkill[],
  forcedKind?: GemKind,
  counter: { value: number } = { value: 0 },
): NormalizedGemOrderItem[] {
  const activeByName = new Map<string, NormalizedSkill>();
  const supportByName = new Map<string, NormalizedSupportGem>();

  for (const skill of skills) {
    activeByName.set(skill.name.toLowerCase(), skill);

    for (const support of skill.supports) {
      supportByName.set(support.name.toLowerCase(), support);
    }
  }

  const result: NormalizedGemOrderItem[] = [];

  for (const entry of entries) {
    if (typeof entry === "string") {
      const name = entry.trim();
      if (!name) continue;

      const kind =
        forcedKind ??
        inferGemKind(name, undefined, activeByName, supportByName, false);

      const support = supportByName.get(name.toLowerCase());
      const skill = activeByName.get(name.toLowerCase());

      result.push({
        id: `gem-order-${counter.value++}`,
        name,
        icon: kind === "support" ? support?.icon : skill?.icon,
        kind,
        color: support?.color ?? skill?.color,
        tier: support?.tier,
      });

      continue;
    }

    if (!isRecord(entry)) continue;

    const nestedSupportsRaw =
      entry.supports ??
      entry.support_gems ??
      entry.supportGems ??
      entry.links ??
      entry.gems;

    const nestedEntries =
      nestedSupportsRaw != null ? getList(nestedSupportsRaw) : [];

    const name = pickString(entry, [
      "name",
      "gem",
      "gem_name",
      "skill",
      "skill_name",
      "title",
      "label",
      "id",
    ]);

    if (!name) continue;

    const explicit = normalizeGemKind(
      pickString(entry, ["kind", "type", "role", "gem_type", "category"]),
      entry,
    );

    const kind =
      forcedKind ??
      explicit ??
      inferGemKind(
        name,
        entry,
        activeByName,
        supportByName,
        nestedEntries.length > 0,
      );

    const support = supportByName.get(name.toLowerCase());
    const skill = activeByName.get(name.toLowerCase());

    const icon =
      pickString(entry, [
        "icon",
        "icon_path",
        "iconPath",
        "art",
        "image",
        "img",
        "gem_icon",
        "support_icon",
        "skill_icon",
      ]) ?? (kind === "support" ? support?.icon : skill?.icon);

    const color =
      pickString(entry, [
        "color",
        "accent",
        "gem_color",
        "attribute",
        "support_color",
      ]) ??
      support?.color ??
      skill?.color;

    const tier =
      pickNumberish(entry, [
        "tier",
        "level",
        "rank",
        "support_tier",
        "gem_tier",
      ]) ?? support?.tier;

    const parentName =
      pickString(entry, [
        "parent",
        "parent_skill",
        "parentSkill",
        "skill_name",
      ]) ?? (kind === "support" ? skill?.name : undefined);

    result.push({
      id: `gem-order-${counter.value++}`,
      name,
      icon,
      kind,
      color,
      tier,
      parentName,
    });

    if (nestedEntries.length > 0) {
      const nested = flattenOrderEntries(
        nestedEntries.map(({ key, value }) =>
          normalizeKeyedOrderValue(key, value),
        ),
        skills,
        "support",
        counter,
      );

      for (const item of nested) {
        result.push({
          ...item,
          parentName: item.parentName ?? name,
        });
      }
    }
  }

  return result;
}

function parseGemOrder(
  raw: unknown,
  skills: NormalizedSkill[],
): NormalizedGemOrderItem[] {
  if (raw == null) {
    return deriveGemOrder(skills);
  }

  if (Array.isArray(raw)) {
    const parsed = flattenOrderEntries(raw, skills);
    return parsed.length > 0 ? parsed : deriveGemOrder(skills);
  }

  if (typeof raw === "string") {
    const parsed = flattenOrderEntries([raw], skills);
    return parsed.length > 0 ? parsed : deriveGemOrder(skills);
  }

  if (isRecord(raw)) {
    for (const key of [
      "order",
      "sequence",
      "items",
      "entries",
      "gems",
      "gem_order",
      "gemOrder",
      "list",
      "groups",
      "nodes",
    ]) {
      const nested = raw[key];

      if (Array.isArray(nested)) {
        const parsed = flattenOrderEntries(nested, skills);
        if (parsed.length > 0) return parsed;
      }

      if (isRecord(nested) && key !== "gem_order" && key !== "gemOrder") {
        const parsed = flattenOrderEntries(
          listFromValue(nested, ORDER_ITEM_NAME_KEYS).map(({ key: k, value: v }) =>
            normalizeKeyedOrderValue(k, v),
          ),
          skills,
        );

        if (parsed.length > 0) return parsed;
      }
    }

    const activeRaw =
      raw.active ??
      raw.actives ??
      raw.skills ??
      raw.active_skills ??
      raw.activeSkills;

    const supportRaw =
      raw.supports ?? raw.support_gems ?? raw.supportGems;

    if (activeRaw != null || supportRaw != null) {
      const activeEntries = listFromValue(
        activeRaw,
        ORDER_ITEM_NAME_KEYS,
      ).map(({ key, value }) => normalizeKeyedOrderValue(key, value));

      const supportEntries = listFromValue(
        supportRaw,
        ORDER_ITEM_NAME_KEYS,
      ).map(({ key, value }) => normalizeKeyedOrderValue(key, value));

      const parsed = [
        ...flattenOrderEntries(activeEntries, skills, "active"),
        ...flattenOrderEntries(supportEntries, skills, "support"),
      ];

      if (parsed.length > 0) return parsed;
    }

    const mapped = listFromValue(raw, ORDER_ITEM_NAME_KEYS).map(({ key, value }) =>
      normalizeKeyedOrderValue(key, value),
    );

    const parsed = flattenOrderEntries(mapped, skills);
    return parsed.length > 0 ? parsed : deriveGemOrder(skills);
  }

  return deriveGemOrder(skills);
}

function isBreakdownKey(key: string): boolean {
  return [
    "breakdown",
    "entries",
    "allocations",
    "items",
    "skills",
    "sources",
    "gems",
    "reservations",
    "nodes",
  ].includes(key);
}

function normalizeLedgerBreakdown(raw: unknown): LedgerStat[] {
  const breakdown: LedgerStat[] = [];

  for (const { key, value } of listFromValue(raw, [
    "name",
    "label",
    "title",
    "source",
    "skill",
    "gem",
  ])) {
    if (typeof value === "number" && Number.isFinite(value)) {
      breakdown.push({
        id: key ?? `source-${breakdown.length}`,
        label: key ? humanize(key) : `Source ${breakdown.length + 1}`,
        value,
        tone: "neutral",
      });
      continue;
    }

    if (typeof value === "string" && value.trim()) {
      const stringValue = value.trim();
      const amount = toFiniteNumber(stringValue);

      breakdown.push({
        id: key ?? `source-${breakdown.length}`,
        label: key ? humanize(key) : amount != null ? `Source ${breakdown.length + 1}` : stringValue,
        value: amount != null ? amount : stringValue,
        tone: "neutral",
      });
      continue;
    }

    if (isRecord(value)) {
      const label =
        pickString(value, [
          "name",
          "label",
          "skill",
          "source",
          "title",
          "gem",
        ]) ?? (key ? humanize(key) : `Source ${breakdown.length + 1}`);

      const amount = toFiniteNumber(
        value.value ??
          value.spirit ??
          value.cost ??
          value.reserved ??
          value.amount ??
          value.spirit_cost ??
          value.spirit_reserved,
      );

      if (amount != null) {
        breakdown.push({
          id: key ?? `source-${breakdown.length}`,
          label,
          value: amount,
          tone: "neutral",
        });
      } else {
        const text = pickString(value, [
          "description",
          "effect",
          "detail",
        ]);

        if (text) {
          breakdown.push({
            id: key ?? `source-${breakdown.length}`,
            label,
            value: text,
            tone: "neutral",
          });
        }
      }
    }
  }

  return breakdown;
}

function normalizeSpiritLedger(raw: unknown): NormalizedLedger | null {
  if (raw == null) return null;

  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;

    return {
      stats: [
        {
          id: "spirit",
          label: "Spirit",
          value: raw,
          tone: "total",
        },
      ],
      breakdown: [],
    };
  }

  if (typeof raw === "string") {
    const stringValue = raw.trim();
    if (!stringValue) return null;

    return {
      stats: [
        {
          id: "spirit",
          label: "Spirit",
          value: stringValue,
          tone: "total",
        },
      ],
      breakdown: [],
    };
  }

  if (Array.isArray(raw)) {
    return {
      stats: [],
      breakdown: normalizeLedgerBreakdown(raw),
    };
  }

  if (!isRecord(raw)) return null;

  const total = toFiniteNumber(
    raw.total ??
      raw.max ??
      raw.capacity ??
      raw.spirit_total ??
      raw.total_spirit ??
      raw.max_spirit ??
      raw.pool ??
      raw.spirit_pool,
  );

  const reserved = toFiniteNumber(
    raw.reserved ??
      raw.used ??
      raw.allocated ??
      raw.reserved_spirit ??
      raw.spirit_reserved ??
      raw.spent ??
      raw.consumed,
  );

  const availableRaw = toFiniteNumber(
    raw.available ??
      raw.free ??
      raw.remaining ??
      raw.unreserved ??
      raw.unallocated ??
      raw.left,
  );

  const available =
    availableRaw ??
    (total != null && reserved != null
      ? Math.max(total - reserved, 0)
      : undefined);

  const stats: LedgerStat[] = [];

  if (total != null) {
    stats.push({
      id: "total",
      label: "Total",
      value: total,
      tone: "total",
    });
  }

  if (reserved != null) {
    stats.push({
      id: "reserved",
      label: "Reserved",
      value: reserved,
      tone: "reserved",
    });
  }

  if (available != null) {
    stats.push({
      id: "available",
      label: "Available",
      value: available,
      tone: "available",
    });
  }

  const breakdown = normalizeLedgerBreakdown(
    raw.breakdown ??
      raw.entries ??
      raw.allocations ??
      raw.items ??
      raw.skills ??
      raw.sources ??
      raw.gems ??
      raw.reservations,
  );

  if (stats.length === 0) {
    for (const [key, value] of Object.entries(raw)) {
      if (isBreakdownKey(key)) continue;

      if (
        typeof value === "number" ||
        (typeof value === "string" && toFiniteNumber(value) != null)
      ) {
        stats.push({
          id: key,
          label: humanize(key),
          value: typeof value === "string" ? value.trim() : value,
          tone: "neutral",
        });
      } else if (isRecord(value)) {
        const amount = toFiniteNumber(
          value.value ?? value.spirit ?? value.cost ?? value.amount,
        );

        if (amount != null) {
          stats.push({
            id: key,
            label:
              pickString(value, ["label", "name"]) ?? humanize(key),
            value: amount,
            tone: "neutral",
          });
        }
      }
    }
  }

  const progress =
    total != null && total > 0 && reserved != null
      ? Math.min(100, Math.max(0, (reserved / total) * 100))
      : undefined;

  return {
    total,
    reserved,
    available,
    progress,
    stats,
    breakdown,
  };
}

function getSupportAccent(color?: string): SupportAccent {
  const normalized = (color ?? "").trim().toLowerCase();

  if (!normalized) {
    return { name: "neutral", hex: "#94a3b8" };
  }

  if (
    /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(normalized) ||
    normalized.startsWith("rgb") ||
    normalized.startsWith("hsl")
  ) {
    return { name: "custom", hex: normalized };
  }

  if (normalized === "r" || normalized.includes("red") || normalized.includes("str") || normalized.includes("strength") || normalized.includes("fire")) {
    return { name: "red", hex: "#ef4444" };
  }

  if (normalized === "g" || normalized.includes("green") || normalized.includes("dex") || normalized.includes("dexterity") || normalized.includes("nature")) {
    return { name: "green", hex: "#22c55e" };
  }

  if (normalized === "b" || normalized.includes("blue") || normalized.includes("int") || normalized.includes("intelligence") || normalized.includes("arcane") || normalized.includes("cold") || normalized.includes("ice")) {
    return { name: "blue", hex: "#3b82f6" };
  }

  if (normalized.includes("yellow") || normalized.includes("lightning") || normalized.includes("gold")) {
    return { name: "yellow", hex: "#eab308" };
  }

  if (normalized.includes("purple") || normalized.includes("chaos") || normalized.includes("violet")) {
    return { name: "purple", hex: "#a855f7" };
  }

  if (normalized.includes("white") || normalized.includes("neutral") || normalized.includes("prismatic") || normalized.includes("colorless")) {
    return { name: "white", hex: "#e5e7eb" };
  }

  return { name: "neutral", hex: "#94a3b8" };
}

function formatTier(tier?: string | number): string | undefined {
  if (tier == null) return undefined;

  const value = String(tier).trim();
  if (!value) return undefined;

  return /^tier\s/i.test(value) ? value : `Tier ${value}`;
}

function formatSpirit(value: string | number): string {
  const stringValue = String(value).trim();

  if (!stringValue) return "Spirit";
  if (stringValue.includes("%") || /spirit/i.test(stringValue)) {
    return stringValue;
  }

  return `${stringValue} Spirit`;
}

function artUrl(icon: string): string {
  return `/api/art?path=${encodeURIComponent(icon)}`;
}

function GemIcon({
  icon,
  name,
  size = 28,
}: {
  icon?: string;
  name: string;
  size?: number;
}) {
  if (!icon) {
    return (
      <span
        className="poe-gem-icon poe-gem-icon--fallback"
        aria-hidden="true"
        style={{ width: size, height: size }}
      >
        <Sparkles size={Math.max(12, Math.round(size / 2))} />
      </span>
    );
  }

  return (
    <img
      src={artUrl(icon)}
      alt={`${name} gem icon`}
      className="poe-gem-icon"
      width={size}
      height={size}
      loading="lazy"
    />
  );
}

export function SkillsSection({ variant }: SkillsSectionProps) {
  const variantRecord = asRecord(variant);

  const skills = normalizeSkills(
    variantRecord.skills ??
      variantRecord.skill_groups ??
      variantRecord.skillGroups ??
      variantRecord.skills_list,
  );

  const gemOrder = parseGemOrder(
    variantRecord.gem_order ??
      variantRecord.gemOrder ??
      variantRecord.gem_order_list,
    skills,
  );

  const ledger = normalizeSpiritLedger(
    variantRecord.spirit_ledger ?? variantRecord.spiritLedger,
  );

  const activeCount = gemOrder.filter((gem) => gem.kind === "active").length;
  const supportCount = gemOrder.filter((gem) => gem.kind === "support").length;

  return (
    <section className="poe-skills-section" aria-label="Skills and support gems">
      {ledger ? (
        <div className="poe-spirit-ledger" aria-label="Spirit Ledger summary">
          <div className="poe-spirit-ledger__heading">
            <span className="poe-spirit-ledger__icon" aria-hidden="true">
              <Zap size={16} />
            </span>
            <div>
              <h2 className="poe-spirit-ledger__title">Spirit Ledger</h2>
              <p className="poe-spirit-ledger__subtitle">
                Reserved and available spirit
              </p>
            </div>
          </div>

          {ledger.stats.length > 0 ? (
            <div className="poe-spirit-ledger__stats">
              {ledger.stats.map((stat) => (
                <div
                  key={stat.id}
                  className={`poe-spirit-stat poe-spirit-stat--${stat.tone ?? "neutral"}`}
                >
                  <span className="poe-spirit-stat__label">{stat.label}</span>
                  <strong className="poe-spirit-stat__value">
                    {stat.value}
                  </strong>
                </div>
              ))}
            </div>
          ) : null}

          {ledger.progress != null ? (
            <div
              className="poe-spirit-ledger__bar"
              role="progressbar"
              aria-label="Spirit reserved"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(ledger.progress)}
            >
              <span
                className="poe-spirit-ledger__bar-fill"
                style={{ width: `${ledger.progress}%` }}
              />
            </div>
          ) : null}

          {ledger.breakdown.length > 0 ? (
            <ul
              className="poe-spirit-ledger__breakdown"
              aria-label="Spirit allocations"
            >
              {ledger.breakdown.map((item, index) => (
                <li
                  key={`${item.id}-${index}`}
                  className="poe-spirit-ledger__breakdown-item"
                >
                  <span className="poe-spirit-ledger__breakdown-label">
                    {item.label}
                  </span>
                  <span className="poe-spirit-ledger__breakdown-value">
                    {typeof item.value === "number"
                      ? `${item.value} Spirit`
                      : item.value}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {skills.length === 0 ? (
        <div className="poe-skills-empty" role="status">
          <div className="poe-skills-empty__icon" aria-hidden="true">
            <Sparkles size={28} />
          </div>
          <h2 className="poe-skills-empty__title">No skills configured</h2>
          <p className="poe-skills-empty__description">
            This build variant does not include any active skills or support
            gems yet.
          </p>
        </div>
      ) : (
        <div className="poe-skills-layout">
          <aside className="poe-gem-order" aria-label="Gem Order">
            <div className="poe-gem-order__header">
              <div className="poe-gem-order__title-row">
                <span className="poe-gem-order__icon" aria-hidden="true">
                  <Sparkles size={16} />
                </span>
                <h2 className="poe-gem-order__title">Gem Order</h2>
              </div>
              <p className="poe-gem-order__subtitle">
                {activeCount} active · {supportCount} support
              </p>
            </div>

            {gemOrder.length > 0 ? (
              <ol className="poe-gem-order__list">
                {gemOrder.map((gem, index) => {
                  const accent = getSupportAccent(gem.color);
                  const tierLabel = formatTier(gem.tier);

                  return (
                    <li
                      key={gem.id}
                      className={`poe-gem-order__item poe-gem-order__item--${gem.kind}`}
                      style={
                        {
                          "--gem-accent": accent.hex,
                        } as CSSProperties
                      }
                    >
                      <span
                        className="poe-gem-order__index"
                        aria-hidden="true"
                      >
                        {index + 1}
                      </span>

                      <GemIcon icon={gem.icon} name={gem.name} size={30} />

                      <span className="poe-gem-order__copy">
                        <span className="poe-gem-order__name">{gem.name}</span>
                        <span className="poe-gem-order__meta">
                          {gem.kind === "support"
                            ? "Support"
                            : "Active Skill"}
                          {gem.parentName
                            ? ` · for ${gem.parentName}`
                            : ""}
                        </span>
                      </span>

                      {gem.kind === "support" && tierLabel ? (
                        <span className="poe-gem-order__tier">
                          {tierLabel}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="poe-gem-order__empty">No ordered gems.</p>
            )}
          </aside>

          <div className="poe-skill-grid">
            {skills.map((skill) => {
              const accent = getSupportAccent(skill.color);
              const wikiHref =
                skill.wikiUrl ??
                `https://www.poe2wiki.net/wiki/Special:Search?search=${encodeURIComponent(
                  skill.name,
                )}`;

              return (
                <article
                  key={skill.id}
                  className="poe-skill-card"
                  style={
                    {
                      "--skill-accent": accent.hex,
                    } as CSSProperties
                  }
                >
                  <header className="poe-skill-card__header">
                    <GemIcon
                      icon={skill.icon}
                      name={skill.name}
                      size={44}
                    />

                    <div className="poe-skill-card__heading">
                      <h3 className="poe-skill-card__name">{skill.name}</h3>

                      <div className="poe-skill-card__badges">
                        <span className="poe-badge poe-badge--category">
                          {skill.category ?? "Active Skill"}
                        </span>

                        {skill.spirit != null ? (
                          <span className="poe-badge poe-badge--spirit">
                            <Zap size={12} aria-hidden="true" />
                            {formatSpirit(skill.spirit)}
                          </span>
                        ) : null}

                        {skill.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className="poe-badge poe-badge--tag"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  </header>

                  {skill.description ? (
                    <p className="poe-skill-card__description">
                      {skill.description}
                    </p>
                  ) : null}

                  <div className="poe-skill-card__footer">
                    <a
                      className="poe-skill-wiki-link"
                      href={wikiHref}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Wiki
                      <ExternalLink size={14} aria-hidden="true" />
                    </a>
                  </div>

                  {skill.supports.length > 0 ? (
                    <section
                      className="poe-support-gems"
                      aria-label={`Support gems for ${skill.name}`}
                    >
                      <div className="poe-support-gems__header">
                        <Sparkles size={14} aria-hidden="true" />
                        <h4 className="poe-support-gems__title">
                          Support Gems
                        </h4>
                        <span className="poe-support-gems__count">
                          {skill.supports.length}
                        </span>
                      </div>

                      <ul className="poe-support-gems__list">
                        {skill.supports.map((support) => {
                          const supportAccent = getSupportAccent(
                            support.color,
                          );
                          const tierLabel = formatTier(support.tier);

                          return (
                            <li
                              key={support.id}
                              className={`poe-support-gem poe-support-gem--${supportAccent.name}`}
                              style={
                                {
                                  "--support-accent": supportAccent.hex,
                                } as CSSProperties
                              }
                            >
                              <GemIcon
                                icon={support.icon}
                                name={support.name}
                                size={28}
                              />

                              <div className="poe-support-gem__copy">
                                <div className="poe-support-gem__heading">
                                  <span className="poe-support-gem__name">
                                    {support.name}
                                  </span>

                                  {tierLabel ? (
                                    <span className="poe-support-gem__tier">
                                      {tierLabel}
                                    </span>
                                  ) : null}
                                </div>

                                {support.description ? (
                                  <p className="poe-support-gem__description">
                                    {support.description}
                                  </p>
                                ) : null}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ) : null}
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

export default SkillsSection;