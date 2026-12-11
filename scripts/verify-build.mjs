#!/usr/bin/env node
/**
 * SEO/GEO/FUNNEL gate for PlanVersus (planversus.github.io).
 *
 *   node scripts/verify-build.mjs [distDir]   # default: dist/
 *
 * 20 items: SEO 1–7, GEO 1–7, FUNNEL 1–5, WORD 1 (awesomeaiapi-cc/SEO-GEO-STANDARD.md).
 * Exit 1 on any failure. It does not import the generator: every plan price,
 * cheapest region, relay cost, implied official rate and "buys" figure is
 * recomputed here from reference/, so a number that drifts from the source (or
 * a generator bug) fails the build. Coding-plan prices and quotas are recomputed
 * through scripts/coding-plans.mjs, the one module both share, so the generator
 * cannot render a coding-plan figure the verifier does not also derive.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCodingPlans, quotaLines, priceLines, headlinePrice, STATUS_LABEL, COMPARE_SLUGS } from './coding-plans.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.resolve(process.argv[2] ?? path.join(ROOT, 'dist'));
const REF = path.join(ROOT, 'reference');
const SITE = 'https://planversus.github.io';
const HV = 'https://www.hvoyai.com';
const HVEN = `${HV}/en`;
const USAGE = { inM: 50, outM: 10 };
const USAGE_TEXT = '50M input + 10M output tokens a month';
const LINKS = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'hvoyai-links.json'), 'utf8'));
const NON_PARTNER = ['rightcode', 'heyroute', 'subrouter', 'helpaio', 'wawapi', 'cun.ai', 'cunai', 'heiyucode', 'duckcoding'];
const NON_TEXT = ['gptimage2', 'seedance20', 'doubao-seedance-2-5'];
const PRODUCTS = { claude: 'anthropic', chatgpt: 'openai', gemini: 'google' };
const FAMILY = { claude: 'Claude', chatgpt: 'GPT', gemini: 'Gemini' };

// ---------------------------------------------------------------- read build

const read = (rel) => fs.readFileSync(path.join(DIST, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(DIST, rel));
const files = [];
(function walk(dir, rel) {
  for (const name of fs.readdirSync(dir)) {
    const child = path.join(dir, name);
    const r = rel ? `${rel}/${name}` : name;
    if (fs.statSync(child).isDirectory()) walk(child, r);
    else files.push(r);
  }
})(DIST, '');
const pages = files.filter((f) => f.endsWith('.html')).map((rel) => ({ rel, url: rel === 'index.html' ? '/' : `/${rel.replace(/index\.html$/, '')}`, html: read(rel) }));
const pageByUrl = Object.fromEntries(pages.map((p) => [p.url, p]));

const results = [];
const check = (id, ok, detail) => {
  results.push({ id, ok });
  console.log(`  [${id}] ${ok ? 'ok  ' : 'FAIL'} ${detail}`);
};

const decode = (s) => s.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
const anchors = (html) => [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ href: m[1].replace(/&amp;/g, '&'), text: decode(m[2]) }));
const hvLinks = (p) => anchors(p.html).filter((a) => a.href.startsWith(HV));
const bodyOf = (html) => html.split('<body>')[1] ?? '';
const visibleText = (html) => decode(bodyOf(html).replace(/<svg[\s\S]*?<\/svg>/g, ''));
const mainOf = (html) => (html.match(/<main>([\s\S]*?)<\/main>/) ?? [])[1] ?? '';
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

// ---------------------------------------------------------------- recompute from source

const J = (f) => JSON.parse(fs.readFileSync(path.join(REF, f), 'utf8'));
const boards = J('model-leaderboards.json');
const details = J('relay-site-details.json');
const planData = Object.fromEntries(Object.keys(PRODUCTS).map((k) => [k, J(`official-plans-${k}.json`)]));
const coding = loadCodingPlans(REF);
const fx = planData.chatgpt.items.find((i) => i.countryCode === 'US' && i.currencyCode === 'USD' && i.channelSlug === 'web_direct' && i.fxValid && i.fxRateToCny > 0);
const RATE = fx.fxRateToCny;
const DATA_DATE = boards.generatedAt.slice(0, 10);

const med = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const usd = (v) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const cny = (v) => `¥${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const local = (i) => `${i.currencyCode} ${Number(i.priceAmount).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const tok = (m) => `${m >= 100 ? Math.round(m).toLocaleString('en-US') : m.toFixed(1)}M`;
const usdOf = (i) => (i.currencyCode === 'USD' ? i.priceAmount : i.normalizedMonthlyCny / RATE);

const PLAN = {};
for (const [key, j] of Object.entries(planData)) {
  for (const pl of j.plans) {
    if (pl.billingPeriod !== 'monthly' || pl.equivalentMonths !== 1) continue;
    const ok = j.items.filter((i) => i.planId === pl.planId && i.status === 'available' && i.fxValid && !i.isStale && i.normalizedMonthlyCny > 0);
    const web = ok.filter((i) => i.channelSlug === 'web_direct');
    if (!web.length) continue;
    const slug = pl.planName.en.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const cheap = [...web].sort((a, b) => usdOf(a) - usdOf(b) || a.countryCode.localeCompare(b.countryCode))[0];
    const us = web.find((i) => i.countryCode === 'US');
    const usApp = ok.find((i) => i.channelSlug === 'app_store' && i.countryCode === 'US');
    PLAN[slug] = { slug, key, planKey: pl.planKey, name: pl.planName.en, web, us, usApp, cheap, usd: us ? usdOf(us) : null, medUsd: med(web.map(usdOf)), usdBilled: web.filter((i) => i.currencyCode === 'USD').length };
  }
}
const det = new Map();
for (const [slug, s] of Object.entries(details.sites)) for (const m of s.models ?? []) det.set(`${slug}|${m.modelSlug}|${m.channel}`, m);
const nonPartner = (slug, name) => NON_PARTNER.some((b) => slug.toLowerCase().includes(b.replace('.', '')) || String(name).toLowerCase().includes(b));
const MODEL = {};
for (const m of Object.values(boards.models)) {
  if (NON_TEXT.includes(m.slug)) continue;
  const key = Object.keys(PRODUCTS).find((k) => PRODUCTS[k] === String(m.provider).toLowerCase());
  if (!key) continue;
  const rows = m.offers.filter((o) => o.price && !nonPartner(o.siteSlug, o.siteName) && det.get(`${o.siteSlug}|${m.slug}|${o.channel}`)?.lastTestResult === 'pass')
    .map((o) => ({ o, d: det.get(`${o.siteSlug}|${m.slug}|${o.channel}`) }));
  if (!rows.length) continue;
  const costs = rows.map(({ o }) => o.price.input * USAGE.inM + o.price.output * USAGE.outM);
  const r2 = (x) => Math.round(x * 100) / 100;
  const ins = rows.filter(({ d }) => d.officialPriceRatio?.input > 0).map(({ o, d }) => o.price.input / d.officialPriceRatio.input);
  const outs = rows.filter(({ d }) => d.officialPriceRatio?.output > 0).map(({ o, d }) => o.price.output / d.officialPriceRatio.output);
  MODEL[m.slug] = {
    slug: m.slug, key, n: rows.length, stations: new Set(rows.map(({ o }) => o.siteSlug)).size,
    low: Math.min(...costs), med: med(costs), official: ins.length && outs.length ? r2(med(ins)) * USAGE.inM + r2(med(outs)) * USAGE.outM : null,
  };
}
const family = (key) => Object.values(MODEL).filter((m) => m.key === key);
const ref = (key) => family(key).sort((a, b) => b.n - a.n || 0)[0];
const REGIONS = new Set(Object.values(PLAN).flatMap((p) => p.web.map((i) => i.countryCode))).size;

/** Coding plans the site may show: live plans only, keyed by the same slug the generator uses. */
const priceText = (cp) => { const h = headlinePrice(cp); return h ? (h.usd != null ? usd(h.usd) : h.text) : '—'; };
const CODING = Object.fromEntries(coding.live.map((cp) => [cp.slug, { ...cp, price: priceText(cp), quota: quotaLines(cp).join('; ') || 'not published', prices: priceLines(cp).join('; ') || 'not published', status: STATUS_LABEL[cp.status] ?? cp.status }]));

