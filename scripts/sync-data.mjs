#!/usr/bin/env node
/**
 * Daily data sync for PlanVersus (planversus.github.io).
 *
 *   node scripts/sync-data.mjs               # fail on any fetch/validation error
 *   node scripts/sync-data.mjs --allow-stale # keep the last snapshot if a source fails
 *
 * Fetches the owner-listed sources (awesomeaiapi-cc/DATA-SOURCES.md) at build
 * time and writes them atomically into reference/. The generator reads only
 * these snapshots; pages never fetch data at runtime. No hvoyai HTML page is
 * fetched.
 *
 * coding-plans.json (added 2026-12-09, ADDENDUM-V2) is the structured coding-plan
 * feed: seller, plan, published price, quota and models covered. The check below
 * only guards the shape; scripts/coding-plans.mjs re-validates every field the
 * site renders and throws on anything it cannot show honestly.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'reference');
const RAW = 'https://raw.githubusercontent.com/hvoyai/awesome-ai-api/main/';
const PLANS = 'https://www.hvoyai.com/__provider-price/official-ai-plans?version=2&product=';
const ALLOW_STALE = process.argv.includes('--allow-stale');
const SLUG = /^[a-z0-9-]+$/;

const checkPlans = (product) => (j) => {
  if (j.ok !== true || j.productKey !== product) throw new Error('not ok / wrong product');
  if (!Array.isArray(j.plans) || !j.plans.length || !Array.isArray(j.items) || !Array.isArray(j.regions)) throw new Error('plans/items/regions missing');
  for (const p of j.plans) {
    if (!/^[a-z0-9-]+$/.test(p.planKey ?? '') || !p.planName?.en) throw new Error(`bad plan ${p.planKey}`);
  }
  for (const i of j.items) {
    if (!/^[A-Z]{2}$/.test(i.countryCode ?? '')) throw new Error(`bad country ${i.countryCode}`);
    if (i.status === 'available' && !(Number.isFinite(i.normalizedMonthlyCny) && i.normalizedMonthlyCny > 0)) throw new Error(`${i.planKey}/${i.countryCode}: no monthly CNY`);
  }
  const us = j.items.find((i) => i.countryCode === 'US' && i.currencyCode === 'USD' && i.channelSlug === 'web_direct' && i.fxValid && i.fxRateToCny > 0);
  if (!us) throw new Error('no US web price');
  return `${j.plans.length} plans, ${j.items.length} prices, ${j.regions.length} regions, USD→CNY ${us.fxRateToCny} (fxDate ${us.fxDate})`;
};

const SOURCES = [
  {
    file: 'model-leaderboards.json',
    url: RAW + 'model-leaderboards.json',
    check: (j) => {
      if (j.schemaVersion !== 1) throw new Error(`schemaVersion ${j.schemaVersion}`);
      if (!j.generatedAt || !j.measurementWindow?.from) throw new Error('generatedAt/measurementWindow missing');
      const models = Object.entries(j.models ?? {});
      if (models.length < 5) throw new Error('models missing');
      for (const [slug, m] of models) {
        if (m.slug !== slug || !SLUG.test(slug)) throw new Error(`bad model slug ${slug}`);
        if (!Array.isArray(m.offers)) throw new Error(`${slug}: offers is not an array`);
        for (const o of m.offers) {
          if (!SLUG.test(o.siteSlug ?? '')) throw new Error(`${slug}: unsafe site slug ${o.siteSlug}`);
          if (o.price && (!Number.isFinite(o.price.input) || !Number.isFinite(o.price.output) || o.price.currency !== 'CNY' || o.price.perTokens !== 1_000_000)) {
            throw new Error(`${slug}/${o.siteSlug}: unexpected price shape`);
          }
        }
      }
      return `${models.length} models, ${models.reduce((n, [, m]) => n + m.offers.length, 0)} offers, generatedAt ${j.generatedAt}`;
    },
  },
  {
    file: 'relay-site-details.json',
    url: RAW + 'relay-site-details.json',
    check: (j) => {
      if (j.schemaVersion !== 1) throw new Error(`schemaVersion ${j.schemaVersion}`);
      if (!j.generatedAt || !j.measurementWindow?.from) throw new Error('generatedAt/measurementWindow missing');
      const sites = Object.entries(j.sites ?? {});
      if (sites.length < 20) throw new Error('sites missing');
      for (const [slug, s] of sites) {
        if (s.slug !== slug || !SLUG.test(slug)) throw new Error(`bad site slug ${slug}`);
        for (const m of s.models ?? []) {
          if (m.lastTestResult != null && !['pass', 'fail'].includes(m.lastTestResult)) throw new Error(`${slug}: test result ${m.lastTestResult}`);
        }
      }
      return `${sites.length} sites, generatedAt ${j.generatedAt}`;
    },
  },
  ...['chatgpt', 'claude', 'gemini'].map((p) => ({ file: `official-plans-${p}.json`, url: PLANS + p, check: checkPlans(p) })),
  {
    file: 'coding-plans.json',
    url: RAW + 'coding-plans.json',
    check: (j) => {
      if (j.schemaVersion !== 1 || j.enabled !== true) throw new Error(`schemaVersion ${j.schemaVersion} / enabled ${j.enabled}`);
      if (!j.generatedAt) throw new Error('generatedAt missing');
      if (!Array.isArray(j.plans) || j.plans.length < 50) throw new Error('plans missing');
      const sellers = new Set();
      for (const p of j.plans) {
        if (!/^[a-z0-9_]+\/[a-z0-9_]+\/[a-z0-9_]+$/.test(p.ref ?? '')) throw new Error(`bad ref ${p.ref}`);
        if (!p.provider || !p.planName) throw new Error(`${p.ref}: provider/planName missing`);
        if (!['month', 'multiple', null].includes(p.billingUnit)) throw new Error(`${p.ref}: billingUnit ${p.billingUnit}`);
        if (p.monthlyPriceUSD != null && !(Number.isFinite(p.monthlyPriceUSD) && p.monthlyPriceUSD >= 0)) throw new Error(`${p.ref}: monthlyPriceUSD ${p.monthlyPriceUSD}`);
        if (!Array.isArray(p.includedQuota) || !Array.isArray(p.prices) || !Array.isArray(p.modelsCovered)) throw new Error(`${p.ref}: quota/prices/models missing`);
        for (const q of p.includedQuota) {
          if (!['rolling_5h', 'week', 'month'].includes(q.window) || !['request', 'token', 'credit'].includes(q.unit)) throw new Error(`${p.ref}: quota ${q.window}/${q.unit}`);
          if (!['exact', 'range', 'unlimited'].includes(q.kind) || !['official', 'derived'].includes(q.origin) || typeof q.estimated !== 'boolean') throw new Error(`${p.ref}: quota kind/origin`);
        }
        if (!/^https:\/\/www\.hvoyai\.com\/en\/coding-plans\/[a-z0-9_]+\/[a-z0-9_]+\/$/.test(p.url ?? '')) throw new Error(`${p.ref}: url ${p.url}`);
        if (!p.lastVerifiedAt) throw new Error(`${p.ref}: lastVerifiedAt missing`);
        sellers.add(p.sellerKey);
      }
      return `${j.plans.length} plans, ${sellers.size} sellers, generatedAt ${j.generatedAt}`;
    },
  },
];

fs.mkdirSync(DIR, { recursive: true });

let failed = 0;
for (const src of SOURCES) {
  const target = path.join(DIR, src.file);
  try {
    const res = await fetch(src.url, {
      headers: { accept: 'application/json', 'user-agent': 'planversus-build/1.0 (+https://planversus.github.io/)' },
      signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const summary = src.check(json);
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(json), 'utf8');
    fs.renameSync(tmp, target);
    console.log(`synced ${src.file}: ${summary}`);
  } catch (error) {
    failed += 1;
    console.error(`FAILED ${src.file}: ${error.message}`);
    if (!ALLOW_STALE || !fs.existsSync(target)) {
      console.error(`  no usable snapshot for ${src.file}; aborting`);
      process.exit(1);
    }
    const stat = fs.statSync(target);
    console.warn(`  keeping previous snapshot (${(stat.size / 1024).toFixed(0)} KB, mtime ${stat.mtime.toISOString()})`);
  }
}

console.log(failed ? `done with ${failed} stale snapshot(s)` : 'sync complete');
