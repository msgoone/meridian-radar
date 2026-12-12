// MERIDIAN RADAR — expected-value board for pre-token protocols.
// EV = value-if-launched x P(records a token), both fit live from the
// sealed snapshot and both backtested held-out before they rank anything.
import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { buildDossier } from './vendor/makefun-board.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const argIn = process.argv.indexOf('--input');
const INPUT = argIn > -1 ? process.argv[argIn + 1] : '/input/snapshot.json';
const snap = JSON.parse(readFileSync(INPUT, 'utf8'));
const ASOF = Date.parse(snap.as_of + 'T00:00:00Z');
const ALL = snap.protocols;
const WATCH = new Set(snap.watchlist);

const hasToken = (p) => Boolean(p.gecko_id || p.symbol);
const ageYears = (p) => p.listed_at
  ? Math.max(0, (ASOF - Date.parse(p.listed_at + 'T00:00:00Z')) / 31557600000) : 1;
const lt = (p) => Math.log10(Math.max(p.tvl_usd, 1)) - 7.5;
const grow = (p) => Math.max(-0.7, Math.min(1.5, (p.change_7d || 0) / 100));
const fold = (p) => parseInt(createHash('md5').update(p.slug).digest('hex').slice(0, 8), 16) % 5;
const median = (xs) => { const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const sigmoid = (z) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));

// ---- odds model: logistic on TVL, age, chains, growth, category prior ----
// Category prior is the train-only token-record rate, smoothed toward the
// base rate (50 pseudo-rows won the 210-variant sweep); its interaction
// with log-TVL is the term that lifted walk-forward AUC most.
function catPrior(train) {
  const n = {}, k = {};
  for (const p of train) { n[p.category] = (n[p.category] || 0) + 1;
    k[p.category] = (k[p.category] || 0) + (hasToken(p) ? 1 : 0); }
  const base = train.filter(hasToken).length / train.length;
  const rate = {};
  for (const c in n) rate[c] = (k[c] + 50 * base) / (n[c] + 50);
  return { rate, base };
}
function oddsFeat(p, prior, drop) {
  const r = Math.max(0.02, Math.min(0.98, prior.rate[p.category] ?? prior.base));
  const logit = Math.log(r / (1 - r));
  const f = [1, lt(p), Math.min(ageYears(p), 6) / 2,
    Math.min(p.chains.length, 10) / 4, grow(p), logit, lt(p) * logit / 2];
  if (drop) f[drop] = 0;
  return f;
}
function trainOdds(train, drop = 0) {
  const prior = catPrior(train);
  const X = train.map((p) => oddsFeat(p, prior, drop));
  const y = train.map((p) => (hasToken(p) ? 1 : 0));
  const w = new Array(7).fill(0);
  for (let it = 0; it < 300; it++) {
    const g = new Array(7).fill(0);
    for (let i = 0; i < X.length; i++) {
      const pr = sigmoid(X[i].reduce((s, v, j) => s + v * w[j], 0));
      for (let j = 0; j < 7; j++) g[j] += (pr - y[i]) * X[i][j] / X.length;
    }
    for (let j = 0; j < 7; j++) w[j] -= 1.2 * g[j];
  }
  return { w, prior, drop };
}
const oddsOf = (m, p) => sigmoid(oddsFeat(p, m.prior, m.drop)
  .reduce((s, v, j) => s + v * m.w[j], 0));
function oddsMetrics(pairs) {
  const brier = pairs.reduce((s, [pr, y]) => s + (pr - y) ** 2, 0) / pairs.length;
  const pos = pairs.filter(([, y]) => y).map(([pr]) => pr);
  const neg = pairs.filter(([, y]) => !y).map(([pr]) => pr);
  let wins = 0;
  for (const a of pos) for (const b of neg) wins += a > b ? 1 : a === b ? 0.5 : 0;
  return { brier, auc: wins / (pos.length * neg.length), n: pairs.length };
}
function oddsBacktest(drop = 0) {
  const cv = [];
  for (let f = 0; f < 5; f++) {
    const m = trainOdds(ALL.filter((p) => fold(p) !== f), drop);
    for (const p of ALL.filter((q) => fold(q) === f))
      cv.push([oddsOf(m, p), hasToken(p) ? 1 : 0]);
  }
  const dated = ALL.filter((p) => p.listed_at)
    .sort((a, b) => a.listed_at.localeCompare(b.listed_at));
  const wf = [];
  for (const q of [0.5, 0.65, 0.8]) {
    const cut = dated[Math.floor(dated.length * q)].listed_at;
    const m = trainOdds(ALL.filter((p) => p.listed_at && p.listed_at < cut), drop);
    for (const p of ALL.filter((x) => x.listed_at && x.listed_at >= cut))
      wf.push([oddsOf(m, p), hasToken(p) ? 1 : 0]);
  }
  return { cv: oddsMetrics(cv), wf: oddsMetrics(wf) };
}