const expectedFact = (k) => {
  const [kind, a, b] = k.split(':');
  const p = PLAN[a]; const m = MODEL[a];
  switch (kind) {
    case 'us': return p?.usd != null ? usd(p.usd) : undefined;
    case 'usapp': return p?.usApp ? usd(usdOf(p.usApp)) : undefined;
    case 'cheap': return p ? usd(usdOf(p.cheap)) : undefined;
    case 'cheapc': return p?.cheap.countryName.en;
    case 'cheapl': return p ? local(p.cheap) : undefined;
    case 'regions': return p ? String(p.web.length) : undefined;
    case 'usdreg': return p ? String(p.usdBilled) : undefined;
    case 'medreg': return p ? usd(p.medUsd) : undefined;
    case 'low': return m ? usd(m.low / RATE) : undefined;
    case 'med': return m ? usd(m.med / RATE) : undefined;
    case 'off': return m?.official != null ? usd(m.official / RATE) : undefined;
    case 'n': return m ? String(m.n) : undefined;
    case 'st': return m ? String(m.stations) : undefined;
    case 'lowcny': return m ? cny(m.low) : undefined;
    case 'medcny': return m ? cny(m.med) : undefined;
    case 'buy': {
      const mm = MODEL[b];
      if (!p?.usd || !mm) return undefined;
      const r = p.usd / (mm.med / RATE);
      return `${tok(USAGE.inM * r)} input + ${tok(USAGE.outM * r)} output tokens`;
    }
    case 'cp': return CODING[a]?.price;
    case 'cq': return CODING[a]?.quota;
    case 'cpr': return CODING[a]?.prices;
    case 'cm': return CODING[a] ? String(CODING[a].modelsCovered.length) : undefined;
    case 'cs': return CODING[a]?.status;
    default: return undefined;
  }
};

