#!/usr/bin/env node
/**
 * Static generator for PlanVersus (planversus.github.io).
 *
 *   node scripts/generate-site.mjs [outDir]   # default: dist/ (wiped and rebuilt)
 *
 * Reads only the snapshots in reference/ (written by scripts/sync-data.mjs):
 *   official-plans-{chatgpt,claude,gemini}.json  hvoyai official subscription prices
 *   model-leaderboards.json                      hvoyai/awesome-ai-api relay offers
 *   relay-site-details.json                      latest test result + official-price ratio
 *   coding-plans.json                            hvoyai/awesome-ai-api coding-plan prices and quotas
 * and writes fully pre-rendered HTML. No page fetches anything at runtime and no
 * JavaScript is shipped.
 *
 * Everything a human may want to tune between rounds (titles, intros, FAQ
 * wording, the comparison list, the usage assumption) lives in the COPY / CONFIG
 * section directly below. Plans and models are read from the data, so a new plan
 * or model in hvoyai's feeds shows up without code changes; a comparison whose
 * plan disappears from the data is dropped, not left as an empty page.
 *
 * Bing verification: BingSiteAuth.xml is NOT generated. It is added by hand to
 * the repository root at push time (NEW Bing account code only, see
 * awesomeaiapi-cc/NETWORK.md) and the daily workflow excludes it from rsync.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCodingPlans, quotaLines, quotaAmount, priceLines, headlinePrice, compareUrl as codingCompareUrl, STATUS_LABEL, WINDOWS } from './coding-plans.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REF = path.join(ROOT, 'reference');
const ASSETS = path.join(ROOT, 'scripts', 'assets');
const OUT = path.resolve(process.argv[2] ?? path.join(ROOT, 'dist'));

// =============================================================== CONFIG / COPY

const SITE = 'https://planversus.github.io';
const BRAND = 'PlanVersus';
const HV = 'https://www.hvoyai.com';
const HVEN = `${HV}/en`;
const LINKS = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'hvoyai-links.json'), 'utf8'));

/** Fixed monthly usage every relay cost on the site is computed for (IDEAS.md idea 1). */
const USAGE = { inM: 50, outM: 10 };
const USAGE_TEXT = `${USAGE.inM}M input + ${USAGE.outM}M output tokens a month`;

/** Regions shown in the per-product regional table (cheapest region is always added). */
const SHOW_REGIONS = ['US', 'GB', 'DE', 'JP', 'IN', 'BR', 'TR'];

/** Stations with no hvoyai cooperation (owner, 2026-12-08). Excluded from every number. */
const NON_PARTNER = ['rightcode', 'heyroute', 'subrouter', 'helpaio', 'wawapi', 'cun.ai', 'cunai', 'heiyucode', 'duckcoding'];

/** Leaderboard models that are not text chat models; they are not part of any family cost. */
const NON_TEXT_MODELS = ['gptimage2', 'seedance20', 'doubao-seedance-2-5'];

/** Products with official-plan data. `provider` matches model-leaderboards `provider` (case-insensitive). */
const PRODUCTS = [
  {
    key: 'claude', name: 'Claude', vendor: 'Anthropic', provider: 'anthropic', family: 'Claude',
    title: 'Claude Subscription vs API: {plans} Prices and Relay Cost',
    h1: 'Claude subscription vs API: what {plans} cost against pay-as-you-go',
    intro: 'Anthropic sells Claude as a flat monthly subscription. Developers who call Claude models through an AI API relay pay per token instead. This page puts both on one sheet: the official plan prices by region, and what the same Claude model family costs per month through relays at a fixed usage.',
    faqExtra: {
      q: 'Does a Claude subscription include API access?',
      a: 'No. Claude Pro and Max are chat and app subscriptions billed per month; API usage is billed separately per token. That is why this page shows the two side by side instead of treating one as a discount on the other.',
    },
  },
  {
    key: 'chatgpt', name: 'ChatGPT', vendor: 'OpenAI', provider: 'openai', family: 'GPT',
    title: 'ChatGPT Subscription vs API: {plans} Prices and Relay Cost',
    h1: 'ChatGPT subscription vs API: what {plans} cost against pay-as-you-go',
    intro: 'OpenAI prices ChatGPT as monthly plans from Go to Pro 500, and prices its GPT models for developers per token. Through an AI API relay the per-token price is usually far below the official rate. This page lists every ChatGPT plan by region and the monthly relay cost of each GPT model at one fixed usage.',
    faqExtra: {
      q: 'Is ChatGPT Plus the same thing as the OpenAI API?',
      a: 'No. ChatGPT Plus is a subscription to the ChatGPT apps. The API is billed per token on a separate account. The numbers here compare their prices; they do not imply that one replaces the other for every use.',
    },
  },
  {
    key: 'gemini', name: 'Gemini', vendor: 'Google', provider: 'google', family: 'Gemini',
    title: 'Gemini Subscription vs API: {plans} Prices and Relay Cost',
    h1: 'Gemini subscription vs API: what {plans} cost against pay-as-you-go',
    intro: 'Google sells Gemini access to consumers through the Google AI plans (Plus, Pro and two Ultra tiers) and sells the Gemini models to developers per token. This page shows the Google AI plan prices by region next to the monthly cost of the Gemini models through AI API relays at a fixed usage.',
    faqExtra: {
      q: 'Which Gemini models does the relay cost cover?',
      a: 'Only the Gemini models present in hvoyai\'s relay leaderboard for the current measurement window. Models without a priced offer that passed its latest test are left out rather than estimated.',
    },
  },
];

/**
 * Comparison pages. Plans are referenced by slug (slugified English plan name).
 * `angle` is hand-written per page so no two comparison pages share their body
 * copy. A pair whose plan is missing from the data is skipped. b === 'api'
 * makes a subscription-vs-pay-as-you-go page for plan a.
 */
const PAIRS = [
  { a: 'claude-pro', b: 'claude-max-5x', angle: 'This is the first step up the Claude ladder. The "5x" in the name refers to usage, and the usage limit behind it is not in the data used here, so this page compares price: in the US, across regions, and against paying per token.' },
  { a: 'claude-max-5x', b: 'claude-max-20x', angle: 'Both are Claude Max plans with the same model access in hvoyai\'s plan data; the difference is the usage multiplier in the name and a doubled price. If the 5x tier is not enough, this is the only bigger Claude plan.' },
  { a: 'chatgpt-go', b: 'chatgpt-plus', angle: 'ChatGPT Go is OpenAI\'s low-cost tier and Plus is the long-standing standard plan. The gap is small in dollars but the regional spread is wide, so where you pay matters as much as which plan you pick.' },
  { a: 'chatgpt-plus', b: 'chatgpt-pro-100', angle: 'Moving from Plus to the $100 Pro tier is a fivefold price step. Hvoy AI\'s coding-plan comparison covers the usage side of this step; this page covers price by region and what the money would buy per token instead.' },
  { a: 'chatgpt-pro-100', b: 'chatgpt-pro-200', angle: 'The two middle Pro tiers. The $200 plan costs twice the $100 one in the US; outside the US the ratio moves with local pricing, which the regional rows below show.' },
  { a: 'chatgpt-pro-200', b: 'chatgpt-pro-500', angle: 'The top of the ChatGPT price ladder. At these prices the per-token alternative becomes a serious comparison, so the API cost rows matter more here than on the cheaper pairs.' },
  { a: 'google-ai-plus', b: 'google-ai-pro', angle: 'Google AI Plus is the entry plan and Google AI Pro the mainstream one. Both are bundles across Google products, so the Gemini part is only one piece of what the price pays for.' },
  { a: 'google-ai-pro', b: 'google-ai-ultra-200', angle: 'Google AI Pro against the full Google AI Ultra tier, the largest price step in Google\'s range. The question is whether the Ultra extras are worth the much higher price, and the per-token rows show what that money buys instead.' },
  { a: 'google-ai-ultra-100', b: 'google-ai-ultra-200', angle: 'Google sells two Ultra tiers. They are not offered in the same set of regions, so the region counts below are part of the comparison, not just the price.' },
  { a: 'claude-pro', b: 'chatgpt-plus', angle: 'The two flagship $20-class subscriptions. In the US they cost the same, so the useful differences are the regional prices and what each model family costs per token if you skip the subscription.' },
  { a: 'claude-pro', b: 'google-ai-pro', angle: 'Claude Pro against Google AI Pro: near-identical US prices, different regional pricing. The regional rows and the count of regions billed in US dollars show how differently the two price outside the US.' },
  { a: 'chatgpt-plus', b: 'google-ai-pro', angle: 'ChatGPT Plus against Google AI Pro. Both sit at about $20 in the US; the regional rows show which one is cheaper where you live.' },
  { a: 'claude-max-5x', b: 'chatgpt-pro-100', angle: 'The $100-class plans from Anthropic and OpenAI. Same US price; this page shows where each is cheaper and what $100 buys per token on each model family through relays.' },
  { a: 'claude-max-20x', b: 'chatgpt-pro-200', angle: 'The $200-class plans from Anthropic and OpenAI, bought mostly by heavy daily users. At this price the relay pay-as-you-go comparison is the main alternative to weigh.' },
  { a: 'claude-max-20x', b: 'google-ai-ultra-200', angle: 'Anthropic\'s top Claude plan against Google\'s top Google AI plan, both around $200 in the US. Google\'s plan bundles non-AI services; the comparison below covers price only.' },
  { a: 'chatgpt-pro-200', b: 'google-ai-ultra-200', angle: 'OpenAI\'s $200 Pro tier against Google AI Ultra. Regional prices differ more than the US prices suggest; the cheapest region for each is listed below.' },
  { a: 'claude-pro', b: 'api', angle: 'The most common version of the question: pay $20 a month for Claude Pro, or pay per token for Claude models through the API? The answer depends entirely on usage, so this page fixes one usage and shows the numbers.' },
  { a: 'claude-max-5x', b: 'api', angle: 'At $100 a month, Claude Max 5x competes with a meaningful amount of per-token usage. This page shows how much Claude usage the same money buys through AI API relays.' },
  { a: 'claude-max-20x', b: 'api', angle: 'Claude Max 20x is the most expensive Claude subscription. For heavy users, the per-token route through an AI API relay is the realistic alternative; here is what it costs at a fixed usage.' },
  { a: 'chatgpt-plus', b: 'api', angle: 'ChatGPT Plus or the GPT API? At $20 a month the subscription is cheap for chat, but per-token pricing for the GPT models through relays is low too. One fixed usage makes the two comparable.' },
  { a: 'chatgpt-pro-100', b: 'api', angle: 'ChatGPT Pro at $100 against per-token GPT usage. This page shows the GPT models\' monthly relay cost at a fixed usage and how many tokens $100 buys instead.' },
  { a: 'chatgpt-pro-200', b: 'api', angle: 'ChatGPT Pro 200 against per-token GPT usage through AI API relays, at one fixed monthly usage and with the implied official API cost for reference.' },
  { a: 'google-ai-pro', b: 'api', angle: 'Google AI Pro or the Gemini API? The plan is a Google bundle; the API is per token. This page fixes one usage and prices the Gemini models through relays against the plan.' },
];

/**
 * Coding plans featured on the home page and given their own /coding/<slug>/ page.
 * Each needs a live plan with a published price; a ref that disappears from the
 * data is skipped, not left as an empty page. Picked for search demand (hvoyai
 * GSC, 3 months to 2026-12-08) and so every seller with a priced plan is represented.
 */
