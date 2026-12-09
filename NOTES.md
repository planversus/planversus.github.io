# NOTES — PlanVersus (planversus.github.io)

Site 7 of the hvoyai satellite network. English "A vs B" comparison pages that put an official AI subscription (Claude, ChatGPT, Google AI / Gemini) next to the pay-as-you-go cost of the same model family through AI API relays at a fixed, stated monthly usage. Fully static and rebuilt daily from hvoyai's official-plans endpoint and the hvoyai/awesome-ai-api relay datasets.

Executed by Claude Code (Opus 5.5) on 2026-12-08 from TASK.md and IDEAS.md idea 1. This file is written as the build proceeds.

```
node scripts/sync-data.mjs [--allow-stale]   # fetch the 5 sources into reference/
node scripts/generate-site.mjs [outDir]      # wipe and rebuild dist/ (or outDir)
node scripts/verify-build.mjs [outDir]       # 20-item gate, exit 1 on failure
node scripts/negative-test.mjs [outDir]      # mutations; each must be rejected
```

---

## 1. Evidence (restated from IDEAS.md idea 1, rechecked against the CSVs)

Source files: `~/workspace/awesomeaiapi-cc/hvoyai-gsc-pages.csv`, `hvoyai-gsc-queries.csv` (hvoyai.com Google Search Console, last 3 months, exported 2026-12-08).

- hvoyai's English comparison pages get impressions but few clicks. `/en/coding-plans/compare/` pages in the export: 37 pages, 34,007 impressions, 414 clicks, CTR 1.22% (IDEAS.md figure). Heaviest rows: ChatGPT Pro 5x vs Pro 20x 3,512 impressions / CTR 1.2% / position 9.83; Claude Pro vs Max 5x 1,375 impressions / CTR 0.36% / position 25.51.
- hvoyai's English official-plan pages are also weak: `/en/official-plans/claude/` 2,039 impressions, CTR 1.18%, position 8.06; `/en/official-plans/gemini/ai-pro/` 1,513 / 1.65%; `/en/official-plans/gemini/ai-ultra/` 1,173 / 4.18%; `/en/official-plans/claude/max-5x-monthly/` 737 / 2.17%.
- Matching English queries: `chatgpt pro 5x` 216 impressions, `chatgpt pro x5` 171, `claude max 5x` 126 (position 19.27), `chatgpt pro x5 vs x20` 59, `chatgpt pro 20x` 57, `claude subscription` 321 (CTR 0.31%, position 27.67). Plan-pair queries that name products outside our data (`ollama vs opencode` 661, `opencode go vs claude pro` 302, `ollama pro vs claude pro` 182) are evidence that people look for A-vs-B plan pages; they get no page here because Ollama/OpenCode prices are not in any dataset we have.
- Chinese comparison wording is weak (`coding plan 对比` 68 impressions, `token plan 对比` 45), so the site is English only.

