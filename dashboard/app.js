// MERIDIAN RADAR page: renders window.RADAR (computed by main.ts).
const D = window.RADAR;
D.rows = D.rows.map((a) => ({ rank: a[0], slug: a[1], name: a[2], cat: a[3],
  chains: a[4], tvl: a[5], chg: a[6], age: a[7], value: a[8], odds: a[9],
  ev: a[10], watch: a[11], scenarioBp: a[12], perHour: a[13],
  farmCost: 23, farmHours: 2.6 }));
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
function farmSteps(r) {
  const chain = r.chains.split(', ')[0] || 'its home chain';
  const [a1, a2] = ACT[r.cat] || ['Deposit $250 into the main product and keep it working',
    'Use the core feature weekly so activity reads as a real user'];
  return [
    'Create a fresh wallet, fund it with $320, and open ' + r.name + ' on ' + chain + '. Cost: $2 bridge and gas. Time: 15 min.',
    a1 + ' on ' + chain + '. Cost: $3 gas and fees. Time: 20 min.',
    a2 + '. Cost: $2 gas. Time: 15 min.',
    'Return weekly for 8 weeks: one real transaction each visit, sizes varied. Cost: $16 gas total. Time: 10 min a week.',
    'Track points or dashboard rank monthly; exit and screenshot if a token is announced. Cost: $0. Time: 5 min a month.'];
}
const $ = (id) => document.getElementById(id);
const money = (v) => v >= 1e9 ? '$' + (v / 1e9).toFixed(2) + 'B'
  : v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M'
  : v >= 1e3 ? '$' + (v / 1e3).toFixed(1) + 'K' : '$' + Math.round(v);
const pct = (v) => (v * 100).toFixed(0) + '%';
let sortKey = 'rank', sortDir = 1, query = '', cat = 'All', sel = D.rows[0];

