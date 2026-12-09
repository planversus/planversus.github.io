/**
 * Coding-plan data rules for PlanVersus, shared by the generator and the verifier.
 *
 *   import { loadCodingPlans } from './coding-plans.mjs';
 *   const coding = loadCodingPlans(referenceDir);
 *
 * The coding-plan snapshot (hvoyai/awesome-ai-api coding-plans.json, fetched at
 * build time) lists 125 plans from 25 sellers. This module turns it into the
 * figures the site is allowed to show, and nothing else:
 *
 *   - monthlyPriceUSD null  -> price "not published" (never invented).
 *   - kind "free" / amount 0 -> free, shown as $0.00 (or the local currency).
 *   - includedQuota entries with origin "derived" or estimated true are
 *     estimates and must be labelled as such wherever they are rendered.
 *   - discontinued plans are dropped; limited and sold-out plans stay, with
 *     their status shown.
 *
 * The hvoyai comparison-page slug order is not derivable from the data, so the
 * verified slugs below are a hand-checked list (each fetched and returned HTTP
 * 200 on 2026-12-09). A pair that is not in the list simply gets no link.
 */

import fs from 'node:fs';
import path from 'node:path';

export const HVEN = 'https://www.hvoyai.com/en';

/** Quota windows, in the order a plan's quota summary shows them. */
export const WINDOWS = [
  ['rolling_5h', 'per rolling 5 hours'],
  ['week', 'per week'],
  ['month', 'per month'],
];

export const UNITS = { request: 'requests', token: 'tokens', credit: 'credits' };

/** Statuses that still have a plan to compare. Discontinued plans are excluded. */
export const LIVE_STATUS = ['on_sale', 'limited', 'sold_out'];

export const STATUS_LABEL = { on_sale: 'on sale', limited: 'limited', sold_out: 'sold out' };

const PERIOD_LABEL = { month: 'month', first_month: 'first month', quarter: 'quarter', year: 'year' };

const num = (v) => Number(v).toLocaleString('en-US');

/** "6,000" / "48M–97M" / "unlimited". Ranges keep their bounds; estimates are the caller's job to label. */
export const quotaAmount = (q) => {
  if (q.kind === 'unlimited') return 'unlimited';
  const fmt = (v) => (q.unit === 'token' && v >= 1_000_000 ? `${num(Math.round(v / 1_000_000))}M` : num(v));
  if (q.kind === 'range' && q.max != null) return `${fmt(q.min)}–${fmt(q.max)}`;
  return fmt(q.min);
};

/**
 * One plan's quota, as short labelled lines. Every line whose entry is derived
 * or estimated ends with "estimated". Returns [] when the plan publishes none.
 */
export const quotaLines = (plan) => plan.includedQuota.map((q) => {
  const win = WINDOWS.find(([k]) => k === q.window)?.[1] ?? q.window;
  const unit = q.kind === 'unlimited' ? '' : ` ${UNITS[q.unit] ?? q.unit}`;
  const estimated = q.origin === 'derived' || q.estimated === true;
  return `${quotaAmount(q)}${unit} ${win}${estimated ? ', estimated' : ''}`;
});

/** One plan's published prices as "USD 20 / month; USD 200 / year" lines. */
export const priceLines = (plan) => plan.prices.map((x) => {
  const period = PERIOD_LABEL[x.period] ?? x.period;
  if (x.kind === 'free' || x.amount === 0) return `${x.currency} 0 / ${period} (free)`;
  if (x.kind === 'contact') return `${x.currency} price on request / ${period}`;
  if (x.kind === 'unknown' || x.amount == null) return `${x.currency} price not published / ${period}`;
  return `${x.currency} ${num(x.amount)} / ${period}`;
});

/**
 * The headline monthly figure: the USD monthly price when published, otherwise
 * the local-currency monthly price, otherwise null (the caller shows "—").
 * Free plans come back as { free: true }.
 */
export const headlinePrice = (plan) => {
  if (plan.monthlyPriceUSD != null) return { usd: plan.monthlyPriceUSD, free: plan.monthlyPriceUSD === 0 };
  const month = plan.prices.find((x) => x.period === 'month');
  if (!month) return null;
  if (month.kind === 'free' || month.amount === 0) return { text: `${month.currency} 0`, free: true };
  if (month.kind === 'exact' && month.amount != null) return { text: `${month.currency} ${num(month.amount)}`, free: false };
  return null;
};

const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * hvoyai /en/coding-plans/compare/ slugs verified to return HTTP 200 on
 * 2026-12-09, keyed by the two plan refs in alphabetical order. The slug order
 * itself follows no rule derivable from the data, which is why it is listed.
 */
