"""
PoE 2 Price Checker service supporting poe.ninja economy, official Trade2 API,
clipboard item parsing, image OCR fallback, mod matching, and currency conversion.
"""

import asyncio
import base64
import hashlib
import io
import json
import logging
import math
import os
import re
import shutil
import tempfile
import urllib.parse
from datetime import datetime, timezone
from typing import Any

import httpx

logger = logging.getLogger(__name__)

USER_AGENT = "OAuth poe2-wiki-rag-price-checker/1.0.0 (contact: local-nas)"

# Supported categories for poe.ninja exchange API
NINJA_CATEGORIES = ["Currency", "Runes", "Essences", "SoulCores", "Fragments", "Idols"]


class PoE2PriceService:
    """Service to handle PoE 2 price checking, economy overview, trading, and item parsing."""

    def __init__(self, data_dir: str | None = None) -> None:
        self.data_dir = data_dir
        # Simple in-memory caches with timestamps
        self._leagues_cache: tuple[float, list[str]] | None = None
        self._economy_cache: dict[str, tuple[float, dict[str, Any]]] = {}
        self._trade_stats_cache: tuple[float, list[dict[str, Any]]] | None = None
        self._price_check_cache: dict[str, tuple[float, dict[str, Any]]] = {}
        self._repoe_uniques: list[str] | None = None
        self._repoe_bases: list[tuple[str, str]] | None = None
        self._ninja_items_cache: dict[str, tuple[float, list[dict[str, Any]]]] = {}

    def get_demo_presets(self) -> dict[str, Any]:
        """Returns available demo item presets."""
        return {
            "rare-ring": {
                "itemClass": "Rings",
                "rarity": "Rare",
                "name": "Vortex Loop",
                "baseType": "Amethyst Ring",
                "itemLevel": 82,
                "quality": 0,
                "corrupted": False,
                "implicits": [{"text": "+17% to Chaos Resistance", "value": 17.0}],
                "explicits": [
                    {"text": "+45 to Maximum Life", "value": 45.0},
                    {"text": "+32% to Fire Resistance", "value": 32.0},
                    {"text": "+28% to Cold Resistance", "value": 28.0},
                    {"text": "Adds 8 to 14 Physical Damage to Attacks", "value": None},
                ],
            },
            "unique-helm": {
                "itemClass": "Helmets",
                "rarity": "Unique",
                "name": "Crown of the Pale King",
                "baseType": "Iron Hat",
                "itemLevel": 75,
                "quality": 20,
                "corrupted": False,
                "implicits": [],
                "explicits": [
                    {"text": "+30 to Strength", "value": 30.0},
                    {"text": "150% increased Armour", "value": 150.0},
                    {"text": "Reflects 50 Physical Damage to Melee Attackers", "value": 50.0},
                ],
            },
            "exalted-orb": {
                "itemClass": "Currency",
                "rarity": "Currency",
                "name": "",
                "baseType": "Exalted Orb",
                "itemLevel": 0,
                "quality": 0,
                "corrupted": False,
                "implicits": [],
                "explicits": [],
            },
        }

    def get_demo_item(self, preset: str = "rare-ring") -> dict[str, Any]:
        """Returns a demo item dictionary for the given preset."""
        presets = self.get_demo_presets()
        if preset in presets:
            return presets[preset]
        return presets["rare-ring"]

    def parse_clipboard_text(self, raw_text: str) -> dict[str, Any]:
        """
        Parses PoE 2 in-game Ctrl+C copied item text cleanly.
        Handles both sectioned Ctrl+C format (separated by '--------') and plain pasted lines.
        """
        if not raw_text:
            return {
                "itemClass": "",
                "rarity": "Normal",
                "name": "",
                "baseType": "",
                "itemLevel": 0,
                "quality": 0,
                "corrupted": False,
                "implicits": [],
                "enchants": [],
                "explicits": [],
            }

        # Normalize line endings
        lines = [line.strip() for line in raw_text.splitlines()]
        
        # Split sections by '--------'
        sections: list[list[str]] = []
        current_section: list[str] = []
        for line in lines:
            if line.startswith("--------"):
                if current_section:
                    sections.append(current_section)
                    current_section = []
            else:
                if line:
                    current_section.append(line)
        if current_section:
            sections.append(current_section)

        item_class = ""
        rarity = "Normal"
        name = ""
        base_type = ""
        item_level = 0
        quality = 0
        corrupted = False
        implicits: list[dict[str, Any]] = []
        enchants: list[dict[str, Any]] = []
        explicits: list[dict[str, Any]] = []

        header_lines = sections[0] if sections else lines
        other_sections = sections[1:] if len(sections) > 1 else []

        for line in lines:
            if line.startswith("Item Class:"):
                item_class = line.replace("Item Class:", "").strip()
            elif line.startswith("Rarity:"):
                rarity = line.replace("Rarity:", "").strip()
            elif line.startswith("Item Level:"):
                m_ilvl = re.search(r"(\d+)", line)
                if m_ilvl:
                    item_level = int(m_ilvl.group(1))
            elif line.startswith("Quality:"):
                q_match = re.search(r"\+?(\d+)%", line)
                if q_match:
                    quality = int(q_match.group(1))
            elif line == "Corrupted":
                corrupted = True

        non_meta_lines = [
            l for l in header_lines 
            if not l.startswith("Item Class:") 
            and not l.startswith("Rarity:") 
            and not l.startswith("Item Level:") 
            and not l.startswith("Quality:") 
            and l != "Corrupted"
        ]
        if non_meta_lines:
            if rarity == "Unique" and len(non_meta_lines) >= 2:
                name = non_meta_lines[0]
                base_type = non_meta_lines[1]
            elif len(non_meta_lines) >= 1:
                base_type = non_meta_lines[-1]
                if len(non_meta_lines) > 1 and not name:
                    name = non_meta_lines[0]

        meta_skip = (
            "Item Class:", "Rarity:", "Item Level:", "Quality:", "Requires",
            "Sockets:", "Armour:", "Evasion Rating:", "Energy Shield:",
            "Block Chance:", "Physical Damage:", "Elemental Damage:",
            "Critical Hit Chance:", "Attacks per Second:", "Stack Size:",
            "Level:", "Mana Cost:", "Cast Time:", "Spirit:", "Unidentified",
            "Mirrored", "Right click", "Shift click", "Place into",
        )
        for sec in other_sections:
            sec_type = "explicit"
            for line in sec:
                if line == "Corrupted":
                    corrupted = True
                    continue
                if any(line.startswith(p) for p in meta_skip):
                    continue
                if "(enchant)" in line.lower():
                    sec_type = "enchant"
                    line = re.sub(r"\(enchant\)", "", line, flags=re.IGNORECASE).strip()
                elif "(implicit)" in line.lower():
                    sec_type = "implicit"
                    line = re.sub(r"\(implicit\)", "", line, flags=re.IGNORECASE).strip()

                if line:
                    val_match = re.search(r"[-+]?\d*\.?\d+", line)
                    num_val = float(val_match.group()) if val_match else None
                    mod_entry = {"text": line, "value": num_val}

                    if sec_type == "enchant":
                        enchants.append(mod_entry)
                    elif sec_type == "implicit":
                        implicits.append(mod_entry)
                    else:
                        explicits.append(mod_entry)

        return {
            "itemClass": item_class or "Unknown",
            "rarity": rarity,
            "name": name,
            "baseType": base_type or name or "Unknown Base",
            "itemLevel": item_level,
            "quality": quality,
            "corrupted": corrupted,
            "implicits": implicits,
            "enchants": enchants,
            "explicits": explicits,
        }

    def parse_ocr_lines_to_item(self, ocr_lines: list[str]) -> dict[str, Any]:
        """Convert raw OCR lines from a PoE 2 tooltip screenshot into a structured item dict."""
        cleaned_lines: list[str] = []
        for raw in ocr_lines:
            s = str(raw or "").replace("|", "I")
            s = re.sub(r"\s+", " ", s)
            s = re.sub(r"\s+%", "%", s)
            s = re.sub(r"([+-])\s+(\d)", r"\1\2", s).strip()
            if len(s) >= 2:
                cleaned_lines.append(s)

        if not cleaned_lines:
            raise ValueError("A lokális OCR nem tudott szöveget kiolvasni a képből. Vágd szűkebbre a tooltipre!")

        meta_rx = re.compile(
            r"^(item class:|rarity:|requires\b|level:\s*\d+|str:|dex:|int:|armour:|evasion rating:|"
            r"energy shield:|block chance:|physical damage:|elemental damage:|chaos damage:|"
            r"critical hit chance:|attacks per second:|reload time:|weapon range:|sockets:|"
            r"stack size:|quality:|item level:|spirit:|mana cost:|cast time:|right click|"
            r"shift click|place into|unidentified$|corrupted$|mirrored$|dps:|physical dps:|elemental dps:)",
            re.IGNORECASE,
        )
        mod_rx = re.compile(
            r"(^[+-]?\d|%|to maximum|resistance|damage|increased|reduced|more|less|adds\s+\d|"
            r"gain\s+|leech|regen|chance to|level of|attributes|strength|dexterity|intelligence|"
            r"spirit|rarity of items|movement speed|attack speed|cast speed|bolt speed|critical|"
            r"armour|evasion|energy shield|life|mana|accuracy|stun|freeze|shock|ignite|poison|bleed|"
            r"per enemy killed|projectiles)",
            re.IGNORECASE,
        )
        base_hints = (
            "Ring", "Amulet", "Belt", "Charm", "Flask", "Jewel", "Rune", "Soul Core", "Orb", "Shard",
            "Helm", "Helmet", "Crown", "Mask", "Hood", "Circlet", "Cap", "Tiara",
            "Armour", "Plate", "Robe", "Vest", "Coat", "Garb", "Tunic", "Mantle", "Raiment",
            "Gloves", "Gauntlets", "Mitts", "Bracers", "Wraps", "Cuffs",
            "Boots", "Greaves", "Shoes", "Slippers", "Sandals", "Sabatons",
            "Shield", "Buckler", "Focus", "Quiver", "Sceptre", "Wand", "Staff", "Quarterstaff",
            "Bow", "Crossbow", "Mace", "Hammer", "Club", "Sword", "Axe", "Dagger", "Claw", "Spear", "Flail",
        )

        rarity = "Rare"
        item_class = ""
        item_level = 0
        quality = 0
        corrupted = False
        is_currency = False
        is_gem = False

        for line in cleaned_lines:
            m_rar = re.match(r"^Rarity:\s*(Normal|Magic|Rare|Unique|Currency|Gem)", line, re.I)
            if m_rar:
                rarity = m_rar.group(1).capitalize()
            m_cls = re.match(r"^Item Class:\s*(.+)$", line, re.I)
            if m_cls:
                item_class = m_cls.group(1).strip()
            m_ilvl = re.search(r"Item Level:\s*(\d+)", line, re.I)
            if m_ilvl:
                item_level = int(m_ilvl.group(1))
            m_qual = re.search(r"Quality:\s*\+?(\d+)%", line, re.I)
            if m_qual:
                quality = int(m_qual.group(1))
            if re.match(r"^Corrupted$", line, re.I):
                corrupted = True
            if re.match(r"^Stack Size:", line, re.I) or re.search(r"\b(Orb|Shard|Rune|Soul Core|Essence|Catalyst|Omen)\b", cleaned_lines[0], re.I):
                is_currency = True
            if re.search(r"\b(Skill Gem|Support Gem|Spirit Gem|Uncut)\b", line, re.I):
                is_gem = True

        # Header candidates (top non-metadata, non-mod lines)
        headers: list[str] = []
        for line in cleaned_lines[:6]:
            if meta_rx.match(line):
                continue
            if mod_rx.search(line):
                break
            headers.append(line)
            if len(headers) == 2:
                break

        name = ""
        base_type = ""
        if len(headers) >= 2:
            name, base_type = headers[0], headers[1]
        elif len(headers) == 1:
            name = base_type = headers[0]

        if is_currency:
            rarity = "Currency"
            name = base_type = headers[0] if headers else name
        elif is_gem:
            rarity = "Gem"
            name = base_type = headers[0] if headers else name
        elif len(headers) == 1 and any(re.search(rf"\b{re.escape(h)}\b", headers[0], re.I) for h in base_hints):
            rarity = "Magic" if re.search(r"\bof\b", headers[0], re.I) else "Normal"

        header_set = set(headers)
        implicits: list[dict[str, Any]] = []
        explicits: list[dict[str, Any]] = []
        enchants: list[dict[str, Any]] = []

        for line in cleaned_lines:
            if line in header_set or meta_rx.match(line):
                continue
            # Strip PoE 2 prefix/suffix tier tags like "P1", "S2", "[3-5 to 6-8]" if present
            clean_mod = re.sub(r"^(?:[PS]\d+\s+|\[[^\]]+\]\s+)+", "", line).strip()
            clean_mod = re.sub(r"\s+FRACTURED$", "", clean_mod, flags=re.I).strip()
            if not clean_mod:
                continue
            m_val = re.search(r"[+-]?\d+(?:\.\d+)?", clean_mod)
            num_val = float(m_val.group(0)) if m_val else None
            if "(implicit)" in clean_mod.lower():
                txt = re.sub(r"\(implicit\)", "", clean_mod, flags=re.I).strip()
                implicits.append({"text": txt, "value": num_val})
            elif "(enchant)" in clean_mod.lower():
                txt = re.sub(r"\(enchant\)", "", clean_mod, flags=re.I).strip()
                enchants.append({"text": txt, "value": num_val})
            elif mod_rx.search(clean_mod):
                explicits.append({"text": clean_mod, "value": num_val})

        return {
            "itemClass": item_class or "Unknown",
            "rarity": rarity,
            "name": name,
            "baseType": base_type or name or "Unknown Base",
            "itemLevel": item_level,
            "quality": quality,
            "corrupted": corrupted,
            "implicits": implicits,
            "enchants": enchants,
            "explicits": explicits,
            "rawOcrLines": cleaned_lines,
        }

    async def _run_local_tesseract_ocr(self, image_data_url: str) -> dict[str, Any]:
        """Run free local Linux Tesseract OCR with PoE 2 dark-tooltip preprocessing."""
        if not shutil.which("tesseract"):
            raise ValueError(
                "A tesseract-ocr nincs telepítve a konténerben, és nincs GEMINI_API_KEY/OPENAI_API_KEY sem."
            )

        b64_data = image_data_url
        if "," in image_data_url:
            _, b64_data = image_data_url.split(",", 1)
        try:
            img_bytes = base64.b64decode(b64_data)
        except Exception as e:
            raise ValueError(f"Érvénytelen képformátum (base64 hiba): {e}")

        def _preprocess_to_png(raw_bytes: bytes, out_path: str) -> None:
            from PIL import Image, ImageEnhance, ImageOps
            img = Image.open(io.BytesIO(raw_bytes)).convert("RGB")
            # Upscale small tooltips for sharper Tesseract recognition
            w, h = img.size
            scale = 2.5 if w < 900 else (1.5 if w < 1500 else 1.0)
            if scale > 1.0:
                img = img.resize((int(w * scale), int(h * scale)), Image.Resampling.LANCZOS)
            gray = ImageOps.grayscale(img)
            # PoE 2 tooltips are light text on dark background -> invert to dark text on white
            inv = ImageOps.invert(gray)
            inv = ImageOps.autocontrast(inv, cutoff=2)
            inv = ImageEnhance.Sharpness(inv).enhance(1.8)
            inv.save(out_path, format="PNG")

        tmp_dir = tempfile.mkdtemp(prefix="poe2-ocr-")
        tmp_png = os.path.join(tmp_dir, "tooltip.png")
        try:
            await asyncio.to_thread(_preprocess_to_png, img_bytes, tmp_png)
            proc = await asyncio.create_subprocess_exec(
                "tesseract", tmp_png, "stdout", "-l", "eng", "--psm", "6",
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=25.0)
            if proc.returncode != 0:
                raise ValueError(f"Tesseract OCR hiba: {stderr.decode('utf-8', errors='ignore')[:200]}")
            raw_text = stdout.decode("utf-8", errors="ignore")
            lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]
            item = self.parse_ocr_lines_to_item(lines)
            item = await self.snap_item_to_repoe(item)
            return {
                "provider": "local-tesseract-ocr",
                "model": "Tesseract OCR (Linux Local, Free)",
                "item": item,
                "ocrLines": lines,
            }
        finally:
            shutil.rmtree(tmp_dir, ignore_errors=True)

    async def snap_item_to_repoe(self, item: dict[str, Any]) -> dict[str, Any]:
        """Snap noisy OCR header strings to exact RePoE Unique and Base Item names."""
        if self._repoe_uniques is None or self._repoe_bases is None:
            uniques_list: list[str] = []
            bases_list: list[tuple[str, str]] = []
            try:
                async with httpx.AsyncClient(timeout=15.0, headers={"User-Agent": USER_AGENT}) as client:
                    u_resp, b_resp = await asyncio.gather(
                        client.get("https://repoe-fork.github.io/poe2/uniques.json"),
                        client.get("https://repoe-fork.github.io/poe2/base_items.json"),
                    )
                    if u_resp.status_code == 200:
                        seen_u = set()
                        for v in u_resp.json().values():
                            nm = str(v.get("name") or "").strip()
                            if len(nm) >= 4 and nm.lower() not in seen_u:
                                seen_u.add(nm.lower())
                                uniques_list.append(nm)
                    if b_resp.status_code == 200:
                        seen_b = set()
                        for v in b_resp.json().values():
                            nm = str(v.get("name") or "").strip()
                            if len(nm) >= 4 and nm.lower() not in seen_b:
                                seen_b.add(nm.lower())
                                bases_list.append((nm, str(v.get("item_class") or "Unknown")))
            except Exception as e:
                logger.warning(f"RePoE dictionary load skipped: {e}")

            if uniques_list:
                self._repoe_uniques = sorted(uniques_list, key=len, reverse=True)
            if bases_list:
                self._repoe_bases = sorted(bases_list, key=lambda x: len(x[0]), reverse=True)

        blob = f"{item.get('name', '')} | {item.get('baseType', '')}"
        for uname in (self._repoe_uniques or []):
            if re.search(rf"\b{re.escape(uname)}\b", blob, flags=re.IGNORECASE):
                item["name"] = uname
                item["rarity"] = "Unique"
                break

        matched_base = False
        for bname, bcls in (self._repoe_bases or []):
            if re.search(rf"\b{re.escape(bname)}\b", blob, flags=re.IGNORECASE):
                item["baseType"] = bname
                item["validBaseType"] = True
                if not item.get("itemClass") or item.get("itemClass") == "Unknown":
                    item["itemClass"] = bcls
                matched_base = True
                break

        if not matched_base and self._repoe_bases:
            # Check if baseType alone already exact-matches
            bt = str(item.get("baseType") or "").strip().lower()
            item["validBaseType"] = any(b[0].lower() == bt for b in self._repoe_bases)

        # Clean noisy OCR lines from explicits (e.g. "Bopy ARMOUR", "! ENERGY SHIELD: 64", "~B/O 1 ALCH")
        noise_rx = re.compile(
            r"^(~b/o\b|~price\b|bopy armour$|body armour$|!?\s*energy shield:\s*\d+|!?\s*armour:\s*\d+|!?\s*evasion rating:\s*\d+)",
            re.IGNORECASE,
        )
        item["explicits"] = [
            m for m in item.get("explicits", [])
            if not noise_rx.search(str(m.get("text") or "").strip())
        ]
        return item

    async def parse_item_image(
        self, image_data_url: str | None, demo: bool = False, demo_preset: str = "rare-ring"
    ) -> dict[str, Any]:
        """Parses an item image via Vision LLM (if configured) or free local Linux Tesseract OCR."""
        if demo:
            return {"provider": "demo", "item": self.get_demo_item(demo_preset)}

        if not image_data_url:
            raise ValueError("Nem lett képadat megadva a felismeréshez.")

        gemini_key = os.getenv("GEMINI_API_KEY")
        openai_key = os.getenv("OPENAI_API_KEY")

        if not gemini_key and not openai_key:
            return await self._run_local_tesseract_ocr(image_data_url)

        if gemini_key:
            model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash-lite")
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={gemini_key}"
            
            mime_type = "image/jpeg"
            b64_data = image_data_url
            if "," in image_data_url:
                header, b64_data = image_data_url.split(",", 1)
                if "image/" in header:
                    mime_type = header.split(";")[0].replace("data:", "")

            payload = {
                "contents": [
                    {
                        "parts": [
                            {"text": "Extract all PoE 2 item details from this screenshot into strict JSON matching keys: itemClass, rarity, name, baseType, itemLevel, quality, corrupted, implicits (list of {text, value}), enchants (list of {text, value}), explicits (list of {text, value}). Return ONLY valid JSON."},
                            {"inline_data": {"mime_type": mime_type, "data": b64_data}}
                        ]
                    }
                ]
            }

            async with httpx.AsyncClient(timeout=30.0) as client:
                resp = await client.post(url, json=payload, headers={"User-Agent": USER_AGENT})
                if resp.status_code == 200:
                    data = resp.json()
                    try:
                        text_content = data["candidates"][0]["content"]["parts"][0]["text"]
                        text_content = re.sub(r"```json\s*", "", text_content)
                        text_content = re.sub(r"```\s*", "", text_content)
                        parsed = json.loads(text_content.strip())
                        return {"provider": "gemini", "item": parsed}
                    except Exception as e:
                        logger.error(f"Failed to parse Gemini vision response: {e}")

        raise RuntimeError("Vision API parsing failed or unavailable. Please use Ctrl+C text or Demo mode.")

    async def get_leagues(self) -> list[str]:
        """Fetches available PoE 2 trade / economy leagues with 12h TTL cache."""
        now = asyncio.get_event_loop().time()
        if self._leagues_cache and (now - self._leagues_cache[0] < 43200):
            return self._leagues_cache[1]

        leagues: list[str] = []
        async with httpx.AsyncClient(timeout=15.0, headers={"User-Agent": USER_AGENT}) as client:
            try:
                resp = await client.get("https://poe.ninja/poe2/api/economy/leagues")
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, list):
                        for item in data:
                            if isinstance(item, dict) and "name" in item:
                                leagues.append(item["name"])
            except Exception as e:
                logger.warning(f"Failed to fetch poe.ninja leagues: {e}")

            if not leagues:
                try:
                    resp = await client.get("https://www.pathofexile.com/api/trade2/data/leagues")
                    if resp.status_code == 200:
                        data = resp.json()
                        for item in data.get("result", []):
                            if isinstance(item, dict) and "id" in item:
                                leagues.append(item["id"])
                except Exception as e:
                    logger.warning(f"Failed to fetch trade2 leagues: {e}")

        if not leagues:
            leagues = ["Conquerors of Wraeclast", "Standard"]

        self._leagues_cache = (now, leagues)
        return leagues

    async def get_economy_overview(self, league: str | None = None, category: str = "Currency") -> dict[str, Any]:
        """Fetches poe.ninja economy overview for league and category with 1h TTL cache."""
        if not league:
            leagues = await self.get_leagues()
            league = leagues[0] if leagues else "Conquerors of Wraeclast"

        cache_key = f"{league}:{category}"
        now = asyncio.get_event_loop().time()
        if cache_key in self._economy_cache:
            ts, cached_data = self._economy_cache[cache_key]
            if now - ts < 3600:
                return cached_data

        url = f"https://poe.ninja/poe2/api/economy/exchange/current/overview?league={urllib.parse.quote(league)}&type={urllib.parse.quote(category)}"
        
        result_data: dict[str, Any] = {
            "league": league,
            "category": category,
            "fetched_at": datetime.now(timezone.utc).isoformat(),
            "rates": {"divine": 1.0, "exalted": 114.9, "chaos": 21.69},
            "items": [],
            "lines": [],
        }

        async with httpx.AsyncClient(timeout=20.0, headers={"User-Agent": USER_AGENT}) as client:
            try:
                resp = await client.get(url)
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, dict):
                        core_rates = data.get("core", {}).get("rates", {})
                        exalted_rate = float(core_rates.get("exalted", 114.9))
                        chaos_rate = float(core_rates.get("chaos", 21.69))
                        result_data["rates"] = {
                            "divine": 1.0,
                            "exalted": exalted_rate,
                            "chaos": chaos_rate,
                        }
                        result_data["items"] = data.get("items", [])
                        result_data["lines"] = data.get("lines", [])
            except Exception as e:
                logger.warning(f"Failed to fetch economy overview for {league}/{category}: {e}")

        self._economy_cache[cache_key] = (now, result_data)
        return result_data

    async def lookup_ninja_item(self, name: str, league: str | None = None) -> dict[str, Any] | None:
        """Searches across ninja categories for an exact/case-insensitive match by name or id."""
        if not league:
            leagues = await self.get_leagues()
            league = leagues[0] if leagues else "Conquerors of Wraeclast"

        name_lower = name.lower().strip()

        if name_lower in ("divine orb", "divine"):
            overview = await self.get_economy_overview(league, "Currency")
            rates = overview.get("rates", {"divine": 1.0, "exalted": 114.9, "chaos": 21.69})
            return {
                "source": "poe.ninja",
                "league": league,
                "category": "Currency",
                "item": {"id": "divine", "name": "Divine Orb", "detailsId": "divine-orb"},
                "divine_value": 1.0,
                "exalted_value": round(float(rates.get("exalted", 114.9)), 2),
                "chaos_value": round(float(rates.get("chaos", 21.69)), 2),
                "volume_divine": 0.0,
                "change_7d": 0.0,
                "rates": rates,
                "fetched_at": overview.get("fetched_at"),
            }

        for cat in NINJA_CATEGORIES:
            overview = await self.get_economy_overview(league, cat)
            rates = overview.get("rates", {"divine": 1.0, "exalted": 114.9, "chaos": 21.69})
            exalted_rate = rates.get("exalted", 114.9)
            chaos_rate = rates.get("chaos", 21.69)

            items_map = {item.get("id"): item for item in overview.get("items", [])}
            lines_list = overview.get("lines", [])
            if lines_list:
                for line in lines_list:
                    item_id = str(line.get("id") or "")
                    item_info = items_map.get(item_id, {})
                    item_name = str(item_info.get("name", "")).lower()
                    detail_id = str(item_info.get("detailsId", "")).lower()

                    if name_lower == item_id.lower() or name_lower == item_name or name_lower == detail_id:
                        primary_val = float(line.get("primaryValue", 0.0))
                        exalted_val = round(primary_val * exalted_rate, 2)
                        chaos_val = round(primary_val * chaos_rate, 2)
                        sparkline = line.get("sparkline", {})
                        change_7d = sparkline.get("totalChange", 0.0) if isinstance(sparkline, dict) else 0.0

                        return {
                            "source": "poe.ninja",
                            "league": league,
                            "category": cat,
                            "item": item_info,
                            "divine_value": round(primary_val, 4),
                            "exalted_value": exalted_val,
                            "chaos_value": chaos_val,
                            "volume_divine": float(line.get("volumePrimaryValue", 0.0)),
                            "change_7d": change_7d,
                            "rates": rates,
                            "fetched_at": overview.get("fetched_at"),
                        }
            else:
                for item_info in overview.get("items", []):
                    item_id = str(item_info.get("id") or "").lower()
                    item_name = str(item_info.get("name") or "").lower()
                    detail_id = str(item_info.get("detailsId") or "").lower()
                    if name_lower in (item_id, item_name, detail_id):
                        div_v = float(item_info.get("divine_value", 0.0))
                        ex_v = float(item_info.get("exalted_value", div_v * exalted_rate))
                        ch_v = float(item_info.get("chaos_value", div_v * chaos_rate))
                        return {
                            "source": "poe.ninja",
                            "league": league,
                            "category": cat,
                            "item": item_info,
                            "divine_value": round(div_v, 4),
                            "exalted_value": round(ex_v, 2),
                            "chaos_value": round(ch_v, 2),
                            "volume_divine": float(item_info.get("volume_divine", 0.0)),
                            "change_7d": float(item_info.get("change_7d", 0.0)),
                            "rates": rates,
                            "fetched_at": overview.get("fetched_at"),
                        }
        return None

    async def get_trade_stats(self) -> list[dict[str, Any]]:
        """Fetches PoE 2 official trade stats with 12h TTL cache."""
        now = asyncio.get_event_loop().time()
        if self._trade_stats_cache and (now - self._trade_stats_cache[0] < 43200):
            return self._trade_stats_cache[1]

        stats: list[dict[str, Any]] = []
        async with httpx.AsyncClient(timeout=15.0, headers={"User-Agent": USER_AGENT}) as client:
            try:
                resp = await client.get("https://www.pathofexile.com/api/trade2/data/stats")
                if resp.status_code == 200:
                    data = resp.json()
                    for group in data.get("result", []):
                        if isinstance(group, dict):
                            for entry in group.get("entries", []):
                                if isinstance(entry, dict):
                                    stats.append(entry)
            except Exception as e:
                logger.warning(f"Failed to fetch trade stats: {e}")

        self._trade_stats_cache = (now, stats)
        return stats

    async def match_item_mods(self, item: dict[str, Any]) -> list[dict[str, Any]]:
        """Matches item implicits, enchants, and explicits against trade stats."""
        trade_stats = await self.get_trade_stats()
        def _norm(s: str) -> str:
            return re.sub(r"\s+", " ", re.sub(r"[+-]?\d+(?:\.\d+)?", "#", str(s or "")).lower()).strip()

        def _stat_priority(sid: str, cat: str) -> int:
            prefix = sid.split(".")[0].lower() if "." in sid else ""
            if cat == "implicit":
                return {"implicit": 6, "explicit": 4, "enchant": 3, "fractured": 2, "rune": 1}.get(prefix, 0)
            if cat == "enchant":
                return {"enchant": 6, "implicit": 4, "explicit": 3, "rune": 2}.get(prefix, 0)
            return {"explicit": 6, "fractured": 4, "implicit": 3, "enchant": 2, "rune": 1}.get(prefix, 0)

        def _build_stat_map(cat: str) -> dict[str, tuple[str, str, int]]:
            smap: dict[str, tuple[str, str, int]] = {}
            for st in trade_stats:
                text = st.get("text", "")
                sid = st.get("id", "")
                if not text or not sid:
                    continue
                nt = _norm(text)
                prio = _stat_priority(sid, cat)
                if nt not in smap or prio > smap[nt][2]:
                    smap[nt] = (sid, text, prio)
            return smap

        maps_by_cat = {
            "enchant": _build_stat_map("enchant"),
            "implicit": _build_stat_map("implicit"),
            "explicit": _build_stat_map("explicit"),
        }
        is_unique = str(item.get("rarity") or "").strip().lower() == "unique"

        all_item_mods: list[tuple[str, dict[str, Any]]] = []
        for m in item.get("enchants", []):
            all_item_mods.append(("enchant", m))
        for m in item.get("implicits", []):
            all_item_mods.append(("implicit", m))
        for m in item.get("explicits", []):
            all_item_mods.append(("explicit", m))

        matched_results: list[dict[str, Any]] = []

        for category, mod in all_item_mods:
            stat_map = maps_by_cat.get(category, maps_by_cat["explicit"])
            raw_text = mod.get("text", "")
            val = mod.get("value")
            norm_text = _norm(raw_text)

            best_score = 0.0
            best_stat_id = ""
            best_matched_text = ""

            if norm_text in stat_map:
                best_score = 1.0
                best_stat_id, best_matched_text, _ = stat_map[norm_text]
            else:
                cleaned_norm = re.sub(r"^\+\s*", "", norm_text)
                for st_norm, (sid, orig_text, _) in stat_map.items():
                    clean_st = re.sub(r"^\+\s*", "", st_norm)
                    if cleaned_norm == clean_st:
                        best_score = max(best_score, 0.98)
                        best_stat_id = sid
                        best_matched_text = orig_text
                        break
                    tokens_item = set(re.findall(r"[a-z]+", cleaned_norm))
                    tokens_st = set(re.findall(r"[a-z]+", clean_st))
                    if tokens_item and tokens_st:
                        intersection = len(tokens_item.intersection(tokens_st))
                        union = len(tokens_item.union(tokens_st))
                        jaccard = intersection / union if union > 0 else 0.0
                        if jaccard > best_score:
                            best_score = jaccard
                            best_stat_id = sid
                            best_matched_text = orig_text

            if best_score < 0.6:
                best_stat_id = ""
                best_matched_text = ""
                best_score = 0.0

            matched_results.append({
                "category": category,
                "text": raw_text,
                "value": val,
                "statId": best_stat_id,
                "matchedText": best_matched_text,
                "score": round(min(1.0, best_score), 2),
                "enabled": False if is_unique else (best_score >= 0.75),
            })

        return matched_results

    def convert_to_exalted(self, amount: float, currency: str, rates: dict[str, float]) -> tuple[float | None, float | None]:
        """Converts any currency amount to (exalted_equiv, divine_equiv) using rates."""
        exalted_rate = rates.get("exalted", 114.9)
        cur_lower = currency.lower()
        exalted_equiv: float | None = None
        divine_equiv: float | None = None

        if "divine" in cur_lower:
            divine_equiv = amount
            exalted_equiv = amount * exalted_rate
        elif "exalt" in cur_lower:
            exalted_equiv = amount
            divine_equiv = amount / exalted_rate if exalted_rate > 0 else 0.0
        elif "chaos" in cur_lower:
            chaos_rate = rates.get("chaos", 21.69)
            divine_per_chaos = 1.0 / chaos_rate if chaos_rate > 0 else 0.0
            divine_equiv = amount * divine_per_chaos
            exalted_equiv = divine_equiv * exalted_rate
        else:
            exalted_equiv = amount
            divine_equiv = amount / exalted_rate if exalted_rate > 0 else 0.0

        return (
            round(exalted_equiv, 2) if exalted_equiv is not None else None,
            round(divine_equiv, 4) if divine_equiv is not None else None,
        )

    async def price_check_item(
        self,
        item: dict[str, Any],
        league: str | None = None,
        roll_tolerance: float = 0.8,
        online_only: bool = True,
        match_base_type: bool = False,
        match_ilvl: bool = False,
        selected_mods: list[dict[str, Any]] | None = None,
        prefer_ninja: bool = True,
    ) -> dict[str, Any]:
        """Full price check for an item using poe.ninja or Trade2 API with caching and rate limit handling."""
        if roll_tolerance > 1.0:
            roll_tolerance = roll_tolerance / 100.0
        roll_tolerance = max(0.1, min(1.0, float(roll_tolerance)))

        if not league:
            leagues = await self.get_leagues()
            league = leagues[0] if leagues else "Conquerors of Wraeclast"

        cache_payload = {
            "item": item,
            "league": league,
            "roll_tolerance": roll_tolerance,
            "online_only": online_only,
            "match_base_type": match_base_type,
            "match_ilvl": match_ilvl,
            "selected_mods": selected_mods,
            "prefer_ninja": prefer_ninja,
        }
        cache_key = hashlib.sha256(json.dumps(cache_payload, sort_keys=True).encode()).hexdigest()
        now = asyncio.get_event_loop().time()
        if cache_key in self._price_check_cache:
            ts, cached_res = self._price_check_cache[cache_key]
            if now - ts < 120:
                return cached_res

        economy = await self.get_economy_overview(league, "Currency")
        rates = economy.get("rates", {"divine": 1.0, "exalted": 114.9, "chaos": 21.69})

        rarity = item.get("rarity", "Normal")
        name = item.get("name", "")
        base_type = item.get("baseType", "")

        if prefer_ninja and (rarity == "Currency" or name or base_type):
            search_name = name if rarity == "Unique" else base_type
            if search_name:
                ninja_res = await self.lookup_ninja_item(search_name, league)
                if ninja_res:
                    summary = {
                        "total": 1,
                        "fetched": 1,
                        "minPrice": ninja_res["exalted_value"],
                        "medianPrice": ninja_res["exalted_value"],
                        "primaryCurrency": "Exalted Orb",
                        "minExalted": ninja_res["exalted_value"],
                        "medianExalted": ninja_res["exalted_value"],
                        "minDivine": ninja_res["divine_value"],
                        "medianDivine": ninja_res["divine_value"],
                    }
                    res = {
                        "source": "poe.ninja",
                        "league": league,
                        "summary": summary,
                        "ninja": ninja_res,
                        "minExalted": ninja_res["exalted_value"],
                        "medianExalted": ninja_res["exalted_value"],
                        "minDivine": ninja_res["divine_value"],
                        "medianDivine": ninja_res["divine_value"],
                        "minPrice": ninja_res["exalted_value"],
                        "medianPrice": ninja_res["exalted_value"],
                        "primaryCurrency": "Exalted Orb",
                        "currencyCounts": {"Exalted Orb": 1},
                        "total": 1,
                        "fetched": 1,
                        "tradeUrl": "",
                        "rates": rates,
                        "fetchedAt": datetime.now(timezone.utc).isoformat(),
                        "ninjaData": ninja_res,
                        "listings": [],
                    }
                    self._price_check_cache[cache_key] = (now, res)
                    return res

        stat_filters: list[dict[str, Any]] = []
        if selected_mods is None:
            selected_mods = await self.match_item_mods(item)

        for mod in selected_mods:
            if mod.get("enabled", False) and mod.get("statId"):
                val = mod.get("value")
                min_roll_override = mod.get("minRoll")
                if min_roll_override is not None and str(min_roll_override).strip() != "" and float(min_roll_override) > 0:
                    stat_filters.append({
                        "id": mod["statId"],
                        "value": {"min": int(float(min_roll_override))},
                        "disabled": False,
                    })
                elif val is not None:
                    min_val = math.floor(val * roll_tolerance) if val > 0 else math.floor(val * (2.0 - roll_tolerance))
                    stat_filters.append({
                        "id": mod["statId"],
                        "value": {"min": min_val},
                        "disabled": False,
                    })
                else:
                    stat_filters.append({
                        "id": mod["statId"],
                        "disabled": False,
                    })

        query_obj: dict[str, Any] = {
            "status": {"option": "online"} if online_only else {"option": "any"},
        }
        is_valid_base = item.get("validBaseType", True)
        if rarity == "Unique" and name:
            query_obj["name"] = name
            if base_type and is_valid_base:
                query_obj["type"] = base_type
        elif rarity in ("Currency", "Gem") and (base_type or name):
            query_obj["type"] = base_type or name
        elif match_base_type and base_type and is_valid_base:
            query_obj["type"] = base_type

        if stat_filters:
            query_obj["stats"] = [{"type": "and", "filters": stat_filters}]

        if match_ilvl and int(item.get("itemLevel") or 0) > 0:
            query_obj["filters"] = {
                "misc_filters": {
                    "filters": {
                        "ilvl": {"min": int(item["itemLevel"])},
                    }
                }
            }

        query_body: dict[str, Any] = {
            "query": query_obj,
            "sort": {"price": "asc"},
        }

        encoded_league = urllib.parse.quote(league)
        search_url = f"https://www.pathofexile.com/api/trade2/search/poe2/{encoded_league}"

        listings: list[dict[str, Any]] = []
        query_id = ""
        total_results = 0
        trade_error: str | None = None

        async with httpx.AsyncClient(timeout=20.0, headers={"User-Agent": USER_AGENT}) as client:
            try:
                resp = await client.post(search_url, json=query_body)
                if resp.status_code == 429:
                    retry_after = resp.headers.get("Retry-After", "5")
                    ip_state = resp.headers.get("X-Rate-Limit-Ip-State", "")
                    return {
                        "error": "Rate limit exceeded (HTTP 429)",
                        "rateLimit": {"retryAfter": retry_after, "ipState": ip_state},
                        "league": league,
                        "rates": rates,
                        "fetchedAt": datetime.now(timezone.utc).isoformat(),
                    }
                if resp.status_code >= 400:
                    trade_error = f"PoE 2 Trade API hiba (HTTP {resp.status_code}): {resp.text[:180]}"

                if resp.status_code == 200:
                    search_data = resp.json()
                    query_id = search_data.get("id", "")
                    result_ids = search_data.get("result", [])
                    total_results = search_data.get("total", len(result_ids))

                    if result_ids:
                        top_ids = result_ids[:10]
                        fetch_url = f"https://www.pathofexile.com/api/trade2/fetch/{','.join(top_ids)}?query={query_id}"
                        fetch_resp = await client.get(fetch_url)
                        if fetch_resp.status_code == 200:
                            fetch_data = fetch_resp.json()
                            for item_res in fetch_data.get("result", []):
                                listing_info = item_res.get("listing", {})
                                price_info = listing_info.get("price", {})
                                amount = float(price_info.get("amount", 0.0))
                                currency = price_info.get("currency", "chaos")

                                ex_equiv, div_equiv = self.convert_to_exalted(amount, currency, rates)

                                listings.append({
                                    "id": item_res.get("id"),
                                    "account": listing_info.get("account", {}).get("name", "Unknown"),
                                    "price": {"amount": amount, "currency": currency},
                                    "exaltedEquiv": ex_equiv,
                                    "divineEquiv": div_equiv,
                                    "indexed": listing_info.get("indexed"),
                                    "item": item_res.get("item", {}),
                                })
            except Exception as e:
                logger.warning(f"Trade API request failed: {e}")

        ex_values = [l["exaltedEquiv"] for l in listings if l.get("exaltedEquiv") is not None]
        div_values = [l["divineEquiv"] for l in listings if l.get("divineEquiv") is not None]

        min_ex = min(ex_values) if ex_values else 0.0
        median_ex = sorted(ex_values)[len(ex_values) // 2] if ex_values else 0.0
        min_div = min(div_values) if div_values else 0.0
        median_div = sorted(div_values)[len(div_values) // 2] if div_values else 0.0

        trade_url = f"https://www.pathofexile.com/trade2/search/poe2/{encoded_league}/{query_id}" if query_id else ""

        summary = {
            "total": total_results,
            "fetched": len(listings),
            "minPrice": min_ex,
            "medianPrice": median_ex,
            "primaryCurrency": "Exalted Orb",
            "minExalted": min_ex,
            "medianExalted": median_ex,
            "minDivine": min_div,
            "medianDivine": median_div,
        }
        result = {
            "source": "trade2",
            "league": league,
            "summary": summary,
            "ninja": None,
            "minExalted": min_ex,
            "medianExalted": median_ex,
            "minDivine": min_div,
            "medianDivine": median_div,
            "minPrice": min_ex,
            "medianPrice": median_ex,
            "primaryCurrency": "Exalted Orb",
            "currencyCounts": {},
            "total": total_results,
            "fetched": len(listings),
            "tradeUrl": trade_url,
            "rates": rates,
            "fetchedAt": datetime.now(timezone.utc).isoformat(),
            "listings": listings,
            "error": trade_error,
        }

        self._price_check_cache[cache_key] = (now, result)
        return result
