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

const NAV = () => [['/', 'Home'], ...LIVE.map((p) => [`/${p.key}/`, `${p.name} plans`]), ['/vs/', 'All comparisons'], ['/method/', 'Method']];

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
<p class="note"><strong>Coding-plan quotas are not shown.</strong> The usage each plan includes is not in the data this site uses, so ${BRAND} neither shows nor estimates it. Hvoy AI tracks plan quotas in its <a href="${LINKS.codingPlansHub}">AI coding plan comparison</a>.</p>
<p>Sources: subscription prices from Hvoy AI's official-plans data (hvoyai.com); AI API relay prices and latest test results from Hvoy AI's open relay dataset (hvoyai.com, hvoyai/awesome-ai-api). ${BRAND} is an independent comparison built on that data; for live relay rankings see <a href="${HVEN}/">Hvoy AI in English</a>.</p>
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
    ['Why is there no coding-plan quota column?', 'The usage each subscription includes is not in the data this site uses. Rather than guess, PlanVersus compares price only and links to Hvoy AI\'s coding-plan pages, which track quotas.'],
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
<section id="relay"><h2>Pay-as-you-go: monthly AI API relay cost at the fixed usage</h2>
<p>What ${USAGE_TEXT} costs on each model through AI API relays: the lowest and the median offer that passed its latest test, and the implied official API rate for reference.</p>
${modelTable(MODELS, `Monthly AI API relay cost for ${USAGE_TEXT}, ${TOT.models} models, window ${WINDOW.from} to ${WINDOW.to}`)}
</section>
<section id="compare"><h2>${TOT.pairs} plan comparisons</h2>
<h3>Plan against plan</h3>
${vsList(VS.filter((v) => v.b !== 'api'))}
<h3>Subscription against API</h3>
${vsList(VS.filter((v) => v.b === 'api'))}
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

// ---- /vs/ index
{
  const url = '/vs/';
  const trail = [['Home', '/'], ['All comparisons', url]];
  const title = `Plan vs Plan and Subscription vs API: All ${TOT.pairs} Comparisons`;
  const description = `Every PlanVersus comparison in one table: ${VS.filter((v) => v.b !== 'api').length} Claude, ChatGPT and Google AI plan pairs and ${VS.filter((v) => v.b === 'api').length} subscription vs AI API relay pages, with US prices.`;
  const rows = VS.map((v) => {
    const a = planBySlug[v.a]; const b = v.b === 'api' ? null : planBySlug[v.b];
    const m = refModel(a.product);
    return `<tr data-vs="${v.slug}"><th scope="row">${vsLink(v)}</th>${td('Type', b ? (a.product === b.product ? 'same product' : 'cross-vendor') : 'subscription vs API', '')}${td('First, US / month', P.us(a), 'num')}${td('Second, US / month', b ? P.us(b) : `${M.med(m)} median relay`, 'num')}</tr>`;
  });
  const body = `${answer(`<p>${TOT.pairs} comparisons built from Hvoy AI data: ${VS.filter((v) => v.b !== 'api').length} plan-against-plan pages and ${VS.filter((v) => v.b === 'api').length} subscription-against-API pages. Each gives US prices, the cheapest region and the AI API relay cost of the matching model family at ${USAGE_TEXT}. Example: ${esc(vsName(VS[0]))} is ${P.us(planBySlug[VS[0].a])} against ${VS[0].b === 'api' ? M.med(refModel(planBySlug[VS[0].a].product)) : P.us(planBySlug[VS[0].b])} a month.</p>`)}
${cta([[LINKS.compareHub, 'Coding plan comparisons on Hvoy AI']])}
${assumption()}
<section id="all"><h2>All comparisons</h2>
${table(`PlanVersus comparisons, ${TOT.pairs} pages, prices verified ${PLANS_DATE}`, ['Comparison', 'Type', 'First, US / month', 'Second, US / month'], rows)}
<p>Only pairs the data supports get a page: both plans must have an official US web price, and a subscription-vs-API page needs a model with passing AI API relay offers.</p>
</section>`;
  PAGES.push({ url, title, description, h1: 'All plan comparisons', body, trail, graph: [pageNode({ url, title, description }, 'CollectionPage'), crumbsNode(trail), itemList('PlanVersus comparisons', VS.map((v) => [vsName(v), v.url]))] });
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
<li><strong>Coding-plan quotas.</strong> The usage each subscription includes is not in the data. PlanVersus does not estimate it, so no page claims a plan is "worth" its price in tokens; pages compare price at a fixed usage only.</li>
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
- Comparison pages: ${TOT.pairs}
- Usage assumption: ${USAGE_TEXT}
- Subscription prices verified: ${PLANS_DATE}
- Relay price window: ${WINDOW.from} to ${WINDOW.to} (Asia/Shanghai)
- USD rate: ¥${RATE} per $1 (${FX_DATE})
- Coding-plan quotas: not in the data; not shown or estimated

## US prices (official web, per month)
${PLANS.map((p) => `- ${p.name}: ${usdP(p)}; cheapest region ${p.cheapest.countryName.en} ${F.local(p.cheapest)} (about ${F.usd(usdOf(p.cheapest))})`).join('\n')}

## Monthly AI API relay cost at ${USAGE_TEXT}
${MODELS.map((m) => `- ${m.name}: lowest ${lowM(m)}, median ${medM(m)} (${m.n} passing offers)${m.official != null ? `; implied official API ${offM(m)}` : ''}`).join('\n')}

## Pages
- [Home: all plans and relay costs](${SITE}/)
${LIVE.map((p) => `- [${p.name} subscription vs API](${SITE}/${p.key}/)`).join('\n')}
- [All comparisons](${SITE}/vs/)
${VS.map((v) => `- [${vsName(v)}](${abs(v.url)})`).join('\n')}
- [Method](${SITE}/method/)

## Source
- Hvoy AI: ${HVEN}/
`);
console.log(`built ${PAGES.length} pages into ${OUT} (data ${DATA_DATE}, ${TOT.plans} plans, ${TOT.models} models, ${TOT.pairs} comparisons, ${FACTS.size} facts)`);
