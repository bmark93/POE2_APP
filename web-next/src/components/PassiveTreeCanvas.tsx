"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

export interface PassiveTreeStep {
  name?: unknown;
  title?: unknown;
  label?: unknown;
  nodes?: unknown;
  node_ids?: unknown;
  points?: unknown;
  ascendancy?: unknown;
  ascendancy_points?: unknown;
  ascendancy_count?: unknown;
  [key: string]: unknown;
}

export interface BuildDetail {
  passive_tree_plan?: {
    root_id?: number | string;
    steps?: PassiveTreeStep[];
  } | null;
  class?: unknown;
  class_name?: unknown;
  character_class?: unknown;
  ascendancy?: unknown;
  [key: string]: unknown;
}

export interface PassiveTreeCanvasProps {
  buildData: BuildDetail;
  theme: "dark" | "light";
}

type AttributeKind = "str" | "dex" | "int";

interface TreeNode {
  id: number;
  name: string;
  type: string;
  stats: string[];
  icon?: string;
  x: number;
  y: number;
  radius: number;
  k: unknown;
  n: unknown;
  a: unknown;
  ascendancy: boolean;
  attribute: AttributeKind | null;
  raw: Record<string, any>;
}

interface TreeEdge {
  a: number;
  b: number;
}

interface NormalizedTree {
  nodes: TreeNode[];
  edges: TreeEdge[];
  nodeById: Map<number, TreeNode>;
  rootId: number;
}

interface ResolvedPathData {
  allocated: Set<number>;
  activeAdded: Set<number>;
  steps: number[][];
}

interface Palette {
  bg0: string;
  bg1: string;
  edge: string;
  edgeAlloc: string;
  edgeAllocGlow: string;
  edgeActive: string;
  nodeFill: string;
  nodeFillAlloc: string;
  nodeStroke: string;
  nodeStrokeAlloc: string;
  ascendancyFill: string;
  active: string;
  attrStr: string;
  attrDex: string;
  attrInt: string;
  badgeStroke: string;
  iconBackdrop: string;
  iconInner: string;
  ringGold: string;
  ringBronze: string;
  ringViolet: string;
  medallionOuter: string;
  medallionMid: string;
  medallionInner: string;
  medallionText: string;
  hoverRing: string;
  text: string;
  textMuted: string;
  tooltipBg: string;
  tooltipBorder: string;
}

const TAU = Math.PI * 2;
const MIN_SCALE = 0.015;
const MAX_SCALE = 0.45;
const MAX_INFLIGHT = 12;
const ICON_MODE_KEY = "poe2_tree_icon_mode";

const palettes: Record<"dark" | "light", Palette> = {
  dark: {
    bg0: "#060a0f",
    bg1: "#101a28",
    edge: "rgba(91,108,131,0.35)",
    edgeAlloc: "#eeb84f",
    edgeAllocGlow: "rgba(238,184,79,0.38)",
    edgeActive: "#ffe49a",
    nodeFill: "#17212f",
    nodeFillAlloc: "#3b2c12",
    nodeStroke: "#53657f",
    nodeStrokeAlloc: "#f3c15b",
    ascendancyFill: "#241936",
    active: "#ffd166",
    attrStr: "#d84a4a",
    attrDex: "#45b36b",
    attrInt: "#4c8fe8",
    badgeStroke: "rgba(255,255,255,0.72)",
    iconBackdrop: "rgba(6,10,15,0.92)",
    iconInner: "rgba(255,255,255,0.06)",
    ringGold: "#f3c15b",
    ringBronze: "#b97b3d",
    ringViolet: "#b78cff",
    medallionOuter: "#6e4d1d",
    medallionMid: "#d8ab54",
    medallionInner: "#111a26",
    medallionText: "#ffe8ad",
    hoverRing: "#ffffff",
    text: "#e8eef6",
    textMuted: "#9badc2",
    tooltipBg: "rgba(7,11,17,0.96)",
    tooltipBorder: "rgba(243,193,91,0.35)",
  },
  light: {
    bg0: "#f3efe5",
    bg1: "#fffdf8",
    edge: "rgba(118,109,96,0.34)",
    edgeAlloc: "#b9781c",
    edgeAllocGlow: "rgba(185,120,28,0.28)",
    edgeActive: "#d99622",
    nodeFill: "#fffaf0",
    nodeFillAlloc: "#f7dca6",
    nodeStroke: "#9b8d79",
    nodeStrokeAlloc: "#b9781c",
    ascendancyFill: "#efe4ff",
    active: "#e6a92c",
    attrStr: "#c83e3e",
    attrDex: "#2f9b5c",
    attrInt: "#3d77cf",
    badgeStroke: "rgba(255,255,255,0.85)",
    iconBackdrop: "rgba(255,252,245,0.95)",
    iconInner: "rgba(60,45,20,0.06)",
    ringGold: "#b9781c",
    ringBronze: "#9a6b3c",
    ringViolet: "#7d4fd1",
    medallionOuter: "#8a6228",
    medallionMid: "#e3bb69",
    medallionInner: "#fff8e8",
    medallionText: "#4a2e09",
    hoverRing: "#1f2937",
    text: "#2b241a",
    textMuted: "#7a6d5d",
    tooltipBg: "rgba(255,253,247,0.97)",
    tooltipBorder: "rgba(185,120,28,0.35)",
  },
};

let defaultTreeCache: NormalizedTree | null = null;
let defaultTreePromise: Promise<NormalizedTree> | null = null;

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function firstFiniteNumber(...values: unknown[]): number | null {
  for (const value of values) {
    const parsed = toFiniteNumber(value);
    if (parsed !== null) return parsed;
  }
  return null;
}