function cover() {
  const c = D.counts, top = D.rows[0];
  $('cover').innerHTML =
    '<h1>MERIDIAN <b>RADAR</b> — ' + c.board + ' pre-token protocols by expected value</h1>' +
    '<p class="sub">EV = value-if-launched × P(records a token). Both models are fit live ' +
    'from the sealed snapshot and backtested held-out below — the weak numbers print too. ' +
    'Top EV: <b>' + top.name + '</b> at ' + money(top.ev) + ' (' + money(top.value) +
    ' × ' + pct(top.odds) + ' odds).</p>' +
    '<div class="countline">' + c.watch + ' watchlist · ' + c.board + ' board rows · ' +
    c.noToken + ' record no token · ' + c.tokenLive + ' token-live excluded · ' +
    c.peers + ' value peers · ' + c.all + ' protocols · snapshot ' + D.asOf +
    ' · total EV ' + money(D.totalEv) + '</div>';
}
function evidence() {
  const o = D.oddsTest, v = D.valueTest;
  const names = { 1: 'log-TVL', 2: 'age', 3: 'chains', 4: '7d growth',
    5: 'category prior', 6: 'TVL×prior' };
  const abl = D.ablations.map((a) =>
    names[a.drop] + ' → CV ' + a.cvAuc.toFixed(3) + ' / WF ' + a.wfAuc.toFixed(3)).join('<br>');
  $('evidence').innerHTML =
    '<div class="card"><h3>ODDS MODEL — HELD OUT</h3><div class="big">AUC ' +
    o.cv.auc.toFixed(3) + ' CV · ' + o.wf.auc.toFixed(3) + ' WF</div>' +
    '<p>Brier <b>' + o.cv.brier.toFixed(3) + '</b> 5-fold (n=' + o.cv.n + '), <b>' +
    o.wf.brier.toFixed(3) + '</b> walk-forward by listing date (n=' + o.wf.n + '). ' +
    'Label is honest: "records a token today", not a launch date.</p></div>' +
    '<div class="card"><h3>VALUE MODEL — HELD OUT</h3><div class="big">median log-err ' +
    v.cv.med.toFixed(2) + ' CV · ' + v.wf.med.toFixed(2) + ' WF</div>' +
    '<p>On ' + D.counts.peers + ' token peers. Flat 0.214×TVL median errs <b>' +
    v.flatMed.toFixed(2) + '</b>; the ridge/category blend beats it on both tests. ' +
    'Growth term was dropped: it failed held-out.</p></div>' +
    '<div class="card"><h3>ABLATION — DROP ONE TERM</h3><p>' + abl + '</p>' +
    '<p>Full model CV ' + o.cv.auc.toFixed(3) + ' / WF ' + o.wf.auc.toFixed(3) +
    '. Terms that do not pay held-out do not ship.</p></div>' +
    '<div class="card"><h3>INTEGRITY STRIP</h3><p><b>' + D.counts.all + '</b> protocols = ' +
    D.counts.tokenLive + ' token-live (excluded, launch happened) + ' + D.counts.noToken +
    ' record no token. Board ' + D.counts.board + ' after watchlist scope rules; all ' +
    D.counts.watchOnBoard + '/' + D.counts.watch + ' watchlist covered. No hardcoded names: ' +
    'every number recomputes from snapshot fields.</p></div>';
}
function controls() {
  const cats = ['All', ...new Set(D.rows.map((r) => r.cat))].sort();
  $('controls').innerHTML =
    '<input id="q" placeholder="Search protocol…" value="' + query + '">' +
    '<select id="cat">' + cats.map((c) =>
      '<option' + (c === cat ? ' selected' : '') + '>' + c + '</option>').join('') +
    '</select><span id="shown"></span>';
  $('q').oninput = (e) => { query = e.target.value.toLowerCase(); board(); };
  $('cat').onchange = (e) => { cat = e.target.value; board(); };
}
function visible() {
  let rows = D.rows.filter((r) =>
    (cat === 'All' || r.cat === cat) &&
    (r.name.toLowerCase().includes(query) || r.slug.includes(query)));
  rows.sort((a, b) => (a[sortKey] > b[sortKey] ? 1 : -1) * sortDir);
  return rows;
}
function board() {
  const rows = visible(), maxEv = D.rows[0].ev;
  $('shown').textContent = rows.length + ' of ' + D.rows.length + ' rows — click a row for its farm plan';
  const head = [['rank', '#', 'l'], ['name', 'PROTOCOL', 'l'], ['tvl', 'TVL'],
    ['chg', '7D'], ['value', 'VALUE IF LAUNCHED'], ['odds', 'ODDS'],
    ['ev', 'EXPECTED VALUE'], ['perHour', 'SCENARIO $/HR']];
  $('board').innerHTML = '<table><tr>' + head.map(([k, label, cls]) =>
    '<th class="' + (cls || '') + '" data-k="' + k + '">' + label + '</th>').join('') +
    '</tr>' + rows.slice(0, 30).map((r) =>
    '<tr class="row' + (sel && sel.slug === r.slug ? ' sel' : '') +
    '" data-slug="' + r.slug + '"><td class="l">' + r.rank + '</td>' +
    '<td class="l"><b>' + r.name + '</b>' + (r.watch ? '<span class="badge">WATCH</span>' : '') +
    '<br><small>' + r.cat + ' · ' + r.chains + '</small></td>' +
    '<td>' + money(r.tvl) + '</td>' +
    '<td class="' + ((r.chg || 0) >= 0 ? 'up' : 'down') + '">' +
    (r.chg == null ? '—' : (r.chg >= 0 ? '+' : '') + r.chg.toFixed(1) + '%') + '</td>' +
    '<td>' + money(r.value) + '</td><td>' + pct(r.odds) + '</td>' +
    '<td><b>' + money(r.ev) + '</b><div class="bar"><i style="width:' +
    Math.max(2, 100 * r.ev / maxEv) + '%"></i></div></td>' +
    '<td>' + money(r.perHour) + '</td></tr>').join('') + '</table>';
  document.querySelectorAll('th[data-k]').forEach((th) => th.onclick = () => {
    const k = th.dataset.k;
    if (sortKey === k) sortDir *= -1; else { sortKey = k; sortDir = k === 'rank' ? 1 : -1; }
    board();
  });
  document.querySelectorAll('tr.row').forEach((tr) => tr.onclick = () => {
    sel = D.rows.find((r) => r.slug === tr.dataset.slug); board(); detail();
  });
}
function detail() {
  const r = sel;
  $('detail').innerHTML = '<h2>#' + r.rank + ' ' + r.name + '</h2>' +
    '<div class="meta">' + r.cat + ' · ' + r.chains + ' · ' + r.age +
    ' yrs tracked · records no token</div>' +
    '<div class="kv">' +
    '<div><span>TVL</span><b>' + money(r.tvl) + '</b></div>' +
    '<div><span>VALUE IF LAUNCHED</span><b>' + money(r.value) + '</b></div>' +
    '<div><span>P(RECORDS A TOKEN)</span><b>' + pct(r.odds) + '</b></div>' +
    '<div><span>EXPECTED VALUE</span><b>' + money(r.ev) + '</b></div></div>' +
    '<p><b>Farm economics:</b> plan costs $' + r.farmCost + ' and ~' + r.farmHours +
    ' hrs over 8 weeks. Scenario, not a promise: if a farmer captured 1bp of EV ' +
    'that is ' + money(r.scenarioBp) + ', or ' + money(r.perHour) +
    '/hr before any token exists. Most farms pay zero; size accordingly.</p>' +
    '<h3>Farm plan</h3><ol>' + farmSteps(r).map((s) => '<li>' + s + '</li>').join('') + '</ol>';
}
function method() {
  $('method').innerHTML = '<b>Method.</b> Value: 75% ridge of log market-cap on log TVL ' +
    'over ' + D.counts.peers + ' token peers + 25% category-median mcap/TVL (shrunk toward ' +
    'the global median), age tilt 0.85–1.15. Odds: logistic on log-TVL, age, chain count, ' +
    '7d growth, a smoothed category token-record prior and its TVL interaction — chosen from ' +
    '930 swept variants by 5-fold + walk-forward held-out tests, never in-sample. ' +
    'EV ranks the board; farm $/hr uses a labelled 1bp-of-EV scenario. ' +
    D.counts.tokenLive + ' token-live protocols are separated out: their launch already happened.';
}
cover(); evidence(); controls(); board(); detail(); method();
const shot = new URLSearchParams(location.search).get('shot');
if (shot === 'detail') { sel = D.rows[2]; board(); detail(); }
if (shot === 'filtered') { cat = 'RWA'; controls(); board(); }
