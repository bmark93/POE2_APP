# Validation checklist (hard gates)

A build may be delivered only when every box is checked or explicitly waived with a reason in the claim ledger.

## Data
- [ ] Data stamp present (patch, league, MCP sync, price time, PoB version)
- [ ] Every gem, passive, ascendancy node and item named exactly as in the index
- [ ] Every number in the sheet traces to an MCP page, patch note, PoB output or price source

## Legality
- [ ] Every support is compatible with its skill (tags/restrictions checked)
- [ ] Support/skill slot limits respected (limits taken from sources, not assumed)
- [ ] Gem level and item level requirements match the progression phase
- [ ] Attribute requirements satisfied
- [ ] Weapon/offhand/weapon-set rules respected
- [ ] Rune/soul core/augment slot rules respected
- [ ] **No legacy/removed gems (`gem_tier == 0`) or `User:` wiki sandbox pages cited**
- [ ] **Support socket counts match PoE 2 Jeweller's Orb progression (Act 1: 2, Act 2–3 Lesser: 3, Act 4 Greater: 4, Endgame Perfect: 5) — no lazy 1-support setups**
- [ ] **Realistic campaign timing: no slow +1.0s cast-time or Tier 11–14 trigger payoffs (e.g. Comet, Cast on Elemental Ailment, Archmage) listed as early-Act self-cast main skills**

## Resources
- [ ] Spirit ledger balances (free >= 0 in every phase)
- [ ] Mana/life/ES sustain realistic at intended skill speed
- [ ] Resistances reach the required values for the content tier

## Performance
- [ ] PoB (or flagged approximate) DPS/EHP provided with config assumptions
- [ ] DPS scaling plan has no double-counted or inapplicable bonus
- [ ] Defence plan answers at least 2 concrete threats

## Budget
- [ ] Each priced item has source, league, timestamp, listing count
- [ ] Low-liquidity or volatile prices flagged
- [ ] Two budget tiers and an upgrade order given

## Honesty
- [ ] Weaknesses and "do not attempt" content listed
- [ ] Claim ledger lists all `[UNVERIFIED]` items