function uniqueIds(ids: number[]): number[] {
  const seen = new Set<number>();
  const result: number[] = [];
  for (const id of ids) {
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

function readCoord(raw: Record<string, any>, axis: "x" | "y"): number {
  const direct = toFiniteNumber(raw[axis]);
  if (direct !== null) return direct;

  const upper = toFiniteNumber(raw[axis.toUpperCase()]);
  if (upper !== null) return upper;

  const position = raw.position ?? raw.pos ?? raw.coordinate ?? raw.coords ?? raw.coordinates ?? raw.location;
  if (Array.isArray(position)) {
    const value = toFiniteNumber(axis === "x" ? position[0] : position[1]);
    if (value !== null) return value;
  } else if (position && typeof position === "object") {
    const p = position as Record<string, unknown>;
    const value = firstFiniteNumber(
      p[axis],
      p[axis.toUpperCase()],
      axis === "x" ? p.left : p.top,
    );
    if (value !== null) return value;
  }

  return 0;
}

function normalizeStats(value: unknown): string[] {
  if (value == null) return [];
  if (typeof value === "string") {
    return value
      .split(/\r?\n|;/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (Array.isArray(value)) {
    return value.flatMap((item) => normalizeStats(item));
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if ("text" in obj) return normalizeStats(obj.text);
    if ("description" in obj) return normalizeStats(obj.description);
    if ("stat" in obj) return normalizeStats(obj.stat);
    return [];
  }
  return [String(value)];
}

function detectAttribute(
  raw: Record<string, any>,
  name: string,
  type: string,
  stats: string[],
  icon?: string,
): AttributeKind | null {
  const nameLower = name.toLowerCase();
  const isAttributeNode =
    nameLower === "attribute" ||
    /attribute/i.test(type) ||
    /attribute/i.test(String(raw.kind ?? ""));

  const explicitRaw = [
    raw.attribute,
    raw.attr,
    raw.attribute_type,
    raw.attributeType,
    raw.attributeKind,
    raw.attribute_kind,
  ]
    .filter((item) => item != null)
    .map((item) => String(item))
    .join(" ")
    .toLowerCase();

  if (explicitRaw) {
    const explicit = explicitRaw.trim();
    if (explicit === "s" || explicit === "str" || explicit.includes("strength")) return "str";
    if (explicit === "d" || explicit === "dex" || explicit.includes("dexterity")) return "dex";
    if (explicit === "i" || explicit === "int" || explicit.includes("intelligence")) return "int";
    if (/(^|[^a-z])(str|strength|red)([^a-z]|$)/.test(explicit)) return "str";
    if (/(^|[^a-z])(dex|dexterity|green)([^a-z]|$)/.test(explicit)) return "dex";
    if (/(^|[^a-z])(int|intelligence|blue)([^a-z]|$)/.test(explicit)) return "int";
  }

  if (!isAttributeNode) return null;

  const haystack = [icon ?? "", stats.join(" "), type, name].join(" ").toLowerCase();
  if (/(^|[^a-z])(str|strength|red)([^a-z]|$)/.test(haystack)) return "str";
  if (/(^|[^a-z])(dex|dexterity|green)([^a-z]|$)/.test(haystack)) return "dex";
  if (/(^|[^a-z])(int|intelligence|blue)([^a-z]|$)/.test(haystack)) return "int";

  return null;
}

function normalizeNode(raw: Record<string, any>, fallbackId?: string | number): TreeNode | null {
  const id = firstFiniteNumber(
    raw.id,
    raw.node_id,
    raw.nodeId,
    raw.skill,
    raw.skill_id,
    raw.skillId,
    raw.key,
    fallbackId,
  );
  if (id === null) return null;

  const rawName = raw.name ?? raw.title ?? raw.node_name ?? raw.nodeName;
  const name =
    typeof rawName === "string" && rawName.trim()
      ? rawName.trim()
      : `Node ${id}`;

  const rawType = raw.type ?? raw.node_type ?? raw.nodeType ?? raw.kind ?? raw.category;
  let type = typeof rawType === "string" ? rawType.trim() : "";

  const stats = normalizeStats(
    raw.stats ?? raw.stat ?? raw.stats_text ?? raw.description ?? raw.text,
  );

  const rawIcon =
    raw.icon ?? raw.icon_path ?? raw.iconPath ?? raw.image ?? raw.art ?? raw.icon_url ?? raw.iconUrl;
  const icon =
    typeof rawIcon === "string" && rawIcon.trim() ? rawIcon.trim() : undefined;

  const ascendancy = Boolean(
    raw.a ||
      raw.ascendancy ||
      raw.is_ascendancy ||
      raw.isAscendancy ||
      /ascend/i.test(type) ||
      /ascend/i.test(name),
  );

  if (!type) {
    type = ascendancy
      ? "Ascendancy"
      : raw.k
        ? "Keystone"
        : raw.n
          ? "Notable"
          : name.toLowerCase() === "attribute"
            ? "Attribute"
            : "Passive";
  }

  const attribute = detectAttribute(raw, name, type, stats, icon);

  const rawRadius = firstFiniteNumber(
    raw.radius,
    raw.r,
    raw.size,
    raw.node_radius,
    raw.nodeRadius,
    raw.circleRadius,
  );

  const radius =
    rawRadius ??
    (ascendancy
      ? 7.5
      : raw.k || raw.n
        ? 7
        : name.toLowerCase() === "attribute"
          ? 6
          : 5.4);

  return {
    id,
    name,
    type,
    stats,
    icon,
    x: readCoord(raw, "x"),
    y: readCoord(raw, "y"),
    radius: Math.max(1.5, radius),
    k: raw.k,
    n: raw.n,
    a: raw.a,
    ascendancy,
    attribute,
    raw,
  };
}

function extractNodeId(value: unknown, depth = 0): number | null {
  if (depth > 4 || value == null) return null;

  const direct = toFiniteNumber(value);
  if (direct !== null) return direct;

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) return Number(trimmed);
    const last = trimmed.split(/[\/:]/).filter(Boolean).pop();
    if (last && /^\d+$/.test(last)) return Number(last);
    return null;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const id = extractNodeId(item, depth + 1);
      if (id !== null) return id;
    }
    return null;
  }

  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    for (const key of [
      "id",
      "node_id",
      "nodeId",
      "skill",
      "skill_id",
      "skillId",
      "node",
      "passive",
      "passive_id",
      "passiveId",
    ]) {
      if (key in obj) {
        const id = extractNodeId(obj[key], depth + 1);
        if (id !== null) return id;
      }
    }
  }

  return null;
}

function extractIdArray(value: unknown): number[] {
  if (value == null) return [];

  if (Array.isArray(value)) {
    const ids: number[] = [];
    for (const item of value) {
      if (Array.isArray(item)) {
        ids.push(...extractIdArray(item));
      } else {
        const id = extractNodeId(item);
        if (id !== null) ids.push(id);
      }
    }
    return uniqueIds(ids);
  }

  if (typeof value === "number" || typeof value === "string") {
    const id = extractNodeId(value);
    return id === null ? [] : [id];
  }

  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    for (const key of [
      "nodes",
      "node_ids",
      "nodeIds",
      "ids",
      "allocated",
      "allocated_nodes",
      "allocatedNodes",
      "path",
      "paths",
      "points",
      "steps",
      "resolved_nodes",
      "resolvedNodes",
      "added",
      "added_nodes",
      "active_added",
    ]) {
      if (key in obj && obj[key] != null) {
        const ids = extractIdArray(obj[key]);
        if (ids.length) return ids;
      }
    }

    const mapIds: number[] = [];
    for (const [key, item] of Object.entries(obj)) {
      if (/^\d+$/.test(key) && (item === true || (item && typeof item === "object"))) {
        mapIds.push(Number(key));
      }
    }
    return uniqueIds(mapIds);
  }

  return [];
}

function getStepNodeIds(step: unknown): number[] {
  if (step == null) return [];
  if (Array.isArray(step)) return extractIdArray(step);
  if (typeof step === "number" || typeof step === "string") {
    const id = extractNodeId(step);
    return id === null ? [] : [id];
  }
  if (typeof step !== "object") return [];

  const obj = step as Record<string, unknown>;
  const keys = [
    "nodes",
    "node_ids",
    "nodeIds",
    "allocated",
    "allocated_nodes",
    "allocatedNodes",
    "path",
    "paths",
    "passives",
    "skills",
    "points",
    "added",
    "added_nodes",
    "step_nodes",
    "ascendancy",
    "ascendancy_nodes",
    "ascendancyNodes",
  ];

  const ids: number[] = [];
  for (const key of keys) {
    if (Array.isArray(obj[key])) ids.push(...extractIdArray(obj[key]));
  }

  if (!ids.length) {
    const direct = firstFiniteNumber(obj.node_id, obj.nodeId, obj.node);
    if (direct !== null) ids.push(direct);
  }

  return uniqueIds(ids);
}

function normalizeEdge(edge: unknown, add: (a: unknown, b: unknown) => void): void {
  if (Array.isArray(edge)) {
    if (edge.length >= 2) add(edge[0], edge[1]);
    return;
  }

  if (!edge || typeof edge !== "object") return;
  const obj = edge as Record<string, any>;

  if (Array.isArray(obj.nodes) && obj.nodes.length >= 2) {
    add(obj.nodes[0], obj.nodes[1]);
  }

  add(
    obj.from ?? obj.source ?? obj.a ?? obj.node1 ?? obj.first ?? obj.start,
    obj.to ?? obj.target ?? obj.b ?? obj.node2 ?? obj.second ?? obj.end,
  );
}

