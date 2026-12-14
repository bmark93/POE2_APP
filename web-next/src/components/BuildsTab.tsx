"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  CheckCircle2,
  Compass,
  ExternalLink,
  Shield,
  Swords,
  Zap,
} from "lucide-react";
import EquipmentPaperdoll from "./EquipmentPaperdoll";
import SkillsSection from "./SkillsSection";
import PassiveTreeCanvas from "./PassiveTreeCanvas";

type Theme = "dark" | "light";

interface BuildListItem {
  slug: string;
  title?: string;
  name?: string;
  character_class?: string;
  ascendancy?: string;
  league?: string;
  summary?: string;
  [key: string]: unknown;
}

interface AscendancyCard {
  order?: number | string;
  name?: string;
  title?: string;
  trial?: string;
  trial_name?: string;
  labyrinth?: string;
  lab?: string;
  effect?: string;
  description?: string;
  summary?: string;
  wiki_url?: string;
  wikiUrl?: string;
  wiki?: string;
  [key: string]: unknown;
}

interface ActData {
  act?: number | string;
  act_number?: number | string;
  number?: number | string;
  title?: string;
  name?: string;
  level_range?: string;
  overview?: string;
  rotation?: unknown;
  checklist?: unknown;
  skills?: unknown;
  gear?: unknown;
  passive_nodes?: unknown;
  ascendancy_note?: string;
  [key: string]: unknown;
}

interface BuildVariant {
  id?: string;
  slug?: string;
  name?: string;
  label?: string;
  title?: string;
  [key: string]: unknown;
}

interface BuildData extends Omit<BuildListItem, "ascendancy"> {
  ascendancy_nodes?: unknown;
  ascendancy_cards?: unknown;
  ascendancy_passives?: unknown;
  ascendancy_name?: string;
  ascendancy?: unknown;
  acts?: ActData[];
  variants?: BuildVariant[];
  [key: string]: unknown;
}

interface BuildsTabProps {
  theme: Theme;
}

function extractBuildList(payload: unknown): BuildListItem[] {
  const root = payload as Record<string, unknown> | unknown[] | null;

  const candidate = Array.isArray(root)
    ? root
    : root && typeof root === "object"
      ? ((root as Record<string, unknown>).builds ??
        (root as Record<string, unknown>).data ??
        (root as Record<string, unknown>).items ??
        [])
      : [];

  if (!Array.isArray(candidate)) return [];

  return candidate
    .map((item) => {
      if (typeof item === "string") {
        return { slug: item, title: item };
      }
      if (!item || typeof item !== "object") return null;

      const record = item as Record<string, unknown>;
      const slug = record.slug ?? record.id ?? record.key;
      if (slug == null || String(slug).trim() === "") return null;

      return {
        ...record,
        slug: String(slug),
      } as BuildListItem;
    })
    .filter((item): item is BuildListItem => item !== null);
}

function extractBuild(payload: unknown): BuildData | null {
  if (!payload || typeof payload !== "object") return null;

  const root = payload as Record<string, unknown>;
  const data = root.data && typeof root.data === "object" ? root.data : null;
  const nestedDataBuild =
    data && typeof (data as Record<string, unknown>).build === "object"
      ? (data as Record<string, unknown>).build
      : null;

  const candidate =
    (root.build && typeof root.build === "object" ? root.build : null) ??
    nestedDataBuild ??
    (data && typeof data === "object" ? data : null) ??
    payload;

  if (!candidate || typeof candidate !== "object") return null;
  return candidate as BuildData;
}

function getDisplayText(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";

  if (Array.isArray(value)) {
    return value.map(getDisplayText).filter(Boolean).join(", ");
  }

  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const preferred =
      obj.name ??
      obj.title ??
      obj.label ??
      obj.text ??
      obj.description ??
      obj.effect;

    if (preferred != null) return getDisplayText(preferred);

    return Object.values(obj).map(getDisplayText).filter(Boolean).join(" · ");
  }

  return "";
}

