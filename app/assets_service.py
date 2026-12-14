"""
PoE 2 Assets Service for handling art caching, passive skill tree compacting, and path resolution.
"""

import asyncio
import json
import logging
import math
import re
import urllib.parse
from pathlib import Path
from typing import Any

import httpx

logger = logging.getLogger(__name__)

REPOE_BASE_URL = "https://repoe-fork.github.io/poe2"
DEFAULT_TREE_URL = "https://repoe-fork.github.io/poe2/passive_skill_trees/Default.json"

ART_PATH_REGEX = re.compile(r"^Art/[A-Za-z0-9_./' -]+\.(png|webp)$")


class PoE2AssetsService:
    """Service to fetch, cache, and serve PoE2 art and passive skill tree data."""

    def __init__(self, data_dir: Path):
        self.data_dir = Path(data_dir)
        self.art_cache_dir = self.data_dir / "art_cache"
        self.repoe_cache_dir = self.data_dir / "repoe_cache"
        self.tree_cache_file = self.data_dir / "tree_cache" / "default_tree_compact.json"
        self._tree_lock = asyncio.Lock()
        self._cached_tree: dict[str, Any] | None = None
        self._repoe_cache: dict[str, Any] = {}
        self.repoe_cache_dir = self.data_dir / "repoe_cache"
        self._repoe_cache: dict[str, Any] = {}

    def validate_art_path(self, rel_path: str) -> None:
        """Strictly validate rel_path to prevent path traversal and ensure valid format."""
        if not rel_path or ".." in rel_path or rel_path.startswith("/"):
            raise ValueError(f"Invalid path traversal attempt: {rel_path}")
        if not ART_PATH_REGEX.match(rel_path):
            raise ValueError(f"Invalid art path format: {rel_path}")

    async def get_art_bytes(self, rel_path: str) -> tuple[bytes, str]:
        """Fetch art bytes from disk cache or download from RePoE fork."""
        self.validate_art_path(rel_path)

        local_path = self.art_cache_dir / rel_path
        if local_path.exists() and local_path.is_file():
            try:
                data = await asyncio.to_thread(local_path.read_bytes)
                media_type = "image/webp" if rel_path.lower().endswith(".webp") else "image/png"
                return data, media_type
            except Exception as e:
                logger.warning(f"Failed to read cached art {rel_path}: {e}")

        # Download from RePoE, fallback to PoE2DB CDN webp, then crisp PoE2 SVG badge (0 404s)
        quoted = urllib.parse.quote(rel_path, safe="/")
        candidates = [
            (f"{REPOE_BASE_URL}/{quoted}", "image/webp" if rel_path.lower().endswith(".webp") else "image/png"),
            (f"https://cdn.poe2db.tw/image/{quoted.rsplit('.', 1)[0]}.webp", "image/webp"),
        ]
        data: bytes | None = None
        media_type = "image/png"

        async with httpx.AsyncClient(
            timeout=20.0,
            follow_redirects=True,
            headers={"User-Agent": "Mozilla/5.0"},
        ) as client:
            for url, mime in candidates:
                try:
                    resp = await client.get(url)
                    ct = resp.headers.get("content-type", "").lower()
                    if resp.status_code == 200 and resp.content and ct.startswith("image/"):
                        data = resp.content
                        media_type = mime
                        break
                except Exception as e:
                    logger.warning(f"Art fetch attempt failed for {url}: {e}")

        if data is None:
            # Clean PoE 2 obsidian/gold fallback emblem SVG so UI never logs 404 console errors
            svg = (
                '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
                '<defs><radialGradient id="g" cx="50%" cy="50%" r="50%">'
                '<stop offset="0%" stop-color="#f59e0b" stop-opacity="0.45"/>'
                '<stop offset="100%" stop-color="#0b0f17" stop-opacity="1"/>'
                '</radialGradient></defs>'
                '<circle cx="32" cy="32" r="30" fill="url(#g)" stroke="#d97706" stroke-width="2.5"/>'
                '<polygon points="32,12 40,28 56,32 40,36 32,52 24,36 8,32 24,28" fill="#fbbf24" opacity="0.85"/>'
                '</svg>'
            ).encode("utf-8")
            return svg, "image/svg+xml"

        # Save atomically
        try:
            await asyncio.to_thread(local_path.parent.mkdir, parents=True, exist_ok=True)
            temp_path = local_path.with_suffix(local_path.suffix + ".tmp")
            await asyncio.to_thread(temp_path.write_bytes, data)
            await asyncio.to_thread(temp_path.replace, local_path)
        except Exception as e:
            logger.warning(f"Failed to cache art to disk {local_path}: {e}")

        return data, media_type

    async def get_compact_tree(self) -> dict[str, Any]:
        """Returns cached compact tree JSON, downloading and processing Default.json if needed."""
        if self._cached_tree is not None:
            return self._cached_tree

        async with self._tree_lock:
            # Double check after acquiring lock
            if self._cached_tree is not None:
                return self._cached_tree

            if self.tree_cache_file.exists() and self.tree_cache_file.is_file():
                try:
                    content = await asyncio.to_thread(self.tree_cache_file.read_text, encoding="utf-8")
                    data = json.loads(content)
                    if isinstance(data, dict) and "nodes" in data:
                        self._cached_tree = data
                        return data
                except Exception as e:
                    logger.warning(f"Failed to load cached compact tree: {e}")

            # Download Default.json
            logger.info(f"Downloading default passive tree from {DEFAULT_TREE_URL}")
            try:
                async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
                    resp = await client.get(DEFAULT_TREE_URL)
                    resp.raise_for_status()
                    raw = resp.json()
            except Exception as e:
                raise RuntimeError(f"Failed to download passive tree: {e}") from e

            compact = await asyncio.to_thread(self._process_raw_tree, raw)

            # Save compact JSON cache
            try:
                await asyncio.to_thread(self.tree_cache_file.parent.mkdir, parents=True, exist_ok=True)
                temp_path = self.tree_cache_file.with_suffix(".json.tmp")
                await asyncio.to_thread(temp_path.write_text, json.dumps(compact), encoding="utf-8")
                await asyncio.to_thread(temp_path.replace, self.tree_cache_file)
            except Exception as e:
                logger.warning(f"Failed to cache compact tree to disk: {e}")

            self._cached_tree = compact
            return compact

    def _process_raw_tree(self, raw: dict[str, Any]) -> dict[str, Any]:
        orbit_radii = raw.get("orbit_radii", [])
        skills_per_orbit = raw.get("skills_per_orbit", [])
        raw_passives = raw.get("passives", {})

        nodes: dict[str, dict[str, Any]] = {}
        all_x: list[float] = []
        all_y: list[float] = []

        # 1. Compute coordinates and base node info from groups
        for g in raw.get("groups", []):
            gx = float(g.get("x", 0.0))
            gy = float(g.get("y", 0.0))
            for gp in g.get("passives", []):
                nid_int = int(gp.get("hash", 0))
                nid_str = str(nid_int)
                r_idx = int(gp.get("radius", 0))
                pos = int(gp.get("position_clockwise", 0))

                radius = orbit_radii[r_idx] if 0 <= r_idx < len(orbit_radii) else 0.0
                count = skills_per_orbit[r_idx] if 0 <= r_idx < len(skills_per_orbit) else 1
                angle = (2.0 * math.pi * pos) / max(1, count)

                x = round(gx + radius * math.sin(angle), 1)
                y = round(gy - radius * math.cos(angle), 1)

                all_x.append(x)
                all_y.append(y)

                meta = raw_passives.get(nid_str, {})
                name = str(meta.get("name") or meta.get("id") or f"Node {nid_int}")
                is_notable = bool(meta.get("is_notable", False))
                is_keystone = bool(meta.get("is_keystone", False))
                
                meta_id = str(meta.get("id", ""))
                meta_icon = str(meta.get("icon", ""))
                is_ascendancy = bool(
                    meta.get("is_ascendancy_starting_node")
                    or "Ascendancy" in meta_id
                    or "Stormweaver" in meta_icon
                )

                icon = meta_icon.replace(".dds", ".png")
                stats_dict = meta.get("stats") or {}
                stats = [f"{k.replace('_', ' ')}: {v}" for k, v in stats_dict.items()]

                raw_conns = [int(c) for c in gp.get("connections", [])]

                nodes[nid_str] = {
                    "id": nid_int,
                    "x": x,
                    "y": y,
                    "name": name,
                    "n": is_notable,
                    "k": is_keystone,
                    "a": is_ascendancy,
                    "icon": icon,
                    "stats": stats,
                    "c": raw_conns,
                }

        # Ensure undirected adjacency list
        adj: dict[int, set[int]] = {int(nid): set(n_data["c"]) for nid, n_data in nodes.items()}
        for nid, conns in list(adj.items()):
            for target in conns:
                if target in adj:
                    adj[target].add(nid)

        for nid_str, n_data in nodes.items():
            nid_int = n_data["id"]
            if nid_int in adj:
                n_data["c"] = sorted(list(adj[nid_int]))

        bounds = {
            "min_x": min(all_x) if all_x else 0.0,
            "max_x": max(all_x) if all_x else 0.0,
            "min_y": min(all_y) if all_y else 0.0,
            "max_y": max(all_y) if all_y else 0.0,
        }

        # Standard roots in PoE2 RePoE trees (Sorceress root = 54447)
        roots = [50459, 47175, 50986, 61525, 54447, 44683]
        sorceress_root = 54447

        return {
            "roots": roots,
            "sorceress_root": sorceress_root,
            "bounds": bounds,
            "nodes": nodes,
        }

    def compute_leveling_steps_paths(
        self, tree: dict[str, Any], root_id: int, steps: list[dict[str, Any]]
    ) -> list[dict[str, Any]]:
        """Compute connected BFS shortest paths for each leveling step."""
        nodes_map = tree.get("nodes", {})
        all_roots = set(tree.get("roots", [54447]))
        other_roots = all_roots - {root_id}

        allocated: set[int] = {root_id}
        allocated_asc: set[int] = set()
        enriched_steps: list[dict[str, Any]] = []

        for step in steps:
            step_copy = dict(step)
            target_id = int(step_copy.get("target_node_id", 0))
            is_ascendancy = bool(step_copy.get("is_ascendancy", False))

            if is_ascendancy:
                added_nodes = [target_id] if target_id else []
                points_added = 2
                allocated_asc.update(added_nodes)
            else:
                if target_id in allocated:
                    added_nodes = []
                    points_added = 0
                elif str(target_id) not in nodes_map:
                    added_nodes = []
                    points_added = 0
                else:
                    # Run BFS from allocated set to target_id
                    path = self._bfs_shortest_path(allocated, target_id, nodes_map, other_roots)
                    if path:
                        added_nodes = path[1:] # Exclude start node already in allocated
                        for n in added_nodes:
                            allocated.add(n)
                        points_added = len(added_nodes)
                    else:
                        added_nodes = []
                        points_added = 0

            step_copy["added_nodes"] = added_nodes
            step_copy["points_added"] = points_added
            step_copy["total_points"] = len(allocated) - 1
            step_copy["ascendancy_points"] = len(allocated_asc) * 2
            step_copy["cumulative_nodes"] = sorted(list(allocated))
            step_copy["cumulative_ascendancy"] = sorted(list(allocated_asc))
            
            # Resolve x, y of target_node_id if available
            target_node = nodes_map.get(str(target_id))
            if target_node:
                step_copy["x"] = target_node.get("x", 0.0)
                step_copy["y"] = target_node.get("y", 0.0)

            enriched_steps.append(step_copy)

        return enriched_steps

    def _bfs_shortest_path(
        self, start_set: set[int], target: int, nodes_map: dict[str, Any], invalid_nodes: set[int]
    ) -> list[int] | None:
        """Finds shortest path from any node in start_set to target using BFS."""
        if target in start_set:
            return [target]

        from collections import deque

        queue = deque([[s] for s in start_set if str(s) in nodes_map])
        visited: set[int] = set(start_set)

        while queue:
            path = queue.popleft()
            curr = path[-1]

            if curr == target:
                return path

            curr_node = nodes_map.get(str(curr))
            if not curr_node:
                continue

            for neighbor in curr_node.get("c", []):
                if neighbor in invalid_nodes:
                    continue
                node_data = nodes_map.get(str(neighbor))
                if not node_data:
                    continue
                # Skip main tree BFS through ascendancy nodes
                if node_data.get("a", False):
                    continue

                if neighbor not in visited:
                    visited.add(neighbor)
                    queue.append(path + [neighbor])

        return None

    async def _get_repoe_json(self, filename: str) -> dict[str, Any]:
        """Fetch and disk-cache a RePoE JSON dataset (skill_gems.json, base_items.json, uniques.json)."""
        if filename in self._repoe_cache:
            return self._repoe_cache[filename]

        cache_file = self.repoe_cache_dir / filename
        if cache_file.exists() and cache_file.is_file():
            try:
                raw = await asyncio.to_thread(cache_file.read_text, encoding="utf-8")
                data = json.loads(raw)
                if isinstance(data, dict):
                    self._repoe_cache[filename] = data
                    return data
            except Exception as e:
                logger.warning(f"Failed reading cached RePoE {filename}: {e}")

        url = f"{REPOE_BASE_URL}/{filename}"
        async with httpx.AsyncClient(timeout=30.0, follow_redirects=True, headers={"User-Agent": "poe2-wiki-rag/1.0"}) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            data = resp.json()

        if isinstance(data, dict):
            self._repoe_cache[filename] = data
            try:
                await asyncio.to_thread(self.repoe_cache_dir.mkdir, parents=True, exist_ok=True)
                await asyncio.to_thread(cache_file.write_text, json.dumps(data), encoding="utf-8")
            except Exception as e:
                logger.warning(f"Failed caching RePoE {filename}: {e}")
            return data
        return {}

    async def lookup_build_assets(
        self,
        item_names: list[str] | None = None,
        skill_names: list[str] | None = None,
        passive_names: list[str] | None = None,
        character_class: str = "",
    ) -> dict[str, Any]:
        """Resolve exact RePoE art paths, skill/support icons, and Default.json passive target_node_ids."""
        items_out: list[dict[str, Any]] = []
        skills_out: list[dict[str, Any]] = []
        passives_out: list[dict[str, Any]] = []

        if item_names:
            uniques = await self._get_repoe_json("uniques.json")
            bases = await self._get_repoe_json("base_items.json")
            unique_by_name = {}
            for v in uniques.values():
                n = str(v.get("name") or "").strip()
                if n and n.lower() not in unique_by_name:
                    unique_by_name[n.lower()] = v
            base_by_name = {}
            for v in bases.values():
                n = str(v.get("name") or "").strip()
                if n and n.lower() not in base_by_name:
                    base_by_name[n.lower()] = v

            for q in item_names:
                ql = str(q or "").strip().lower()
                if not ql:
                    continue
                hit = unique_by_name.get(ql)
                rarity = "unique"
                if not hit:
                    hit = base_by_name.get(ql)
                    rarity = "rare"
                if not hit:
                    for k, v in unique_by_name.items():
                        if ql in k:
                            hit, rarity = v, "unique"
                            break
                if not hit:
                    for k, v in base_by_name.items():
                        if ql in k:
                            hit, rarity = v, "rare"
                            break
                if hit:
                    art = str((hit.get("visual_identity") or {}).get("dds_file") or "").replace(".dds", ".png")
                    items_out.append({
                        "query": q,
                        "found": True,
                        "name": hit.get("name"),
                        "rarity": rarity,
                        "item_class": hit.get("item_class"),
                        "art_path": art,
                    })
                else:
                    items_out.append({"query": q, "found": False})

        if skill_names:
            gems = await self._get_repoe_json("skill_gems.json")
            gem_by_name: dict[str, dict[str, Any]] = {}
            color_map = {"b": "int", "g": "dex", "r": "str"}
            for v in gems.values():
                bi = v.get("base_item") or {}
                dn = str(bi.get("display_name") or v.get("skill_name") or v.get("support_name") or "").strip()
                if not dn:
                    continue
                dl = dn.lower()
                rel = bi.get("release_state", "")
                if dl not in gem_by_name or (rel == "released" and gem_by_name[dl].get("release_state") != "released"):
                    gem_by_name[dl] = {
                        "name": dn,
                        "gem_type": v.get("gem_type"),
                        "attribute": color_map.get(str(v.get("color") or "").lower(), "int"),
                        "tier": v.get("crafting_level"),
                        "release_state": rel,
                        "icon_path": str(v.get("icon_dds_file") or "").replace(".dds", ".png"),
                    }
            for q in skill_names:
                ql = str(q or "").strip().lower()
                if not ql:
                    continue
                hit = gem_by_name.get(ql)
                if not hit:
                    for k, v in gem_by_name.items():
                        if ql in k and v.get("release_state") == "released":
                            hit = v
                            break
                if hit:
                    skills_out.append({"query": q, "found": True, **hit})
                else:
                    skills_out.append({"query": q, "found": False})

        tree = await self.get_compact_tree()
        nodes = tree.get("nodes", {})

        if passive_names:
            node_by_name: dict[str, tuple[str, dict[str, Any]]] = {}
            for nid, nd in nodes.items():
                nm = str(nd.get("name") or "").strip()
                if nm and nm.lower() not in node_by_name:
                    node_by_name[nm.lower()] = (nid, nd)
            for q in passive_names:
                ql = str(q or "").strip().lower()
                if not ql:
                    continue
                hit = node_by_name.get(ql)
                if not hit:
                    for k, pair in node_by_name.items():
                        if ql in k:
                            hit = pair
                            break
                if hit:
                    nid, nd = hit
                    passives_out.append({
                        "query": q,
                        "found": True,
                        "name": nd.get("name"),
                        "target_node_id": int(nid),
                        "is_keystone": bool(nd.get("k")),
                        "is_notable": bool(nd.get("n")),
                        "is_ascendancy": bool(nd.get("a")),
                        "icon_path": nd.get("icon", ""),
                    })
                else:
                    passives_out.append({"query": q, "found": False})

        # Known PoE 2 class root node IDs (INT = Witch/Sorceress = 54447)
        cls_l = str(character_class or "").strip().lower()
        exact_roots = {
            "witch": 54447,
            "sorceress": 54447,
            "ranger": 50459,
            "huntress": 50459,
            "monk": 44683,
            "mercenary": 50986,
            "warrior": 47175,
        }
        class_root_id = exact_roots.get(cls_l, 54447)

        return {
            "character_class": character_class or "Witch/Sorceress",
            "class_root_id": class_root_id,
            "items": items_out,
            "skills": skills_out,
            "passives": passives_out,
        }

    async def fetch_guide_url(self, url: str) -> dict[str, Any]:
        """Fetch clean readable text from an allowed PoE 2 build guide URL (no anti-bot bypass)."""
        allowed_hosts = {"mobalytics.gg", "maxroll.gg", "poe2db.tw", "poe2wiki.net", "pobb.in"}
        parsed = urllib.parse.urlparse(url)
        if parsed.scheme != "https":
            return {"ok": False, "error": "Only https:// URLs are supported."}
        host = (parsed.hostname or "").lower().removeprefix("www.")
        if host not in allowed_hosts:
            return {
                "ok": False,
                "error": f"Unsupported domain '{host}'. Allowed: {', '.join(sorted(allowed_hosts))}",
            }

        try:
            async with httpx.AsyncClient(
                timeout=20.0,
                follow_redirects=True,
                headers={"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"},
            ) as client:
                resp = await client.get(url)
        except Exception as e:
            return {"ok": False, "url": url, "error": f"Request failed: {e}"}

        html = resp.text or ""
        lower_html = html.lower()
        if resp.status_code in (403, 429, 503) or any(
            m in lower_html for m in ("cf-challenge", "just a moment...", "attention required! | cloudflare")
        ):
            return {
                "ok": False,
                "blocked": True,
                "status_code": resp.status_code,
                "url": url,
                "error": "Target site returned anti-bot/Cloudflare protection. Ask the user to paste key build details or open it in their browser.",
            }

        title_m = re.search(r"<title[^>]*>(.*?)</title>", html, flags=re.IGNORECASE | re.DOTALL)
        title = re.sub(r"\s+", " ", title_m.group(1)).strip() if title_m else host

        cleaned = re.sub(r"<(script|style|svg|noscript)[^>]*>.*?</\1>", " ", html, flags=re.IGNORECASE | re.DOTALL)
        cleaned = re.sub(r"<[^>]+>", "\n", cleaned)
        cleaned = re.sub(r"[ \t]+", " ", cleaned)
        cleaned = re.sub(r"\n\s*\n+", "\n", cleaned).strip()

        max_chars = 18000
        return {
            "ok": True,
            "url": str(resp.url),
            "title": title,
            "content_length": len(cleaned),
            "truncated": len(cleaned) > max_chars,
            "text": cleaned[:max_chars],
        }