const ldGraph = (p) => {
  const blocks = [...p.html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  if (blocks.length !== 1) return null;
  try { return JSON.parse(blocks[0][1])['@graph']; } catch { return null; }
};
const isProduct = (p) => /^\/(claude|chatgpt|gemini)\/$/.test(p.url);
const isVs = (p) => /^\/vs\/[a-z0-9-]+-vs-[a-z0-9-]+\/$/.test(p.url);
const isCoding = (p) => /^\/coding\/[a-z0-9-]+\/$/.test(p.url);
const vsParts = (p) => {
  const s = p.url.split('/')[2];
  for (const a of Object.keys(PLAN)) if (s.startsWith(`${a}-vs-`)) { const b = s.slice(a.length + 4); if (b === 'api' || PLAN[b]) return [a, b]; }
  return null;
};
/** A comparison page whose slug names two coding plans rather than two subscriptions. */
const codingVsPair = (p) => {
  if (!isVs(p) || vsParts(p)) return null;
  const s = p.url.split('/')[2];
  const slugs = Object.keys(CODING).sort((a, b) => b.length - a.length);
  for (const a of slugs) if (s.startsWith(`${a}-vs-`)) { const b = s.slice(a.length + 4); if (CODING[b]) return [CODING[a], CODING[b]]; }
  return null;
};

// ---------------------------------------------------------------- SEO

check('SEO-1', pages.length > 0 && pages.every((p) => !/<script(?![^>]*(?:type="application\/ld\+json"|data-analytics="baidu-tongji"))/i.test(p.html) && !/\bfetch\(|XMLHttpRequest|<iframe/i.test(p.html)) && !files.some((f) => f.endsWith('.js')),
  'static pre-rendered HTML: no runtime script, no fetch, no .js files');

{
  let ok = true; const why = [];
  const titles = new Set(); const descs = new Set();
  for (const p of pages) {
    const title = (p.html.match(/<title>([^<]*)<\/title>/) ?? [])[1];
    const desc = (p.html.match(/<meta name="description" content="([^"]*)"/) ?? [])[1];
    const canon = (p.html.match(/<link rel="canonical" href="([^"]*)"/) ?? [])[1];
    const h1 = (p.html.match(/<h1[\s>]/g) ?? []).length;
    if (!title || titles.has(title)) { ok = false; why.push(`${p.url} title ${title ? 'duplicated' : 'missing'}`); }
    if (!desc || desc.length < 50 || desc.length > 320 || descs.has(desc)) { ok = false; why.push(`${p.url} description missing/short/long/duplicated`); }
    titles.add(title); descs.add(desc);
    if (title && !/ vs /i.test(title.split(' | ')[0]) && !isCoding(p) && p.url !== '/coding/') { ok = false; why.push(`${p.url} title not query-led ("vs")`); }
    if (canon !== SITE + p.url) { ok = false; why.push(`${p.url} canonical ${canon}`); }
    if (h1 !== 1) { ok = false; why.push(`${p.url} has ${h1} h1`); }
    const hs = [...p.html.matchAll(/<h([1-6])\b/g)].map((x) => Number(x[1]));
    if (hs[0] !== 1) { ok = false; why.push(`${p.url} first heading h${hs[0]}`); }
    for (let i = 1; i < hs.length; i += 1) if (hs[i] > hs[i - 1] + 1) { ok = false; why.push(`${p.url} heading jump h${hs[i - 1]}->h${hs[i]}`); break; }
    if (!/^\/(?:(?:claude|chatgpt|gemini|method|vs|coding)\/|vs\/[a-z0-9-]+-vs-[a-z0-9-]+\/|coding\/[a-z0-9-]+\/)?$/.test(p.url)) { ok = false; why.push(`${p.url} slug`); }
    if (isVs(p) && !vsParts(p) && !codingVsPair(p)) { ok = false; why.push(`${p.url} slug names no plan in the data`); }
  }
  check('SEO-2', ok, ok ? 'unique "vs"-led titles and descriptions, self canonical, one H1, heading order, slug URLs' : why.slice(0, 4).join('; '));
}

{
  let ok = true; const why = [];
  for (const p of pages) {
    const g = ldGraph(p);
    if (!g) { ok = false; why.push(`${p.url} json-ld missing/duplicated/unparseable`); continue; }
    const types = g.map((n) => n['@type']);
    const node = g.find((n) => ['WebPage', 'CollectionPage'].includes(n['@type']));
    if (!node) { ok = false; why.push(`${p.url} no page node`); continue; }
    if (node.url !== SITE + p.url || node.dateModified !== DATA_DATE) { ok = false; why.push(`${p.url} page node url/dateModified`); }
    if (p.url !== '/' && !types.includes('BreadcrumbList')) { ok = false; why.push(`${p.url} no BreadcrumbList`); }
    if (p.html.includes('<details class="q"') !== types.includes('FAQPage')) { ok = false; why.push(`${p.url} FAQ / FAQPage mismatch`); }
    if ((p.url === '/' || p.url === '/vs/' || p.url === '/coding/' || isProduct(p)) && !types.includes('ItemList')) { ok = false; why.push(`${p.url} no ItemList`); }
    if ((p.url === '/' || p.url === '/method/' || isProduct(p) || (isVs(p) && vsParts(p)?.[1] === 'api')) && !types.includes('Dataset')) { ok = false; why.push(`${p.url} no Dataset`); }
    const want = isProduct(p) ? Object.values(PLAN).filter((x) => x.key === p.url.slice(1, -1) && x.usd != null).map((x) => x.slug)
      : isVs(p) && vsParts(p) ? vsParts(p).filter((x) => x !== 'api') : [];
    const prods = g.filter((n) => n['@type'] === 'Product');
    if (prods.length !== want.length) { ok = false; why.push(`${p.url} has ${prods.length} Product nodes, expected ${want.length}`); }
    for (const s of want) {
      const pr = prods.find((n) => n.name === PLAN[s].name);
      if (!pr || pr.offers?.['@type'] !== 'Offer' || pr.offers.priceCurrency !== 'USD' || pr.offers.price !== PLAN[s].usd.toFixed(2)) { ok = false; why.push(`${p.url} Product/Offer for ${s} does not match source`); }
    }
  }
  check('SEO-3', ok, ok ? 'JSON-LD on every page, typed per page (ItemList/FAQPage/BreadcrumbList/Dataset/Product+Offer), dateModified, Offer prices = source' : why.slice(0, 4).join('; '));
}

const robots = exists('robots.txt') ? read('robots.txt') : '';
{
  const sm = exists('sitemap.xml') ? read('sitemap.xml') : '';
  const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const mods = [...sm.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
  const ok = locs.length === pages.length && new Set(locs).size === locs.length && pages.every((p) => locs.includes(SITE + p.url))
    && mods.length === locs.length && mods.every((d) => d === DATA_DATE) && robots.includes(`Sitemap: ${SITE}/sitemap.xml`) && /User-agent: \*\nAllow: \//.test(robots);
  check('SEO-4', ok, `sitemap lists all ${pages.length} pages once with lastmod ${DATA_DATE}; robots allows all and points to it`);
}

{
  let ok = true; const why = [];
  const BARE = /^(click here|here|read more|learn more|more|link|this|details|page)$/i;
  const internal = (p) => anchors(p.html).map((a) => a.href).filter((h) => h.startsWith('/') && !h.startsWith('//')).map((h) => h.split('#')[0]);
  const reach = new Set(['/']);
  const first = internal(pageByUrl['/'] ?? { html: '' });
  first.forEach((u) => reach.add(u));
  for (const u of first) if (pageByUrl[u]) internal(pageByUrl[u]).forEach((x) => reach.add(x));
  for (const p of pages) {
    if (!reach.has(p.url)) { ok = false; why.push(`${p.url} not within 2 clicks of home`); }
    for (const a of anchors(p.html)) {
      if (!a.text || BARE.test(a.text)) { ok = false; why.push(`${p.url} bare anchor "${a.text}"`); }
      if (a.href.startsWith('/') && !a.href.startsWith('//')) {
        const h = a.href.split('#')[0];
        if (!(h.endsWith('/') ? exists(`${h.slice(1)}index.html`) : exists(h.slice(1)))) { ok = false; why.push(`${p.url} broken internal ${h}`); }
      }
    }
  }
  check('SEO-5', ok, ok ? 'every page within 2 clicks of home; internal links resolve; descriptive anchor text' : why.slice(0, 4).join('; '));
}

check('SEO-6', pages.every((p) => p.html.includes(`Data updated: <time datetime="${DATA_DATE}">${DATA_DATE}</time>`) && p.html.includes(`"dateModified":"${DATA_DATE}"`)),
  `visible "Data updated: ${DATA_DATE}" on every page + dateModified in JSON-LD`);

{
  const css = exists('styles.css') ? read('styles.css') : '';
  const why = [];
  if (!css || Buffer.byteLength(css) > 20_000) why.push('styles.css missing or > 20 KB');
  if (!/@media \(max-width:\d+px\)[\s\S]*td::before\{content:attr\(data-label\)/.test(css)) why.push('no stacked mobile table layout in CSS');
  for (const p of pages) {
    if (!p.html.includes('name="viewport"') || (p.html.match(/<link rel="stylesheet"/g) ?? []).length !== 1 || Buffer.byteLength(p.html) > 400_000) why.push(`${p.url} viewport/stylesheet/size`);
    if ((p.html.match(/<table\b/g) ?? []).length !== (p.html.match(/<div class="table-wrap"><table\b/g) ?? []).length) why.push(`${p.url} table without wrapper`);
    if (/<td(?![^>]*data-label="[^"]+")/.test(p.html)) why.push(`${p.url} cell without data-label (mobile)`);
  }
  check('SEO-7', !why.length, why.length ? why.slice(0, 3).join('; ') : 'no JS, one small stylesheet, pages < 400 KB, tables wrapped and stacked on mobile via data-label');
}

// ---------------------------------------------------------------- GEO

const llms = exists('llms.txt') ? read('llms.txt') : '';
{
  const why = [];
  if (!llms.startsWith('# PlanVersus\n')) why.push('llms.txt missing or no title');
  if (!/^> .+/m.test(llms)) why.push('llms.txt has no summary line');
  for (const p of pages) if (!llms.includes(`](${SITE}${p.url})`)) why.push(`llms.txt does not link ${p.url}`);
  if (!llms.includes(`Usage assumption: ${USAGE_TEXT}`)) why.push('llms.txt lacks the usage assumption');
  check('GEO-1', !why.length, why.length ? why.slice(0, 3).join('; ') : `llms.txt: title, summary, key facts, links to all ${pages.length} pages`);
}

{
  const why = [];
  for (const p of pages) {
    const m = mainOf(p.html);
    const after = m.split(/<p class="stamp">[\s\S]*?<\/p>\n/)[1] ?? '';
    const ans = (after.match(/^<div class="answer" id="summary">([\s\S]*?)<\/div>/) ?? [])[1];
    if (!ans) { why.push(`${p.url} answer block not first after the date line`); continue; }
    const figure = isCoding(p) || p.url === '/coding/' || codingVsPair(p) ? /data-fact="cp:/.test(ans) : /data-fact=/.test(ans) && /\$\d/.test(decode(ans));
    if (!figure) why.push(`${p.url} answer block has no sourced figure`);
    if (decode(ans).length > 900) why.push(`${p.url} answer block too long to quote`);
  }
  check('GEO-2', !why.length, why.length ? why.slice(0, 3).join('; ') : 'answer-first: every page opens with a short summary carrying sourced dollar figures');
}

{
  const why = [];
  const box = `Every relay cost on this page is for ${USAGE_TEXT} on one model`;
  for (const p of pages) {
    const t = visibleText(p.html);
    if (!t.includes('hvoyai.com')) why.push(`${p.url} does not name hvoyai.com as source`);
    if (!t.includes(box) || !t.includes(`¥${RATE} per $1`)) why.push(`${p.url} usage assumption / fx rate not stated`);
  }
  const mt = visibleText(pageByUrl['/method/']?.html ?? '');
  if (!mt.includes(`input price per 1M tokens × ${USAGE.inM} + output price per 1M tokens × ${USAGE.outM}`)) why.push('/method/ lacks the cost formula');
  check('GEO-3', !why.length, why.length ? why.slice(0, 3).join('; ') : 'every page names hvoyai.com and repeats the usage assumption + fx rate; /method/ states the formula');
}

{
  const why = [];
  for (const p of pages) {
    for (const t of p.html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)) {
      const cap = (t[1].match(/^<caption>([\s\S]*?)<\/caption>/) ?? [])[1];
      if (!cap || decode(cap).length < 25) { why.push(`${p.url} table without a descriptive caption`); break; }
      const ths = [...(t[1].match(/<thead>([\s\S]*?)<\/thead>/) ?? ['', ''])[1].matchAll(/<th scope="col">([\s\S]*?)<\/th>/g)];
      if (!ths.length || ths.some((h) => !decode(h[1]))) { why.push(`${p.url} table with empty/missing column header`); break; }
    }
  }
  check('GEO-4', !why.length, why.length ? why.slice(0, 3).join('; ') : 'every table has a caption naming what it is and explicit column headers');
}

{
  const why = [];
  for (const p of pages) {
    const qs = [...p.html.matchAll(/<details class="q"><summary><h3>([\s\S]*?)<\/h3><\/summary><p>([\s\S]*?)<\/p><\/details>/g)].map((m) => [decode(m[1]), decode(m[2])]);
    const faq = (ldGraph(p) ?? []).find((n) => n['@type'] === 'FAQPage');
    if (!faq) { if (qs.length) why.push(`${p.url} FAQ without markup`); continue; }
    const ml = faq.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]);
    if (JSON.stringify(ml) !== JSON.stringify(qs)) why.push(`${p.url} FAQ HTML and FAQPage differ`);
    if (qs.length < 3) why.push(`${p.url} fewer than 3 FAQ items`);
    if (qs.some(([q, a]) => !q.endsWith('?') || a.length < 40)) why.push(`${p.url} FAQ item not a question / answer too thin`);
  }
  for (const p of pages.filter(isVs)) if (!p.html.includes('<details class="q"')) why.push(`${p.url} has no FAQ`);
  check('GEO-5', !why.length, why.length ? why.slice(0, 3).join('; ') : 'FAQs in question form, ≥3 per page, HTML identical to FAQPage markup');
}

{
  const bots = ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended', 'CCBot'];
  const ok = !/Disallow:\s*\/\S*/i.test(robots.replace(/Disallow:\s*$/gm, '')) && bots.every((b) => new RegExp(`User-agent: ${b}\\nAllow: /`).test(robots));
  check('GEO-6', ok, `robots.txt allows all crawlers and names ${bots.join(', ')} with Allow: /`);
}

{
  const why = [];
  let n = 0;
  for (const p of pages) {
    for (const m of p.html.matchAll(/<span data-fact="([^"]+)">([^<]*)<\/span>/g)) {
      n += 1;
      const want = expectedFact(m[1]);
      if (want === undefined) why.push(`${p.url} unknown fact ${m[1]}`);
      else if (decode(m[2]) !== want) why.push(`${p.url} ${m[1]} reads "${decode(m[2])}", source says "${want}"`);
    }
  }
  // llms.txt carries the same facts in plain text
  const plans = Object.values(PLAN).filter((p) => p.usd != null);
  const kf = (label, v) => { if (!llms.includes(`- ${label}: ${v}\n`)) why.push(`llms.txt "${label}" is not ${v}`); };
  kf('Regions with official prices', REGIONS);
  kf('Models with relay costs', Object.keys(MODEL).length);
  if (!new RegExp(`- Plans compared: ${plans.length} \\(`).test(llms)) why.push(`llms.txt plan count is not ${plans.length}`);
  for (const p of plans) if (!llms.includes(`- ${p.name}: ${usd(p.usd)}; cheapest region ${p.cheap.countryName.en} ${local(p.cheap)} (about ${usd(usdOf(p.cheap))})`)) why.push(`llms.txt line for ${p.name} differs from source`);
  for (const m of Object.values(MODEL)) if (!llms.includes(`: lowest ${usd(m.low / RATE)}, median ${usd(m.med / RATE)} (${m.n} passing offers)`)) why.push(`llms.txt line for ${m.slug} differs from source`);
  const vsCount = pages.filter(isVs).length;
  kf('Comparison pages', vsCount);
  // the home page must carry every plan and every relay model
  const home = pageByUrl['/']?.html ?? '';
  if (new Set([...home.matchAll(/<tr data-plan="([^"]+)"/g)].map((m) => m[1])).size !== plans.length) why.push('home plan table does not list every plan');
  if (new Set([...home.matchAll(/<tr data-model="([^"]+)"/g)].map((m) => m[1])).size !== Object.keys(MODEL).length) why.push('home relay table does not list every model');
  check('GEO-7', !why.length && n > 100, why.length ? why.slice(0, 3).join('; ') : `${n} marked facts across ${pages.length} pages + llms.txt all equal the recomputed source values`);
}

// ---------------------------------------------------------------- FUNNEL

const allowedHv = (href) => {
  const fixed = [LINKS.home, LINKS.codingPlansHub, LINKS.compareHub, LINKS.leaderboardHub, ...Object.values(LINKS.codingPlanProduct), ...Object.values(LINKS.compare)];
  if (fixed.includes(href)) return true;
  let m = /^https:\/\/www\.hvoyai\.com\/en\/official-plans\/([a-z]+)\/(?:([a-z0-9-]+)\/)?$/.exec(href);
  if (m) return Boolean(planData[m[1]]) && (!m[2] || Object.values(PLAN).some((p) => p.key === m[1] && p.planKey === m[2]));
  m = /^https:\/\/www\.hvoyai\.com\/en\/leaderboard\/([a-z0-9-]+)\/$/.exec(href);
  if (m) return Boolean(MODEL[m[1]]);
  m = /^https:\/\/www\.hvoyai\.com\/en\/coding-plans\/([a-z0-9_]+)\/([a-z0-9_]+)\/$/.exec(href);
  if (m) return coding.plans.some((p) => p.url === href);
  m = /^https:\/\/www\.hvoyai\.com\/en\/coding-plans\/compare\/([a-z0-9-]+)\/$/.exec(href);
  if (m) return Object.values(COMPARE_SLUGS).includes(m[1]) || Object.values(LINKS.compare).includes(href);
  return false;
};

{
  const why = [];
  for (const p of pages) {
    const content = hvLinks(p).filter((a) => a.href.startsWith(`${HVEN}/`) && a.href !== LINKS.home && mainOf(p.html).includes(`href="${a.href}"`));
    if (!content.length) why.push(`${p.url} has no hvoyai /en/ content link in the page body`);
    if (!p.html.includes(`<footer>`) || !new RegExp(`<footer>[\\s\\S]*href="${reEsc(LINKS.codingPlansHub)}"`).test(p.html)) why.push(`${p.url} footer lacks the coding-plan link`);
  }
  check('FUNNEL-1', !why.length, why.length ? why.slice(0, 3).join('; ') : 'every page carries hvoyai /en/ content links in the body and the coding-plan link in the footer');
}

{
  const why = [];
  for (const p of pages.filter(isVs)) {
    const parts = vsParts(p);
    if (!parts) {
      const pair = codingVsPair(p);
      if (!pair) { why.push(`${p.url} unknown pair`); continue; }
      const links = new Set(hvLinks(p).map((a) => a.href));
      for (const cp of pair) if (!links.has(cp.url)) why.push(`${p.url} does not link ${cp.url}`);
      if (!/<\/div>\n<p class="cta-row"><a href="https:\/\/www\.hvoyai\.com\/en\//.test(mainOf(p.html))) why.push(`${p.url} hvoyai CTA not right after the answer`);
      continue;
    }
    const links = new Set(hvLinks(p).map((a) => a.href));
    for (const s of parts.filter((x) => x !== 'api')) {
      const u = `${HVEN}/official-plans/${PLAN[s].key}/${PLAN[s].planKey}/`;
      if (!links.has(u)) why.push(`${p.url} does not link ${u}`);
    }
    const cmp = LINKS.compare[parts.join('|')];
    if (cmp && !new RegExp(`<p class="cta-row"><a href="${reEsc(cmp)}" class="cta">`).test(p.html)) why.push(`${p.url} lacks the hvoyai compare CTA`);
    if (!/<\/div>\n<p class="cta-row"><a href="https:\/\/www\.hvoyai\.com\/en\//.test(mainOf(p.html))) why.push(`${p.url} hvoyai CTA not right after the answer`);
    if (parts[1] === 'api') {
      const r = ref(PLAN[parts[0]].key);
      if (!links.has(`${HVEN}/leaderboard/${r.slug}/`)) why.push(`${p.url} does not link the reference model board`);
    }
  }
  check('FUNNEL-2', !why.length, why.length ? why.slice(0, 3).join('; ') : 'every comparison page CTAs to hvoyai right after the answer and links each plan\'s /en/official-plans/ page (and /en/coding-plans/compare/ where it exists)');
}

{
  const why = [];
  for (const p of pages.filter(isProduct)) {
    const key = p.url.slice(1, -1);
    if (!new RegExp(`<div class="answer" id="summary">[\\s\\S]*?</div>\\n<p class="cta-row"><a href="${reEsc(`${HVEN}/official-plans/${key}/`)}" class="cta">`).test(p.html)) why.push(`${p.url} CTA to /en/official-plans/${key}/ not right after the answer`);
    const rows = [...p.html.matchAll(/<tr data-model="([^"]+)">([\s\S]*?)<\/tr>/g)];
    const want = family(key).map((m) => m.slug).sort().join();
    if ([...new Set(rows.map((r) => r[1]))].sort().join() !== want) why.push(`${p.url} model rows differ from source family`);
    for (const r of rows) if (!r[2].includes(`href="${HVEN}/leaderboard/${r[1]}/"`)) { why.push(`${p.url} model row ${r[1]} lacks its hvoyai board link`); break; }
    const prow = [...p.html.matchAll(/<tr data-plan="([^"]+)">/g)].map((m) => m[1]).sort().join();
    if (prow !== Object.values(PLAN).filter((x) => x.key === key).map((x) => x.slug).sort().join()) why.push(`${p.url} plan rows differ from source`);
  }
  check('FUNNEL-3', !why.length, why.length ? why.slice(0, 3).join('; ') : 'product pages: /en/official-plans/<product>/ CTA after the answer; every source plan and family model listed, each model row links its hvoyai board');
}

{
  const why = [];
  for (const p of pages) {
    for (const a of hvLinks(p)) {
      if (!a.href.startsWith(`${HVEN}/`)) { why.push(`${p.url} -> ${a.href} (no /en/ prefix)`); continue; }
      if (!allowedHv(a.href)) why.push(`${p.url} -> ${a.href} (not a verified or data-backed target)`);
    }
  }
  check('FUNNEL-4', !why.length, why.length ? why.slice(0, 3).join('; ') : 'every hvoyai link uses /en/ and targets a verified page or a plan/model present in the data');
}

{
  const why = [];
  for (const u of ['/', '/vs/', '/method/']) {
    if (!/<div class="answer" id="summary">[\s\S]*?<\/div>\n<p class="cta-row"><a href="https:\/\/www\.hvoyai\.com\/en\/[^"]+" class="cta">/.test(pageByUrl[u]?.html ?? '')) why.push(`${u} missing the hvoyai CTA after the answer`);
  }
  for (const p of pages) {
    for (const r of p.html.matchAll(/<tr data-plan="([^"]+)">([\s\S]*?)<\/tr>/g)) {
      const pl = PLAN[r[1]];
      if (!pl || !r[2].includes(`href="${HVEN}/official-plans/${pl.key}/${pl.planKey}/"`)) { why.push(`${p.url} plan row ${r[1]} lacks its hvoyai plan link`); break; }
    }
  }
  const vsPages = pages.filter((p) => isVs(p) && vsParts(p)).map((p) => p.url);
  const codingVsPages = pages.filter((p) => codingVsPair(p)).map((p) => p.url);
  const idx = pageByUrl['/vs/']?.html ?? '';
  const home = pageByUrl['/']?.html ?? '';
  for (const u of [...vsPages, ...codingVsPages]) {
    if (!idx.includes(`<a href="${u}">`)) why.push(`/vs/ does not list ${u}`);
    if (!home.includes(`<a href="${u}">`)) why.push(`home does not link ${u}`);
  }
  if ([...idx.matchAll(/<tr data-vs=/g)].length !== vsPages.length) why.push('/vs/ row count differs from comparison pages');
  if ([...idx.matchAll(/<tr data-cvs=/g)].length !== codingVsPages.length) why.push('/vs/ coding row count differs from coding comparison pages');
  check('FUNNEL-5', !why.length, why.length ? why.slice(0, 3).join('; ') : `hub pages CTA to hvoyai; every plan row links its hvoyai plan page; all ${vsPages.length} comparisons listed on home and /vs/`);
}

// ---------------------------------------------------------------- WORD

{
  const why = [];
  const BANNED = ['ai gateway', ...NON_PARTNER, 'requestedmodelid', 'outputratemethod', 'endtoendoutputrate', 'samplecount', 'probe', 'officialpriceratio', 'latencyhistory', 'claude-opus-5-5', 'claude-opus-4', 'planforge'];
  const QUOTA = /\b\d[\d,.]*\s*(?:messages|prompts|requests|credits)\b|\/\s*5\s*h\b|per 5 hours|5-hour (?:window|limit)/i;
  for (const p of pages) {
    const low = p.html.toLowerCase();
    for (const w of BANNED) if (low.includes(w)) why.push(`${p.url} contains "${w}"`);
    const t = visibleText(p.html);
    if (!/AI API relay/.test(t)) why.push(`${p.url} lacks "AI API relay"`);
    if (QUOTA.test(t)) {
      // Every quota cell must be exactly a coding plan's published quota line, so a figure
      // cannot be invented and an estimated one cannot lose its "estimated" mark.
      const allowed = new Set(Object.values(CODING).map((c) => c.quota));
      const chunks = [...p.html.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g), ...p.html.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => decode(m[1]));
      for (const chunk of chunks) {
        if (QUOTA.test(chunk) && ![...allowed].some((q) => chunk.includes(q))) why.push(`${p.url} states a quota figure that is not a published coding-plan quota`);
      }
    }
    for (const m of p.html.matchAll(/\/en\/sites\/([^/"]+)\//g)) if (!details.sites[m[1]]) why.push(`${p.url} names relay ${m[1]} not in hvoyai data`);
  }
  for (const w of BANNED) if (llms.toLowerCase().includes(w)) why.push(`llms.txt contains "${w}"`);
  if (QUOTA.test(llms) && !/estimated/.test(llms)) why.push('llms.txt states a quota figure without marking estimates');
  if (files.some((f) => /bingsiteauth/i.test(f))) why.push('BingSiteAuth.xml present in build');
  check('WORD-1', !why.length, why.length ? why.slice(0, 3).join('; ') : '"AI API relay" on every page; no "AI gateway"; no method internals; no quota figures; no off-data products; no BingSiteAuth.xml');
}

const failed = results.filter((r) => !r.ok);
console.log(failed.length ? `FAIL — ${failed.length} of ${results.length} items: ${failed.map((r) => r.id).join(', ')}` : `PASS — all ${results.length} items (${pages.length} pages, data ${DATA_DATE})`);
process.exit(failed.length ? 1 : 0);