Honest limits of the evidence:
- The exports contain no English query of the form "claude pro vs api" or "chatgpt plus vs api". The subscription-vs-API pages are built on the page-level gap (hvoyai's English plan pages convert at 1–4%) and on the comparison intent shown above, not on proven query volume for that exact phrase.
- Cross-product pairs (Claude Pro vs ChatGPT Plus, etc.) have no direct query rows either; hvoyai has a live Claude Pro vs ChatGPT Plus compare page, which is the only signal.
- Cannibalisation risk is real: these impressions currently land on hvoyai's own `/en/coding-plans/compare/` pages. Every PlanVersus comparison page links back to the matching hvoyai page. Watch hvoyai's clicks on those URLs weekly; if they fall net, stop.

## 2. Name check (rechecked 2026-12-08 17:54 UTC)

GitHub REST API, retried until each endpoint gave a definitive status:

| Name | /orgs | /users | <name>.github.io | Role |
|---|---|---|---|---|
| planversus | 404 | 404 | 404 | **chosen** |
| subvsapi | 404 | 404 | 404 | fallback 1 |
| planstack | 404 | 404 | 404 | fallback 2 |

The name matches the query shape (`<plan> vs <plan>`). If a fallback is used, change `SITE` in `scripts/generate-site.mjs` and `scripts/verify-build.mjs` and the bot name in the workflow, then rebuild.

## 3. Differentiation from sites 1–6

| Axis | Sites 1/3/4/6 | Site 2 aiplanatlas | Site 5 gptradar | **Site 7 planversus** |
|---|---|---|---|---|
| Page type | ranking boards (one model or one vendor → many relay rows) | 76-region price atlas | radar time series | **one decision → one two-column sheet** (plan A vs plan B, or plan vs API) |
| Title form | `<model> API price`, `<vendor> relay`, `中转` | `全球价格对比` | `radar` | **`<plan> vs <plan>`, `<plan> vs API`** |
| Language | EN / ZH / RU | ZH | EN + ZH | **EN** |
| Data joined | relay data only | official-plans only | codexradar + relay | **official-plans and relay data on the same page** |
| Visual | various (blueprint, departure board, terminal) | map | phosphor terminal | **ledger sheet**: cream paper, double rules, mono tabular numerals, oxblood accent |

## 4. Pages (29, all generated from data)

| URL | Count | Target query form |
|---|---|---|
| `/` | 1 | ai subscription vs api, claude pro vs chatgpt plus vs gemini, plan comparison |
| `/claude/`, `/chatgpt/`, `/gemini/` | 3 | claude subscription (321 imp, pos 27.7), chatgpt plans vs api, google ai pro price |
| `/vs/<a>-vs-<b>/` plan vs plan | 16 | claude pro vs max 5x, claude max 5x vs max 20x, chatgpt plus vs pro, chatgpt pro 100 vs 200, google ai pro vs ultra, claude pro vs chatgpt plus, ... |
| `/vs/<plan>-vs-api/` | 7 | claude pro vs api, chatgpt plus vs api, google ai pro vs api, ... |
| `/vs/` | 1 | index of all comparisons |
| `/method/` | 1 | how the cost is computed (GEO citation target) |

Product pages exist only for products with official-plan data: Claude (3 plans), ChatGPT (5), Gemini/Google AI (4). **No Codex page**: Codex has no separate entry in the official-plans data, and hvoyai's "Codex Pro 5x / 20x" names come from its coding-plan data, which we do not have. The ChatGPT Pro 100 vs Pro 200 page links to hvoyai's Pro 5x vs Pro 20x compare page (verified 2026-12-08: that page lists them at $100 and $200 a month), but PlanVersus itself does not claim the mapping or any quota. No Grok (0 plans), DeepSeek, Ollama, OpenCode or Copilot pages: no plan prices in the data.

Comparison pairs are a hand-picked list in `PAIRS` (generator top). Each one needs both plans to have an official US web price; a subscription-vs-API page needs a family model with passing relay offers. A pair whose plan disappears from the data is dropped automatically.

## 5. Data sources and the cost method

| File (reference/) | Source | Used for |
|---|---|---|
| official-plans-{chatgpt,claude,gemini}.json | `https://www.hvoyai.com/__provider-price/official-ai-plans?version=2&product=<key>` | plan names, web + App Store prices for 76 regions, USD→CNY rate |
| model-leaderboards.json | `raw.githubusercontent.com/hvoyai/awesome-ai-api/main/` | relay offers per model (CNY per 1M tokens in/out) |
| relay-site-details.json | same repo | latest test result per offer; officialPriceRatio (used only to derive the implied official API rate, never shown as a field name) |

- **Usage assumption** (`USAGE` in the generator): 50M input + 10M output tokens a month on one model. Monthly relay cost = in × 50 + out × 10 (CNY), shown in USD at the US web fx rate (¥6.6657 / $1, fxDate 2026-12-07) with CNY in brackets. The assumption is printed in a box on every page (gate-enforced).
- **Offers counted**: priced, latest test = pass, non-partner stations excluded. Lowest = min monthly cost over those offers (one offer, not min input + min output from different offers); median = median of the same costs.
- **Implied official API rate**: median over offers of price ÷ officialPriceRatio, per direction, rounded to 0.01 CNY, then the same usage. The quotient is identical across offers to 3 decimals (checked on all 12 models), so it is a real figure in the data, not an estimate.
- **Reference model per product**: the family model with the most passing offers (Claude → Opus 5.5, ChatGPT → GPT-6.2 Sol, Gemini → Gemini 4 Carbon on 2026-12-08). Rule-based, so it can change with data; pages show every family model too.
- **"Buys about"**: plan US price ÷ median monthly cost of the model, times the 50M/10M usage. This turns "what else could the money do" into a number without claiming anything about the plan's included usage.
- **Cheapest region**: min over available, fx-valid, non-stale web prices of the USD value (USD-billed rows exactly, others normalizedMonthlyCny ÷ rate). This can differ from hvoyai's own planSummaries.lowest (which uses a CNY basis and sometimes a different snapshot); PlanVersus uses one rule consistently and states it on /method/.
- **Coding-plan quotas**: not in the data. No page shows or estimates one; every page footer says so and links hvoyai's /en/coding-plans/.

## Data requests

1. **Coding-plan structured data** (the only new request; unchanged from IDEAS.md idea 1 §2). Fields per plan: `provider`, `planName`, `billingUnit` (monthly / per-token), `monthlyPriceUSD`, `includedQuota` (original wording), `modelsCovered`, `region`. Would power: a third column ("coding-plan quota / price") on every comparison page, Codex Plus / Pro 5x / Pro 20x pages, and pairs such as Claude Pro vs GitHub Copilot Pro. Evidence: hvoyai `/en/coding-plans/compare/` 37 pages, 34,007 impressions at CTR 1.22%; `chatgpt pro 5x` 216 impressions, `github copilot pro vs opencode go` 106 impressions at CTR 5.66%. The generator is built so the pair list and table rows can take a third source without restructuring.

## 6. Generator and gate

- `scripts/generate-site.mjs` wipes and rebuilds the output dir (default `dist/`, the workflow passes `$RUNNER_TEMP/site`). All tunable copy sits at the top: `USAGE`, `SHOW_REGIONS`, `PRODUCTS` (title/H1/intro/extra FAQ per product), `PAIRS` (pair list and a hand-written `angle` per comparison page so no two share body copy), `HOME`. Plans and models come from the data; every cross-checkable number goes through `fact()`, which throws if the same fact would render two different ways.
- `scripts/hvoyai-links.json` holds the fixed hvoyai /en/ targets. Each was fetched on 2026-12-08 and returned 200 with a matching title. Both the generator and the verifier read it. Plan pages (`/en/official-plans/<product>/<planKey>/`, 12 of 12) and model boards (`/en/leaderboard/<slug>/`, 12 of 12) were also fetched and are generated from data. `/en/official-plans/` (no product) returns 404 and is not linked.
- `scripts/verify-build.mjs` runs the 20-item gate. It does not import the generator: it recomputes plans, cheapest regions, relay costs, implied official rates and "buys" figures from reference/ and compares every `data-fact` span (about 1,220 on 29 pages) and the llms.txt fact lines.
  - SEO-1 static, no JS. SEO-2 unique titles (all `vs`-led) and descriptions, canonical, one H1, heading order, slugs. SEO-3 JSON-LD per page type, with Offer prices equal to the source. SEO-4 sitemap + robots. SEO-5 2-click reach, link resolution, anchor text. SEO-6 visible date + dateModified. SEO-7 size, one stylesheet, wrapped tables, and stacked mobile cells (`data-label` on every `td`).
  - GEO-1 llms.txt. GEO-2 the answer block comes first and carries sourced dollar figures, ≤900 chars. GEO-3 hvoyai.com named, usage assumption and fx rate on every page, formula on /method/. GEO-4 captions and headers. GEO-5 FAQ HTML equals FAQPage, ≥3 real questions. GEO-6 AI crawlers allowed. GEO-7 every fact equals the source; home lists every plan and model.
  - FUNNEL-1 a hvoyai /en/ content link in every page body, plus the coding-plan link in the footer. FUNNEL-2 each comparison page puts its hvoyai CTA right after the answer, links each plan's /en/official-plans/ page and the /en/coding-plans/compare/ page where one exists, and API pages link the reference model board. FUNNEL-3 product pages: official-plans CTA, every source plan and family model, model rows linked to hvoyai boards. FUNNEL-4 hvoyai links are /en/ only and must point to a verified or data-backed target. FUNNEL-5 hub CTAs, plan rows linked to hvoyai plan pages, every comparison listed on home and /vs/.
  - WORD-1 "AI API relay" on every page; banned: "AI gateway", non-partner station names, Ollama/OpenCode, method field names, raw model ids; no plan-quota figures (messages / 5-hour patterns); no BingSiteAuth.xml.
- `scripts/negative-test.mjs` runs 57 mutations (at least 1 per item, 2–6 for most). Each must make the verifier exit 1 with the expected item marked FAIL, and the untouched control copy must pass first.

## 7. Self-check (2026-12-08 build)

| Check | Result |
|---|---|
| `node scripts/sync-data.mjs` | 5/5 sources synced: 20 models / 1,015 offers, 103 sites, ChatGPT 5 plans / 720 prices, Claude 3 / 432, Gemini 4 / 484; USD→CNY 6.6657 |
| `node scripts/generate-site.mjs` | 29 pages, 12 plans, 12 models, 23 comparisons, dist 604 KB |
| `node scripts/verify-build.mjs` | **PASS, 20/20** |
| `node scripts/negative-test.mjs` | **PASS, 57/57 mutations rejected, 20/20 items covered** |
| Workflow dry run (scratch git repo, build to a temp `RUNNER_TEMP`, rsync with the workflow's excludes) | rsync exit 0, second run leaves no diff, hand-placed BingSiteAuth.xml kept |
| hvoyai links | 38 distinct targets, all `/en/`, all fetched with HTTP 200 on 2026-12-08 |
| Non-partner stations | 0 offers in the current feed; the filter stays in place in both generator and verifier |
| "AI gateway" | 0 occurrences in dist/ |
| Coding-plan quota numbers | none on any page (gate-enforced); the footer on every page says they are not in the data |
| Visual check | headless Chromium screenshots of home (1280 px), a comparison page (1280 px) and /claude/ (390 px): ledger layout renders; on mobile, tables stack into labelled cards with no horizontal scroll |
| Page body length | 531–1,661 words; every comparison page has its own `angle` paragraph, title, description and FAQ wording |

Known soft spots:
- A few `angle` sentences state price relationships that are true today: "Max 20x is a doubled price", "Plus → Pro 100 is a fivefold step", "the $200 Pro plan costs twice the $100 one". The data fills the tables, but these sentences are hand-written copy. If OpenAI, Anthropic or Google reprice, edit `PAIRS` to match.
- Comparison pages share one template. Uniqueness comes from the numbers, the angle paragraph and the pair-specific FAQ. Watch Bing for "crawled, not indexed" on `/vs/` pages in round 2.
- The cheapest region uses PlanVersus's own USD rule, so it can differ from the "lowest" region on hvoyai's own plan pages (for example, ChatGPT Pro 100: Brazil here, Chile in hvoyai's planSummaries). /method/ states the rule.

## 8. Push structure (not pushed; the org does not exist yet)

Repo `planversus/planversus.github.io` (create the org under the zhongzhuanzhan account, the same as the other satellites), push over SSH as AGENTS.md says:

```
planversus.github.io/            # repo root = GitHub Pages root
├── index.html, claude/, chatgpt/, gemini/, vs/ (24 dirs), method/   # contents of dist/
├── styles.css, favicon.svg, og-image.svg, robots.txt, sitemap.xml, llms.txt, .nojekyll
├── BingSiteAuth.xml            # added by hand: NEW account code only (NETWORK.md); not generated, excluded from rsync
├── scripts/                    # generator, sync, verify, negative test, hvoyai-links.json, assets/
├── reference/                  # data snapshots (refreshed by the workflow, committed)
├── .github/workflows/daily-update.yml   # cron 47 5 * * * (05:47 UTC, 30 min after site 6)
└── NOTES.md
```

First push: `cp -r dist/. scripts reference .github NOTES.md` into `~/workspace/git-clones/planversus.github.io.git`, add BingSiteAuth.xml, commit, then `GIT_SSH_COMMAND="ssh -F /home/hatch/.ssh/config" git push`. Then enable Pages (main, root), register the site under the NEW Bing account and submit `https://planversus.github.io/sitemap.xml`. The workflow builds into `$RUNNER_TEMP/site` and rsyncs from there (site 5 pattern), never `rsync --delete dist/ ./`.

## 9. Round 1 baseline and what to measure next

Baseline (hvoyai GSC, 3 months to 2026-12-08): `/en/coding-plans/compare/` 34,007 impressions, CTR 1.22%. `/en/official-plans/claude/` 2,039 impressions, CTR 1.18%. Queries: `chatgpt pro 5x` 216, `claude max 5x` 126 (pos 19.27), `claude subscription` 321 (pos 27.67, CTR 0.31%).

Next round, compare:
1. PlanVersus Bing/GSC impressions per `/vs/` page and which query forms they get. Add or rename pairs to match the real queries; titles live in `PAIRS` and the vs title template.
2. **Cannibalisation**: clicks on hvoyai's 5 linked compare pages and 12 plan pages, before and after launch. If hvoyai clicks fall net while PlanVersus gains, pull back the overlapping titles. Stopping the site is the rule from IDEAS.md.
3. Referral clicks from PlanVersus to hvoyai (FUNNEL value), especially the compare CTAs.
4. Mobile vs desktop CTR on the stacked tables.
5. Whether the coding-plan data request (above) has been delivered. If it has, add the third column and Codex pages.

BUILD COMPLETE

# V2 — coding plans (2026-12-09)

The coding-plan data arrived as a structured feed rather than the three columns
the V1 notes asked for, so the site reads it directly. `coding-plans.json`
(hvoyai/awesome-ai-api, `schemaVersion` 1) is fetched at build time by
`scripts/sync-data.mjs`, snapshotted into `reference/`, and rendered by
`scripts/generate-site.mjs`. The snapshot used for this build is the feed as of
2026-12-09: 125 plans, 25 sellers, `generatedAt` 2026-12-09. No page fetches
anything at runtime, and no hvoyai HTML page is fetched at build time.

## What the data is allowed to say

`scripts/coding-plans.mjs` is the only place a coding-plan figure is derived,
and both the generator and the verifier import it, so a figure the verifier
cannot recompute cannot be rendered.

- `monthlyPriceUSD` null means the price is not published. It renders as "—" and
  the page says the price is not published. No price is guessed. 6 plans are in
  this state in the current snapshot, among them Ollama Max and the enterprise
  plans of ChatGPT, Claude and Cursor.
- A plan with `kind` "free" or an amount of 0 is free and is shown as $0.00 (or
  the local currency's 0). A free plan is not a missing price.
- A plan with no dollar price but a local-currency monthly price is shown in
  that currency, and the page says no dollar price is published. Most of the
  China sellers are in this state.
- `includedQuota` entries with `origin` "derived" or `estimated` true are
  estimates. Every rendering of one ends with the word "estimated", including
  the per-window amount cell on the plan's own page. An estimate never appears
  without that word.
- A plan with an empty `includedQuota` publishes no quota. The page says so.
  That is not shown as a quota of zero.
- `discontinued` plans are dropped (6 in the snapshot). `limited` and `sold_out`
  plans stay, with the status shown on the page.

## New pages

- `/coding/` lists all 119 live plans: by seller, then the ones with a published
  price, then the ones without.
- `/coding/<slug>/` for each live plan: every published price, the included
  quota with its source, the models covered, and the other plans of the same
  product. Where the plan restates a subscription already on the site (the
  Claude and ChatGPT plans do), the page links to that subscription's regional
  prices.
- 20 new comparison pages under `/vs/`, one per pair the data can actually
  price. A pair is skipped when either plan is not live or when neither side
  has a published price. The four priority pairs all have pages:
  `ollama-coding-plan-pro-vs-opencode-token-plan-go`,
  `opencode-token-plan-go-vs-anthropic-claude-product-subscription-pro`,
  `ollama-coding-plan-pro-vs-anthropic-claude-product-subscription-pro`,
  `github-token-plan-pro-vs-opencode-token-plan-go`.
- The existing 23 subscription comparisons gain a "Coding plan price and quota"
  section. Claude and ChatGPT plans have a matching entry in the coding-plan
  data; Google AI plans do not, and the section says so instead of leaving a
  blank.

## Links

Every coding-plan page links to the plan's own hvoyai page, taken from the
`url` field of the data. A comparison links to the hvoyai compare page only
when that page was verified to return HTTP 200 (2026-12-09); the verified slugs
are listed in `COMPARE_SLUGS` in `scripts/coding-plans.mjs`. The slug order
follows no rule derivable from the data, which is why it is a list rather than
a function. Pairs with no verified compare page get no compare link. The two
Z.ai International pairs named in the addendum
(`zhipu-intl-coding-plan-lite-vs-zhipu-intl-coding-plan-pro` and
`zhipu-intl-coding-plan-pro-vs-zhipu-intl-coding-plan-max`) return 404, so they
are not linked.

## Self-check

- `node scripts/verify-build.mjs`: PASS, all 20 items, 169 pages.
- `node scripts/negative-test.mjs`: PASS, 64 mutations rejected, all 20 gate
  items covered. The new mutations cover an invented coding-plan price, an
  unpublished price filled in, an estimated quota losing its mark, an invented
  quota figure, a coding-plan page dropped from `llms.txt`, a coding comparison
  losing its hvoyai link, and a link to a coding-plan page that is not in the
  data.
- The workflow is unchanged in shape: `sync-data.mjs`, then `generate-site.mjs`
  into `$RUNNER_TEMP/site`, then `verify-build.mjs`, then `negative-test.mjs`,
  then `rsync --delete` into the checkout. `sync-data.mjs` now also fetches
  `coding-plans.json` and fails the build on a feed whose shape it cannot
  render honestly.
- `BingSiteAuth.xml` is not generated. It is not in the build output, not in
  the sitemap, and the negative test rejects a build that contains one. The
  copy in `dist/` is untouched (sha256 `e8ffe8a1…508fb6`).

V2 COMPLETE