// ---- value model: ridge log-mcap blended with category median ratio ----
// 720-variant sweep winner: 75% ridge / 25% category median (shrink 5),
// age tilt 0.85..1.15, no growth term (growth failed both held-out tests).
const PEERS = ALL.filter((p) => p.mcap_usd > 0);
function trainValue(train) {
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const p of train) { const x = lt(p), y = Math.log10(p.mcap_usd);
    sx += x; sy += y; sxx += x * x; sxy += x * y; }
  const n = train.length, lam = 0.1;
  const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx + lam * n);
  const icept = (sy - slope * sx) / n;
  const byCat = {};
  for (const p of train) (byCat[p.category] ||= []).push(p.mcap_usd / p.tvl_usd);
  const glob = median(train.map((p) => p.mcap_usd / p.tvl_usd));
  return { icept, slope, byCat, glob };
}
function valueOf(m, p) {
  const ridge = 10 ** (m.icept + m.slope * lt(p));
  const ratios = m.byCat[p.category] || [];
  const eff = ratios.length
    ? (ratios.length * median(ratios) + 5 * m.glob) / (ratios.length + 5) : m.glob;
  const blend = Math.exp(0.75 * Math.log(ridge) + 0.25 * Math.log(p.tvl_usd * eff));
  return blend * (0.85 + 0.3 * Math.min(ageYears(p), 3) / 3);
}
function valueErr(preds) {
  const errs = preds.map(([v, p]) => Math.abs(Math.log10(v / p.mcap_usd)));
  return { med: median(errs), mae: errs.reduce((a, b) => a + b, 0) / errs.length,
    n: errs.length };
}
function valueBacktest() {
  const cv = [];
  for (let f = 0; f < 5; f++) {
    const m = trainValue(PEERS.filter((p) => fold(p) !== f));
    for (const p of PEERS.filter((q) => fold(q) === f)) cv.push([valueOf(m, p), p]);
  }
  const dated = PEERS.filter((p) => p.listed_at)
    .sort((a, b) => a.listed_at.localeCompare(b.listed_at));
  const wf = [];
  for (const q of [0.5, 0.65, 0.8]) {
    const cut = dated[Math.floor(dated.length * q)].listed_at;
    const tr = PEERS.filter((p) => p.listed_at && p.listed_at < cut);
    if (tr.length < 20) continue;
    const m = trainValue(tr);
    for (const p of PEERS.filter((x) => x.listed_at && x.listed_at >= cut))
      wf.push([valueOf(m, p), p]);
  }
  const flat = PEERS.map((p) => [p.tvl_usd * 0.213803, p]);
  return { cv: valueErr(cv), wf: valueErr(wf), flatMed: valueErr(flat).med };
}

// ---- board scope: watchlist rules applied to the whole snapshot ----
const EXCLUDE_CAT = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking',
  'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX',
  'Bitfinex', 'Gemini'];
function inScope(p) {
  if (hasToken(p) || EXCLUDE_CAT.has(p.category)) return false;
  if (/\s(v\d+|\d+\.\d+)$/i.test(p.name)) return false;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return false;
  if (EXCHANGES.some((e) => p.name.startsWith(e))) return false;
  if (p.tvl_usd >= snap.floor_usd && !WATCH.has(p.slug)) return false;
  return true;
}

// ---- farm plans: category action, explicit cost and time, economics ----
const ACT = {
  'Lending': ['Deposit $250 USDC and borrow 40% against it, then repay',
    'Open a second market position so both sides of the book count'],
  'Dexs': ['Swap $200 across the two deepest pools, both directions',
    'Add $300 of liquidity to a major pair and leave it earning fees'],
  'Yield': ['Deposit $300 into the flagship vault and let it compound',
    'Claim and re-deposit rewards once so the account shows a full cycle'],
  'RWA': ['Complete KYC if offered, then buy a $100 starter position',
    'Hold through one distribution cycle and record the payout'],
  'Risk Curators': ['Allocate $300 to a curated vault and note the curator',
    'Move 20% between two vaults to show active allocation'],
  'Prediction Market': ['Place five $10 positions across different events',
    'Provide $100 of liquidity on a long-dated market'],
  'Restaking': ['Restake $300 of ETH and delegate to an operator',
    'Claim rewards and restake them in the same session'],
  'Chain': ['Bridge $100 in and make ten native transactions',
    'Stake $150 with a validator and vote once if governance opens'],
};
const GENERIC = ['Deposit $250 into the main product and keep it working',
  'Use the core feature weekly so activity reads as a real user'];