const CODING_FEATURED = [
  'ollama/coding_plan/pro', 'opencode/token_plan/go', 'github/token_plan/pro', 'github/token_plan/pro_plus',
  'zhipu_intl/coding_plan/lite', 'zhipu_intl/coding_plan/pro', 'cursor/product_subscription/pro',
  'cursor/product_subscription/pro_plus', 'xiaomi_mimo/token_plan/lite', 'minimax/m_plan/go',
  'kimi/coding_plan/moderato', 'volcengine_ark/coding_plan/pro', 'tencent/token_plan/pro_token_plan',
  'aliyun_bailian/coding_plan/pro', 'huawei/token_plan/pro', 'stepfun/coding_plan/flash_pro',
];

/**
 * Coding-plan comparison pages, referenced by plan ref. `angle` is hand-written
 * per page so no two share their body copy. A pair whose plan is not live, or
 * has no published price on either side, is skipped. The four priority pairs
 * (ollama vs opencode, opencode go vs claude pro, ollama pro vs claude pro,
 * github copilot pro vs opencode go) lead; the rest are the pairs the data can
 * actually price.
 */
const CODING_PAIRS = [
  { a: 'ollama/coding_plan/pro', b: 'opencode/token_plan/go', angle: 'The pair people search for most. Both are coding plans rather than chat subscriptions: Ollama Pro is a flat monthly price with no published quota in the data, OpenCode Go publishes a first-month price and then a regular monthly price, also with no quota. This page compares the prices that are published and says so where they are not.' },
  { a: 'opencode/token_plan/go', b: 'anthropic_claude/product_subscription/pro', angle: 'OpenCode Go against Claude Pro, both in the same price band. One is a coding plan priced in one currency; the other is a subscription sold in dozens of regions. The quota side is thin: neither plan publishes an included quota in the data used here.' },
  { a: 'ollama/coding_plan/pro', b: 'anthropic_claude/product_subscription/pro', angle: 'Ollama Pro and Claude Pro carry the same published monthly price, so the useful differences are what each one publishes beyond the price: regions and a per-token alternative for Claude, models covered for Ollama, and no quota figure for either.' },
  { a: 'github/token_plan/pro', b: 'opencode/token_plan/go', angle: 'GitHub Copilot Pro against OpenCode Go. Copilot publishes an included credit quota; OpenCode Go publishes none. The prices are close, so the quota and the models covered are the part of the comparison the price alone cannot answer.' },
  { a: 'github/token_plan/pro', b: 'github/token_plan/pro_plus', angle: 'The two GitHub Copilot plans with published prices and published credit quotas. The step up in price comes with a step up in credits; both figures are official, so neither is marked as an estimate.' },
  { a: 'zhipu_intl/coding_plan/lite', b: 'zhipu_intl/coding_plan/pro', angle: 'The two Z.ai International coding plans with the widest price gap that the data prices in US dollars. Both publish credit quotas and an estimated weekly token range; the estimate is labelled as one.' },
  { a: 'zhipu_intl/coding_plan/pro', b: 'anthropic_claude/product_subscription/max_5x', angle: 'Z.ai International Pro against Claude Max 5x. One publishes a credit quota and an estimated token range; the other publishes a price in many regions and no quota. The page keeps those as separate facts instead of converting one into the other.' },
  { a: 'cursor/product_subscription/pro', b: 'anthropic_claude/product_subscription/pro', angle: 'Cursor Pro and Claude Pro at the same published monthly price. Cursor publishes no included quota in the data; Claude publishes regional prices and, through the relay data, a per-token alternative. Neither number is inferred from the other.' },
  { a: 'cursor/product_subscription/pro', b: 'cursor/product_subscription/pro_plus', angle: 'Cursor Pro against Cursor Pro+. The data has a price for each and a list of models covered, and no included quota for either, so the comparison stops at what is published.' },
  { a: 'xiaomi_mimo/token_plan/lite', b: 'xiaomi_mimo/token_plan/standard', angle: 'Xiaomi publishes both a yuan and a dollar price for these two token plans, plus a credit quota. The dollar figure is the one used for comparison; the yuan price is listed alongside it.' },
  { a: 'ollama/coding_plan/pro', b: 'openai_codex/product_subscription/plus', angle: 'Ollama Pro against ChatGPT Plus, the same published monthly price in the US. Plus has regional prices and a per-token alternative in the relay data; Ollama Pro has a list of models covered and no published quota.' },
  { a: 'kimi/coding_plan/andante', b: 'kimi/coding_plan/moderato', angle: 'Two Kimi coding-plan tiers. The data marks both as sold out, which the page says plainly, and both prices are in yuan with no published dollar price. Their quotas are estimated, so they are labelled as estimates.' },
  { a: 'volcengine_ark/coding_plan/lite', b: 'volcengine_ark/coding_plan/pro', angle: 'Volcengine Ark\'s two coding-plan tiers, both priced in yuan with a first-month price and a regular price. Availability is limited, and every quota figure in the data is an estimate, which is how the page presents them.' },
  { a: 'tencent/token_plan/lite_token_plan', b: 'tencent/token_plan/pro_token_plan', angle: 'Tencent Cloud\'s TokenHub token plan, lite against pro. Both are priced in yuan with no published dollar price, and both publish an official quota, so nothing on this page is estimated.' },
  { a: 'minimax/m_plan/go', b: 'minimax/m_plan/explore', angle: 'MiniMax\'s M Plan, Go against Explore. Both are priced in yuan with a monthly and a yearly price, and neither publishes an included quota, so the page compares price and models covered only.' },
  { a: 'aliyun_bailian/coding_plan/pro', b: 'aliyun_bailian/token_plan/pro', angle: 'Alibaba Cloud Model Studio\'s coding plan against its token plan, both at the pro tier and both priced in yuan. The coding plan publishes request quotas and estimated token quotas; the token plan publishes an official quota. Each is labelled for what it is.' },
  { a: 'huawei/token_plan/standard', b: 'huawei/token_plan/pro', angle: 'Huawei Cloud\'s token plan, standard against pro, priced in yuan. Availability is limited, and the included quotas are estimates, so the page says both.' },
  { a: 'stepfun/coding_plan/flash_plus', b: 'stepfun/coding_plan/flash_pro', angle: 'StepFun\'s Step Plan, Flash Plus against Flash Pro. Both publish a monthly, quarterly and yearly yuan price and an official quota, so the comparison needs no estimate.' },
  { a: 'zhipu/coding_plan/lite', b: 'zhipu/coding_plan/pro', angle: 'Zhipu\'s China coding plan, lite against pro, priced in yuan and sold only in China. Both publish official quotas, which are shown as published; the international Z.ai plans are a separate product with their own pages.' },
  { a: 'github/token_plan/pro', b: 'openai_codex/product_subscription/plus', angle: 'GitHub Copilot Pro against ChatGPT Plus. Copilot is the cheaper of the two and publishes a credit quota; Plus is a subscription with regional prices and a per-token alternative. The page keeps the credit quota and the token price as separate figures.' },
];

const HOME = {
  title: 'AI Subscription vs API Cost: Claude, ChatGPT and Gemini Plans Compared',
  h1: 'AI subscription vs API: official plans against AI API relay pay-as-you-go',
  description: (n) => `Claude, ChatGPT and Google AI plan prices from ${n.regions} regions next to the monthly cost of the same models through AI API relays at ${USAGE_TEXT}. ${n.plans} plans, ${n.pairs} comparisons, updated daily.`,
};

// =============================================================== DATA

const readJson = (f) => JSON.parse(fs.readFileSync(path.join(REF, f), 'utf8'));
const boards = readJson('model-leaderboards.json');
const details = readJson('relay-site-details.json');
const planData = Object.fromEntries(PRODUCTS.map((p) => [p.key, readJson(`official-plans-${p.key}.json`)]));
const coding = loadCodingPlans(REF);

const usFx = planData.chatgpt.items.find((i) => i.countryCode === 'US' && i.currencyCode === 'USD' && i.channelSlug === 'web_direct' && i.fxValid && i.fxRateToCny > 0);
if (!usFx) throw new Error('no USD→CNY rate in official-plans-chatgpt.json');
const RATE = usFx.fxRateToCny;
const FX_DATE = usFx.fxDate;

const shanghaiDate = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
/** lastmod / dateModified / "Data updated": UTC date of the relay dataset build. */
const DATA_DATE = boards.generatedAt.slice(0, 10);
const WINDOW = { from: shanghaiDate(boards.measurementWindow.from), to: shanghaiDate(boards.measurementWindow.to) };

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const nonPartner = (slug, name) => NON_PARTNER.some((b) => slug.toLowerCase().includes(b.replace('.', '')) || String(name).toLowerCase().includes(b));

const money = (v, sym) => sym + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const F = {
  usd: (v) => money(v, '$'),
  cny: (v) => money(v, '¥'),
  local: (i) => `${i.currencyCode} ${Number(i.priceAmount).toLocaleString('en-US', { maximumFractionDigits: 2 })}`,
  tok: (m) => `${m >= 100 ? Math.round(m).toLocaleString('en-US') : m.toFixed(1)}M`,
  times: (r) => `${r.toFixed(r >= 10 ? 0 : 1)}×`,
};
/** USD value of one monthly price row: exact when billed in USD, else hvoyai's CNY figure at the US rate. */
const usdOf = (i) => (i.currencyCode === 'USD' ? i.priceAmount : i.normalizedMonthlyCny / RATE);

// ---- plans
const PLANS = [];
let plansVerified = '';
for (const prod of PRODUCTS) {
  const j = planData[prod.key];
  for (const pl of j.plans) {
    if (pl.billingPeriod !== 'monthly' || pl.equivalentMonths !== 1) continue;
    const ok = j.items.filter((i) => i.planId === pl.planId && i.status === 'available' && i.fxValid && !i.isStale && i.normalizedMonthlyCny > 0);
    const web = ok.filter((i) => i.channelSlug === 'web_direct');
    if (!web.length) continue;
    const app = ok.filter((i) => i.channelSlug === 'app_store');
    for (const i of ok) if (i.verifiedAt && i.verifiedAt > plansVerified) plansVerified = i.verifiedAt;
    const byUsd = [...web].sort((x, y) => usdOf(x) - usdOf(y) || x.countryCode.localeCompare(y.countryCode));
    PLANS.push({
      slug: slugify(pl.planName.en), key: pl.planKey, product: prod.key, name: pl.planName.en,
      web, app, us: web.find((i) => i.countryCode === 'US') ?? null, usApp: app.find((i) => i.countryCode === 'US') ?? null,
      cheapest: byUsd[0], dearest: byUsd[byUsd.length - 1], medUsd: median(web.map(usdOf)),
      usdBilled: web.filter((i) => i.currencyCode === 'USD').length,
      hv: `${HVEN}/official-plans/${prod.key}/${pl.planKey}/`,
    });
  }
}
PLANS.sort((a, b) => PRODUCTS.findIndex((p) => p.key === a.product) - PRODUCTS.findIndex((p) => p.key === b.product) || (a.us ? usdOf(a.us) : 1e9) - (b.us ? usdOf(b.us) : 1e9));
const PLANS_DATE = plansVerified.slice(0, 10);
const planBySlug = Object.fromEntries(PLANS.map((p) => [p.slug, p]));
const plansOf = (key) => PLANS.filter((p) => p.product === key);
const LIVE = PRODUCTS.filter((p) => plansOf(p.key).length);
const productOf = (key) => PRODUCTS.find((p) => p.key === key);
const planUsd = (p) => (p.us ? usdOf(p.us) : null);

