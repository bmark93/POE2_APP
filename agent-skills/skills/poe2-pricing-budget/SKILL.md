---
name: poe2-pricing-budget
description: Looks up and interprets Path of Exile 2 prices (currency, uniques, bases, runes, soul cores, etc.) via the supported poe.ninja economy API and the official trade site, and turns them into budget tiers and upgrade orders for a build. Use for any price, cost, budget, "is it affordable", "what should I buy first", "cost of this build" or upgrade-priority question, and before finalising any build's gear plan.
---

# PoE2 Pricing and Budget

## Sources

1. **poe.ninja economy API - primary.** Documented and supported. Docs: `https://poe.ninja/docs/api` - **fetch the docs at runtime** to get the currently accepted `type` values and response field names. Do not trust field names from memory.
2. **Official trade site - spot checks only:** `https://www.pathofexile.com/trade2`.
3. Never use the poe.ninja builds/profiles API (closed).

## poe.ninja endpoints (verify against the docs page each session)

- Leagues: `GET https://poe.ninja/poe2/api/economy/leagues` -> array of `{id, name}`; first entry = current temporary challenge league.
- Currency exchange overview: `GET https://poe.ninja/poe2/api/economy/exchange/current/overview?league={league}&type={type}` (PoE2 currency is served through the exchange overview).
- Item overview: `GET https://poe.ninja/poe2/api/economy/stash/current/item/overview?league={league}&type={type}`. Types include categories such as unique weapons, armours, accessories, flasks, charms, jewels, relics, tablets - read the docs for the exact strings.
- Older community notes show a `currencyexchange/overview?leagueName=...&overviewName=...` form. If the documented form fails, try it, and say which form worked.

## Usage rules for the API

- Data refreshes roughly **hourly** for PoE2. Cache results for the session and do not poll more often than every few minutes.
- Make as few calls as the build needs (one per category). Misbehaving clients get blocked.
- Send a descriptive `User-Agent` (e.g. `poe2-build-agent/1.0 (contact: <user email>)`).
- Record the timestamp of each fetch. Always show **price + currency + listing count + timestamp + league**.

## Interpreting results

- Inspect the first response's schema; map fields yourself (value in chaos/divine/exalted, `listingCount`, trend/sparkline, id/details slug). Do not assume.
- Convert everything to one reference currency using the **exchange overview rates from the same fetch**, and show the rate used.
- **Reliability flags:** low listing count, large recent spike/drop in the trend, extremely wide spread, newly released item, items affected by recent patch notes.
- Early-league prices are volatile: widen ranges and say so.
- A unique with a variable roll is not one price: mark "price for typical roll" vs "perfect roll" and say which one the ninja price likely reflects (usually low-roll average).

## Trade site spot checks (only for key items)

- Rate limits are strict (community reports ~30 searches / 5 min per IP, then a long penalty). Respect `X-Rate-Limit-*` / `Retry-After` response headers. Never loop automatically.
- Prefer giving the user the **search filter spec** (base, min mod values, ilvl, sockets/rune slots, price filter) to paste into the trade UI instead of querying yourself, unless the user supplied access.
- Never ask for or store the user's session cookie in notes or files.

## Budget tiers

Define tiers **relative to the current economy**, not absolute numbers:

| Tier | Meaning |
|---|---|
| Starter | Clears target tier with cheap rares/uniques, tests the build |
| Realistic | Main upgrade set; ~the amount a typical player has after a few sessions in the league |
| Stretch | Best-in-slot-ish, high-liquidity items only |

For each tier give total cost, **upgrade order by (DPS or EHP gain) / cost** (use `poe2-pob-calc` for gains; otherwise mark the gain as estimated), and what to sell/skip.

## Output

```
Prices: league <id>, fetched <timestamp>, source poe.ninja economy API
| Item | Price (ref cur) | Listings | Trend | Reliability |
Tier totals: Starter X | Realistic Y | Stretch Z
Upgrade order: 1) ... 2) ...
Caveats: ...
```