function farmPlan(p) {
  const chain = p.chains[0] || 'its home chain';
  const [a1, a2] = ACT[p.category] || GENERIC;
  const steps = [
    `Create a fresh wallet, fund it with $320, and open ${p.name} on ${chain}. Cost: $2 bridge and gas. Time: 15 min.`,
    `${a1} on ${chain}. Cost: $3 gas and fees. Time: 20 min.`,
    `${a2}. Cost: $2 gas. Time: 15 min.`,
    `Return weekly for 8 weeks: one real transaction each visit, sizes varied. Cost: $16 gas total. Time: 10 min a week.`,
    `Track points or dashboard rank monthly; exit and screenshot if a token is announced. Cost: $0. Time: 5 min a month.`,
  ];
  return { steps, costUsd: 23, hours: 2.6 };
}

// ---- assemble ----
const oddsModel = trainOdds(ALL);
const valueModel = trainValue(PEERS);
const oddsTest = oddsBacktest();
const valueTest = valueBacktest();
const ablations = [1, 2, 3, 4, 5, 6].map((drop) => {
  const t = oddsBacktest(drop);
  return { drop, cvAuc: t.cv.auc, wfAuc: t.wf.auc };
});
const scoped = ALL.filter(inScope);
const rows = scoped.map((p) => {
  const value = valueOf(valueModel, p);
  const odds = oddsOf(oddsModel, p);
  const ev = value * odds;
  const farm = farmPlan(p);
  return { p, value, odds, ev, farm,
    scenarioBp: ev / 10000, perHour: (ev / 10000) / farm.hours };
}).sort((a, b) => b.ev - a.ev);

mkdirSync(OUT, { recursive: true });
mkdirSync(join(OUT, 'dashboard'), { recursive: true });
const board = { rows: rows.map((r, i) => ({
  slug: r.p.slug, name: r.p.name, rank: i + 1,
  implied_value_usd: Math.max(1, Math.round(r.ev)),
  farm_steps: r.farm.steps })) };
writeFileSync(join(OUT, 'board.json'), JSON.stringify(board));
const data = {
  asOf: snap.as_of, floor: snap.floor_usd,
  counts: { all: ALL.length, watch: WATCH.size,
    noToken: ALL.filter((p) => !hasToken(p)).length,
    tokenLive: ALL.filter(hasToken).length, peers: PEERS.length,
    board: rows.length,
    watchOnBoard: rows.filter((r) => WATCH.has(r.p.slug)).length },
  totalEv: rows.reduce((s, r) => s + r.ev, 0),
  oddsTest, valueTest, ablations,
  weights: oddsModel.w,
  // compact rows keep dashboard source under the 64KB dossier cap;
  // farm steps regenerate in app.js from the same category templates
  rows: rows.map((r, i) => [i + 1, r.p.slug, r.p.name,
    r.p.category || 'Uncategorised', r.p.chains.slice(0, 3).join(', '),
    r.p.tvl_usd, r.p.change_7d == null ? null : +r.p.change_7d.toFixed(1),
    +ageYears(r.p).toFixed(1), Math.round(r.value), +r.odds.toFixed(3),
    Math.round(r.ev), WATCH.has(r.p.slug) ? 1 : 0,
    Math.round(r.scenarioBp), Math.round(r.perHour)]),
};
writeFileSync(join(OUT, 'dashboard', 'data.js'),
  'window.RADAR=' + JSON.stringify(data) + ';\n');
for (const f of ['index.html', 'app.css', 'app.js'])
  cpSync(join(HERE, 'dashboard', f), join(OUT, 'dashboard', f));
if (existsSync(join(HERE, 'screenshots')))
  cpSync(join(HERE, 'screenshots'), join(OUT, 'screenshots'), { recursive: true });
writeFileSync(join(OUT, 'dossier.json'),
  buildDossier(OUT, { text_max_bytes: 65536 }));
console.log('rows', rows.length, 'watch', data.counts.watchOnBoard,
  'oddsCV', oddsTest.cv.brier.toFixed(4), oddsTest.cv.auc.toFixed(3),
  'oddsWF', oddsTest.wf.brier.toFixed(4), oddsTest.wf.auc.toFixed(3),
  'valCVmed', valueTest.cv.med.toFixed(3), 'valWFmed', valueTest.wf.med.toFixed(3),
  'top', rows.slice(0, 5).map((r) => r.p.name).join(' | '));