// ---- relay family costs
const det = new Map();
for (const [slug, s] of Object.entries(details.sites)) for (const m of s.models ?? []) det.set(`${slug}|${m.modelSlug}|${m.channel}`, m);
const MODELS = [];
for (const m of Object.values(boards.models)) {
  if (NON_TEXT_MODELS.includes(m.slug)) continue;
  const prod = PRODUCTS.find((p) => p.provider === String(m.provider).toLowerCase());
  if (!prod) continue;
  const rows = [];
  for (const o of m.offers) {
    if (!o.price || nonPartner(o.siteSlug, o.siteName)) continue;
    const d = det.get(`${o.siteSlug}|${m.slug}|${o.channel}`);
    if (d?.lastTestResult !== 'pass') continue;
    rows.push({ site: o.siteSlug, in: o.price.input, out: o.price.output, rIn: d.officialPriceRatio?.input ?? null, rOut: d.officialPriceRatio?.output ?? null });
  }
  if (!rows.length) continue;
  const costs = rows.map((r) => r.in * USAGE.inM + r.out * USAGE.outM);
  const offIn = median(rows.filter((r) => r.rIn > 0).map((r) => r.in / r.rIn));
  const offOut = median(rows.filter((r) => r.rOut > 0).map((r) => r.out / r.rOut));
  const round2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
  const oi = round2(offIn); const oo = round2(offOut);
  const low = Math.min(...costs); const med = median(costs);
  const name = /gpt|gemini|claude/i.test(m.name) ? m.name : `${prod.family} ${m.name}`;
  MODELS.push({
    slug: m.slug, name, product: prod.key, n: rows.length, stations: new Set(rows.map((r) => r.site)).size,
    low, med, offIn: oi, offOut: oo, official: oi != null && oo != null ? oi * USAGE.inM + oo * USAGE.outM : null,
    hv: `${HVEN}/leaderboard/${m.slug}/`,
  });
}
MODELS.sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
const familyOf = (key) => MODELS.filter((m) => m.product === key);
const refModel = (key) => familyOf(key)[0] ?? null;

// ---- comparisons
const VS = PAIRS.filter((x) => planBySlug[x.a] && planUsd(planBySlug[x.a]) != null
  && (x.b === 'api' ? refModel(planBySlug[x.a].product) : planBySlug[x.b] && planUsd(planBySlug[x.b]) != null))
  .map((x) => ({ ...x, slug: `${x.a}-vs-${x.b}`, url: `/vs/${x.a}-vs-${x.b}/`, compare: x.b === 'api' ? null : LINKS.compare[`${x.a}|${x.b}`] ?? null }));
const vsName = (v) => `${planBySlug[v.a].name} vs ${v.b === 'api' ? 'API' : planBySlug[v.b].name}`;
const vsOf = (slug) => VS.filter((v) => v.a === slug || v.b === slug);
const vsOfProduct = (key) => VS.filter((v) => planBySlug[v.a].product === key || (v.b !== 'api' && planBySlug[v.b].product === key));

// ---- coding plans (hvoyai/awesome-ai-api coding-plans.json)
/** A coding plan joined to the official subscription it restates, when one exists. */
const OFFICIAL_OF = {};
for (const [key, j] of Object.entries(planData)) {
  for (const pl of j.plans) {
    const slug = slugify(pl.planName.en);
    if (planBySlug[slug]) OFFICIAL_OF[`${key}/${pl.planKey}`] = planBySlug[slug];
  }
}
const codingOfficial = (cp) => {
  const m = /^(anthropic_claude|openai_codex)\/product_subscription\/([a-z0-9_]+)$/.exec(cp.ref);
  if (!m) return null;
  const key = `${m[1] === 'anthropic_claude' ? 'claude' : 'chatgpt'}/${m[2].replaceAll('_', '-')}-monthly`;
  return OFFICIAL_OF[key] ?? OFFICIAL_OF[key.replace(/-monthly$/, '')] ?? null;
};
const codingFullName = (cp) => {
  const base = cp.planName.toLowerCase().startsWith(cp.provider.toLowerCase()) ? cp.planName : `${cp.provider} ${cp.planName}`;
  const same = coding.live.filter((c) => c.provider === cp.provider && c.planName === cp.planName);
  return same.length > 1 ? `${base} (${cp.productName})` : base;
};
const CODING = coding.live.map((cp) => ({ ...cp, name: codingFullName(cp), official: codingOfficial(cp) }));
const codingByRef = Object.fromEntries(CODING.map((c) => [c.ref, c]));
const codingBySlug = Object.fromEntries(CODING.map((c) => [c.slug, c]));
const priced = (cp) => headlinePrice(cp) != null;
const codingGroups = () => {
  const groups = new Map();
  for (const cp of CODING) {
    const g = groups.get(cp.url) ?? { url: cp.url, provider: cp.provider, productName: cp.productName, plans: [] };
    g.plans.push(cp);
    groups.set(cp.url, g);
  }
  return [...groups.values()].sort((a, b) => a.provider.localeCompare(b.provider) || a.productName.localeCompare(b.productName));
};
const FEATURED = CODING_FEATURED.map((r) => codingByRef[r]).filter((cp) => cp && priced(cp));
const CODING_VERIFIED = CODING.map((c) => c.lastVerifiedAt).sort().at(-1);

const CVS = CODING_PAIRS.filter((x) => codingByRef[x.a] && codingByRef[x.b] && (priced(codingByRef[x.a]) || priced(codingByRef[x.b])))
  .map((x) => ({ ...x, slug: `${codingByRef[x.a].slug}-vs-${codingByRef[x.b].slug}`, url: `/vs/${codingByRef[x.a].slug}-vs-${codingByRef[x.b].slug}/`, compare: codingCompareUrl(x.a, x.b) }));
const cvName = (v) => `${codingByRef[v.a].name} vs ${codingByRef[v.b].name}`;
const cvOf = (ref) => CVS.filter((v) => v.a === ref || v.b === ref);

const REGION_COUNT = new Set(PLANS.flatMap((p) => p.web.map((i) => i.countryCode))).size;
const TOT = { plans: PLANS.length, regions: REGION_COUNT, pairs: VS.length, models: MODELS.length, products: LIVE.length };

// ---- fact registry: every number a crawler could cross-check is emitted through fact()
const FACTS = new Map();
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fact = (key, value) => {
  const v = String(value);
  if (FACTS.has(key) && FACTS.get(key) !== v) throw new Error(`fact ${key} rendered as "${FACTS.get(key)}" and "${v}"`);
  FACTS.set(key, v);
  return `<span data-fact="${key}">${esc(v)}</span>`;
};
const P = {
  us: (p) => fact(`us:${p.slug}`, F.usd(planUsd(p))),
  usApp: (p) => (p.usApp ? fact(`usapp:${p.slug}`, F.usd(usdOf(p.usApp))) : 'not sold'),
  cheap: (p) => fact(`cheap:${p.slug}`, F.usd(usdOf(p.cheapest))),
  cheapC: (p) => fact(`cheapc:${p.slug}`, p.cheapest.countryName.en),
  cheapL: (p) => fact(`cheapl:${p.slug}`, F.local(p.cheapest)),
  regions: (p) => fact(`regions:${p.slug}`, p.web.length),
  usdReg: (p) => fact(`usdreg:${p.slug}`, p.usdBilled),
  med: (p) => fact(`medreg:${p.slug}`, F.usd(p.medUsd)),
};
const M = {
  low: (m) => fact(`low:${m.slug}`, F.usd(m.low / RATE)),
  med: (m) => fact(`med:${m.slug}`, F.usd(m.med / RATE)),
  off: (m) => (m.official == null ? 'n/a' : fact(`off:${m.slug}`, F.usd(m.official / RATE))),
  n: (m) => fact(`n:${m.slug}`, m.n),
  st: (m) => fact(`st:${m.slug}`, m.stations),
  lowCny: (m) => fact(`lowcny:${m.slug}`, F.cny(m.low)),
  medCny: (m) => fact(`medcny:${m.slug}`, F.cny(m.med)),
};
/** What the plan's US price buys at model m's median relay cost, scaled from the fixed usage. */
const buys = (p, m) => {
  const r = planUsd(p) / (m.med / RATE);
  return fact(`buy:${p.slug}:${m.slug}`, `${F.tok(USAGE.inM * r)} input + ${F.tok(USAGE.outM * r)} output tokens`);
};
const usdText = (v) => F.usd(v);
/** The one figure a coding plan shows as its price: published USD, else the local monthly price, else "—". */
const codingPriceText = (cp) => {
  const h = headlinePrice(cp);
  if (!h) return '—';
  if (h.usd != null) return usdText(h.usd);
  return h.text;
};
const CP = {
  price: (cp) => fact(`cp:${cp.slug}`, codingPriceText(cp)),
  quota: (cp) => fact(`cq:${cp.slug}`, quotaLines(cp).join('; ') || 'not published'),
  prices: (cp) => fact(`cpr:${cp.slug}`, priceLines(cp).join('; ') || 'not published'),
  models: (cp) => fact(`cm:${cp.slug}`, cp.modelsCovered.length),
  status: (cp) => fact(`cs:${cp.slug}`, STATUS_LABEL[cp.status] ?? cp.status),
};

// =============================================================== RENDER HELPERS

const abs = (u) => SITE + u;
const ld = (graph) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')}</script>`;
const HVORG = { '@type': 'Organization', name: 'Hvoy AI', url: `${HVEN}/` };
const pageNode = (pg, type = 'WebPage') => ({
  '@type': type, '@id': `${abs(pg.url)}#page`, url: abs(pg.url), name: pg.title, description: pg.description,
  inLanguage: 'en', dateModified: DATA_DATE, isPartOf: { '@id': `${SITE}/#site` },
});
const crumbsNode = (trail) => ({
  '@type': 'BreadcrumbList',
  itemListElement: trail.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(url) })),
});
const faqNode = (faq) => ({
  '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
});
const datasetNode = (name, description, url) => ({
  '@type': 'Dataset', name, description, url: abs(url), creator: HVORG, dateModified: DATA_DATE, inLanguage: 'en',
  temporalCoverage: `${WINDOW.from}/${WINDOW.to}`, isAccessibleForFree: true,
  variableMeasured: ['official subscription price per month', `relay pay-as-you-go cost for ${USAGE_TEXT}`],
});
const productNode = (p) => ({
  '@type': 'Product', name: p.name, brand: { '@type': 'Brand', name: productOf(p.product).vendor },
  description: `${p.name} monthly subscription, official web price in the United States.`,
  offers: { '@type': 'Offer', price: planUsd(p).toFixed(2), priceCurrency: 'USD', areaServed: 'US', url: p.us.purchaseUrl || p.hv },
});
const itemList = (name, items) => ({
  '@type': 'ItemList', name, numberOfItems: items.length,
  itemListElement: items.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, url: abs(u) })),
});

/** FAQ text is plain text; HTML answers are produced by escaping, so markup and JSON-LD always match. */
const faqHtml = (faq, heading = 'Questions and answers') => `<section id="faq"><h2>${esc(heading)}</h2>\n${faq.map(([q, a]) => `<details class="q"><summary><h3>${esc(q)}</h3></summary><p>${esc(a)}</p></details>`).join('\n')}\n</section>`;

const NAV = () => [['/', 'Home'], ...LIVE.map((p) => [`/${p.key}/`, `${p.name} plans`]), ['/coding/', 'Coding plans'], ['/vs/', 'All comparisons'], ['/method/', 'Method']];

const stamp = () => `<p class="stamp">Data updated: <time datetime="${DATA_DATE}">${DATA_DATE}</time> · subscription prices verified ${PLANS_DATE} · relay prices from the ${WINDOW.from} to ${WINDOW.to} window (Asia/Shanghai)</p>`;
const assumption = () => `<p class="assume" id="assumption"><strong>Usage assumption.</strong> Every relay cost on this page is for ${USAGE_TEXT} on one model, priced at AI API relay offers that passed their latest test in hvoyai's data. Dollar figures use ¥${RATE} per $1 (rate dated ${FX_DATE}). Your own usage will differ; the <a href="/method/">cost method</a> explains how to rescale.</p>`;