export const COMPARE_SLUGS = {
  'anthropic_claude/product_subscription/max_20x|anthropic_claude/product_subscription/max_5x': 'anthropic-claude-product-subscription-max-5x-vs-anthropic-claude-product-subscription-max-20x',
  'anthropic_claude/product_subscription/max_5x|anthropic_claude/product_subscription/pro': 'anthropic-claude-product-subscription-pro-vs-anthropic-claude-product-subscription-max-5x',
  'anthropic_claude/product_subscription/max_5x|zhipu_intl/coding_plan/pro': 'anthropic-claude-product-subscription-max-5x-vs-zhipu-intl-coding-plan-pro',
  'anthropic_claude/product_subscription/pro|github/token_plan/pro': 'anthropic-claude-product-subscription-pro-vs-github-token-plan-pro',
  'anthropic_claude/product_subscription/pro|ollama/coding_plan/pro': 'anthropic-claude-product-subscription-pro-vs-ollama-coding-plan-pro',
  'anthropic_claude/product_subscription/pro|openai_codex/product_subscription/plus': 'anthropic-claude-product-subscription-pro-vs-openai-codex-product-subscription-plus',
  'anthropic_claude/product_subscription/pro|opencode/token_plan/go': 'anthropic-claude-product-subscription-pro-vs-opencode-token-plan-go',
  'anthropic_claude/product_subscription/pro|zhipu_intl/coding_plan/lite': 'anthropic-claude-product-subscription-pro-vs-zhipu-intl-coding-plan-lite',
  'github/token_plan/pro|github/token_plan/pro_plus': 'github-token-plan-pro-vs-github-token-plan-pro-plus',
  'github/token_plan/pro|github/token_plan/student': 'github-token-plan-student-vs-github-token-plan-pro',
  'github/token_plan/pro|openai_codex/product_subscription/plus': 'github-token-plan-pro-vs-openai-codex-product-subscription-plus',
  'github/token_plan/pro_plus|openai_codex/product_subscription/plus': 'github-token-plan-pro-plus-vs-openai-codex-product-subscription-plus',
  'github/token_plan/pro|opencode/token_plan/go': 'github-token-plan-pro-vs-opencode-token-plan-go',
  'minimax/token_plan/max|minimax/token_plan/plus': 'minimax-token-plan-plus-vs-minimax-token-plan-max',
  'minimax/token_plan/max|minimax/token_plan/ultra': 'minimax-token-plan-max-vs-minimax-token-plan-ultra',
  'ollama/coding_plan/pro|openai_codex/product_subscription/plus': 'ollama-coding-plan-pro-vs-openai-codex-product-subscription-plus',
  'ollama/coding_plan/pro|opencode/token_plan/go': 'ollama-coding-plan-pro-vs-opencode-token-plan-go',
  'openai_codex/product_subscription/plus|openai_codex/product_subscription/pro_5x': 'openai-codex-product-subscription-plus-vs-openai-codex-product-subscription-pro-5x',
  'openai_codex/product_subscription/pro_20x|openai_codex/product_subscription/pro_5x': 'openai-codex-product-subscription-pro-5x-vs-openai-codex-product-subscription-pro-20x',
  'volcengine_ark/token_plan/medium|volcengine_ark/token_plan/small': 'volcengine-ark-token-plan-small-vs-volcengine-ark-token-plan-medium',
  'volcengine_ark/token_plan/large|volcengine_ark/token_plan/medium': 'volcengine-ark-token-plan-medium-vs-volcengine-ark-token-plan-large',
  'kimi/coding_plan/andante|kimi/coding_plan/moderato': 'kimi-coding-plan-andante-vs-kimi-coding-plan-moderato',
  'kimi/coding_plan/allegretto|kimi/coding_plan/moderato': 'kimi-coding-plan-moderato-vs-kimi-coding-plan-allegretto',
  'kimi/coding_plan/allegretto|kimi/coding_plan/allegro': 'kimi-coding-plan-allegretto-vs-kimi-coding-plan-allegro',
  'zhipu/coding_plan/lite|zhipu/coding_plan/pro': 'zhipu-coding-plan-lite-vs-zhipu-coding-plan-pro',
  'zhipu/coding_plan/max|zhipu/coding_plan/pro': 'zhipu-coding-plan-pro-vs-zhipu-coding-plan-max',
  'aliyun_bailian/token_plan/lite|minimax/token_plan/plus': 'aliyun-bailian-token-plan-lite-vs-minimax-token-plan-plus',
  'aliyun_bailian/token_plan/standard|kimi/coding_plan/moderato': 'aliyun-bailian-token-plan-standard-vs-kimi-coding-plan-moderato',
};

