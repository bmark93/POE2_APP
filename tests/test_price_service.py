"""
Unit tests for PoE2PriceService.
"""

import pytest
import httpx
from unittest.mock import AsyncMock, patch

from app.price_service import PoE2PriceService


def test_parse_clipboard_rare_ring():
    service = PoE2PriceService()
    raw_text = """Item Class: Rings
Rarity: Rare
Vortex Loop
Amethyst Ring
--------
Item Level: 82
--------
+17% to Chaos Resistance (implicit)
--------
+45 to Maximum Life
+32% to Fire Resistance
+28% to Cold Resistance
Adds 8 to 14 Physical Damage to Attacks
"""
    parsed = service.parse_clipboard_text(raw_text)
    assert parsed["itemClass"] == "Rings"
    assert parsed["rarity"] == "Rare"
    assert parsed["name"] == "Vortex Loop"
    assert parsed["baseType"] == "Amethyst Ring"
    assert parsed["itemLevel"] == 82
    assert len(parsed["implicits"]) == 1
    assert parsed["implicits"][0]["value"] == 17.0
    assert len(parsed["explicits"]) == 4
    assert parsed["explicits"][0]["value"] == 45.0


def test_parse_clipboard_unique_helm():
    service = PoE2PriceService()
    raw_text = """Item Class: Helmets
Rarity: Unique
Crown of the Pale King
Iron Hat
--------
Item Level: 75
Quality: 20%
--------
+30 to Strength
150% increased Armour
Reflects 50 Physical Damage to Melee Attackers
"""
    parsed = service.parse_clipboard_text(raw_text)
    assert parsed["rarity"] == "Unique"
    assert parsed["name"] == "Crown of the Pale King"
    assert parsed["baseType"] == "Iron Hat"
    assert parsed["quality"] == 20
    assert len(parsed["explicits"]) == 3


def test_parse_clipboard_currency():
    service = PoE2PriceService()
    raw_text = """Rarity: Currency
Exalted Orb
--------
Item is stackable
"""
    parsed = service.parse_clipboard_text(raw_text)
    assert parsed["rarity"] == "Currency"
    assert parsed["baseType"] == "Exalted Orb"


def test_convert_to_exalted():
    service = PoE2PriceService()
    rates = {"divine": 1.0, "exalted": 114.9, "chaos": 21.69}

    # 1 Divine
    ex, div = service.convert_to_exalted(1.0, "Divine Orb", rates)
    assert ex == 114.9
    assert div == 1.0

    # 10 Exalted
    ex, div = service.convert_to_exalted(10.0, "Exalted Orb", rates)
    assert ex == 10.0
    assert div == round(10.0 / 114.9, 4)

    # 21.69 Chaos (~1 Divine)
    ex, div = service.convert_to_exalted(21.69, "Chaos Orb", rates)
    assert div == 1.0
    assert ex == 114.9


import asyncio


def test_match_item_mods():
    async def _run():
        service = PoE2PriceService()
        mock_stats = [
            {"id": "explicit.stat_3299347209", "text": "+# to Maximum Life"},
            {"id": "explicit.stat_1234567890", "text": "+#% to Fire Resistance"}
        ]

        with patch.object(service, "get_trade_stats", new_callable=AsyncMock) as mock_get_stats:
            mock_get_stats.return_value = mock_stats
            item = {
                "implicits": [],
                "enchants": [],
                "explicits": [
                    {"text": "+45 to Maximum Life", "value": 45.0},
                    {"text": "+32% to Fire Resistance", "value": 32.0},
                    {"text": "Unknown custom mod", "value": None}
                ]
            }
            matches = await service.match_item_mods(item)
            assert len(matches) == 3
            assert matches[0]["statId"] == "explicit.stat_3299347209"
            assert matches[0]["enabled"] is True
            assert matches[1]["statId"] == "explicit.stat_1234567890"
            assert not matches[2]["statId"]
    asyncio.run(_run())


def test_price_check_item_ninja():
    async def _run():
        service = PoE2PriceService()
        item = service.get_demo_item("exalted-orb")

        mock_overview = {
            "league": "Conquerors of Wraeclast",
            "category": "Currency",
            "fetched_at": "2026-12-13T21:00:00Z",
            "rates": {"divine": 1.0, "exalted": 114.9, "chaos": 21.69},
            "items": [{
                "id": "exalted",
                "name": "Exalted Orb",
                "detailsId": "exalted-orb",
                "divine_value": 0.0087,
                "exalted_value": 1.0,
                "chaos_value": 0.19,
                "volume_divine": 100.0,
                "change_7d": -5.0,
            }],
        }

        with patch.object(service, "get_economy_overview", new_callable=AsyncMock) as mock_econ:
            mock_econ.return_value = mock_overview
            result = await service.price_check_item(item, league="Conquerors of Wraeclast", prefer_ninja=True)
            assert result["source"] == "poe.ninja"
            assert (result.get("summary", {}).get("minExalted") or result.get("minExalted") or 0) > 0
    asyncio.run(_run())


def test_price_check_item_trade_429():
    async def _run():
        service = PoE2PriceService()
        item = service.get_demo_item("rare-ring")

        with patch.object(service, "get_economy_overview", new_callable=AsyncMock) as mock_econ, \
             patch("httpx.AsyncClient.post", new_callable=AsyncMock) as mock_post:
            mock_econ.return_value = {"rates": {"divine": 1.0, "exalted": 114.9, "chaos": 21.69}}
            mock_resp = AsyncMock()
            mock_resp.status_code = 429
            mock_resp.headers = {"Retry-After": "10", "X-Rate-Limit-Ip-State": "exceeded"}
            mock_post.return_value = mock_resp

            result = await service.price_check_item(item, league="Conquerors of Wraeclast", prefer_ninja=False)
            assert result.get("error")
            assert result["rateLimit"]["retryAfter"] == "10"
    asyncio.run(_run())