const layout = (pg) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(pg.title)} | ${BRAND}</title>
<meta name="description" content="${esc(pg.description)}">
<link rel="canonical" href="${abs(pg.url)}">
<meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large">
<link rel="alternate" hreflang="en" href="${abs(pg.url)}">
<link rel="alternate" hreflang="x-default" href="${abs(pg.url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${BRAND}">
<meta property="og:title" content="${esc(pg.title)}">
<meta property="og:description" content="${esc(pg.description)}">
<meta property="og:url" content="${abs(pg.url)}">
<meta property="og:image" content="${SITE}/og-image.svg">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${esc(pg.title)}">
<meta name="twitter:description" content="${esc(pg.description)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/styles.css">
${ld(pg.graph)}
<script data-analytics="baidu-tongji">
var _hmt = _hmt || [];
(function() {
  var hm = document.createElement("script");
  hm.src = "https://hm.baidu.com/hm.js?a9d02f3b19c60a441eecaf658a376ab5";
  var s = document.getElementsByTagName("script")[0];
  s.parentNode.insertBefore(hm, s);
})();
</script>
</head>
<body>
<header class="masthead"><a class="brand" href="/">Plan<span>Versus</span></a>
<nav aria-label="Main">${NAV().map(([u, t]) => `<a href="${u}"${u === pg.url ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav></header>
<main>
${pg.trail ? `<nav class="crumbs" aria-label="Breadcrumb">${pg.trail.map(([n, u], i) => (i === pg.trail.length - 1 ? `<span>${esc(n)}</span>` : `<a href="${u}">${esc(n)}</a>`)).join(' / ')}</nav>\n` : ''}<h1>${esc(pg.h1)}</h1>
${stamp()}
${pg.body}
</main>
<footer>
<p class="note"><strong>Unpublished figures stay unpublished.</strong> Where a coding plan has no published price, ${BRAND} shows "—" and says the price is not published. A quota marked estimated in Hvoy AI's data is labelled "estimated" wherever it appears. ${BRAND} adds no figure of its own.</p>
<p>Sources: subscription prices from Hvoy AI's official-plans data (hvoyai.com); coding plan prices and quotas from Hvoy AI's <a href="${LINKS.codingPlansHub}">coding plan data</a> (hvoyai.com); AI API relay prices and latest test results from Hvoy AI's open relay dataset (hvoyai.com, hvoyai/awesome-ai-api). ${BRAND} is an independent comparison built on that data; for live relay rankings see <a href="${HVEN}/">Hvoy AI in English</a>.</p>
</footer>
</body>
</html>
`;

const td = (label, html, cls = '') => `<td data-label="${esc(label)}"${cls ? ` class="${cls}"` : ''}>${html}</td>`;
const table = (caption, head, rows, cls = '') => `<div class="table-wrap"><table${cls ? ` class="${cls}"` : ''}><caption>${caption}</caption>
<thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead>
<tbody>
${rows.join('\n')}
</tbody></table></div>`;

const PLAN_HEAD = ['Plan', 'US price / month', 'US App Store', 'Cheapest region (web)', 'Price there', '≈ USD there', 'Regions priced', 'Billed in USD', 'Regional detail'];
const planRow = (p) => `<tr data-plan="${p.slug}"><th scope="row">${esc(p.name)}</th>${[
  td(PLAN_HEAD[1], P.us(p), 'num'), td(PLAN_HEAD[2], P.usApp(p), 'num'), td(PLAN_HEAD[3], P.cheapC(p)), td(PLAN_HEAD[4], P.cheapL(p), 'num'),
  td(PLAN_HEAD[5], P.cheap(p), 'num'), td(PLAN_HEAD[6], P.regions(p), 'num'), td(PLAN_HEAD[7], P.usdReg(p), 'num'),
  td(PLAN_HEAD[8], `<a href="${p.hv}">${esc(p.name)} prices on Hvoy AI</a>`),
].join('')}</tr>`;
const planTable = (plans, caption) => table(caption, PLAN_HEAD, plans.map(planRow));

const MODEL_HEAD = ['Model', 'Passing offers', 'Relays', 'Lowest relay cost / month', 'Median relay cost / month', 'Official API (implied) / month', 'Relay board'];
const modelRow = (m, extra = []) => `<tr data-model="${m.slug}"><th scope="row">${esc(m.name)}</th>${[
  td(MODEL_HEAD[1], M.n(m), 'num'), td(MODEL_HEAD[2], M.st(m), 'num'), td(MODEL_HEAD[3], `${M.low(m)} <small>(${M.lowCny(m)})</small>`, 'num'),
  td(MODEL_HEAD[4], `${M.med(m)} <small>(${M.medCny(m)})</small>`, 'num'), td(MODEL_HEAD[5], M.off(m), 'num'),
  td(MODEL_HEAD[6], `<a href="${m.hv}">${esc(m.name)} AI API relay board on Hvoy AI</a>`), ...extra,
].join('')}</tr>`;
const modelTable = (models, caption) => table(caption, MODEL_HEAD, models.map((m) => modelRow(m)));

const CODING_HEAD = ['Coding plan', 'Published price / month', 'Included quota', 'Models covered', 'Status', 'Detail'];
const codingRow = (cp) => `<tr data-coding="${cp.slug}"><th scope="row">${esc(cp.name)}</th>${[
  td(CODING_HEAD[1], CP.price(cp), 'num'), td(CODING_HEAD[2], CP.quota(cp)), td(CODING_HEAD[3], CP.models(cp), 'num'),
  td(CODING_HEAD[4], CP.status(cp)), td(CODING_HEAD[5], `<a href="/coding/${cp.slug}/">${esc(cp.name)} detail</a>`),
].join('')}</tr>`;
const codingTable = (plans, caption) => table(caption, CODING_HEAD, plans.map(codingRow));

const regionList = (plans) => {
  const codes = [...SHOW_REGIONS];
  for (const p of plans) if (!codes.includes(p.cheapest.countryCode)) codes.push(p.cheapest.countryCode);
  return codes.filter((c) => plans.some((p) => p.web.some((i) => i.countryCode === c)));
};
const regionTable = (plans, caption) => {
  const codes = regionList(plans);
  const nameOf = (c) => plans.flatMap((p) => p.web).find((i) => i.countryCode === c).countryName.en;
  const rows = codes.map((c) => `<tr data-region="${c}"><th scope="row">${esc(nameOf(c))}</th>${plans.map((p) => {
    const i = p.web.find((x) => x.countryCode === c);
    const cheapest = p.cheapest.countryCode === c;
    return td(p.name, i ? `${esc(F.local(i))} <small>≈ ${F.usd(usdOf(i))}</small>${cheapest ? ' <em>cheapest</em>' : ''}` : 'not listed', 'num');
  }).join('')}</tr>`);
  return table(caption, ['Region', ...plans.map((p) => esc(p.name))], rows);
};

const vsLink = (v) => `<a href="${v.url}">${esc(vsName(v))}</a>`;
const vsList = (list) => `<ul class="vs-list">\n${list.map((v) => `<li>${vsLink(v)} <span class="muted">${v.b === 'api' ? `${F.usd(planUsd(planBySlug[v.a]))} a month vs per-token` : `${F.usd(planUsd(planBySlug[v.a]))} vs ${F.usd(planUsd(planBySlug[v.b]))} a month in the US`}</span></li>`).join('\n')}\n</ul>`;
const vsListCoding = (list) => `<ul class="vs-list">\n${list.map((v) => `<li><a href="${v.url}">${esc(cvName(v))}</a> <span class="muted">${codingPriceText(codingByRef[v.a])} vs ${codingPriceText(codingByRef[v.b])} / month</span></li>`).join('\n')}\n</ul>`;
const cta = (links) => `<p class="cta-row">${links.map(([u, t], i) => `<a href="${u}" class="${i ? 'cta alt' : 'cta'}">${esc(t)}</a>`).join(' ')}</p>`;
const answer = (html) => `<div class="answer" id="summary">${html}</div>`;
const pct = (x) => `${Math.round(x * 100)}%`;

// =============================================================== PAGES

const PAGES = [];
const usdP = (p) => F.usd(planUsd(p));
const lowM = (m) => F.usd(m.low / RATE);
const medM = (m) => F.usd(m.med / RATE);
const offM = (m) => (m.official == null ? null : F.usd(m.official / RATE));
const buysText = (p, m) => { const r = planUsd(p) / (m.med / RATE); return `${F.tok(USAGE.inM * r)} input + ${F.tok(USAGE.outM * r)} output tokens`; };
const planList = (key) => plansOf(key).map((p) => p.name.replace(new RegExp(`^${productOf(key).name} |^Google AI `), '')).join(', ');
/** The plan featured for each product on the home page: the first plan priced at $15 or more in the US. */
const featured = (key) => plansOf(key).find((p) => planUsd(p) >= 15) ?? plansOf(key)[0];

// ---- home
{
  const feats = LIVE.map((p) => featured(p.key)).filter(Boolean);
  const lines = feats.map((p) => {
    const m = refModel(p.product);
    return m ? `<li>${esc(p.name)}: ${P.us(p)} a month in the US. ${esc(m.name)} through AI API relays: ${M.low(m)} to ${M.med(m)} a month (lowest to median offer).</li>` : `<li>${esc(p.name)} costs ${P.us(p)} a month in the US.</li>`;
  });
  const faq = [
    ['Is an AI subscription cheaper than paying for the API?', `It depends on how much you use. At ${USAGE_TEXT}, ${feats.map((p) => refModel(p.product) && `${refModel(p.product).name} costs ${medM(refModel(p.product))} a month at the median AI API relay price, against ${usdP(p)} for ${p.name}`).filter(Boolean).join('; ')}. Below that usage the per-token route costs proportionally less; above it, more.`],
    ['What usage does PlanVersus assume?', `${USAGE.inM} million input tokens and ${USAGE.outM} million output tokens a month on one model. It is a fixed reference point, not a measurement of typical use. Relay costs scale linearly, so half the usage costs half as much.`],
    ['Where do the prices come from?', `Subscription prices are Hvoy AI's official-plans data for ${TOT.regions} regions, verified ${PLANS_DATE}. Relay prices come from Hvoy AI's open relay dataset for the ${WINDOW.from} to ${WINDOW.to} window. Only relay offers that passed their latest test count.`],
    ['Why do some coding plans show "—" for the price?', 'The seller has not published a price in the data. PlanVersus shows "—" and says the price is not published rather than guess one. A plan marked free is shown as $0.00, which is a published price, not a missing one.'],
    ['Why are some quotas marked "estimated"?', 'Hvoy AI marks a quota as estimated when it is derived rather than copied from the seller\'s own wording. PlanVersus repeats that mark on every such figure and never drops it.'],
    ['What is an AI API relay?', 'An AI API relay resells access to model APIs such as Claude, GPT and Gemini, billed per token and usually below the official rate. Hvoy AI monitors relays independently and publishes their prices and latest test results.'],
  ];
  const url = '/';
  const title = HOME.title;
  const description = HOME.description(TOT);
  const body = `${answer(`<p>${TOT.plans} official plans against AI API relay pay-as-you-go at ${USAGE_TEXT}:</p><ul>${lines.join('')}</ul>`)}
${cta([[LINKS.compareHub, 'Coding plan comparisons on Hvoy AI'], [LINKS.leaderboardHub, 'AI API relay rankings on Hvoy AI']])}
${assumption()}
<section id="plans"><h2>All ${TOT.plans} plans: official monthly price</h2>
<p>Official web prices for every monthly Claude, ChatGPT and Google AI plan in Hvoy AI's data. "Cheapest region" is the lowest web price after conversion to US dollars.</p>
${planTable(PLANS, `Official monthly subscription prices, ${TOT.plans} plans, verified ${PLANS_DATE}`)}
<p>Per-product detail: ${LIVE.map((p) => `<a href="/${p.key}/">${p.name} subscription vs API</a>`).join(', ')}.</p>
</section>
<section id="coding"><h2>Coding plans: published price and included quota</h2>
<p>${CODING.length} coding plans from ${coding.sellers} sellers, with the price and quota each one publishes. "—" means the seller has not published a price; a quota marked estimated is one Hvoy AI derived rather than copied from the seller. The ${FEATURED.length} plans below are the ones people compare most; <a href="/coding/">every coding plan</a> lists the rest.</p>
${codingTable(FEATURED, `Coding plan prices and quotas, ${FEATURED.length} of ${CODING.length} plans, verified up to ${CODING_VERIFIED}`)}
</section>
<section id="relay"><h2>Pay-as-you-go: monthly AI API relay cost at the fixed usage</h2>
<p>What ${USAGE_TEXT} costs on each model through AI API relays: the lowest and the median offer that passed its latest test, and the implied official API rate for reference.</p>
${modelTable(MODELS, `Monthly AI API relay cost for ${USAGE_TEXT}, ${TOT.models} models, window ${WINDOW.from} to ${WINDOW.to}`)}
</section>
<section id="compare"><h2>${TOT.pairs} plan comparisons</h2>
<h3>Plan against plan</h3>
${vsList(VS.filter((v) => v.b !== 'api'))}
<h3>Subscription against API</h3>
${vsList(VS.filter((v) => v.b === 'api'))}
<h3>Coding plan against coding plan</h3>
${vsListCoding(CVS)}
<p>Every comparison in one table: <a href="/vs/">all plan comparisons</a>.</p>
</section>
<section id="read"><h2>How to read these numbers</h2>
<p>A subscription is a flat monthly price for an app with usage limits the provider sets. An API is billed per token. The two only become comparable at a stated usage, so every relay cost here is for the same ${USAGE_TEXT}. The "buys about" figures turn a plan's price into tokens at the median relay price, which is the fairest single number for "what else could this money do".</p>
<p>The lowest relay offer is a floor; the median is closer to what a typical relay charges. The implied official API rate is derived from each relay's published share of the official price and is shown only for reference. See <a href="/method/">how PlanVersus computes costs</a> for the formulas.</p>
</section>
${faqHtml(faq)}`;
  PAGES.push({
    url, title, description, h1: HOME.h1, body,
    graph: [
      { '@type': 'WebSite', '@id': `${SITE}/#site`, url: `${SITE}/`, name: BRAND, inLanguage: 'en', description },
      pageNode({ url, title, description }, 'CollectionPage'),
      itemList('Subscription plans compared', PLANS.map((p) => [p.name, `/${p.product}/`])),
      datasetNode('Official AI subscription prices and AI API relay costs', description, url),
      faqNode(faq),
    ],
  });
}

// ---- product pages
for (const prod of LIVE) {
  const plans = plansOf(prod.key);
  const fam = familyOf(prod.key);
  const ref = refModel(prod.key);
  const url = `/${prod.key}/`;
  const names = planList(prod.key);
  const title = prod.title.replace('{plans}', names);
  const cheapestPlan = plans[0];
  const description = `${prod.name} plans (${names}) from ${usdP(plans[0])} to ${usdP(plans[plans.length - 1])} a month in the US, prices in ${TOT.regions} regions, and the monthly AI API relay cost of ${fam.length} ${prod.family} models at ${USAGE_TEXT}.`;
  const faq = [
    [`How much do ${prod.name} plans cost?`, `In the US: ${plans.map((p) => `${p.name} ${usdP(p)}`).join(', ')} a month (official web prices, verified ${PLANS_DATE}). The cheapest web price for ${cheapestPlan.name} is in ${cheapestPlan.cheapest.countryName.en}: ${F.local(cheapestPlan.cheapest)}, about ${F.usd(usdOf(cheapestPlan.cheapest))}.`],
    ...(ref ? [[`Is ${featured(prod.key).name} cheaper than the ${prod.family} API?`, `At ${USAGE_TEXT}, ${ref.name} costs ${lowM(ref)} to ${medM(ref)} a month through AI API relays (lowest to median passing offer)${ref.official != null ? ` and about ${offM(ref)} at the implied official API rate` : ''}. ${featured(prod.key).name} costs ${usdP(featured(prod.key))}, which buys about ${buysText(featured(prod.key), ref)} at the median relay price.`]] : []),
    [`Which ${prod.family} models are in the relay cost table?`, fam.length ? `${fam.map((m) => m.name).join(', ')}: the ${prod.family} models with at least one priced AI API relay offer that passed its latest test in the ${WINDOW.from} to ${WINDOW.to} window.` : `None in the current window.`],
    [prod.faqExtra.q, prod.faqExtra.a],
  ];
  const buyRows = ref ? plans.map((p) => `<tr data-buy="${p.slug}"><th scope="row">${esc(p.name)}</th>${td('US price / month', P.us(p), 'num')}${td(`Buys at the median ${ref.name} relay price`, buys(p, ref), 'num')}${td('Share of the fixed usage', pct(planUsd(p) / (ref.med / RATE)), 'num')}</tr>`) : [];
  const body = `${answer(`<p>${esc(prod.name)} has ${plans.length} monthly plans in Hvoy AI's data. In the US: ${plans.map((p) => `${esc(p.name)} ${P.us(p)}`).join(', ')} a month. The cheapest web price for ${esc(cheapestPlan.name)} is in ${P.cheapC(cheapestPlan)} (${P.cheapL(cheapestPlan)}, about ${P.cheap(cheapestPlan)}).${ref ? ` Through AI API relays, ${esc(ref.name)} costs ${M.low(ref)} to ${M.med(ref)} a month at ${USAGE_TEXT}${ref.official != null ? `, against ${M.off(ref)} at the implied official API rate` : ''}.` : ''}</p>`)}
${cta([[`${HVEN}/official-plans/${prod.key}/`, `${prod.name} official plan prices on Hvoy AI`], ...(LINKS.codingPlanProduct[prod.key] ? [[LINKS.codingPlanProduct[prod.key], `${prod.name} plan quotas on Hvoy AI`]] : [])])}
${assumption()}
<p>${esc(prod.intro)}</p>
<section id="plans"><h2>${esc(prod.name)} plans: official monthly price</h2>
${planTable(plans, `${prod.name} official monthly prices, verified ${PLANS_DATE}`)}
</section>
<section id="regions"><h2>${esc(prod.name)} prices in selected regions</h2>
<p>Local web price and its US-dollar equivalent in ${regionList(plans).length} regions, including the cheapest region for each plan. Every region with a price (${Math.max(...plans.map((p) => p.web.length))} for ${esc(prod.name)}) is on Hvoy AI's <a href="${HVEN}/official-plans/${prod.key}/">${esc(prod.name)} regional price page</a>.</p>
${regionTable(plans, `${prod.name} web prices by region (local currency, ≈ USD), verified ${PLANS_DATE}`)}
</section>
<section id="relay"><h2>${esc(prod.family)} models through AI API relays</h2>
${fam.length ? `<p>Monthly cost of ${USAGE_TEXT} on each ${esc(prod.family)} model. ${ref ? `${esc(ref.name)} has the most passing offers and is the reference model for this product's comparisons.` : ''}</p>
${modelTable(fam, `Monthly AI API relay cost of ${prod.family} models for ${USAGE_TEXT}, window ${WINDOW.from} to ${WINDOW.to}`)}` : `<p>No ${esc(prod.family)} model has a priced AI API relay offer that passed its latest test in this window.</p>`}
</section>
${ref ? `<section id="buys"><h2>What each ${esc(prod.name)} plan's price buys per token</h2>
<p>Each plan's US price converted into ${esc(ref.name)} tokens at the median relay price, in the same ${USAGE.inM}:${USAGE.outM} input-to-output mix as the usage assumption.</p>
${table(`${prod.name} plan prices expressed as ${ref.name} relay tokens`, ['Plan', 'US price / month', `Buys at the median ${esc(ref.name)} relay price`, 'Share of the fixed usage'], buyRows)}
</section>` : ''}
<section id="compare"><h2>${esc(prod.name)} comparisons</h2>
${vsList(vsOfProduct(prod.key))}
</section>
${faqHtml(faq)}`;
  PAGES.push({
    url, title, description, h1: prod.h1.replace('{plans}', names), body,
    trail: [['Home', '/'], [`${prod.name} plans`, url]],
    graph: [
      pageNode({ url, title, description }),
      crumbsNode([['Home', '/'], [`${prod.name} plans`, url]]),
      itemList(`${prod.name} plans`, plans.map((p) => [p.name, `${url}#plans`])),
      ...plans.map(productNode),
      datasetNode(`${prod.name} subscription prices and ${prod.family} relay costs`, description, url),
      faqNode(faq),
    ],
  });
}

// ---- comparison pages
const sideRows = (cols) => {
  const row = (label, f, cls = 'num') => `<tr><th scope="row">${label}</th>${cols.map((c) => td(c.label, f(c), cls)).join('')}</tr>`;
  return row;
};
/**
 * The coding-plan column for a subscription comparison. Claude and ChatGPT plans
 * have a matching entry in the coding-plan data; Google AI plans do not, and the
 * column says so instead of leaving a blank.
 */
const codingColumn = (plans) => {
  const cols = plans.map((p) => ({ plan: p, cp: CODING.find((c) => c.official === p) ?? null, label: p.name }));
  const row = sideRows(cols);
  const cell = (c, f) => (c.cp ? f(c.cp) : 'no coding plan in the data');
  const rows = [
    row('Coding plan', (c) => cell(c, (cp) => esc(cp.productName)), ''),
    row('Published price / month', (c) => cell(c, (cp) => CP.price(cp))),
    row('All published prices', (c) => cell(c, (cp) => CP.prices(cp)), ''),
    row('Included quota', (c) => cell(c, (cp) => CP.quota(cp)), ''),
    row('Models covered', (c) => cell(c, (cp) => CP.models(cp))),
    row('Status', (c) => cell(c, (cp) => CP.status(cp)), ''),
    row('Coding plan detail', (c) => (c.cp ? `<a href="${c.cp.url}">${esc(c.cp.name)} quotas on Hvoy AI</a>` : 'n/a'), ''),
  ];
  const names = plans.map((p) => p.name).join(' and ');
  return `<section id="coding"><h2>Coding plan price and quota</h2>
<p>The same ${plans.length === 1 ? 'plan' : 'plans'} in Hvoy AI's coding-plan data, which is where a published quota lives. A quota marked estimated was derived rather than copied from the seller; "—" means no price is published. ${names.includes('Google') ? 'Google AI plans have no coding-plan entry in the data, so that column says so.' : ''}</p>
${table(`Coding plan price and included quota for ${names}`, ['Item', ...plans.map((p) => esc(p.name))], rows, 'side')}
</section>`;
};
for (const v of VS) {
  const a = planBySlug[v.a];
  const url = v.url;
  const trail = [['Home', '/'], ['All comparisons', '/vs/'], [vsName(v), url]];
  const related = VS.filter((x) => x !== v && (x.a === v.a || x.b === v.a || (v.b !== 'api' && (x.a === v.b || x.b === v.b)))).slice(0, 6);
  let title; let description; let h1; let summary; let faq; let sections; let links; const graph = [];

  if (v.b !== 'api') {
    const b = planBySlug[v.b];
    const [ua, ub] = [planUsd(a), planUsd(b)];
    const diff = Math.abs(ub - ua);
    const same = diff < 0.5;
    const [lo, hi] = ua <= ub ? [a, b] : [b, a];
    const ma = refModel(a.product); const mb = refModel(b.product);
    title = `${a.name} vs ${b.name}: ${usdP(a)} vs ${usdP(b)} a Month, by Region and API Cost`;
    description = `${a.name} vs ${b.name}: US price ${usdP(a)} vs ${usdP(b)} a month, cheapest regions ${a.cheapest.countryName.en} and ${b.cheapest.countryName.en}, and what the money buys through AI API relays at ${USAGE_TEXT}.`;
    h1 = `${a.name} vs ${b.name}`;
    summary = `<p>In the US, ${esc(a.name)} costs ${P.us(a)} and ${esc(b.name)} ${P.us(b)} a month (official web prices, verified ${PLANS_DATE})${same ? ', effectively the same price' : `: ${esc(hi.name)} costs ${F.usd(diff)} more, ${F.times(planUsd(hi) / planUsd(lo))} the price of ${esc(lo.name)}`}. The cheapest web price for ${esc(a.name)} is in ${P.cheapC(a)} (about ${P.cheap(a)}); for ${esc(b.name)} it is in ${P.cheapC(b)} (about ${P.cheap(b)}).${ma && mb ? ` Per token, ${esc(ma.name)} costs ${M.med(ma)}${ma === mb ? '' : ` and ${esc(mb.name)} ${M.med(mb)}`} a month at the median AI API relay price for ${USAGE_TEXT}.` : ''} Neither plan's usage limit is in this dataset.</p>`;
    const cols = [{ p: a, m: ma, label: a.name }, { p: b, m: mb, label: b.name }];
    const row = sideRows(cols);
    const rows = [
      row('Product', (c) => `${esc(productOf(c.p.product).name)} (${esc(productOf(c.p.product).vendor)})`, ''),
      row('US web price / month', (c) => P.us(c.p)),
      row('US App Store price / month', (c) => P.usApp(c.p)),
      row('Cheapest region (web)', (c) => P.cheapC(c.p), ''),
      row('Price there', (c) => P.cheapL(c.p)),
      row('≈ USD there', (c) => P.cheap(c.p)),
      row('Median across regions (≈ USD)', (c) => P.med(c.p)),
      row('Regions with a web price', (c) => P.regions(c.p)),
      row('Regions billed in USD', (c) => P.usdReg(c.p)),
      row('Reference relay model', (c) => (c.m ? `<a href="${c.m.hv}">${esc(c.m.name)} relay board on Hvoy AI</a>` : 'none'), ''),
      row('Relay cost / month, lowest', (c) => (c.m ? M.low(c.m) : 'n/a')),
      row('Relay cost / month, median', (c) => (c.m ? M.med(c.m) : 'n/a')),
      row('Plan price buys at the median relay price', (c) => (c.m ? buys(c.p, c.m) : 'n/a')),
      row('Usage limit (coding-plan quota)', () => 'not in this dataset', ''),
    ];
    const fq1 = same
      ? [`Which is cheaper, ${a.name} or ${b.name}?`, `In the US they cost the same: ${a.name} ${usdP(a)} and ${b.name} ${usdP(b)} a month. Outside the US the cheapest web prices are ${F.usd(usdOf(a.cheapest))} for ${a.name} (${a.cheapest.countryName.en}) and ${F.usd(usdOf(b.cheapest))} for ${b.name} (${b.cheapest.countryName.en}).`]
      : [`Is ${hi.name} worth ${F.usd(diff)} more a month than ${lo.name}?`, `${hi.name} costs ${usdP(hi)} and ${lo.name} ${usdP(lo)} in the US, a ${F.usd(diff)} monthly difference. Whether that is worth it depends on the usage limits, which are not in this dataset; Hvoy AI's coding-plan pages track them. As a price check, ${F.usd(diff)} is ${pct(diff / ((refModel(hi.product)?.med ?? Infinity) / RATE))} of what ${USAGE_TEXT} on ${refModel(hi.product)?.name ?? 'the reference model'} costs at the median AI API relay price.`];
    faq = [
      fq1,
      [`Where are ${a.name} and ${b.name} cheapest?`, `${a.name}: ${a.cheapest.countryName.en}, ${F.local(a.cheapest)} (about ${F.usd(usdOf(a.cheapest))}), out of ${a.web.length} regions with a web price. ${b.name}: ${b.cheapest.countryName.en}, ${F.local(b.cheapest)} (about ${F.usd(usdOf(b.cheapest))}), out of ${b.web.length} regions.`],
      [`How do ${a.name} and ${b.name} compare with paying per token?`, ma && mb ? `At ${USAGE_TEXT} and the median AI API relay price, ${ma.name} costs ${medM(ma)} a month${ma === mb ? '' : ` and ${mb.name} ${medM(mb)}`}. ${a.name}'s ${usdP(a)} buys about ${buysText(a, ma)}; ${b.name}'s ${usdP(b)} buys about ${buysText(b, mb)}.` : 'One of the two products has no priced relay offer that passed its latest test in this window.'],
    ];
    sections = `<section id="side"><h2>${esc(a.name)} and ${esc(b.name)} side by side</h2>
${table(`${a.name} vs ${b.name}: official prices and AI API relay cost at ${USAGE_TEXT}`, ['Item', esc(a.name), esc(b.name)], rows, 'side')}
</section>
${codingColumn([a, b])}
<section id="regions"><h2>${esc(a.name)} vs ${esc(b.name)} by region</h2>
${regionTable([a, b], `${a.name} and ${b.name} web prices by region (local currency, ≈ USD), verified ${PLANS_DATE}`)}
</section>`;
    links = [...(v.compare ? [[v.compare, `${a.name} vs ${b.name} quotas on Hvoy AI`]] : []), [a.hv, `${a.name} prices on Hvoy AI`], [b.hv, `${b.name} prices on Hvoy AI`]];
    graph.push(productNode(a), productNode(b));
  } else {
    const m = refModel(a.product);
    const fam = familyOf(a.product);
    const prod = productOf(a.product);
    const share = planUsd(a) / (m.med / RATE);
    title = `${a.name} vs API: ${usdP(a)} a Month vs Pay-as-You-Go ${prod.family} Relay Cost`;
    description = `${a.name} at ${usdP(a)} a month against per-token ${prod.family} pricing: ${m.name} costs ${lowM(m)} to ${medM(m)} a month through AI API relays at ${USAGE_TEXT}.`;
    h1 = `${a.name} vs API: subscription or pay-as-you-go?`;
    summary = `<p>${esc(a.name)} costs ${P.us(a)} a month in the US. At ${USAGE_TEXT}, ${esc(m.name)} through AI API relays costs ${M.low(m)} at the lowest passing offer and ${M.med(m)} at the median of ${M.n(m)} offers${m.official != null ? `, and about ${M.off(m)} at the implied official API rate` : ''}. At the median relay price, ${P.us(a)} buys about ${buys(a, m)}, or ${pct(share)} of the assumed usage. Which route is cheaper for you depends on how much you use; the plan's own usage limit is not in this dataset.</p>`;
    const extraHead = `Buys for ${esc(a.name)}'s ${usdP(a)}`;
    const rows = fam.map((x) => modelRow(x, [td(extraHead, buys(a, x), 'num')]));
    faq = [
      [`Is ${a.name} cheaper than the ${prod.family} API?`, `At ${USAGE_TEXT}, ${m.name} costs ${medM(m)} a month at the median AI API relay price${m.official != null ? ` and about ${offM(m)} at the implied official API rate` : ''}, against ${usdP(a)} for ${a.name}. ${share >= 1 ? `The plan costs more than that usage through relays` : `The plan costs less than that usage through relays`}; at lower usage the per-token route costs proportionally less.`],
      [`How many tokens does ${usdP(a)} buy through an AI API relay?`, `About ${buysText(a, m)} of ${m.name} at the median relay price (${pct(share)} of ${USAGE_TEXT}). At the lowest passing offer the same money goes ${F.times(m.med / m.low)} further.`],
      [`Does this include ${a.name}'s usage limits?`, `No. The usage ${a.name} includes is not in the data this site uses, so the comparison is price for a fixed usage, not equal usage. Hvoy AI's coding-plan pages track plan quotas.`],
    ];
    sections = `<section id="family"><h2>${esc(a.name)} against per-token ${esc(prod.family)} pricing</h2>
<p>Each ${esc(prod.family)} model's monthly cost at ${USAGE_TEXT} through AI API relays, and how much of that model ${esc(a.name)}'s US price buys at the median relay price.</p>
${table(`${a.name} (${usdP(a)} a month) against AI API relay cost of ${prod.family} models at ${USAGE_TEXT}`, [...MODEL_HEAD, extraHead], rows)}
</section>
${codingColumn([a])}
<section id="plan"><h2>${esc(a.name)} price by region</h2>
${regionTable([a], `${a.name} web prices by region (local currency, ≈ USD), verified ${PLANS_DATE}`)}
</section>`;
    links = [[a.hv, `${a.name} prices on Hvoy AI`], [m.hv, `${m.name} AI API relay board on Hvoy AI`]];
    graph.push(productNode(a), datasetNode(`${a.name} vs ${prod.family} API relay cost`, description, url));
  }

  const body = `${answer(summary)}
${cta(links)}
${assumption()}
<p class="angle">${esc(v.angle)}</p>
${sections}
<section id="related"><h2>Related comparisons</h2>
${related.length ? vsList(related) : ''}
<p>Full plan lists: ${[...new Set([a.product, ...(v.b === 'api' ? [] : [planBySlug[v.b].product])])].map((k) => `<a href="/${k}/">${productOf(k).name} subscription vs API</a>`).join(', ')}; every pair on <a href="/vs/">all plan comparisons</a>.</p>
</section>
${faqHtml(faq)}`;
  PAGES.push({ url, title, description, h1, body, trail, graph: [pageNode({ url, title, description }), crumbsNode(trail), ...graph, faqNode(faq)] });
}

// ---- /coding/ index and per-plan pages
{
  const url = '/coding/';
  const trail = [['Home', '/'], ['Coding plans', url]];
  const title = `Coding Plan Prices and Quotas: ${coding.sellers} Sellers, ${CODING.length} Plans`;
  const description = `${CODING.length} AI coding plans from ${coding.sellers} sellers: the published monthly price, the included quota with estimates labelled, and the models covered. Prices not published are shown as "—".`;
  const groups = codingGroups();
  const groupRows = groups.map((g) => `<tr data-group="${esc(g.plans[0].slug)}"><th scope="row"><a href="${g.url}">${esc(g.productName)} on Hvoy AI</a></th>${td('Seller', esc(g.provider))}${td('Plans', g.plans.map((cp) => `<a href="/coding/${cp.slug}/">${esc(cp.planName)}</a>`).join(', '))}${td('Published prices', g.plans.filter(priced).length, 'num')}</tr>`);
  const sample = FEATURED[0];
  const body = `${answer(`<p>${CODING.length} coding plans from ${coding.sellers} sellers, verified up to ${CODING_VERIFIED}. ${CODING.filter(priced).length} publish a monthly price; the other ${CODING.filter((c) => !priced(c)).length} are shown as "—" because the price is not published. ${CODING.filter((c) => quotaLines(c).length).length} publish an included quota, and every figure marked estimated in the data is labelled "estimated" here. ${esc(sample.name)} publishes ${CP.price(sample)} a month.</p>`)}
${cta([[LINKS.codingPlansHub, 'AI coding plan comparison on Hvoy AI'], [LINKS.compareHub, 'Coding plan comparisons on Hvoy AI']])}
${assumption()}
<section id="sellers"><h2>Plans by seller</h2>
<p>Each row is one seller's product and links to its page on Hvoy AI, which carries the quota detail. Plan names link to the PlanVersus page for that plan.</p>
${table(`Coding plans by seller, ${groups.length} products, ${CODING.length} plans`, ['Product', 'Seller', 'Plans', 'Plans with a published price'], groupRows)}
</section>
<section id="priced"><h2>Plans with a published price</h2>
${codingTable(CODING.filter(priced), `Coding plans with a published monthly price, verified up to ${CODING_VERIFIED}`)}
</section>
<section id="unpublished"><h2>Plans with no published price</h2>
<p>These plans are in the data but the seller has not published a monthly price. The price is shown as "—" on every page, not guessed.</p>
${codingTable(CODING.filter((c) => !priced(c)), 'Coding plans with no published monthly price')}
</section>
<section id="compare"><h2>Coding plan comparisons</h2>
${vsListCoding(CVS)}
</section>`;
  PAGES.push({
    url, title, description, h1: 'Coding plan prices and quotas', body, trail,
    graph: [pageNode({ url, title, description }, 'CollectionPage'), crumbsNode(trail), itemList('Coding plans', CODING.map((c) => [c.name, `/coding/${c.slug}/`])), faqNode([]) ].filter((n) => n['@type'] !== 'FAQPage' || n.mainEntity?.length),
  });
}

for (const cp of CODING) {
  const url = `/coding/${cp.slug}/`;
  const trail = [['Home', '/'], ['Coding plans', '/coding/'], [cp.name, url]];
  const title = `${cp.name} Coding Plan: ${codingPriceText(cp)} a Month, Quota and Models`;
  const description = `${cp.name}: published price ${codingPriceText(cp)} a month, ${quotaLines(cp).length ? `quota ${quotaLines(cp)[0]}` : 'no included quota published'}, ${cp.modelsCovered.length} models covered. ${STATUS_LABEL[cp.status] ?? cp.status}, verified ${cp.lastVerifiedAt}.`;
  const others = codingGroups().find((g) => g.url === cp.url).plans.filter((c) => c !== cp);
  const matched = cp.modelsCovered.flatMap((n) => MODELS.filter((m) => m.name.toLowerCase() === n.toLowerCase()));
  const faq = [
    [`How much does ${cp.name} cost?`, priced(cp) ? `${cp.name} publishes ${priceLines(cp).join('; ')}. The monthly figure used on this site is ${codingPriceText(cp)}${cp.monthlyPriceUSD == null ? ', taken from the published local-currency price because no dollar price is published' : ''}.` : `${cp.name} has no published monthly price in the data, so this site shows "—" for it. No price is estimated.`],
    [`What quota does ${cp.name} include?`, quotaLines(cp).length ? `${cp.name} publishes: ${quotaLines(cp).join('; ')}. A figure marked estimated was derived by Hvoy AI rather than copied from the seller, and this site repeats that mark.` : `${cp.name} publishes no included quota in the data used here, so none is shown. The absence is not a zero quota.`],
    [`Which models does ${cp.name} cover?`, cp.modelsCovered.length ? `${cp.modelsCovered.join(', ')}: ${cp.modelsCovered.length} model${cp.modelsCovered.length === 1 ? '' : 's'} in the data for this plan.` : `${cp.name} lists no covered model in the data, so none is shown.`],
  ];
  const priceRows = cp.prices.length ? cp.prices.map((x, i) => `<tr data-price="${i}"><th scope="row">${esc(x.period.replaceAll('_', ' '))}</th>${td('Currency', esc(x.currency))}${td('Amount', x.kind === 'free' || x.amount === 0 ? `${esc(x.currency)} 0 (free)` : x.amount == null ? 'not published' : `${esc(x.currency)} ${Number(x.amount).toLocaleString('en-US')}`, 'num')}</tr>`) : [];
  const quotaRows = cp.includedQuota.map((q, i) => `<tr data-quota="${i}"><th scope="row">${esc(WINDOWS.find(([k]) => k === q.window)?.[1] ?? q.window)}</th>${td('Unit', esc(q.unit))}${td('Amount', `${esc(quotaAmount(q))}${q.origin === 'derived' || q.estimated ? ', estimated' : ''}`, 'num')}${td('Source', q.origin === 'derived' || q.estimated ? 'estimated' : 'official')}</tr>`);
  const body = `${answer(`<p>${esc(cp.name)} (${esc(cp.productName)}) publishes ${CP.price(cp)} a month${cp.monthlyPriceUSD == null && priced(cp) ? ', in local currency, with no dollar price published' : cp.monthlyPriceUSD == null ? '; the price is not published, so it is shown as "—"' : ''}. ${quotaLines(cp).length ? `Its included quota: ${CP.quota(cp)}.` : 'It publishes no included quota, so none is shown.'} It covers ${CP.models(cp)} models and is ${CP.status(cp)}. Verified ${cp.lastVerifiedAt}.</p>`)}
${cta([[cp.url, `${cp.productName} quotas on Hvoy AI`], ...(cp.compare ? [] : [])])}
${assumption()}
<section id="price"><h2>Published price</h2>
${priceRows.length ? table(`${cp.name} published prices, verified ${cp.lastVerifiedAt}`, ['Period', 'Currency', 'Amount'], priceRows) : '<p>No price is published for this plan. It is shown as "—" everywhere on this site, not estimated.</p>'}
</section>
<section id="quota"><h2>Included quota</h2>
${quotaRows.length ? `${table(`${cp.name} included quota, verified ${cp.lastVerifiedAt}`, ['Window', 'Unit', 'Amount', 'Source'], quotaRows)}
<p>A row marked estimated was derived rather than copied from the seller's own wording. This site repeats that mark and adds nothing of its own.</p>` : '<p>This plan publishes no included quota in the data, so none is shown. That is not the same as a quota of zero.</p>'}
</section>
<section id="models"><h2>Models covered</h2>
${cp.modelsCovered.length ? `<p>${cp.modelsCovered.map((n) => esc(n)).join(', ')}.</p>` : '<p>No covered model is listed for this plan.</p>'}
${matched.length ? `<p>${matched.length} of those models also have AI API relay prices in the data:</p>
${modelTable(matched, `${cp.name} covered models that have AI API relay prices, at ${USAGE_TEXT}`)}` : ''}
</section>
${others.length ? `<section id="others"><h2>Other ${esc(cp.productName)} plans</h2>
${codingTable(others, `Other ${cp.productName} plans`)}
</section>` : ''}
${cp.official ? `<section id="subscription"><h2>The same plan as a subscription</h2>
<p>${esc(cp.name)} restates ${esc(cp.official.name)}, which is sold in ${P.regions(cp.official)} regions. Its official US web price is ${P.us(cp.official)} a month. <a href="/${cp.official.product}/">${esc(productOf(cp.official.product).name)} subscription vs API</a> has the regional prices and the per-token alternative.</p>
</section>` : ''}
${cvOf(cp.ref).length ? `<section id="compare"><h2>Comparisons</h2>
${vsListCoding(cvOf(cp.ref))}
</section>` : ''}
${faqHtml(faq)}`;
  PAGES.push({
    url, title, description, h1: `${cp.name}: price, quota and models`, body, trail,
    graph: [pageNode({ url, title, description }), crumbsNode(trail), faqNode(faq)],
  });
}

// ---- coding-plan comparison pages
for (const v of CVS) {
  const a = codingByRef[v.a]; const b = codingByRef[v.b];
  const url = v.url;
  const trail = [['Home', '/'], ['All comparisons', '/vs/'], [cvName(v), url]];
  const title = `${a.name} vs ${b.name}: ${codingPriceText(a)} vs ${codingPriceText(b)} a Month`;
  const description = `${a.name} vs ${b.name}: published price ${codingPriceText(a)} vs ${codingPriceText(b)} a month, with the included quota of each and estimates labelled. Verified ${[a.lastVerifiedAt, b.lastVerifiedAt].sort().at(-1)}.`;
  const cols = [{ cp: a, label: a.name }, { cp: b, label: b.name }];
  const row = sideRows(cols);
  const relayFor = (cp) => (cp.official ? refModel(cp.official.product) : null);
  const rows = [
    row('Seller', (c) => esc(c.cp.provider), ''),
    row('Product', (c) => esc(c.cp.productName), ''),
    row('Published price / month', (c) => CP.price(c.cp)),
    row('All published prices', (c) => CP.prices(c.cp), ''),
    row('Included quota', (c) => CP.quota(c.cp), ''),
    row('Models covered', (c) => CP.models(c.cp)),
    row('Status', (c) => CP.status(c.cp), ''),
    row('Subscription price in the US', (c) => (c.cp.official ? P.us(c.cp.official) : 'not a regional subscription'), ''),
    row('Relay cost / month, median', (c) => { const m = relayFor(c.cp); return m ? M.med(m) : 'no relay price in the data'; }),
  ];
  const faq = [
    [`Which is cheaper, ${a.name} or ${b.name}?`, !priced(a) || !priced(b) ? `Only one side publishes a price: ${priced(a) ? a.name : b.name} at ${codingPriceText(priced(a) ? a : b)} a month. The other price is not published, so no comparison is invented for it.` : `${a.name} publishes ${codingPriceText(a)} a month and ${b.name} publishes ${codingPriceText(b)}.${priceLines(a).length > 1 || priceLines(b).length > 1 ? ' Both also publish other periods, listed in the table.' : ''}`],
    [`What quota does each include?`, `${a.name}: ${quotaLines(a).join('; ') || 'no quota published'}. ${b.name}: ${quotaLines(b).join('; ') || 'no quota published'}. Figures marked estimated were derived rather than copied from the seller.`],
    [`Do these plans cover the same models?`, `${a.name} covers ${a.modelsCovered.length} models and ${b.name} covers ${b.modelsCovered.length}. The overlap is ${a.modelsCovered.filter((n) => b.modelsCovered.some((m) => m.toLowerCase() === n.toLowerCase())).length} models.`],
  ];
  const links = [...(v.compare ? [[v.compare, `${a.planName} vs ${b.planName} quotas on Hvoy AI`]] : []), [a.url, `${a.productName} on Hvoy AI`], [b.url, `${b.productName} on Hvoy AI`]];
  const body = `${answer(`<p>${esc(a.name)} publishes ${CP.price(a)} a month and ${esc(b.name)} publishes ${CP.price(b)}${priced(a) && priced(b) ? '' : '; where a price is missing it is not published, and it is shown as "—" rather than guessed'}. ${quotaLines(a).length || quotaLines(b).length ? `Quotas: ${esc(a.name)} ${CP.quota(a)}; ${esc(b.name)} ${CP.quota(b)}.` : 'Neither plan publishes an included quota, so none is shown.'} A figure marked estimated was derived, not copied from the seller.</p>`)}
${cta(links)}
${assumption()}
<p class="angle">${esc(v.angle)}</p>
<section id="side"><h2>${esc(a.name)} and ${esc(b.name)} side by side</h2>
${table(`${a.name} vs ${b.name}: published price, included quota and models covered`, ['Item', esc(a.name), esc(b.name)], rows, 'side')}
</section>
<section id="models"><h2>Models covered</h2>
<p>${esc(a.name)}: ${a.modelsCovered.length ? a.modelsCovered.map((n) => esc(n)).join(', ') : 'none listed'}.</p>
<p>${esc(b.name)}: ${b.modelsCovered.length ? b.modelsCovered.map((n) => esc(n)).join(', ') : 'none listed'}.</p>
</section>
<section id="related"><h2>Related pages</h2>
<p>${[a, b].map((c) => `<a href="/coding/${c.slug}/">${esc(c.name)} price and quota</a>`).join(', ')}. ${[a, b].filter((c) => c.official).map((c) => `<a href="/${c.official.product}/">${productOf(c.official.product).name} subscription vs API</a>`).join(', ')}</p>
</section>
${faqHtml(faq)}`;
  PAGES.push({ url, title, description, h1: `${a.name} vs ${b.name}`, body, trail, graph: [pageNode({ url, title, description }), crumbsNode(trail), faqNode(faq)] });
}

// ---- /vs/ index
{
  const url = '/vs/';
  const trail = [['Home', '/'], ['All comparisons', url]];
  const title = `Plan vs Plan, Subscription vs API and Coding Plan: All ${TOT.pairs + CVS.length} Comparisons`;
  const description = `Every PlanVersus comparison in one table: ${VS.filter((v) => v.b !== 'api').length} subscription plan pairs, ${VS.filter((v) => v.b === 'api').length} subscription vs AI API relay pages and ${CVS.length} coding plan pairs, with prices.`;
  const rows = VS.map((v) => {
    const a = planBySlug[v.a]; const b = v.b === 'api' ? null : planBySlug[v.b];
    const m = refModel(a.product);
    return `<tr data-vs="${v.slug}"><th scope="row">${vsLink(v)}</th>${td('Type', b ? (a.product === b.product ? 'same product' : 'cross-vendor') : 'subscription vs API', '')}${td('First, US / month', P.us(a), 'num')}${td('Second, US / month', b ? P.us(b) : `${M.med(m)} median relay`, 'num')}</tr>`;
  });
  const body = `${answer(`<p>${TOT.pairs + CVS.length} comparisons built from Hvoy AI data: ${VS.filter((v) => v.b !== 'api').length} plan-against-plan pages, ${VS.filter((v) => v.b === 'api').length} subscription-against-API pages and ${CVS.length} coding-plan pages. Example: ${esc(vsName(VS[0]))} is ${P.us(planBySlug[VS[0].a])} against ${VS[0].b === 'api' ? M.med(refModel(planBySlug[VS[0].a].product)) : P.us(planBySlug[VS[0].b])} a month.</p>`)}
${cta([[LINKS.compareHub, 'Coding plan comparisons on Hvoy AI']])}
${assumption()}
<section id="all"><h2>All comparisons</h2>
${table(`PlanVersus comparisons, ${TOT.pairs + CVS.length} pages, prices verified ${PLANS_DATE}`, ['Comparison', 'Type', 'First, US / month', 'Second, US / month'], rows)}
<h3>Coding plan comparisons</h3>
${table(`Coding plan comparisons, ${CVS.length} pages, verified up to ${CODING_VERIFIED}`, ['Comparison', 'First price / month', 'Second price / month', 'Quota published'], CVS.map((v) => `<tr data-cvs="${v.slug}"><th scope="row"><a href="${v.url}">${esc(cvName(v))}</a></th>${td('First price / month', CP.price(codingByRef[v.a]), 'num')}${td('Second price / month', CP.price(codingByRef[v.b]), 'num')}${td('Quota published', `${quotaLines(codingByRef[v.a]).length + quotaLines(codingByRef[v.b]).length} figures`, 'num')}</tr>`))}
<p>Only pairs the data supports get a page: both plans must have an official US web price, and a subscription-vs-API page needs a model with passing AI API relay offers.</p>
</section>`;
  PAGES.push({ url, title, description, h1: 'All plan comparisons', body, trail, graph: [pageNode({ url, title, description }, 'CollectionPage'), crumbsNode(trail), itemList('PlanVersus comparisons', [...VS.map((v) => [vsName(v), v.url]), ...CVS.map((v) => [cvName(v), v.url])])] });
}

// ---- /method/
{
  const url = '/method/';
  const trail = [['Home', '/'], ['Method', url]];
  const title = 'Subscription vs API Cost Method: Usage Assumption, Sources and Limits';
  const description = `How PlanVersus compares AI subscriptions with AI API relay pay-as-you-go: the fixed ${USAGE_TEXT} assumption, which offers count, currency conversion and what the data does not cover.`;
  const faq = [
    ['Why a fixed usage instead of my own?', `Subscriptions and per-token APIs are only comparable at a stated usage. A single fixed figure (${USAGE_TEXT}) keeps every page consistent. Costs are linear, so multiply by your own usage divided by ${USAGE.inM}M input and ${USAGE.outM}M output tokens.`],
    ['Why only offers that passed their latest test?', 'A relay offer that failed its latest test may not deliver the model it advertises. Counting only passing offers keeps the lowest and median prices tied to working routes.'],
    ['What is the implied official API rate?', 'Hvoy AI publishes each relay offer\'s price as a share of the official API price. Dividing the relay price by that share gives the official per-token price; PlanVersus takes the median across offers and applies the same fixed usage.'],
  ];
  const body = `${answer(`<p>PlanVersus compares ${TOT.plans} official subscription plans with the per-token cost of the same model families through AI API relays. Every relay cost is for ${USAGE_TEXT} on one model, at offers that passed their latest test. Subscription prices are Hvoy AI's official web prices for ${TOT.regions} regions; dollars use ¥${RATE} per $1 (${FX_DATE}). Example: ${esc(MODELS[0].name)} costs ${M.med(MODELS[0])} a month at the median relay offer.</p>`)}
${cta([[LINKS.leaderboardHub, 'AI API relay rankings on Hvoy AI'], [LINKS.codingPlansHub, 'AI coding plan quotas on Hvoy AI']])}
${assumption()}
<section id="usage"><h2>The usage assumption</h2>
<p>All relay costs use ${USAGE.inM} million input tokens and ${USAGE.outM} million output tokens per month on a single model. Monthly cost = input price per 1M tokens × ${USAGE.inM} + output price per 1M tokens × ${USAGE.outM}. The figure is a fixed reference, not a measurement of anyone's real usage, and it is repeated on every page so that no number is quoted without it.</p>
<p>The "buys about" figures run the formula backwards: a plan's US price divided by a model's median monthly relay cost gives a share of the fixed usage, which is then shown as input and output tokens in the same ${USAGE.inM}:${USAGE.outM} mix.</p>
</section>
<section id="plans"><h2>Subscription prices</h2>
<ul>
<li>Source: Hvoy AI's official-plans data for ${LIVE.map((p) => p.name).join(', ')}, monthly plans only, prices verified up to ${PLANS_DATE}.</li>
<li>US price: the official web price in the United States. App Store prices are shown separately where they exist.</li>
<li>Cheapest region: the lowest official web price across all listed regions after conversion to US dollars. Prices billed in USD are used as-is; other currencies use Hvoy AI's CNY conversion divided by ¥${RATE} per $1. Tax treatment varies by region and is not adjusted.</li>
<li>Only prices marked available, with a valid exchange rate and not stale, count.</li>
</ul>
</section>
<section id="relay"><h2>AI API relay costs</h2>
<ul>
<li>Source: Hvoy AI's open relay dataset (hvoyai/awesome-ai-api), measurement window ${WINDOW.from} to ${WINDOW.to} (Asia/Shanghai). Prices are in CNY per 1M tokens and converted to USD at the same rate.</li>
<li>An offer counts if it has a price and passed its latest test. Lowest = the cheapest such offer for the fixed usage; median = the middle of all such offers.</li>
<li>Model families: ${LIVE.map((p) => `${p.family} models for ${p.name}`).join('; ')}. Each product's reference model is the family model with the most passing offers (${LIVE.map((p) => refModel(p.key) && `${p.name}: ${refModel(p.key).name}`).filter(Boolean).join('; ')}).</li>
<li>Image and video models are excluded; they are not priced per chat token in a comparable way.</li>
<li>Relay prices are observed by Hvoy AI's independent monitoring; this site publishes no per-relay testing detail.</li>
</ul>
</section>
<section id="limits"><h2>What the data does not cover</h2>
<ul>
<li><strong>Coding-plan prices and quotas.</strong> Taken from Hvoy AI's coding-plan data, verified up to ${CODING_VERIFIED}, covering ${CODING.length} plans from ${coding.sellers} sellers. A plan with no published price is shown as "—" and described as not published; a quota marked estimated in the data is labelled "estimated" on every page. Nothing is added where the data is silent.</li>
<li><strong>Products without plan data.</strong> Only products with official-plan prices get pages. Codex has no separate plan entry in the data, so there is no Codex page; ChatGPT plans are covered as listed.</li>
<li><strong>Exchange rates and taxes.</strong> One USD rate is used throughout; local taxes are as listed by region.</li>
</ul>
</section>
<section id="refresh"><h2>Refresh</h2>
<p>The site is rebuilt once a day after Hvoy AI's data refresh. Each build fetches the data, regenerates every page as static HTML and runs a 20-item check that recomputes every number on the site from the source before publishing.</p>
</section>
${faqHtml(faq)}`;
  PAGES.push({ url, title, description, h1: 'How PlanVersus compares subscriptions with the API', body, trail, graph: [pageNode({ url, title, description }), crumbsNode(trail), datasetNode('PlanVersus cost method', description, url), faqNode(faq)] });
}

// =============================================================== WRITE

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const put = (rel, s) => {
  const f = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, s, 'utf8');
};
for (const pg of PAGES) put(pg.url === '/' ? 'index.html' : `${pg.url.slice(1)}index.html`, layout(pg));
for (const f of fs.readdirSync(ASSETS)) fs.copyFileSync(path.join(ASSETS, f), path.join(OUT, f));
put('.nojekyll', '');
put('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${PAGES.map((p) => `  <url><loc>${abs(p.url)}</loc><lastmod>${DATA_DATE}</lastmod></url>`).join('\n')}
</urlset>
`);
put('robots.txt', `User-agent: *
Allow: /

User-agent: GPTBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: CCBot
Allow: /

User-agent: Bingbot
Allow: /

Sitemap: ${SITE}/sitemap.xml
`);
put('llms.txt', `# ${BRAND}

> ${BRAND} compares official AI subscriptions (Claude, ChatGPT, Google AI / Gemini) with the pay-as-you-go cost of the same models through AI API relays. Every relay cost is for a fixed ${USAGE_TEXT} on one model. Data from Hvoy AI (hvoyai.com), updated ${DATA_DATE}.

## Key facts
- Plans compared: ${TOT.plans} (${LIVE.map((p) => `${p.name} ${plansOf(p.key).length}`).join(', ')})
- Regions with official prices: ${TOT.regions}
- Models with relay costs: ${TOT.models}
- Comparison pages: ${TOT.pairs + CVS.length}
- Usage assumption: ${USAGE_TEXT}
- Subscription prices verified: ${PLANS_DATE}
- Relay price window: ${WINDOW.from} to ${WINDOW.to} (Asia/Shanghai)
- USD rate: ¥${RATE} per $1 (${FX_DATE})
- Coding plans: ${CODING.length} from ${coding.sellers} sellers, ${CODING.filter(priced).length} with a published price
- Coding plan comparisons: ${CVS.length}

## US prices (official web, per month)
${PLANS.map((p) => `- ${p.name}: ${usdP(p)}; cheapest region ${p.cheapest.countryName.en} ${F.local(p.cheapest)} (about ${F.usd(usdOf(p.cheapest))})`).join('\n')}

## Monthly AI API relay cost at ${USAGE_TEXT}
${MODELS.map((m) => `- ${m.name}: lowest ${lowM(m)}, median ${medM(m)} (${m.n} passing offers)${m.official != null ? `; implied official API ${offM(m)}` : ''}`).join('\n')}

## Pages
- [Home: all plans and relay costs](${SITE}/)
${LIVE.map((p) => `- [${p.name} subscription vs API](${SITE}/${p.key}/)`).join('\n')}
- [All comparisons](${SITE}/vs/)
- [Coding plans](${SITE}/coding/)
${CODING.map((c) => `- [${c.name}](${SITE}/coding/${c.slug}/)`).join('\n')}
${CVS.map((v) => `- [${cvName(v)}](${abs(v.url)})`).join('\n')}
${VS.map((v) => `- [${vsName(v)}](${abs(v.url)})`).join('\n')}
- [Method](${SITE}/method/)

## Source
- Hvoy AI: ${HVEN}/
`);
console.log(`built ${PAGES.length} pages into ${OUT} (data ${DATA_DATE}, ${TOT.plans} plans, ${TOT.models} models, ${TOT.pairs} comparisons, ${FACTS.size} facts)`);