/** Verified hvoyai compare URL for two plan refs, or null when none was verified. */
export const compareUrl = (refA, refB) => {
  const slug = COMPARE_SLUGS[[refA, refB].sort().join('|')];
  return slug ? `${HVEN}/coding-plans/compare/${slug}/` : null;
};

/**
 * Read and validate reference/coding-plans.json. Throws on a shape the site
 * cannot render honestly, so a changed feed fails the build instead of
 * publishing a wrong number.
 */
export const loadCodingPlans = (referenceDir) => {
  const file = path.join(referenceDir, 'coding-plans.json');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (raw.schemaVersion !== 1 || !Array.isArray(raw.plans) || !raw.plans.length) throw new Error('coding-plans.json: unexpected shape');
  const plans = [];
  const seen = new Set();
  for (const p of raw.plans) {
    if (!p.ref || seen.has(p.ref)) throw new Error(`coding-plans.json: bad ref ${p.ref}`);
    seen.add(p.ref);
    if (!p.provider || !p.planName || !Array.isArray(p.prices) || !Array.isArray(p.includedQuota) || !Array.isArray(p.modelsCovered)) {
      throw new Error(`coding-plans.json: ${p.ref} missing fields`);
    }
    if (!p.url?.startsWith(`${HVEN}/coding-plans/`)) throw new Error(`coding-plans.json: ${p.ref} has no /en/ plan page`);
    if (p.monthlyPriceUSD != null && !(Number.isFinite(p.monthlyPriceUSD) && p.monthlyPriceUSD >= 0)) throw new Error(`coding-plans.json: ${p.ref} bad monthlyPriceUSD`);
    for (const q of p.includedQuota) {
      if (!WINDOWS.some(([k]) => k === q.window) || !UNITS[q.unit]) throw new Error(`coding-plans.json: ${p.ref} unknown quota ${q.window}/${q.unit}`);
      if (!['exact', 'range', 'unlimited'].includes(q.kind)) throw new Error(`coding-plans.json: ${p.ref} unknown quota kind ${q.kind}`);
      if (!['official', 'derived'].includes(q.origin) || typeof q.estimated !== 'boolean') throw new Error(`coding-plans.json: ${p.ref} quota origin/estimated missing`);
      if (q.kind !== 'unlimited' && !(Number.isFinite(q.min) && q.min >= 0)) throw new Error(`coding-plans.json: ${p.ref} quota without an amount`);
      if ((q.origin === 'derived' || q.estimated) && q.origin === 'official' && q.estimated === false) throw new Error('unreachable');
    }
    for (const x of p.prices) {
      if (!PERIOD_LABEL[x.period] || !['exact', 'free', 'contact', 'unknown'].includes(x.kind)) throw new Error(`coding-plans.json: ${p.ref} bad price ${x.period}/${x.kind}`);
      if (x.kind === 'exact' && !(Number.isFinite(x.amount) && x.amount >= 0)) throw new Error(`coding-plans.json: ${p.ref} exact price without an amount`);
    }
    const verified = String(p.lastVerifiedAt ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(verified)) throw new Error(`coding-plans.json: ${p.ref} has no verification date`);
    plans.push({
      ref: p.ref,
      slug: slugify(`${p.sellerKey} ${p.productKey} ${p.planKey}`),
      provider: p.provider,
      sellerKey: p.sellerKey,
      planName: p.planName,
      productName: p.productName,
      productType: p.productType,
      status: p.status,
      statusNote: p.statusNote ?? '',
      region: p.region ?? null,
      monthlyPriceUSD: p.monthlyPriceUSD,
      prices: p.prices,
      includedQuota: p.includedQuota,
      modelsCovered: p.modelsCovered,
      url: p.url,
      sourceUrl: p.sourceUrl ?? null,
      lastVerifiedAt: verified,
      live: LIVE_STATUS.includes(p.status),
    });
  }
  const slugs = new Map();
  for (const p of plans) {
    if (slugs.has(p.slug)) throw new Error(`coding-plans.json: slug collision ${p.slug}`);
    slugs.set(p.slug, p);
  }
  const sellers = [...new Set(plans.map((p) => p.provider))];
  return {
    generatedAt: String(raw.generatedAt).slice(0, 10),
    plans,
    bySlug: slugs,
    byRef: new Map(plans.map((p) => [p.ref, p])),
    sellers: sellers.length,
    live: plans.filter((p) => p.live),
  };
};
