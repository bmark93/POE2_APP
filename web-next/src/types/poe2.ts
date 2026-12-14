export interface StatusResponse {
  stats: {
    total_documents: number;
    total_chunks: number;
    by_doc_type: Record<string, number>;
    db_size_pretty: string;
    sync_state?: Record<string, any>;
  };
  sync: {
    running: boolean;
    mode: string;
    phase: string;
    processed_docs: number;
    updated_docs: number;
    skipped_docs: number;
    total_chunks_written: number;
    started_at: string | null;
    finished_at: string | null;
    last_error: string | null;
  };
  config: {
    embedding_model: string;
    port: number;
    funnel_mcp_path: string;
  };
}

export interface SearchResult {
  title: string;
  doc_type: string;
  score: number;
  content: string;
  url?: string;
  metadata?: Record<string, any>;
}

export interface BuildSummary {
  slug: string;
  title: string;
  character_class: string;
  ascendancy: string;
  league: string;
  summary: string;
  updated_at?: string;
}

export interface AscendancyStep {
  order: number;
  name: string;
  trial: string;
  effect: string;
  wiki_url?: string;
}

export interface EquipmentItem {
  slot: string;
  name: string;
  base_type?: string;
  rarity?: string;
  icon_path?: string;
  art_path?: string;
  stats?: string[];
  mods?: string[];
  runes?: string[];
  notes?: string;
  priority_stats?: string[];
}

export interface SkillSupport {
  name: string;
  icon_path?: string;
  tier?: string;
  description?: string;
  wiki_url?: string;
}

export interface SkillGroup {
  name: string;
  category?: string;
  spirit?: number;
  icon_path?: string;
  description?: string;
  supports?: SkillSupport[];
  wiki_url?: string;
}

export interface BuildVariant {
  id: string;
  label: string;
  equipment: Record<string, EquipmentItem> | EquipmentItem[];
  skills: SkillGroup[];
  spirit_ledger?: {
    total?: number;
    reserved?: number;
    items?: Array<{ name: string; cost: number }>;
  };
  gem_order?: Array<{ name: string; icon_path?: string; type?: string }>;
}

export interface BuildAct {
  id: string;
  label: string;
  level_range?: string;
  overview?: string;
  rotation?: string;
  checklist?: string[];
  skills?: any;
  gear?: any;
  passive_nodes?: any;
  ascendancy_note?: string;
}

export interface PassivePlanStep {
  id?: string;
  title?: string;
  label?: string;
  level?: string;
  description?: string;
  added_nodes?: number[];
  node_ids?: number[];
}

export interface BuildDetail extends BuildSummary {
  ascendancy_order: AscendancyStep[];
  variants: BuildVariant[];
  acts: BuildAct[];
  passive_tree_plan: {
    root_id: number;
    class_name?: string;
    steps: PassivePlanStep[];
    attribute_choices?: Record<string, string>;
  };
}

export interface TreeNode {
  id: number;
  x: number;
  y: number;
  name: string;
  n?: boolean;
  k?: boolean;
  a?: boolean;
  icon?: string;
  stats?: string[];
  c?: number[];
}

export interface CompactTree {
  nodes: Record<string, TreeNode>;
}

export interface PriceModFilter {
  id?: string;
  text: string;
  min?: number | string;
  max?: number | string;
  enabled?: boolean;
}

export interface ParsedItem {
  name?: string;
  base_type?: string;
  rarity?: string;
  item_class?: string;
  item_level?: number;
  mods?: PriceModFilter[];
  raw_text?: string;
  stats?: Record<string, any>;
}

export interface PriceListing {
  price_amount: number;
  price_currency: string;
  account?: string;
  whisper?: string;
  indexed?: string;
  item_name?: string;
  mods?: string[];
}

export interface PriceCheckResult {
  min_price?: number;
  median_price?: number;
  currency?: string;
  total?: number;
  trade_url?: string;
  listings?: PriceListing[];
  error?: string;
}