function prettyKey(key: string): string {
  return key.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatValue(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";

  if (Array.isArray(value)) {
    return value.map(formatValue).filter(Boolean).join(", ");
  }

  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const label =
      obj.name ??
      obj.label ??
      obj.title ??
      obj.text ??
      obj.skill ??
      obj.item ??
      obj.gem;

    const level =
      obj.level ??
      obj.required_level ??
      obj.lvl ??
      obj.gem_level;

    const note =
      obj.note ??
      obj.description ??
      obj.effect ??
      obj.requirement;

    if (label != null) {
      return [
        level != null ? `Lv ${getDisplayText(level)}` : "",
        getDisplayText(label),
        note != null ? getDisplayText(note) : "",
      ]
        .filter(Boolean)
        .join(" — ");
    }

    return Object.entries(obj)
      .filter(([, entryValue]) => entryValue != null && entryValue !== "")
      .map(([key, entryValue]) => `${prettyKey(key)}: ${formatValue(entryValue)}`)
      .join(" · ");
  }

  return "";
}

function toArray(value: unknown): unknown[] {
  if (value == null) return [];
  if (Array.isArray(value)) return value;
  return [value];
}

function renderList(value: unknown, className: string): ReactNode {
  if (value == null || value === "") return null;

  const items = toArray(value);
  if (items.length === 0) return null;

  const rendered = items
    .map((item, index) => {
      const text = formatValue(item);
      if (!text) return null;

      return <li key={index}>{text}</li>;
    })
    .filter(Boolean);

  if (rendered.length === 0) return null;

  return <ul className={className}>{rendered}</ul>;
}

function getAscendancyNodes(build: BuildData | null): AscendancyCard[] {
  if (!build) return [];

  const ascendancyObject =
    build.ascendancy && typeof build.ascendancy === "object"
      ? (build.ascendancy as Record<string, unknown>)
      : null;

  const raw =
    build.ascendancy_order ??
    build.ascendancy_nodes ??
    build.ascendancy_cards ??
    build.ascendancy_passives ??
    ascendancyObject?.nodes ??
    build.ascendancy;

  let values: unknown[] = [];

  if (Array.isArray(raw)) {
    values = raw;
  } else if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;

    if ("name" in obj || "effect" in obj || "trial" in obj) {
      values = [obj];
    } else {
      values = Object.values(obj).filter(
        (entry) => entry && typeof entry === "object",
      );
    }
  }

  return values
    .map((entry, index) => {
      if (typeof entry === "string") {
        return { name: entry, order: index + 1 } as AscendancyCard;
      }
      if (!entry || typeof entry !== "object") return null;
      return entry as AscendancyCard;
    })
    .filter((entry): entry is AscendancyCard => entry !== null);
}

function getWikiUrl(node: AscendancyCard, fallbackName: string): string {
  const explicit = node.wiki_url ?? node.wikiUrl ?? node.wiki;

  if (typeof explicit === "string" && explicit.trim() !== "") {
    return explicit;
  }

  const wikiName = fallbackName.replace(/\s+/g, "_");
  return `https://www.poewiki.net/wiki/${encodeURIComponent(wikiName)}`;
}

function getActLabel(act: ActData, index: number): string {
  const actNumber = act.act ?? act.act_number ?? act.number ?? index + 1;
  const title = act.title ?? act.name;

  return title ? `Act ${actNumber} — ${title}` : `Act ${actNumber}`;
}

function getActTitle(act: ActData, index: number): string {
  const actNumber = act.act ?? act.act_number ?? act.number ?? index + 1;
  const title = act.title ?? act.name;

  return title ? `Act ${actNumber} — ${title}` : `Act ${actNumber}`;
}

function getVariantLabel(variant: BuildVariant, index: number): string {
  const label = variant.name ?? variant.label ?? variant.title ?? variant.slug;
  return label ? String(label) : `Variant ${index + 1}`;
}

function isChecklistItemDone(item: unknown): boolean {
  if (item && typeof item === "object") {
    const obj = item as Record<string, unknown>;
    const done = obj.done ?? obj.completed ?? obj.checked;
    if (typeof done === "boolean") return done;
  }
  return true;
}