function normalizeTree(payload: any): NormalizedTree {
  const raw =
    payload?.tree ??
    payload?.data?.tree ??
    payload?.data ??
    payload?.result ??
    payload ??
    {};

  const nodeContainer =
    raw?.nodes ??
    raw?.node_list ??
    raw?.skill_nodes ??
    payload?.nodes ??
    [];

  const nodeEntries: Array<{ raw: Record<string, any>; idHint?: string | number }> = [];

  if (Array.isArray(nodeContainer)) {
    for (const item of nodeContainer) {
      if (item && typeof item === "object") {
        nodeEntries.push({ raw: item as Record<string, any> });
      }
    }
  } else if (nodeContainer && typeof nodeContainer === "object") {
    for (const [key, item] of Object.entries(nodeContainer)) {
      if (item && typeof item === "object") {
        nodeEntries.push({ raw: item as Record<string, any>, idHint: key });
      }
    }
  }

  const nodes: TreeNode[] = [];
  const idSet = new Set<number>();

  for (const entry of nodeEntries) {
    const node = normalizeNode(entry.raw, entry.idHint);
    if (!node || idSet.has(node.id)) continue;
    idSet.add(node.id);
    nodes.push(node);
  }

  const edges: TreeEdge[] = [];
  const edgeKeys = new Set<string>();

  const addEdge = (aValue: unknown, bValue: unknown) => {
    const a = extractNodeId(aValue);
    const b = extractNodeId(bValue);
    if (a === null || b === null || a === b || !idSet.has(a) || !idSet.has(b)) return;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const key = `${lo}:${hi}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ a: lo, b: hi });
  };

  const rawEdges =
    raw?.edges ??
    raw?.links ??
    raw?.connections ??
    raw?.edge_list ??
    raw?.tree?.edges ??
    payload?.edges ??
    payload?.tree?.edges ??
    [];

  if (Array.isArray(rawEdges)) {
    for (const edge of rawEdges) normalizeEdge(edge, addEdge);
  } else if (rawEdges && typeof rawEdges === "object") {
    const edgeObj = rawEdges as Record<string, any>;
    if (
      "from" in edgeObj ||
      "source" in edgeObj ||
      "to" in edgeObj ||
      "target" in edgeObj ||
      "a" in edgeObj ||
      "b" in edgeObj
    ) {
      normalizeEdge(edgeObj, addEdge);
    } else {
      for (const [key, value] of Object.entries(edgeObj)) {
        if (Array.isArray(value)) {
          for (const target of value) addEdge(key, target);
        } else if (value && typeof value === "object") {
          const objValue = value as Record<string, any>;
          addEdge(key, objValue.to ?? objValue.target ?? objValue.id);
        }
      }
    }
  }

  for (const node of nodes) {
    const rawNode = node.raw;
    const connections =
      rawNode?.c ??
      rawNode?.out ??
      rawNode?.outs ??
      rawNode?.connections ??
      rawNode?.neighbors ??
      rawNode?.linked ??
      rawNode?.adjacent ??
      rawNode?.edges;

    if (Array.isArray(connections)) {
      for (const connection of connections) {
        const id = extractNodeId(connection);
        if (id !== null) addEdge(node.id, id);
        else if (Array.isArray(connection) && connection.length >= 2) addEdge(node.id, connection[1]);
      }
    }
  }

  const rootId =
    firstFiniteNumber(
      raw?.root_id,
      raw?.rootId,
      payload?.root_id,
      payload?.rootId,
      raw?.root?.id,
      payload?.root?.id,
    ) ?? 54447;

  return {
    nodes,
    edges,
    nodeById: new Map(nodes.map((node) => [node.id, node])),
    rootId,
  };
}

async function fetchDefaultTree(): Promise<NormalizedTree> {
  if (defaultTreeCache) return defaultTreeCache;

  if (!defaultTreePromise) {
    defaultTreePromise = fetch("/api/tree/default", { cache: "force-cache" })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Tree request failed: ${response.status}`);
        const json = await response.json();
        const normalized = normalizeTree(json);
        defaultTreeCache = normalized;
        return normalized;
      })
      .catch((error) => {
        defaultTreePromise = null;
        throw error;
      });
  }

  return defaultTreePromise;
}

function pickFirstNonEmpty(lists: number[][]): number[] {
  for (const list of lists) {
    if (list.length) return list;
  }
  return [];
}

function parseResolvedPath(payload: any): ResolvedPathData {
  const root = payload?.data ?? payload?.result ?? payload?.response ?? payload ?? {};

  let steps: number[][] = [];

  if (
    Array.isArray(payload) &&
    payload.length > 0 &&
    payload.every((item) => Array.isArray(item))
  ) {
    steps = payload.map((item) => extractIdArray(item)).filter((item) => item.length > 0);
  } else {
    const rawSteps = root?.steps ?? root?.resolved_steps ?? root?.resolvedSteps;
    if (Array.isArray(rawSteps)) {
      steps = rawSteps
        .map((step: unknown) => getStepNodeIds(step))
        .filter((ids: number[]) => ids.length > 0);
    }
  }

  const allocatedList = pickFirstNonEmpty(
    [
      root?.allocated_nodes,
      root?.allocatedNodes,
      root?.allocated,
      root?.path_nodes,
      root?.pathNodes,
      root?.path,
      root?.node_ids,
      root?.nodeIds,
      root?.nodes,
      root?.resolved_nodes,
      root?.resolvedNodes,
      root?.ids,
      payload?.allocated,
      payload?.nodes,
    ].map((value) => extractIdArray(value)),
  );

  const finalAllocated = allocatedList.length
    ? allocatedList
    : uniqueIds(steps.flat());

  const activeList = pickFirstNonEmpty(
    [
      root?.active_added,
      root?.activeAdded,
      root?.added_nodes,
      root?.addedNodes,
      root?.current_nodes,
      root?.currentNodes,
      root?.step_nodes,
      root?.stepNodes,
    ].map((value) => extractIdArray(value)),
  );

  return {
    allocated: new Set(finalAllocated),
    activeAdded: new Set(activeList),
    steps,
  };
}

function getBuildClassName(buildData: BuildDetail): string {
  const candidates = [
    buildData.class_name,
    buildData.class,
    buildData.character_class,
    buildData.ascendancy,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
    if (candidate && typeof candidate === "object") {
      const obj = candidate as Record<string, unknown>;
      for (const key of ["name", "title", "label"]) {
        if (typeof obj[key] === "string" && (obj[key] as string).trim()) {
          return (obj[key] as string).trim();
        }
      }
    }
  }

  return "";
}

