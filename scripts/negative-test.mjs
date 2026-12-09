#!/usr/bin/env node
/**
 * Negative test for scripts/verify-build.mjs.
 *
 *   node scripts/negative-test.mjs [distDir]   # default: dist/
 *
 * For each mutation: copy the build to a temp dir, break exactly one thing, run
 * the verifier on the copy and require exit 1 with the expected item marked
 * FAIL. The untouched copy must pass first, so each failure is caused by the
 * mutation. Every one of the 20 gate items has at least one mutation.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.resolve(process.argv[2] ?? path.join(ROOT, 'dist'));
const VERIFY = path.join(ROOT, 'scripts', 'verify-build.mjs');

const read = (d, rel) => fs.readFileSync(path.join(d, rel), 'utf8');
const write = (d, rel, s) => fs.writeFileSync(path.join(d, rel), s, 'utf8');
const edit = (d, rel, fn) => {
  const before = read(d, rel);
  const after = fn(before);
  if (after === before) throw new Error(`mutation did not change ${rel}`);
  write(d, rel, after);
};
const HOME = 'index.html';
const V = 'vs/claude-pro-vs-claude-max-5x/index.html';
const VA = 'vs/claude-pro-vs-api/index.html';
const PR = 'claude/index.html';
const METHOD = 'method/index.html';
const IDX = 'vs/index.html';
const CODING = 'coding/index.html';
const CP = 'coding/ollama-coding-plan-pro/index.html';
const CV = 'vs/ollama-coding-plan-pro-vs-opencode-token-plan-go/index.html';
const inMain = (fn) => (s) => s.replace(/<main>[\s\S]*<\/main>/, (m) => fn(m));

const MUTATIONS = [
  // SEO
  ['runtime script injected', 'SEO-1', (d) => edit(d, HOME, (s) => s.replace('</body>', '<script>fetch("/data.json")</script></body>'))],
  ['client-side JS file shipped', 'SEO-1', (d) => write(d, 'app.js', 'console.log(1)')],
  ['duplicate <title>', 'SEO-2', (d) => edit(d, 'vs/claude-max-5x-vs-claude-max-20x/index.html', (s) => s.replace(/<title>[^<]*<\/title>/, read(d, V).match(/<title>[^<]*<\/title>/)[0]))],
  ['duplicate description', 'SEO-2', (d) => edit(d, 'chatgpt/index.html', (s) => s.replace(/<meta name="description" content="[^"]*">/, read(d, PR).match(/<meta name="description" content="[^"]*">/)[0]))],
  ['title not query-led', 'SEO-2', (d) => edit(d, METHOD, (s) => s.replace(/<title>Subscription vs API/, '<title>Subscription or API'))],
  ['canonical points elsewhere', 'SEO-2', (d) => edit(d, V, (s) => s.replace(/<link rel="canonical" href="[^"]+">/, '<link rel="canonical" href="https://planversus.github.io/">'))],
  ['second H1', 'SEO-2', (d) => edit(d, METHOD, (s) => s.replace('</main>', '<h1>Extra</h1></main>'))],
  ['heading level skipped', 'SEO-2', (d) => edit(d, METHOD, (s) => s.replace(/<section id="limits"><h2>([^<]*)<\/h2>/, '<section id="limits"><h4>$1</h4>'))],
  ['JSON-LD removed', 'SEO-3', (d) => edit(d, V, (s) => s.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, ''))],
  ['Offer price fabricated', 'SEO-3', (d) => edit(d, V, (s) => s.replace(/"price":"100\.00"/, '"price":"80.00"'))],
  ['BreadcrumbList dropped', 'SEO-3', (d) => edit(d, PR, (s) => s.replace('"@type":"BreadcrumbList"', '"@type":"Thing"'))],
  ['sitemap lastmod stale', 'SEO-4', (d) => edit(d, 'sitemap.xml', (s) => s.replace(/<lastmod>[^<]+<\/lastmod>/, '<lastmod>2026-01-01</lastmod>'))],
  ['page missing from sitemap', 'SEO-4', (d) => edit(d, 'sitemap.xml', (s) => s.replace(/\s*<url><loc>[^<]*\/method\/<\/loc>[^\n]*/, ''))],
  ['bare "here" anchor', 'SEO-5', (d) => edit(d, HOME, (s) => s.replace('>all plan comparisons</a>', '>here</a>'))],
  ['broken internal link', 'SEO-5', (d) => edit(d, HOME, (s) => s.replace('href="/method/">how PlanVersus', 'href="/methods/">how PlanVersus'))],
  ['orphan page not reachable', 'SEO-5', (d) => {
    fs.mkdirSync(path.join(d, 'vs', 'claude-pro-vs-orphan'), { recursive: true });
    write(d, 'vs/claude-pro-vs-orphan/index.html', read(d, METHOD));
  }],
  ['visible data date removed', 'SEO-6', (d) => edit(d, IDX, (s) => s.replace('Data updated: <time', 'Updated <time'))],
  ['table not wrapped', 'SEO-7', (d) => edit(d, HOME, (s) => s.replace('<div class="table-wrap"><table', '<div><table'))],
  ['cell loses its mobile label', 'SEO-7', (d) => edit(d, PR, (s) => s.replace(/<td data-label="[^"]+"/, '<td'))],
  // GEO
  ['llms.txt deleted', 'GEO-1', (d) => fs.rmSync(path.join(d, 'llms.txt'))],
  ['llms.txt loses a page link', 'GEO-1', (d) => edit(d, 'llms.txt', (s) => s.replace('](https://planversus.github.io/vs/claude-pro-vs-api/)', '](https://planversus.github.io/)'))],
  ['answer block removed', 'GEO-2', (d) => edit(d, V, (s) => s.replace('<div class="answer" id="summary">', '<div class="intro">'))],
  ['answer block loses its figures', 'GEO-2', (d) => edit(d, VA, (s) => s.replace(/(<div class="answer" id="summary">)[\s\S]*?(<\/div>)/, '$1<p>It depends on usage.</p>$2'))],
  ['source not named', 'GEO-3', (d) => edit(d, METHOD, (s) => s.replace(/<body>[\s\S]*<\/body>/, (b) => b.replace(/>([^<]*)</g, (m, t) => `>${t.replaceAll('hvoyai.com', 'the dataset')}<`)))],
  ['usage assumption removed', 'GEO-3', (d) => edit(d, VA, (s) => s.replace(/<p class="assume" id="assumption">[\s\S]*?<\/p>/, ''))],
  ['table caption removed', 'GEO-4', (d) => edit(d, IDX, (s) => s.replace(/<caption>[\s\S]*?<\/caption>/, ''))],
  ['column header emptied', 'GEO-4', (d) => edit(d, PR, (s) => s.replace('<th scope="col">Region</th>', '<th scope="col"></th>'))],
  ['FAQ question drifts from markup', 'GEO-5', (d) => edit(d, HOME, (s) => s.replace(/<summary><h3>[^<]+<\/h3><\/summary>/, '<summary><h3>Something else?</h3></summary>'))],
  ['FAQ item not a question', 'GEO-5', (d) => edit(d, METHOD, (s) => s.replace('"name":"Why a fixed usage instead of my own?"', '"name":"Why a fixed usage instead of my own"').replace('<h3>Why a fixed usage instead of my own?</h3>', '<h3>Why a fixed usage instead of my own</h3>'))],
  ['robots blocks GPTBot', 'GEO-6', (d) => edit(d, 'robots.txt', (s) => s.replace('User-agent: GPTBot\nAllow: /', 'User-agent: GPTBot\nDisallow: /'))],
  ['fabricated plan price', 'GEO-7', (d) => edit(d, V, (s) => s.replace(/(<span data-fact="us:claude-pro">)[^<]+/, '$1$15.00'))],
  ['fabricated relay cost', 'GEO-7', (d) => edit(d, PR, (s) => s.replace(/(<span data-fact="med:opus55">)[^<]+/, '$1$9.99'))],
  ['fabricated cheapest region', 'GEO-7', (d) => edit(d, HOME, (s) => s.replace(/(<span data-fact="cheapc:chatgpt-plus">)[^<]+/, '$1Antarctica'))],
  ['fabricated "buys" figure', 'GEO-7', (d) => edit(d, VA, (s) => s.replace(/(<span data-fact="buy:claude-pro:opus55">)[^<]+/, '$1500.0M input + 100.0M output tokens'))],
  ['fabricated number in llms.txt', 'GEO-7', (d) => edit(d, 'llms.txt', (s) => s.replace(/- Comparison pages: \d+/, '- Comparison pages: 999'))],
  ['plan dropped from home table', 'GEO-7', (d) => edit(d, HOME, (s) => s.replace(/<tr data-plan="chatgpt-go">[\s\S]*?<\/tr>\n/, ''))],
  // FUNNEL
  ['page body without hvoyai content link', 'FUNNEL-1', (d) => edit(d, METHOD, inMain((m) => m.replace(/<a href="https:\/\/www\.hvoyai\.com\/en\/[^"]+"[^>]*>([\s\S]*?)<\/a>/g, '$1')))],
  ['footer coding-plan link removed', 'FUNNEL-1', (d) => edit(d, IDX, (s) => s.replace(/(<footer>[\s\S]*?)<a href="https:\/\/www\.hvoyai\.com\/en\/coding-plans\/">([^<]*)<\/a>/, '$1$2'))],
  ['comparison loses the hvoyai compare CTA', 'FUNNEL-2', (d) => edit(d, V, (s) => s.replace(/<a href="https:\/\/www\.hvoyai\.com\/en\/coding-plans\/compare\/[^"]+" class="cta">[^<]*<\/a> /, ''))],
  ['comparison loses a plan link', 'FUNNEL-2', (d) => edit(d, 'vs/claude-pro-vs-google-ai-pro/index.html', (s) => s.replace(/ <a href="https:\/\/www\.hvoyai\.com\/en\/official-plans\/gemini\/ai-pro\/" class="cta alt">[^<]*<\/a>/, ''))],
  ['API page loses its model board link', 'FUNNEL-2', (d) => edit(d, VA, (s) => s.replace(/<a href="https:\/\/www\.hvoyai\.com\/en\/leaderboard\/opus55\/"[^>]*>([^<]*)<\/a>/g, '$1'))],
  ['product page CTA removed', 'FUNNEL-3', (d) => edit(d, PR, (s) => s.replace(/<p class="cta-row"><a href="https:\/\/www\.hvoyai\.com\/en\/official-plans\/claude\/" class="cta">[\s\S]*?<\/p>/, ''))],
  ['model row loses its board link', 'FUNNEL-3', (d) => edit(d, 'chatgpt/index.html', (s) => s.replace(/(<tr data-model="gpt62sol">[\s\S]*?)<a href="https:\/\/www\.hvoyai\.com\/en\/leaderboard\/gpt62sol\/">([^<]*)<\/a>/, '$1$2'))],
  ['model row dropped from product page', 'FUNNEL-3', (d) => edit(d, 'gemini/index.html', (s) => s.replace(/<tr data-model="gemini4neon">[\s\S]*?<\/tr>\n/, ''))],
  ['hvoyai link without /en/ prefix', 'FUNNEL-4', (d) => edit(d, V, (s) => s.replace('href="https://www.hvoyai.com/en/official-plans/', 'href="https://www.hvoyai.com/official-plans/'))],
  ['link to an unverified hvoyai page', 'FUNNEL-4', (d) => edit(d, METHOD, (s) => s.replace('</main>', '<p><a href="https://www.hvoyai.com/en/coding-plans/compare/claude-pro-vs-made-up/">Made-up comparison</a></p></main>'))],
  ['link to a plan not in the data', 'FUNNEL-4', (d) => edit(d, METHOD, (s) => s.replace('</main>', '<p><a href="https://www.hvoyai.com/en/official-plans/claude/team-monthly/">Claude Team prices</a></p></main>'))],
  ['hub page CTA removed', 'FUNNEL-5', (d) => edit(d, IDX, (s) => s.replace(/<p class="cta-row">[\s\S]*?<\/p>/, ''))],
  ['home plan row loses its hvoyai link', 'FUNNEL-5', (d) => edit(d, HOME, (s) => s.replace(/(<tr data-plan="claude-pro">[\s\S]*?)<a href="https:\/\/www\.hvoyai\.com\/en\/official-plans\/claude\/pro-monthly\/">([^<]*)<\/a>/, '$1$2'))],
  ['comparison missing from /vs/', 'FUNNEL-5', (d) => edit(d, IDX, (s) => s.replace(/<tr data-vs="chatgpt-go-vs-chatgpt-plus">[\s\S]*?<\/tr>\n/, ''))],
  // WORD
  ['"AI gateway" wording', 'WORD-1', (d) => edit(d, HOME, (s) => s.replace('AI subscription vs API: official plans against AI API relay pay-as-you-go</h1>', 'AI subscription vs API: official plans against AI gateway pay-as-you-go</h1>'))],
  ['head term missing from a page', 'WORD-1', (d) => edit(d, METHOD, (s) => s.replace(/<body>[\s\S]*<\/body>/, (b) => b.replaceAll('AI API relay', 'API reseller')))],
  ['non-partner station named', 'WORD-1', (d) => edit(d, METHOD, (s) => s.replace('</main>', '<p>Also compare duckcoding.</p></main>'))],
  ['test method internal leaked', 'WORD-1', (d) => edit(d, VA, (s) => s.replace('</main>', '<p>Each probe requests the model id directly.</p></main>'))],
  ['plan quota figure invented', 'WORD-1', (d) => edit(d, V, (s) => s.replace('not in this dataset</td>', 'about 225 messages per 5 hours</td>'))],
  ['off-data product named', 'WORD-1', (d) => edit(d, HOME, (s) => s.replace('</main>', '<p>See also planforge pricing.</p></main>'))],
  ['BingSiteAuth.xml generated', 'WORD-1', (d) => write(d, 'BingSiteAuth.xml', '<?xml version="1.0"?><users><user>X</user></users>')],
  // coding plans (ADDENDUM-V2): unpublished prices, estimated quotas, new page types
  ['coding plan price invented', 'GEO-7', (d) => edit(d, CP, (s) => s.replace(/(<span data-fact="cp:ollama-coding-plan-pro">)[^<]+/, '$1$15.00'))],
  ['unpublished price filled in', 'GEO-7', (d) => edit(d, CODING, (s) => s.replace(/(<span data-fact="cp:openai-codex-product-subscription-enterprise">)[^<]+/, '$1$30.00'))],
  ['estimated quota mark dropped', 'GEO-7', (d) => edit(d, 'coding/zhipu-intl-coding-plan-lite/index.html', (s) => s.replaceAll('48M–97M tokens per week, estimated', '48M–97M tokens per week'))],
  ['quota figure invented', 'WORD-1', (d) => edit(d, CV, (s) => s.replaceAll('not published', '500 requests per rolling 5 hours'))],
  ['coding plan page dropped from llms.txt', 'GEO-1', (d) => edit(d, 'llms.txt', (s) => s.replace('- [Ollama Pro](https://planversus.github.io/coding/ollama-coding-plan-pro/)\n', ''))],
  ['coding comparison loses its hvoyai link', 'FUNNEL-2', (d) => edit(d, CV, (s) => s.replace(/<a href="https:\/\/www\.hvoyai\.com\/en\/coding-plans\/ollama\/coding_plan\/"[^>]*>([^<]*)<\/a>/, '$1'))],
  ['link to an unverified coding plan page', 'FUNNEL-4', (d) => edit(d, CODING, (s) => s.replace('</main>', '<p><a href="https://www.hvoyai.com/en/coding-plans/ollama/coding_plan_extra/">Extra plan</a></p></main>'))],
];

const run = (dir) => spawnSync(process.execPath, [VERIFY, dir], { encoding: 'utf8' });
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'planversus-neg-'));
let bad = 0;

const control = path.join(tmpRoot, 'control');
fs.cpSync(DIST, control, { recursive: true });
const base = run(control);
if (base.status !== 0) {
  console.error('control copy does not pass verify; fix the build first');
  console.error(base.stdout);
  fs.rmSync(tmpRoot, { recursive: true, force: true });
  process.exit(1);
}
console.log('  control  untouched copy passes');

const covered = new Set();
MUTATIONS.forEach(([name, expect, apply], i) => {
  const dir = path.join(tmpRoot, String(i));
  fs.cpSync(DIST, dir, { recursive: true });
  try {
    apply(dir);
  } catch (e) {
    bad += 1;
    console.log(`  BROKEN   ${name}: ${e.message}`);
    return;
  }
  const r = run(dir);
  const caught = r.status === 1 && new RegExp(`\\[${expect}\\] FAIL`).test(r.stdout);
  if (caught) covered.add(expect); else bad += 1;
  console.log(`  ${caught ? 'rejected' : 'MISSED  '} ${expect.padEnd(9)} ${name}`);
  fs.rmSync(dir, { recursive: true, force: true });
});
fs.rmSync(tmpRoot, { recursive: true, force: true });

const ITEMS = [...['SEO', 'GEO'].flatMap((g) => [1, 2, 3, 4, 5, 6, 7].map((n) => `${g}-${n}`)), ...[1, 2, 3, 4, 5].map((n) => `FUNNEL-${n}`), 'WORD-1'];
const uncovered = ITEMS.filter((x) => !covered.has(x));
if (uncovered.length) { console.log(`  items without a caught mutation: ${uncovered.join(', ')}`); bad += 1; }

if (bad) {
  console.log(`FAIL — ${bad} problem(s) in ${MUTATIONS.length} mutations`);
  process.exit(1);
}
console.log(`PASS — all ${MUTATIONS.length} mutations rejected; all ${ITEMS.length} gate items covered`);