export default function BuildsTab({ theme }: BuildsTabProps) {
  const [builds, setBuilds] = useState<BuildListItem[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [activeBuild, setActiveBuild] = useState<BuildData | null>(null);

  const [loadingList, setLoadingList] = useState(true);
  const [loadingBuild, setLoadingBuild] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [buildError, setBuildError] = useState<string | null>(null);

  const [activeActIndex, setActiveActIndex] = useState(0);
  const [variantIndex, setVariantIndex] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    async function loadBuilds() {
      setLoadingList(true);
      setListError(null);

      try {
        const response = await fetch("/api/builds", {
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Failed to load builds (${response.status})`);
        }

        const data = await response.json();
        if (cancelled) return;

        const list = extractBuildList(data);
        setBuilds(list);

        if (list.length > 0) {
          setSelectedSlug((previous) => {
            if (previous && list.some((build) => build.slug === previous)) {
              return previous;
            }
            return list[0].slug;
          });
        } else {
          setSelectedSlug(null);
        }
      } catch (error) {
        if (
          cancelled ||
          (error instanceof DOMException && error.name === "AbortError")
        ) {
          return;
        }

        setBuilds([]);
        setSelectedSlug(null);
        setListError(
          error instanceof Error ? error.message : "Failed to load builds",
        );
      } finally {
        if (!cancelled) setLoadingList(false);
      }
    }

    loadBuilds();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (!selectedSlug) {
      setActiveBuild(null);
      setBuildError(null);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    async function loadBuild() {
      setLoadingBuild(true);
      setBuildError(null);
      setActiveBuild(null);

      try {
        const response = await fetch(
          `/api/builds/${encodeURIComponent(selectedSlug || "")}`,
          {
            cache: "no-store",
            signal: controller.signal,
          },
        );

        if (!response.ok) {
          throw new Error(`Failed to load build (${response.status})`);
        }

        const data = await response.json();
        if (cancelled) return;

        setActiveBuild(extractBuild(data));
      } catch (error) {
        if (
          cancelled ||
          (error instanceof DOMException && error.name === "AbortError")
        ) {
          return;
        }

        setActiveBuild(null);
        setBuildError(
          error instanceof Error ? error.message : "Failed to load build",
        );
      } finally {
        if (!cancelled) setLoadingBuild(false);
      }
    }

    loadBuild();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedSlug]);

  useEffect(() => {
    setActiveActIndex(0);
    setVariantIndex(0);
  }, [activeBuild]);

  const ascNodes = useMemo(() => getAscendancyNodes(activeBuild), [activeBuild]);

  const acts = useMemo<ActData[]>(() => {
    return Array.isArray(activeBuild?.acts) ? activeBuild.acts : [];
  }, [activeBuild]);

  const variants = useMemo<BuildVariant[]>(() => {
    return Array.isArray(activeBuild?.variants) ? activeBuild.variants : [];
  }, [activeBuild]);

  const safeActIndex = acts.length
    ? Math.min(activeActIndex, acts.length - 1)
    : 0;

  const activeAct = acts[safeActIndex] ?? null;

  const activeVariant = (variants[variantIndex] ??
    variants[0] ??
    { name: "Default" }) as BuildVariant;

  const checklistItems = activeAct
    ? toArray(activeAct.checklist).filter((item) => formatValue(item).length > 0)
    : [];

  const title = activeBuild
    ? getDisplayText(activeBuild.title ?? activeBuild.name) ||
      selectedSlug ||
      "Build"
    : "";

  const characterClass = activeBuild
    ? getDisplayText(
        activeBuild.character_class ??
          activeBuild.class ??
          activeBuild.characterClass,
      )
    : "";

  const ascendancyText = activeBuild
    ? getDisplayText(activeBuild.ascendancy_name) ||
      (typeof activeBuild.ascendancy === "string"
        ? activeBuild.ascendancy
        : getDisplayText(
            activeBuild.ascendancy && typeof activeBuild.ascendancy === "object"
              ? (activeBuild.ascendancy as Record<string, unknown>).name
              : null,
          ))
    : "";

  const leagueText = activeBuild
    ? getDisplayText(activeBuild.league ?? activeBuild.league_name)
    : "";

  const summaryText = activeBuild
    ? getDisplayText(activeBuild.summary ?? activeBuild.description)
    : "";

  return (
    <div
      className={`poe-builds-tab poe-theme-${theme}`}
      data-theme={theme}
    >
      <div className="poe-builds-toolbar">
        <div>
          <h2 className="poe-builds-heading">
            <Swords size={22} aria-hidden="true" />
            <span>Build Library</span>
          </h2>
          <p className="poe-builds-subheading">
            Choose a build, inspect its leveling path, ascendancy trials, gear,
            and passive tree.
          </p>
        </div>
      </div>

      {loadingList ? (
        <div className="poe-builds-loading" role="status">
          Loading builds…
        </div>
      ) : listError ? (
        <div className="poe-builds-error" role="alert">
          {listError}
        </div>
      ) : builds.length === 0 ? (
        <div className="poe-builds-empty">No builds available.</div>
      ) : (
        <>
          <div
            className="poe-build-pills"
            role="tablist"
            aria-label="Select build"
          >
            {builds.map((build) => {
              const isActive = selectedSlug === build.slug;
              const label =
                getDisplayText(build.title ?? build.name) || build.slug;
              const buildClass = getDisplayText(build.character_class);

              return (
                <button
                  key={build.slug}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`poe-build-pill${isActive ? " is-active" : ""}`}
                  onClick={() => setSelectedSlug(build.slug)}
                >
                  <span className="poe-build-pill-title">{label}</span>
                  {buildClass ? (
                    <span className="poe-build-pill-meta">{buildClass}</span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {loadingBuild ? (
            <div className="poe-builds-loading" role="status">
              Loading build details…
            </div>
          ) : buildError ? (
            <div className="poe-builds-error" role="alert">
              {buildError}
            </div>
          ) : activeBuild ? (
            <div className="poe-build-detail">
              <section className="poe-build-hero">
                <div className="poe-build-hero-main">
                  <div className="poe-build-hero-icon" aria-hidden="true">
                    <Swords size={28} />
                  </div>

                  <div className="poe-build-hero-copy">
                    <h3 className="poe-build-title">{title}</h3>

                    <div className="poe-build-meta">
                      {characterClass ? (
                        <span className="poe-meta-chip">
                          <Shield size={14} aria-hidden="true" />
                          <span>{characterClass}</span>
                        </span>
                      ) : null}

                      {ascendancyText ? (
                        <span className="poe-meta-chip">
                          <Zap size={14} aria-hidden="true" />
                          <span>{ascendancyText}</span>
                        </span>
                      ) : null}

                      {leagueText ? (
                        <span className="poe-meta-chip">
                          <Compass size={14} aria-hidden="true" />
                          <span>{leagueText}</span>
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                {summaryText ? (
                  <p className="poe-build-summary">{summaryText}</p>
                ) : null}
              </section>

              <section className="poe-asc-section">
                <div className="poe-section-header">
                  <h3 className="poe-asc-title">
                    ASCENDANCY SORREND (TRIAL FELOLDÁSOK)
                  </h3>
                </div>

                {ascNodes.length > 0 ? (
                  <div className="poe-asc-grid">
                    {ascNodes.slice(0, 4).map((node, index) => {
                      const order = node.order ?? index + 1;
                      const name =
                        getDisplayText(node.name ?? node.title) ||
                        `Ascendancy ${order}`;
                      const trial = getDisplayText(
                        node.trial ?? node.trial_name ?? node.labyrinth ?? node.lab,
                      );
                      const effect = getDisplayText(
                        node.effect ?? node.description ?? node.summary,
                      );
                      const wikiUrl = getWikiUrl(node, name);

                      return (
                        <article
                          className="poe-asc-card"
                          key={`${name}-${index}`}
                        >
                          <div className="poe-asc-card-top">
                            <span className="poe-asc-order">#{order}</span>

                            <a
                              className="poe-asc-wiki"
                              href={wikiUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <span>Wiki</span>
                              <ExternalLink size={12} aria-hidden="true" />
                            </a>
                          </div>

                          <h4 className="poe-asc-name">{name}</h4>

                          {trial ? (
                            <p className="poe-asc-trial">
                              <span>Trial:</span> {trial}
                            </p>
                          ) : null}

                          {effect ? (
                            <p className="poe-asc-effect">{effect}</p>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="poe-asc-empty">
                    No ascendancy data available.
                  </div>
                )}
              </section>

              <section className="poe-acts-section">
                <div className="poe-section-header">
                  <h3>
                    <Swords size={18} aria-hidden="true" />
                    <span>Act-by-Act Leveling</span>
                  </h3>
                </div>

                {acts.length > 0 ? (
                  <>
                    <div
                      className="poe-act-tabs"
                      role="tablist"
                      aria-label="Leveling acts"
                    >
                      {acts.map((act, index) => {
                        const isActive = index === safeActIndex;

                        return (
                          <button
                            key={`${getActLabel(act, index)}-${index}`}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            className={`poe-act-tab${
                              isActive ? " is-active" : ""
                            }`}
                            onClick={() => setActiveActIndex(index)}
                          >
                            {getActLabel(act, index)}
                          </button>
                        );
                      })}
                    </div>

                    {activeAct ? (
                      <div className="poe-act-panel" role="tabpanel">
                        <div className="poe-act-panel-head">
                          <div>
                            <h4>{getActTitle(activeAct, safeActIndex)}</h4>

                            {activeAct.level_range ? (
                              <span className="poe-act-level">
                                Level{" "}
                                {getDisplayText(activeAct.level_range)}
                              </span>
                            ) : null}
                          </div>
                        </div>

                        {activeAct.overview ? (
                          <p className="poe-act-overview">
                            {getDisplayText(activeAct.overview)}
                          </p>
                        ) : null}

                        <div className="poe-act-content">
                          {activeAct.rotation ? (
                            <div className="poe-act-block">
                              <h5>
                                <Zap size={14} aria-hidden="true" />
                                <span>Rotation</span>
                              </h5>
                              {renderList(
                                activeAct.rotation,
                                "poe-act-list poe-act-rotation",
                              )}
                            </div>
                          ) : null}

                          {checklistItems.length > 0 ? (
                            <div className="poe-act-block">
                              <h5>
                                <CheckCircle2 size={14} aria-hidden="true" />
                                <span>Checklist</span>
                              </h5>

                              <ul className="poe-act-checklist">
                                {checklistItems.map((item, index) => {
                                  const done = isChecklistItemDone(item);

                                  return (
                                    <li
                                      key={index}
                                      className={`poe-check-item${
                                        done ? "" : " is-pending"
                                      }`}
                                    >
                                      <CheckCircle2
                                        size={15}
                                        aria-hidden="true"
                                      />
                                      <span>{formatValue(item)}</span>
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>
                          ) : null}

                          {activeAct.skills ? (
                            <div className="poe-act-block">
                              <h5>Skills</h5>
                              {renderList(
                                activeAct.skills,
                                "poe-act-list poe-act-skills",
                              )}
                            </div>
                          ) : null}

                          {activeAct.gear ? (
                            <div className="poe-act-block">
                              <h5>
                                <Shield size={14} aria-hidden="true" />
                                <span>Gear</span>
                              </h5>
                              {renderList(
                                activeAct.gear,
                                "poe-act-list poe-act-gear",
                              )}
                            </div>
                          ) : null}

                          {activeAct.passive_nodes ? (
                            <div className="poe-act-block">
                              <h5>Passive Nodes</h5>
                              {renderList(
                                activeAct.passive_nodes,
                                "poe-act-list poe-act-passives",
                              )}
                            </div>
                          ) : null}

                          {activeAct.ascendancy_note ? (
                            <div className="poe-act-asc-note">
                              <Zap size={16} aria-hidden="true" />
                              <div>
                                <strong>Ascendancy note:</strong>{" "}
                                {getDisplayText(activeAct.ascendancy_note)}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <div className="poe-acts-empty">
                    No leveling acts available.
                  </div>
                )}
              </section>

              <section className="poe-variants-section">
                <div className="poe-section-header">
                  <h3>
                    <Compass size={18} aria-hidden="true" />
                    <span>Build Variant</span>
                  </h3>
                </div>

                {variants.length > 0 ? (
                  <div
                    className="poe-variant-pills"
                    role="tablist"
                    aria-label="Build variants"
                  >
                    {variants.map((variant, index) => {
                      const isActive = index === variantIndex;
                      const label = getVariantLabel(variant, index);

                      return (
                        <button
                          key={
                            variant.id ??
                            variant.slug ??
                            `${label}-${index}`
                          }
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          className={`poe-variant-pill${
                            isActive ? " is-active" : ""
                          }`}
                          onClick={() => setVariantIndex(index)}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="poe-variants-empty">Default variant</p>
                )}
              </section>

              <div className="poe-build-equipment-skills">
                <EquipmentPaperdoll variant={activeVariant as any} />
                <SkillsSection variant={activeVariant as any} />
              </div>

              <section className="poe-tree-section">
                <div className="poe-section-header">
                  <h3>
                    <Swords size={18} aria-hidden="true" />
                    <span>Passive Tree</span>
                  </h3>
                </div>

                <PassiveTreeCanvas
                  buildData={activeBuild as any}
                  theme={theme}
                />
              </section>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}