function getStepLabel(step: PassiveTreeStep | undefined, index: number): string {
  if (!step) return `Step ${index + 1}`;
  const raw = step.name ?? step.title ?? step.label;
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  if (typeof raw === "number") return `Step ${raw}`;
  return `Step ${index + 1}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function PassiveTreeCanvas({ buildData, theme }: PassiveTreeCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ pointerId: number; lastX: number; lastY: number } | null>(null);

  const iconCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const iconPendingRef = useRef<Set<string>>(new Set());
  const iconFailedRef = useRef<Set<string>>(new Set());
  const iconQueueRef = useRef<string[]>([]);
  const iconQueueIndexRef = useRef(0);
  const iconInflightRef = useRef(0);

  const redrawTimerRef = useRef<number | null>(null);
  const redrawRafRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const [tree, setTree] = useState<NormalizedTree | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  const [resolved, setResolved] = useState<ResolvedPathData | null>(null);
  const [pathLoading, setPathLoading] = useState(true);
  const [pathError, setPathError] = useState<string | null>(null);

  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState({ cx: 0, cy: 0, scale: 0.042 });
  const [dragging, setDragging] = useState(false);
  const [hover, setHover] = useState<{ node: TreeNode; x: number; y: number } | null>(null);

  const [iconMode, setIconMode] = useState<"important" | "all">("important");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [emptyTree, setEmptyTree] = useState(false);
  const [currentStep, setCurrentStep] = useState<number>(() => {
    const steps = buildData.passive_tree_plan?.steps || [];
    return steps.length ? steps.length - 1 : -1;
  });

  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [redrawTick, setRedrawTick] = useState(0);

  const planSteps = useMemo(
    () => buildData.passive_tree_plan?.steps || [],
    [buildData.passive_tree_plan?.steps],
  );

  const rootId = useMemo(() => {
    const rawRoot = buildData.passive_tree_plan?.root_id || 54447;
    return Number(rawRoot) || 54447;
  }, [buildData.passive_tree_plan?.root_id]);

  const stepsKey = useMemo(() => JSON.stringify(planSteps), [planSteps]);

  const fallbackStepArrays = useMemo(
    () => planSteps.map((step) => getStepNodeIds(step)),
    [planSteps],
  );

  const fallbackAllocatedIds = useMemo(
    () => uniqueIds(fallbackStepArrays.flat()),
    [fallbackStepArrays],
  );

  const rootNode = useMemo(() => {
    if (!tree) return null;
    return tree.nodeById.get(rootId) ?? tree.nodeById.get(tree.rootId) ?? tree.nodes[0] ?? null;
  }, [tree, rootId]);

  const buildClassName = useMemo(() => getBuildClassName(buildData), [buildData]);

  const medallionInitial = useMemo(() => {
    const source = buildClassName || "Class";
    const match = source.match(/[A-Za-z0-9À-ÖØ-öø-ÿ]/);
    return match ? match[0].toUpperCase() : "✦";
  }, [buildClassName]);

  const resolvedStepIds = resolved?.steps ?? [];

  const activeStepIds = useMemo(() => {
    if (emptyTree || currentStep < 0) return [];
    if (resolvedStepIds[currentStep]?.length) return resolvedStepIds[currentStep];
    return fallbackStepArrays[currentStep] ?? [];
  }, [emptyTree, currentStep, resolvedStepIds, fallbackStepArrays]);

  const allocatedSet = useMemo(() => {
    const set = new Set<number>();
    if (emptyTree) return set;

    if (resolved && resolved.allocated.size > 0) {
      for (const id of resolved.allocated) set.add(id);
    } else {
      for (const id of fallbackAllocatedIds) set.add(id);
    }

    set.add(rootId);
    return set;
  }, [emptyTree, resolved, fallbackAllocatedIds, rootId]);

  const activeAddedSet = useMemo(() => {
    const set = new Set<number>();
    if (emptyTree) return set;

    if (activeStepIds.length) {
      for (const id of activeStepIds) set.add(id);
    } else if (resolved?.activeAdded.size) {
      for (const id of resolved.activeAdded) set.add(id);
    }

    return set;
  }, [emptyTree, activeStepIds, resolved]);

  const currentStepObj = currentStep >= 0 ? planSteps[currentStep] : undefined;
  const currentStepLabel =
    currentStep >= 0
      ? getStepLabel(currentStepObj, currentStep)
      : planSteps.length
        ? "No step selected"
        : "No leveling steps";

  const pointCount = useMemo(() => {
    if (!currentStepObj) return 0;
    const explicit =
      typeof currentStepObj.points === "number"
        ? currentStepObj.points
        : typeof currentStepObj.point_count === "number"
          ? currentStepObj.point_count
          : null;
    return explicit ?? activeStepIds.length;
  }, [currentStepObj, activeStepIds]);

  const ascendancyCount = useMemo(() => {
    if (!currentStepObj) return 0;

    const explicit =
      typeof currentStepObj.ascendancy_points === "number"
        ? currentStepObj.ascendancy_points
        : typeof currentStepObj.ascendancy_count === "number"
          ? currentStepObj.ascendancy_count
          : null;

    if (explicit !== null) return explicit;

    let count = 0;
    for (const id of activeStepIds) {
      if (tree?.nodeById.get(id)?.ascendancy) count += 1;
    }

    if (count === 0 && Array.isArray(currentStepObj.ascendancy)) {
      count = currentStepObj.ascendancy.length;
    }

    return count;
  }, [currentStepObj, activeStepIds, tree]);

  const palette = palettes[theme];

  const shellClass =
    theme === "dark"
      ? "border-slate-800 bg-[#070b10] text-slate-100"
      : "border-stone-300 bg-[#f3efe5] text-stone-900";

  const panelClass =
    theme === "dark"
      ? "border-white/10 bg-[rgba(11,17,26,0.92)] text-slate-100 shadow-black/50"
      : "border-stone-300/80 bg-[rgba(255,253,247,0.94)] text-stone-900 shadow-stone-400/30";

  const buttonClass =
    theme === "dark"
      ? "border-white/10 bg-white/5 text-slate-100 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
      : "border-stone-300 bg-white/70 text-stone-900 hover:bg-white disabled:cursor-not-allowed disabled:opacity-40";

  const inputClass =
    theme === "dark"
      ? "border-white/10 bg-[rgba(11,17,26,0.92)] text-slate-100 placeholder:text-slate-500"
      : "border-stone-300 bg-[rgba(255,253,247,0.94)] text-stone-900 placeholder:text-stone-400";

  const mutedClass = theme === "dark" ? "text-slate-400" : "text-stone-500";
  const subtleBorderClass = theme === "dark" ? "border-white/10" : "border-stone-200";
  const hoverItemClass = theme === "dark" ? "hover:bg-white/10" : "hover:bg-stone-100";
  const activeStepClass =
    theme === "dark"
      ? "border-amber-400/50 bg-amber-400/10 text-amber-100"
      : "border-amber-700/40 bg-amber-100 text-amber-950";

  const scheduleRedraw = useCallback(() => {
    if (!mountedRef.current) return;

    if (redrawTimerRef.current !== null) {
      window.clearTimeout(redrawTimerRef.current);
    }

    redrawTimerRef.current = window.setTimeout(() => {
      redrawTimerRef.current = null;
      if (!mountedRef.current) return;

      if (redrawRafRef.current !== null) {
        window.cancelAnimationFrame(redrawRafRef.current);
      }

      redrawRafRef.current = window.requestAnimationFrame(() => {
        redrawRafRef.current = null;
        if (mountedRef.current) {
          setRedrawTick((tick) => tick + 1);
        }
      });
    }, 90);
  }, []);

  const pumpIconQueue = useCallback(
    function pump() {
      if (!mountedRef.current) return;

      while (
        iconInflightRef.current < MAX_INFLIGHT &&
        iconQueueIndexRef.current < iconQueueRef.current.length
      ) {
        const path = iconQueueRef.current[iconQueueIndexRef.current];
        iconQueueIndexRef.current += 1;

        if (
          !path ||
          iconCacheRef.current.has(path) ||
          iconFailedRef.current.has(path) ||
          !iconPendingRef.current.has(path)
        ) {
          continue;
        }

        iconInflightRef.current += 1;
        const image = new Image();
        image.decoding = "async";

        image.onload = () => {
          iconCacheRef.current.set(path, image);
          iconPendingRef.current.delete(path);
          iconInflightRef.current = Math.max(0, iconInflightRef.current - 1);

          if (mountedRef.current) {
            scheduleRedraw();
            pump();
          }
        };

        image.onerror = () => {
          iconFailedRef.current.add(path);
          iconPendingRef.current.delete(path);
          iconInflightRef.current = Math.max(0, iconInflightRef.current - 1);

          if (mountedRef.current) {
            pump();
          }
        };

        image.src = `/api/art?path=${encodeURIComponent(path)}`;
      }

      if (
        iconQueueIndexRef.current > 256 &&
        iconQueueIndexRef.current * 2 > iconQueueRef.current.length
      ) {
        iconQueueRef.current = iconQueueRef.current.slice(iconQueueIndexRef.current);
        iconQueueIndexRef.current = 0;
      }
    },
    [scheduleRedraw],
  );

  const requestIcon = useCallback(
    (path: string) => {
      if (
        !path ||
        iconCacheRef.current.has(path) ||
        iconFailedRef.current.has(path) ||
        iconPendingRef.current.has(path)
      ) {
        return;
      }

      iconPendingRef.current.add(path);
      iconQueueRef.current.push(path);
      pumpIconQueue();
    },
    [pumpIconQueue],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (redrawTimerRef.current !== null) window.clearTimeout(redrawTimerRef.current);
      if (redrawRafRef.current !== null) window.cancelAnimationFrame(redrawRafRef.current);
    };
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(ICON_MODE_KEY);
      if (saved === "important" || saved === "all") {
        setIconMode(saved);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const changeIconMode = useCallback((mode: "important" | "all") => {
    setIconMode(mode);
    try {
      window.localStorage.setItem(ICON_MODE_KEY, mode);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError(null);

    fetchDefaultTree()
      .then((loadedTree) => {
        if (!alive) return;
        setTree(loadedTree);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (!alive) return;
        setLoadError(error instanceof Error ? error.message : "Could not load passive tree");
        setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [loadAttempt]);

  useEffect(() => {
    setCurrentStep(planSteps.length ? planSteps.length - 1 : -1);
    setEmptyTree(false);
  }, [buildData, stepsKey, planSteps.length]);

  useEffect(() => {
    let alive = true;
    const controller = new AbortController();

    setPathLoading(true);
    setPathError(null);

    fetch("/api/tree/resolve-path", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        root_id: buildData.passive_tree_plan?.root_id || 54447,
        steps: buildData.passive_tree_plan?.steps || [],
      }),
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Path request failed: ${response.status}`);
        return response.json();
      })
      .then((data) => {
        if (!alive) return;
        setResolved(parseResolvedPath(data));
        setPathLoading(false);
      })
      .catch((error: unknown) => {
        if (!alive) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        setResolved({ allocated: new Set(), activeAdded: new Set(), steps: [] });
        setPathError("Could not resolve leveling path");
        setPathLoading(false);
      });

    return () => {
      alive = false;
      controller.abort();
    };
  }, [rootId, stepsKey, buildData.passive_tree_plan?.root_id, buildData.passive_tree_plan?.steps]);

  useEffect(() => {
    const element = wrapperRef.current;
    if (!element) return;

    const updateSize = () => {
      const rect = element.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      setSize((previous) => (previous.w === w && previous.h === h ? previous : { w, h }));
    };

    updateSize();

    const observer = new ResizeObserver(updateSize);
    observer.observe(element);
    window.addEventListener("resize", updateSize);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateSize);
    };
  }, []);

  const didInitialFocusRef = useRef(false);

  useEffect(() => {
    if (didInitialFocusRef.current) return;
    if (!rootNode || size.w < 2 || size.h < 2) return;

    didInitialFocusRef.current = true;
    setView((previous) => ({
      ...previous,
      cx: rootNode.x,
      cy: rootNode.y - 1500,
      scale: 0.042,
    }));
  }, [rootNode, size.w, size.h]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();

      const rect = canvas.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;
      const factor = Math.exp(-event.deltaY * 0.0012);

      setView((previous) => {
        const nextScale = clamp(previous.scale * factor, MIN_SCALE, MAX_SCALE);
        if (nextScale === previous.scale) return previous;

        const worldX = previous.cx + (sx - rect.width / 2) / previous.scale;
        const worldY = previous.cy + (sy - rect.height / 2) / previous.scale;

        return {
          cx: worldX - (sx - rect.width / 2) / nextScale,
          cy: worldY - (sy - rect.height / 2) / nextScale,
          scale: nextScale,
        };
      });
    };

    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  const findNodeAt = useCallback(
    (sx: number, sy: number): TreeNode | null => {
      if (!tree || size.w < 1 || size.h < 1) return null;

      let best: TreeNode | null = null;
      let bestDistance = Number.POSITIVE_INFINITY;

      for (const node of tree.nodes) {
        const screenX = (node.x - view.cx) * view.scale + size.w / 2;
        const screenY = (node.y - view.cy) * view.scale + size.h / 2;
        const dx = screenX - sx;
        const dy = screenY - sy;

        if (dx > 110 || dx < -110 || dy > 110 || dy < -110) continue;

        const distance = Math.sqrt(dx * dx + dy * dy);
        const hitRadius =
          node.id === rootNode?.id
            ? Math.max(26, (node.radius || 12) * view.scale * 2.4)
            : Math.max(8, node.radius * view.scale + 4);

        if (distance <= hitRadius && distance < bestDistance) {
          best = node;
          bestDistance = distance;
        }
      }

      return best;
    },
    [tree, size.w, size.h, view.cx, view.cy, view.scale, rootNode?.id],
  );

  const zoomBy = useCallback((factor: number) => {
    setView((previous) => ({
      ...previous,
      scale: clamp(previous.scale * factor, MIN_SCALE, MAX_SCALE),
    }));
  }, []);

  const recenter = useCallback(() => {
    const target = rootNode ?? tree?.nodes[0];
    if (!target) return;
    setView((previous) => ({
      ...previous,
      cx: target.x,
      cy: target.y,
    }));
  }, [rootNode, tree]);

  const jumpToNode = useCallback((node: TreeNode) => {
    setView((previous) => ({
      cx: node.x,
      cy: node.y,
      scale: clamp(Math.max(previous.scale, 0.14), MIN_SCALE, MAX_SCALE),
    }));
    setSearch(node.name);
    setSearchOpen(false);
  }, []);

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      lastX: event.clientX,
      lastY: event.clientY,
    };
    setDragging(true);
    setSearchOpen(false);
  }, []);

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      const drag = dragRef.current;

      if (drag && drag.pointerId === event.pointerId) {
        const dx = event.clientX - drag.lastX;
        const dy = event.clientY - drag.lastY;
        drag.lastX = event.clientX;
        drag.lastY = event.clientY;

        if (dx !== 0 || dy !== 0) {
          setView((previous) => ({
            ...previous,
            cx: previous.cx - dx / previous.scale,
            cy: previous.cy - dy / previous.scale,
          }));
        }

        setHover((previous) => (previous ? null : previous));
        return;
      }

      const canvas = canvasRef.current;
      if (!canvas || !tree) return;

      const rect = canvas.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;
      const hit = findNodeAt(sx, sy);

      setHover((previous) => {
        if (!hit) return previous ? null : previous;
        if (previous && previous.node.id === hit.id && previous.x === sx && previous.y === sy) {
          return previous;
        }
        return { node: hit, x: sx, y: sy };
      });
    },
    [tree, findNodeAt],
  );

  const handlePointerUp = useCallback((event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;

    const canvas = canvasRef.current;
    if (canvas) {
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch {
        // ignore
      }
    }

    dragRef.current = null;
    setDragging(false);
  }, []);

  const handlePointerLeave = useCallback(() => {
    if (!dragRef.current) {
      setHover((previous) => (previous ? null : previous));
    }
  }, []);

  const searchResults = useMemo(() => {
    if (!tree || !search.trim()) return [];
    const query = search.trim().toLowerCase();
    const results: Array<{ node: TreeNode; score: number }> = [];

    for (const node of tree.nodes) {
      const name = node.name.toLowerCase();
      const idText = String(node.id);
      let score = Number.POSITIVE_INFINITY;

      if (idText === query) score = 0;
      else if (name === query) score = 1;
      else if (name.startsWith(query)) score = 2;
      else if (name.includes(query)) score = 3;
      else if (idText.includes(query)) score = 4;

      if (Number.isFinite(score)) {
        results.push({ node, score });
      }
    }

    results.sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      return a.node.name.localeCompare(b.node.name);
    });

    return results.slice(0, 64).map((item) => item.node);
  }, [search, tree]);

  const goStep = useCallback(
    (direction: -1 | 1) => {
      if (!planSteps.length) return;
      setEmptyTree(false);
      setCurrentStep((previous) => {
        const base = previous < 0 ? 0 : previous;
        return clamp(base + direction, 0, planSteps.length - 1);
      });
    },
    [planSteps.length],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !tree || !rootNode || size.w < 2 || size.h < 2) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const p = palette;
    const w = size.w;
    const h = size.h;
    const dpr = Math.min(
      2,
      typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
    );
    const pixelWidth = Math.max(1, Math.round(w * dpr));
    const pixelHeight = Math.max(1, Math.round(h * dpr));

    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const bgGradient = ctx.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.08,
      w / 2,
      h / 2,
      Math.max(w, h) * 0.78,
    );
    bgGradient.addColorStop(0, p.bg1);
    bgGradient.addColorStop(1, p.bg0);
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, w, h);

    const { scale, cx, cy } = view;
    const toScreenX = (worldX: number) => (worldX - cx) * scale + w / 2;
    const toScreenY = (worldY: number) => (worldY - cy) * scale + h / 2;
    const margin = 90;
    const isOnScreen = (sx: number, sy: number, extra = 0) =>
      sx >= -margin - extra &&
      sx <= w + margin + extra &&
      sy >= -margin - extra &&
      sy <= h + margin + extra;

    const allocatedOrActive = (id: number) =>
      !emptyTree && (allocatedSet.has(id) || activeAddedSet.has(id));

    // Edges
    for (const edge of tree.edges) {
      const a = tree.nodeById.get(edge.a);
      const b = tree.nodeById.get(edge.b);
      if (!a || !b) continue;

      const ax = toScreenX(a.x);
      const ay = toScreenY(a.y);
      const bx = toScreenX(b.x);
      const by = toScreenY(b.y);

      const minX = Math.min(ax, bx);
      const maxX = Math.max(ax, bx);
      const minY = Math.min(ay, by);
      const maxY = Math.max(ay, by);
      if (maxX < -margin || minX > w + margin || maxY < -margin || minY > h + margin) {
        continue;
      }

      const bothAllocated = allocatedOrActive(edge.a) && allocatedOrActive(edge.b);
      const activeEdge =
        !emptyTree &&
        (activeAddedSet.has(edge.a) || activeAddedSet.has(edge.b)) &&
        bothAllocated;

      const baseWidth = Math.max(0.55, Math.min(1.45, 0.9 * Math.sqrt(scale)));
      ctx.lineWidth = bothAllocated ? Math.max(1, Math.min(3.1, baseWidth * 1.85)) : baseWidth;
      ctx.strokeStyle = activeEdge
        ? p.edgeActive
        : bothAllocated
          ? p.edgeAlloc
          : p.edge;

      if (bothAllocated) {
        ctx.shadowColor = activeEdge ? p.edgeActive : p.edgeAllocGlow;
        ctx.shadowBlur = Math.min(8, 3.5 * Math.sqrt(scale));
      } else {
        ctx.shadowBlur = 0;
      }

      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;

    const attrColor = (node: TreeNode) =>
      node.attribute === "str"
        ? p.attrStr
        : node.attribute === "dex"
          ? p.attrDex
          : p.attrInt;

    const attrLetter = (node: TreeNode) =>
      node.attribute === "str" ? "S" : node.attribute === "dex" ? "D" : "I";

    const drawAttributeBadge = (
      node: TreeNode,
      sx: number,
      sy: number,
      rScreen: number,
      isActive: boolean,
    ) => {
      const color = attrColor(node);
      const letter = attrLetter(node);
      const badgeR = Math.max(5.5, Math.min(17, Math.max(rScreen * 1.25, 6)));

      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = isActive ? 10 : 4;
      ctx.beginPath();
      ctx.arc(sx, sy, badgeR, 0, TAU);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(1, badgeR * 0.16);
      ctx.strokeStyle = p.badgeStroke;
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.font = `800 ${Math.max(8, badgeR * 1.15)}px ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(letter, sx, sy + badgeR * 0.04);
      ctx.restore();
    };

    const drawIconNode = (
      node: TreeNode,
      sx: number,
      sy: number,
      rScreen: number,
      isAllocated: boolean,
      isActive: boolean,
    ) => {
      if (!node.icon) return;

      const image = iconCacheRef.current.get(node.icon);
      const ringColor = node.ascendancy
        ? p.ringViolet
        : isActive
          ? p.edgeActive
          : isAllocated
            ? p.ringGold
            : p.ringBronze;

      const outerRadius = Math.max(rScreen * 1.06, 2.4);
      const ringWidth = Math.max(1.1, Math.min(2.8, outerRadius * 0.15));
      const clipRadius = Math.max(0.8, outerRadius - ringWidth);

      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, outerRadius, 0, TAU);
      ctx.fillStyle = p.iconBackdrop;
      ctx.fill();

      if (image) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(sx, sy, clipRadius, 0, TAU);
        ctx.clip();

        const imageWidth = image.naturalWidth || image.width || 1;
        const imageHeight = image.naturalHeight || image.height || 1;
        const targetSize = clipRadius * 2;
        const coverScale = Math.max(targetSize / imageWidth, targetSize / imageHeight);
        const drawWidth = imageWidth * coverScale;
        const drawHeight = imageHeight * coverScale;

        ctx.drawImage(image, sx - drawWidth / 2, sy - drawHeight / 2, drawWidth, drawHeight);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(0.7, clipRadius * 0.82), 0, TAU);
        ctx.fillStyle = p.iconInner;
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(sx, sy, outerRadius - ringWidth / 2, 0, TAU);
      ctx.lineWidth = ringWidth;
      ctx.strokeStyle = ringColor;
      if (isActive) {
        ctx.shadowColor = ringColor;
        ctx.shadowBlur = 8;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.stroke();
      ctx.restore();
    };

    // Nodes
    for (const node of tree.nodes) {
      if (node.id === rootNode.id) continue;

      const sx = toScreenX(node.x);
      const sy = toScreenY(node.y);
      const rWorld = node.radius;
      const nodeScale = Math.max(0.65, Math.min(1.8, scale * 13));
      const rScreen = (node.k ? 8 : node.n ? 5 : 2.6) * nodeScale;

      if (!isOnScreen(sx, sy, rScreen)) continue;

      const isAllocated = !emptyTree && allocatedSet.has(node.id);
      const isActive = !emptyTree && activeAddedSet.has(node.id);
      const isImportant = Boolean(node.k || node.n || node.ascendancy);

      const wantsImportantIcon =
        iconMode === "important" &&
        rScreen >= 3.6 &&
        (isImportant || isAllocated || isActive) &&
        Boolean(node.icon);

      const wantsAllIcon =
        iconMode === "all" &&
        node.name !== "Attribute" &&
        rScreen >= 3.0 &&
        Boolean(node.icon);

      const wantsIcon = wantsImportantIcon || wantsAllIcon;
      if (wantsIcon && node.icon) requestIcon(node.icon);

      if (node.attribute && isAllocated) {
        drawAttributeBadge(node, sx, sy, rScreen, isActive);
        if (hover?.node.id === node.id) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(rScreen, 6) + 4, 0, TAU);
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = p.hoverRing;
          ctx.shadowColor = p.hoverRing;
          ctx.shadowBlur = 8;
          ctx.stroke();
          ctx.restore();
        }
        continue;
      }

      let fill = p.nodeFill;
      let stroke = p.nodeStroke;

      if (node.ascendancy) {
        fill = p.ascendancyFill;
        stroke = p.ringViolet;
      }
      if (node.attribute) {
        fill = attrColor(node);
        stroke = attrColor(node);
      }
      if (isAllocated) {
        fill = p.nodeFillAlloc;
        stroke = p.nodeStrokeAlloc;
      }
      if (isActive) {
        fill = p.active;
        stroke = p.active;
      }

      ctx.beginPath();
      ctx.arc(sx, sy, rScreen, 0, TAU);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = Math.max(0.65, Math.min(2.2, rScreen * 0.22));
      ctx.strokeStyle = stroke;
      ctx.stroke();

      if (wantsIcon) {
        drawIconNode(node, sx, sy, rScreen, isAllocated, isActive);
      }

      if (hover?.node.id === node.id) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(rScreen + 3, 9), 0, TAU);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = p.hoverRing;
        ctx.shadowColor = p.hoverRing;
        ctx.shadowBlur = 8;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Central Class Medallion
    {
      const rootSx = toScreenX(rootNode.x);
      const rootSy = toScreenY(rootNode.y);
      const medallionRadius = Math.max(
        18,
        Math.min(72, Math.max(1, rootNode.radius || 12) * scale * 2.25),
      );

      if (isOnScreen(rootSx, rootSy, medallionRadius + 12)) {
        ctx.save();

        ctx.shadowColor =
          theme === "dark" ? "rgba(242,184,75,0.55)" : "rgba(140,95,25,0.35)";
        ctx.shadowBlur = Math.min(30, medallionRadius * 0.8);

        const medallionGradient = ctx.createRadialGradient(
          rootSx - medallionRadius * 0.25,
          rootSy - medallionRadius * 0.3,
          medallionRadius * 0.08,
          rootSx,
          rootSy,
          medallionRadius,
        );
        medallionGradient.addColorStop(0, p.medallionMid);
        medallionGradient.addColorStop(0.55, p.medallionOuter);
        medallionGradient.addColorStop(1, p.medallionInner);

        ctx.beginPath();
        ctx.arc(rootSx, rootSy, medallionRadius, 0, TAU);
        ctx.fillStyle = medallionGradient;
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.lineWidth = Math.max(1.3, Math.min(3.4, medallionRadius * 0.09));
        ctx.strokeStyle = p.medallionMid;
        ctx.beginPath();
        ctx.arc(rootSx, rootSy, medallionRadius - ctx.lineWidth / 2, 0, TAU);
        ctx.stroke();

        // Decorative ticks
        ctx.strokeStyle = theme === "dark" ? "rgba(255,232,173,0.55)" : "rgba(74,46,9,0.5)";
        ctx.lineWidth = Math.max(0.8, medallionRadius * 0.035);
        for (let index = 0; index < 24; index += 1) {
          const angle = (index / 24) * TAU;
          const inner = medallionRadius * 0.78;
          const outer = medallionRadius * (index % 3 === 0 ? 0.9 : 0.86);
          ctx.beginPath();
          ctx.moveTo(rootSx + Math.cos(angle) * inner, rootSy + Math.sin(angle) * inner);
          ctx.lineTo(rootSx + Math.cos(angle) * outer, rootSy + Math.sin(angle) * outer);
          ctx.stroke();
        }

        const innerRadius = medallionRadius * 0.68;
        const innerGradient = ctx.createRadialGradient(
          rootSx - innerRadius * 0.2,
          rootSy - innerRadius * 0.25,
          innerRadius * 0.05,
          rootSx,
          rootSy,
          innerRadius,
        );
        innerGradient.addColorStop(0, theme === "dark" ? "#1a2637" : "#fffdf5");
        innerGradient.addColorStop(1, p.medallionInner);

        ctx.beginPath();
        ctx.arc(rootSx, rootSy, innerRadius, 0, TAU);
        ctx.fillStyle = innerGradient;
        ctx.fill();
        ctx.lineWidth = Math.max(1, medallionRadius * 0.055);
        ctx.strokeStyle = theme === "dark" ? "rgba(255,232,173,0.42)" : "rgba(122,82,25,0.45)";
        ctx.stroke();

        ctx.fillStyle = p.medallionText;
        ctx.font = `700 ${Math.max(12, innerRadius * 0.86)}px ui-serif, Georgia, Cambria, "Times New Roman", serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(medallionInitial, rootSx, rootSy + innerRadius * 0.05);

        if (buildClassName && scale >= 1.05) {
          ctx.font = `600 ${Math.max(9, Math.min(13, 10 * scale))}px ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          const labelY = rootSy + medallionRadius + Math.max(5, 6 * scale);
          const metrics = ctx.measureText(buildClassName);
          ctx.fillStyle = theme === "dark" ? "rgba(6,10,15,0.72)" : "rgba(255,253,247,0.82)";
          const labelWidth = metrics.width + 12;
          ctx.beginPath();
          ctx.roundRect(
            rootSx - labelWidth / 2,
            labelY - 2,
            labelWidth,
            Math.max(16, 15 * scale),
            6,
          );
          ctx.fill();
          ctx.fillStyle = p.text;
          ctx.fillText(buildClassName, rootSx, labelY + 1);
        }

        if (hover?.node.id === rootNode.id) {
          ctx.beginPath();
          ctx.arc(rootSx, rootSy, medallionRadius + 4, 0, TAU);
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = p.hoverRing;
          ctx.shadowColor = p.hoverRing;
          ctx.shadowBlur = 10;
          ctx.stroke();
        }

        ctx.restore();
      }
    }
  }, [
    tree,
    rootNode,
    size,
    view,
    allocatedSet,
    activeAddedSet,
    emptyTree,
    iconMode,
    palette,
    theme,
    redrawTick,
    hover?.node.id,
    requestIcon,
    buildClassName,
    medallionInitial,
  ]);

  const hoverStats = hover?.node.stats ?? [];

  return (
    <div
      ref={wrapperRef}
      className={`relative h-full min-h-[640px] w-full select-none overflow-hidden rounded-2xl border ${shellClass}`}
      style={{ backgroundColor: palette.bg0 }}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 block h-full w-full touch-none"
        style={{ cursor: dragging ? "grabbing" : "grab" }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
      />

      {/* Top toolbar */}
      <div className="pointer-events-none absolute left-3 right-3 top-3 z-30 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto relative w-full max-w-md">
          <div className="relative">
            <span
              className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm ${mutedClass}`}
            >
              ⌕
            </span>
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setSearchOpen(true);
              }}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => {
                window.setTimeout(() => setSearchOpen(false), 140);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && searchResults.length) {
                  event.preventDefault();
                  jumpToNode(searchResults[0]);
                } else if (event.key === "Escape") {
                  setSearchOpen(false);
                }
              }}
              placeholder="Node Search"
              aria-label="Node Search"
              className={`h-10 w-full rounded-xl border pl-8 pr-3 text-sm outline-none transition focus:border-amber-400/60 ${inputClass}`}
            />
            {tree && (
              <span
                className={`pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 text-[10px] sm:block ${mutedClass}`}
              >
                {tree.nodes.length.toLocaleString()} nodes
              </span>
            )}
          </div>

          {searchOpen && search.trim().length > 0 && (
            <div
              className={`absolute left-0 right-0 top-full z-50 mt-2 max-h-80 overflow-y-auto rounded-xl border p-1 shadow-2xl backdrop-blur-md ${panelClass}`}
            >
              {searchResults.length ? (
                searchResults.map((node) => (
                  <button
                    key={node.id}
                    type="button"
                    onMouseDown={(event) => {
                      event.preventDefault();
                      jumpToNode(node);
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition ${hoverItemClass}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{node.name}</span>
                      <span className={`block truncate text-[10px] ${mutedClass}`}>
                        {node.type} · #{node.id}
                      </span>
                    </span>
                    {node.ascendancy && (
                      <span
                        className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] uppercase ${subtleBorderClass} ${mutedClass}`}
                      >
                        Asc
                      </span>
                    )}
                  </button>
                ))
              ) : (
                <div className={`px-3 py-3 text-xs ${mutedClass}`}>No nodes found</div>
              )}
            </div>
          )}
        </div>

        <div
          id="tree-icon-mode-group"
          role="radiogroup"
          aria-label="Icon mode"
          className={`pointer-events-auto inline-flex items-center rounded-xl border p-1 shadow-xl backdrop-blur-md ${panelClass}`}
        >
          {(["important", "all"] as const).map((mode) => {
            const active = iconMode === mode;
            return (
              <label
                key={mode}
                className={`relative cursor-pointer select-none rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? theme === "dark"
                      ? "bg-amber-400/15 text-amber-200"
                      : "bg-amber-200 text-amber-950"
                    : mutedClass
                } ${hoverItemClass}`}
              >
                <input
                  type="radio"
                  name="tree-icon-mode"
                  value={mode}
                  checked={active}
                  onChange={() => changeIconMode(mode)}
                  className="sr-only"
                />
                {mode === "important" ? "Csak fontosak" : "Összes ikon"}
              </label>
            );
          })}
        </div>
      </div>

      {/* Left sidebar */}
      <aside
        className={`pointer-events-auto absolute bottom-3 left-3 top-[72px] z-20 flex flex-col overflow-hidden rounded-2xl border shadow-2xl backdrop-blur-md transition-[width] duration-200 ${panelClass}`}
        style={{ width: sidebarOpen ? 304 : 46 }}
      >
        <div
          className={`flex h-12 shrink-0 items-center border-b px-2.5 ${subtleBorderClass} ${
            sidebarOpen ? "justify-between" : "justify-center"
          }`}
        >
          {sidebarOpen && (
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-sm font-semibold tracking-wide">Leveling Path</span>
              <span
                className={`rounded-full border px-1.5 py-0.5 text-[10px] ${subtleBorderClass} ${mutedClass}`}
              >
                {planSteps.length}
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarOpen((open) => !open)}
            aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-sm transition ${buttonClass}`}
          >
            {sidebarOpen ? "‹" : "›"}
          </button>
        </div>

        {sidebarOpen && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className={`space-y-2.5 border-b p-3 ${subtleBorderClass}`}>
              <div className="rounded-xl border px-3 py-2.5" style={{ borderColor: palette.tooltipBorder }}>
                <div className={`text-[10px] font-semibold uppercase tracking-[0.16em] ${mutedClass}`}>
                  Current Step
                </div>
                <div className="mt-1 truncate text-sm font-semibold">{currentStepLabel}</div>
                <div className={`mt-1 flex items-center gap-1.5 text-[11px] ${mutedClass}`}>
                  <span>{pointCount} points</span>
                  <span>·</span>
                  <span>{ascendancyCount} ascendancy</span>
                </div>
                {pathLoading && (
                  <div className={`mt-1 text-[10px] ${mutedClass}`}>Resolving path…</div>
                )}
                {pathError && !pathLoading && (
                  <div className="mt-1 text-[10px] text-red-400">{pathError}</div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => goStep(-1)}
                  disabled={!planSteps.length || currentStep <= 0}
                  className={`h-9 rounded-lg border px-2 text-xs font-medium transition ${buttonClass}`}
                >
                  ← Prev
                </button>
                <button
                  type="button"
                  onClick={() => goStep(1)}
                  disabled={!planSteps.length || currentStep >= planSteps.length - 1}
                  className={`h-9 rounded-lg border px-2 text-xs font-medium transition ${buttonClass}`}
                >
                  Next →
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setEmptyTree(true);
                  setHover(null);
                }}
                className={`h-9 w-full rounded-lg border px-2 text-xs font-medium transition ${buttonClass} ${
                  emptyTree ? (theme === "dark" ? "border-amber-400/50" : "border-amber-700/40") : ""
                }`}
              >
                Empty Tree
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {planSteps.length ? (
                <div className="space-y-1">
                  {planSteps.map((step, index) => {
                    const ids = resolvedStepIds[index]?.length
                      ? resolvedStepIds[index]
                      : fallbackStepArrays[index] ?? [];
                    const explicit =
                      typeof step.points === "number"
                        ? step.points
                        : typeof step.point_count === "number"
                          ? step.point_count
                          : null;
                    const count = explicit ?? ids.length;
                    const active = !emptyTree && currentStep === index;

                    return (
                      <button
                        key={`${index}-${getStepLabel(step, index)}`}
                        type="button"
                        onClick={() => {
                          setEmptyTree(false);
                          setCurrentStep(index);
                        }}
                        className={`flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                          active
                            ? activeStepClass
                            : `border-transparent ${hoverItemClass}`
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold ${
                            active
                              ? theme === "dark"
                                ? "border-amber-300/50 bg-amber-300/15"
                                : "border-amber-700/40 bg-amber-200"
                              : `${subtleBorderClass} ${mutedClass}`
                          }`}
                        >
                          {index + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            {getStepLabel(step, index)}
                          </span>
                          {count > 0 && (
                            <span className={`mt-0.5 block text-[10px] ${mutedClass}`}>
                              {count} points
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className={`px-2 py-4 text-xs ${mutedClass}`}>
                  No leveling steps in this build.
                </div>
              )}
            </div>
          </div>
        )}
      </aside>

      {/* Floating controls */}
      <div className="pointer-events-auto absolute bottom-4 right-4 z-20 flex flex-col gap-2">
        <button
          type="button"
          onClick={() => zoomBy(1.25)}
          aria-label="Zoom in"
          className={`flex h-10 w-10 items-center justify-center rounded-xl border text-lg font-medium shadow-xl backdrop-blur-md transition ${buttonClass} ${panelClass}`}
        >
          +
        </button>
        <button
          type="button"
          onClick={() => zoomBy(0.8)}
          aria-label="Zoom out"
          className={`flex h-10 w-10 items-center justify-center rounded-xl border text-lg font-medium shadow-xl backdrop-blur-md transition ${buttonClass} ${panelClass}`}
        >
          −
        </button>
        <button
          type="button"
          onClick={recenter}
          aria-label="Recenter tree"
          className={`rounded-xl border px-3 py-2 text-xs font-medium shadow-xl backdrop-blur-md transition ${buttonClass} ${panelClass}`}
        >
          Recenter
        </button>
      </div>

      {/* Hover tooltip */}
      {hover && (
        <div
          className={`pointer-events-none absolute z-40 w-64 max-w-[80vw] rounded-xl border p-3 text-xs shadow-2xl backdrop-blur-md ${panelClass}`}
          style={{
            left: Math.max(
              8,
              Math.min(hover.x + 16, Math.max(8, size.w - 272)),
            ),
            top: Math.max(
              8,
              Math.min(hover.y + 16, Math.max(8, size.h - 180)),
            ),
            borderColor: palette.tooltipBorder,
          }}
        >
          <div className="truncate text-sm font-semibold">{hover.node.name}</div>
          <div className={`mt-0.5 text-[10px] uppercase tracking-[0.12em] ${mutedClass}`}>
            {hover.node.type} · #{hover.node.id}
          </div>
          {hoverStats.length > 0 ? (
            <ul className={`mt-2 max-h-48 space-y-1 overflow-hidden text-[11px] leading-snug ${theme === "dark" ? "text-slate-300" : "text-stone-700"}`}>
              {hoverStats.slice(0, 10).map((stat, index) => (
                <li key={`${index}-${stat}`} className="flex gap-1.5">
                  <span className="mt-[5px] h-1 w-1 shrink-0 rounded-full bg-current opacity-50" />
                  <span>{stat}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className={`mt-2 text-[11px] ${mutedClass}`}>No stats</div>
          )}
        </div>
      )}

      {/* Loading / error overlays */}
      {loading && (
        <div
          className={`absolute inset-0 z-40 flex items-center justify-center backdrop-blur-sm ${
            theme === "dark"
              ? "bg-[rgba(7,11,16,0.72)]"
              : "bg-[rgba(243,239,229,0.72)]"
          }`}
        >
          <div className={`rounded-2xl border px-5 py-4 text-sm shadow-xl ${panelClass}`}>
            Loading passive tree…
          </div>
        </div>
      )}

      {loadError && !loading && (
        <div
          className={`absolute inset-0 z-40 flex items-center justify-center backdrop-blur-sm ${
            theme === "dark"
              ? "bg-[rgba(7,11,16,0.72)]"
              : "bg-[rgba(243,239,229,0.72)]"
          }`}
        >
          <div className={`max-w-sm rounded-2xl border p-5 text-center shadow-xl ${panelClass}`}>
            <div className="text-sm font-semibold">Could not load passive tree</div>
            <div className={`mt-1 text-xs ${mutedClass}`}>{loadError}</div>
            <button
              type="button"
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
              className={`mt-4 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${buttonClass}`}
            >
              Retry
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default PassiveTreeCanvas;