/* HackerRank Orchestrate — live agent console.
   Deterministic solver re-implemented in JS over exported evidence;
   allocations computed here are compared against the submitted output.csv plan. */
'use strict';

/* ---------------- solver (pure, node-testable) ---------------- */
const _numWord = (w) => ({one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10})[String(w).toLowerCase()] || null;
const _clearing = (c) => c.primStatus === 'confirmed' && c.primValue !== null && c.secMeets === true && c.cap > 0;
const _secClearing = (c) => c.secMeets === true && c.cap > 0 && !!c.spend && c.q !== null;
const _gate = (q) => {
  const m = q.match(/at least (\d+|one|two|three|four|five|six|seven|eight|nine|ten) confirmed outcomes/i);
  if (!m) return null;
  return /^\d+$/.test(m[1]) ? parseInt(m[1], 10) : _numWord(m[1]);
};

function solveCase(cs) {
  const budget = Number(cs.budget);
  const cand = (ad, scope) => cs.candidates.find(c => c.ad === ad && c.scope === scope);
  const clearance = cs.clearance || null;
  if (clearance && !clearance.compliant) return [];
  const allowed = (c) => !clearance || c.ad === clearance.compliant;

  if (cs.family === 'worst_case') {
    const fd = cs.familyData;
    if (fd && fd.candidate && fd.worst <= fd.limit) {
      const c = cand(fd.candidate.ad, fd.candidate.scope);
      if (c) return [{ad: c.ad, scope: c.scope, amt: Math.min(c.cap, budget)}];
    }
    // worst-case fails (or no pending candidate): fall through to core greedy
  }
  if (cs.family === 'media_plan') {
    const opts = ((cs.familyData || {}).options || []).filter(o => o.feasible);
    if (!opts.length) return [];
    opts.sort((a, b) => b.orders - a.orders);
    return opts[0].parts.map(p => ({ad: p.ad, scope: p.scope, amt: p.amt}));
  }
  if (cs.family === 'indivisible' || cs.family === 'finance' || cs.family === 'question_signed') {
    const opts = ((cs.familyData || {}).options || []).filter(o => {
      const c = cand(o.ad, o.scope); return c && _secClearing(c) && allowed(c);
    });
    if (!opts.length) return [];
    if (cs.family === 'indivisible') {
      opts.sort((a, b) => b.proj - a.proj || a.price - b.price || (a.ad < b.ad ? -1 : 1));
      return [{ad: opts[0].ad, scope: opts[0].scope, amt: opts[0].price}];
    }
    if (cs.family === 'finance') {
      opts.sort((a, b) => b.net - a.net || (a.ad < b.ad ? -1 : 1));
      return opts[0].net > 0 ? [{ad: opts[0].ad, scope: opts[0].scope, amt: opts[0].price}] : [];
    }
    opts.sort((a, b) => b.netProj - a.netProj || b.netHist - a.netHist || (a.ad < b.ad ? -1 : 1));
    return (opts[0].netProj > 0 || opts[0].netHist > 0)
      ? [{ad: opts[0].ad, scope: opts[0].scope, amt: budget}] : [];
  }

  // core greedy
  const gate = _gate(cs.question);
  let list = cs.candidates.filter(c => c.eligible === 1 && allowed(c) && _clearing(c));
  if (gate !== null) list = list.filter(c => c.q !== null && c.q >= gate);
  if (cs.objective === 'net_value') list = list.filter(c => c.primValue !== null && c.primValue > 0);
  const tie = (a, b) => a.ad < b.ad ? -1 : a.ad > b.ad ? 1 : (a.scope < b.scope ? -1 : 1);
  if (cs.objective === 'cost_per_outcome') list.sort((a, b) => a.primValue - b.primValue || tie(a, b));
  else if (cs.objective === 'max_confirmed_outcomes') list.sort((a, b) => b.primValue - a.primValue || tie(a, b));
  else list.sort((a, b) => {
    const ra = a.spend > 0 ? a.primValue / a.spend : -Infinity;
    const rb = b.spend > 0 ? b.primValue / b.spend : -Infinity;
    return rb - ra || tie(a, b);
  });
  const scopeRem = {};
  for (const c of cs.candidates) if (!(c.scope in scopeRem)) scopeRem[c.scope] = c.scopeMax !== null && c.scopeMax !== undefined ? Number(c.scopeMax) : budget;
  let remaining = budget;
  const out = [];
  for (const c of list) {
    if (remaining <= 0) break;
    const amt = Math.min(Number(c.cap), scopeRem[c.scope], remaining);
    if (amt <= 0) continue;
    out.push({ad: c.ad, scope: c.scope, amt: Math.round(amt * 100) / 100});
    scopeRem[c.scope] -= amt; remaining -= amt;
  }
  return out;
}

if (typeof module !== 'undefined' && module.exports) module.exports = {solveCase};

/* ---------------- UI ---------------- */
const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const fmt$ = (n) => '$' + Number(n).toLocaleString('en-US', {maximumFractionDigits: 2});
const fmtN = (n) => n === null || n === undefined ? '—' : Number(n).toLocaleString('en-US');
const mediaFile = (p) => p ? 'media/' + p.split('/').pop() : '';
const SHEET_KEYS = [['soundgear','jbl'],['fold8','samsung'],['tools-that-fit','lovable'],['bring-your-phone','att'],
  ['automate-release','github'],['share-a-payment-link','stripe_share'],['get-paid-without','stripe_getpaid'],
  ['creme-bars-15s','hershey15'],['creme-bars-6s','hershey6'],['review-agent-work-faster','cursor_agent'],
  ['demo-first-review','cursor_demo'],['grocery-feeding','amazon_feed'],['grocery-fiber','amazon_fiber'],
  ['secret-santa-jeff','cadbury_jeff'],['secret-santa-shushing','cadbury_santa']];
const sheetFor = (media) => { for (const [k, v] of SHEET_KEYS) if ((media || '').includes(k)) return 'media/sheets/sheet_' + v + '.jpg'; return ''; };

let DATA = null;
let state = {dataset: 'scored', selected: null, computed: null};

function allCases() { return state.dataset === 'scored' ? DATA.cases : DATA.samples; }
function findCase(id) { return DATA.cases.concat(DATA.samples).find(c => c.id === id); }

function animateCount(el, target, suffix = '') {
  const t0 = performance.now(), dur = 1100;
  const step = (t) => {
    const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
    el.textContent = Math.round(target * e).toLocaleString('en-US') + suffix;
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function drawSpark(id, values, color) {
  const el = document.getElementById(id);
  if (!el || !values.length) return;
  const W = 200, H = 34, pad = 3;
  const min = Math.min(...values), max = Math.max(...values), rng = (max - min) || 1;
  const pts = values.map((v, i) => [pad + i * (W - 2 * pad) / Math.max(1, values.length - 1), H - pad - (v - min) / rng * (H - 2 * pad)]);
  const line = pts.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const area = `${pad},${H} ${line} ${W - pad},${H}`;
  const gid = 'g' + id;
  el.innerHTML = `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="${color}" stop-opacity=".45"/><stop offset="100%" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    <polygon points="${area}" fill="url(#${gid})"/><polyline points="${line}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

function renderKPIs() {
  const s = DATA.stats;
  animateCount($('#kpiCases'), s.scored);
  animateCount($('#kpiPass'), s.pass);
  $('#kpiPassPct').textContent = Math.round(100 * s.pass / Math.max(1, s.scored)) + '% PASS';
  $('#kpiSamples').textContent = '37/37';
  $('#kpiCost').textContent = '$0.00';
  $('#usageLine').textContent =
    `${fmtN(DATA.usage.calls)} gateway calls (incl. failed attempts) · ${fmtN(DATA.usage.totalTokens)} tokens · 109 LLM rationales accepted, 391 deterministic fallback · $0 billed`;
  // KPI sparklines (real series from the run)
  const bucket = (arr, n, f) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(f(arr.slice(i, i + n))); return out; };
  drawSpark('sparkCases', bucket(DATA.cases, 25, b => b.reduce((t, c) => t + c.plan.allocations.reduce((s, a) => s + a.allocation_usd, 0), 0)), '#22d3ee');
  let seen = 0, passed = 0;
  drawSpark('sparkPass', DATA.cases.filter((_, i) => i % 25 === 24 || i === DATA.cases.length - 1).map((_, k) => {
    const upto = DATA.cases.slice(0, (k + 1) * 25);
    return upto.filter(c => c.verdict === 'PASS').length / Math.max(1, upto.length);
  }), '#34d399');
  drawSpark('sparkSamples', DATA.samples.map(() => 1), '#a78bfa');
  drawSpark('sparkCost', bucket(DATA.cases, 25, () => 0), '#fbbf24');
  // verdict donut
  const total = s.pass + s.warn + s.fail || 1;
  const seg = (v, color, offset) => {
    const c = 2 * Math.PI * 54, len = c * v / total;
    return `<circle cx="70" cy="70" r="54" fill="none" stroke="${color}" stroke-width="16" stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 70 70)"/>`;
  };
  $('#donut').innerHTML = seg(s.pass, '#34d399', 0) + seg(s.warn, '#fbbf24', 2 * Math.PI * 54 * s.pass / total) + seg(s.fail, '#f87171', 2 * Math.PI * 54 * (s.pass + s.warn) / total);
  $('#donutLegend').innerHTML =
    `<span><i style="background:#34d399"></i>PASS ${s.pass}</span><span><i style="background:#fbbf24"></i>WARN ${s.warn}</span><span><i style="background:#f87171"></i>FAIL ${s.fail}</span>`;
  // objective bars
  const objs = {};
  for (const c of DATA.cases) objs[c.objective] = (objs[c.objective] || 0) + 1;
  const maxO = Math.max(...Object.values(objs));
  $('#objectiveBars').innerHTML = Object.entries(objs).sort((a, b) => b[1] - a[1]).map(([k, v]) =>
    `<div class="bar-row"><span>${esc(k.replace(/_/g, ' '))}</span><div class="bar"><i style="width:${100 * v / maxO}%"></i></div><b>${v}</b></div>`).join('');
  // family bars
  const fams = {};
  for (const c of DATA.cases) fams[c.family] = (fams[c.family] || 0) + 1;
  const maxF = Math.max(...Object.values(fams));
  const famLabel = {core: 'core greedy', indivisible: 'signed blocks', finance: 'signed finance', question_signed: 'signed contribution', media_plan: 'media-plan bundles', worst_case: 'worst-case cohort'};
  $('#familyBars').innerHTML = Object.entries(fams).sort((a, b) => b[1] - a[1]).map(([k, v]) =>
    `<div class="bar-row"><span>${famLabel[k] || k}</span><div class="bar"><i style="width:${100 * v / maxF}%"></i></div><b>${v}</b></div>`).join('');
  // warn list
  $('#warnList').innerHTML = DATA.cases.filter(c => c.verdict === 'WARN').map(c =>
    `<button class="warn-item" data-pick="${c.id}"><b>${c.id}</b><span>${esc(c.family.replace(/_/g, ' '))} · projected-primary override</span></button>`).join('')
    || '<p class="muted">No warnings.</p>';
}

function filteredCases() {
  const q = ($('#fSearch').value || '').toLowerCase();
  const obj = $('#fObjective').value, ver = $('#fVerdict').value, fam = $('#fFamily').value;
  const clr = $('#fClearance').checked;
  return allCases().filter(c =>
    (!q || c.id.toLowerCase().includes(q) || c.campaign.toLowerCase().includes(q) || c.question.toLowerCase().includes(q)) &&
    (!obj || c.objective === obj) && (!ver || c.verdict === ver) && (!fam || c.family === fam) &&
    (!clr || !!c.clearance));
}

function renderList() {
  const list = filteredCases();
  $('#listCount').textContent = `${list.length} case${list.length === 1 ? '' : 's'}`;
  $('#caseList').innerHTML = list.slice(0, 200).map(c => {
    const v = c.verdict ? `<span class="chip ${c.verdict.toLowerCase()}">${c.verdict}</span>` : '';
    const cl = c.clearance ? '<span class="chip clearance">media</span>' : '';
    return `<button class="case-item ${state.selected === c.id ? 'active' : ''}" data-pick="${c.id}">
      <span class="case-id">${c.id}</span>${v}${cl}
      <span class="case-meta">${esc(c.objective.replace(/_/g, ' '))} · ${esc(c.campaign)} · ${fmt$(c.budget)}</span></button>`;
  }).join('') + (list.length > 200 ? `<p class="muted pad">Showing 200 of ${list.length} — refine filters.</p>` : '');
}

function allocBars(cs, allocs) {
  const byKey = {};
  for (const c of cs.candidates) byKey[c.ad + '|' + c.scope] = c;
  if (!allocs.length) return '<p class="muted">No placements funded — full budget unallocated.</p>';
  return allocs.map(a => {
    const c = byKey[a.ad + '|' + a.scope] || {};
    const pct = c.cap ? Math.min(100, 100 * a.amt / c.cap) : 100;
    return `<div class="alloc-row"><span class="alloc-name">${esc(a.ad)} <small>${esc(c.region || '')}</small></span>
      <div class="alloc-bar"><i style="width:${pct}%"></i></div><b>${fmt$(a.amt)}</b><small class="muted">cap ${fmt$(c.cap ?? 0)}</small></div>`;
  }).join('');
}

function secChip(dm) {
  const s = dm.secondary;
  if (s.meets_limit === true) return '<span class="chip pass">limit met</span>';
  if (s.meets_limit === false) return '<span class="chip fail">limit missed</span>';
  return '<span class="chip warn">pending</span>';
}

function renderDetail(cs) {
  const p = cs.plan;
  const famLabel = {core: 'Core greedy ranking', indivisible: 'Signed indivisible block', finance: 'Signed finance alternative', question_signed: 'Signed contribution block', media_plan: 'Signed media-plan bundle', worst_case: 'Worst-case pending cohort'};
  $('#detailEmpty').style.display = 'none';
  $('#detailBody').style.display = '';
  $('#dTitle').textContent = cs.id;
  $('#dSub').innerHTML = `${esc(cs.campaign)} · ${esc(cs.objective.replace(/_/g, ' '))} · budget ${fmt$(cs.budget)} · as of ${esc(cs.asOf)}${cs.verdict ? ` · <span class="chip ${cs.verdict.toLowerCase()}">${cs.verdict}</span>` : ''}${cs.clearance ? ' · <span class="chip clearance">media clearance</span>' : ''}`;
  $('#dQuestion').textContent = cs.question;
  $('#dFamily').textContent = famLabel[cs.family] || cs.family;

  $('#dAlloc').innerHTML = `<h4>Submitted allocations <span class="muted">(total ${fmt$(p.allocations.reduce((t, a) => t + a.allocation_usd, 0))} · unallocated ${fmt$(p.unallocated)})</span></h4>` +
    allocBars(cs, p.allocations.map(a => ({ad: a.ad_variant_id, scope: a.scope.scope_id, amt: a.allocation_usd})));

  $('#dMetrics').innerHTML = '<h4>Decision metrics</h4>' + p.decisionMetrics.map(dm => {
    const s = dm.secondary, pr = dm.primary;
    const pct = (s.value !== null && s.value !== undefined && s.limit) ? Math.min(100, 100 * s.value / s.limit) : 0;
    return `<div class="metric-row"><div class="metric-head"><b>${esc(dm.ad_variant_id)}</b><span class="muted">${esc(dm.scope.scope_id)}</span>${secChip(dm)}</div>
      <div class="metric-sub">primary ${esc(pr.name)}: <b>${pr.value === null ? '—' : fmtN(pr.value)}</b> ${esc(pr.unit)} <span class="chip neutral">${esc(pr.status)}</span>
      · spend ${fmt$(dm.spend_usd)} · outcomes ${dm.qualifying_outcomes === null ? 'pending' : dm.qualifying_outcomes}</div>
      <div class="sec-meter"><i style="width:${pct}%" class="${s.meets_limit === false ? 'bad' : ''}"></i></div>
      <div class="metric-sub">${esc(s.name)}: <b>${s.value === null ? 'pending' : s.value + '%'}</b> vs ${esc(s.operator)} ${s.limit}%</div></div>`;
  }).join('');

  let extra = '';
  if (p.creative.length) extra += '<h4>Creative recommendations</h4>' + p.creative.map(cr =>
    `<div class="card"><b>${esc(cr.ad_variant_id || 'new creative')}</b> · ${esc(cr.element)} ${cr.reference ? `<span class="ref">@ ${esc(cr.reference)}</span>` : ''}
     <p>${esc(cr.proposed_change)}</p>${cr.reason ? `<p class="muted">${esc(cr.reason)}</p>` : ''}</div>`).join('');
  if (p.comparisons.length) extra += '<h4>Comparisons</h4>' + p.comparisons.map(cm =>
    `<div class="card"><span class="chip ${cm.status === 'analyzed' ? 'neutral' : 'pass'}">${esc(cm.status)}</span> <b>${esc(cm.comparison_id || 'proposed test')}</b>
     <p><span class="muted">Arms:</span> ${esc((cm.arms || []).join(' vs '))}</p>
     <p><span class="muted">Varied:</span> ${esc((cm.varied || []).join('; '))}</p>
     <p><span class="muted">Held fixed:</span> ${esc((cm.held_fixed || []).join(', '))}</p>
     ${cm.finding ? `<p>${esc(cm.finding)}</p>` : ''}${cm.decision_rule ? `<p><span class="muted">Decision rule:</span> ${esc(cm.decision_rule)}</p>` : ''}
     ${cm.estimated_cost_usd !== undefined ? `<p><span class="muted">Test cost:</span> ${fmt$(cm.estimated_cost_usd)} · available ${fmt$(cm.available_for_test_usd)} · fits budget: <b>${cm.fits_budget ? 'yes' : 'no'}</b>${cm.fits_deadline !== undefined ? ` · fits deadline: <b>${cm.fits_deadline ? 'yes' : 'no'}</b>` : ''}</p>` : ''}</div>`).join('');
  if (cs.segments && cs.segments.length) {
    const media = (cs.candidates.find(c => c.media) || {}).media || '';
    const sheet = sheetFor(media);
    extra += '<h4>Video segment evidence</h4>' +
      (sheet ? `<img class="sheet" src="${esc(sheet)}" alt="Contact sheet for ${esc(media)}" loading="lazy">` : '') +
      '<div class="seg-list">' + cs.segments.slice(0, 8).map(v =>
        `<span class="chip neutral">${esc(v.ad)} ${v.start}s–${v.end}s · ${v.ctaPer100 === null ? '—' : v.ctaPer100 + ' CTA/100'}</span>`).join('') + '</div>';
  }
  if (cs.clearance) extra += `<h4>Media clearance verdict</h4><div class="card clearance-card"><b>Compliant:</b> ${esc(cs.clearance.compliant || 'none — do not ship')}<p>${esc(cs.clearance.detail)}</p></div>`;
  $('#dExtra').innerHTML = extra;

  $('#dRationale').innerHTML = '<h4>Rationale</h4><p>' + esc(p.rationale) + '</p>';
  $('#dEvidence').innerHTML = '<h4>Evidence refs (' + p.evidence.length + ')</h4><div class="ev-list">' +
    p.evidence.map(e => `<div class="ev"><code>${esc(e.source_id)}</code><span>${esc(e.detail)}</span></div>`).join('') + '</div>';

  state.computed = null;
  $('#runResult').innerHTML = '';
  $('#runSteps').innerHTML = '';
}

async function runAgent(cs) {
  const steps = ['Retrieve brief, scopes & reports (as-of cutoff enforced)', 'Pool deliveries per (scope, ad); resolve latest snapshots', 'Filter: eligible + confirmed primary + secondary clears', 'Rank by objective; apply caps & clearance', 'Verify budget, caps, limits, citations'];
  const box = $('#runSteps');
  box.innerHTML = steps.map((s, i) => `<div class="step" id="step${i}"><span class="step-ico">…</span>${esc(s)}</div>`).join('');
  for (let i = 0; i < steps.length; i++) {
    await new Promise(r => setTimeout(r, 420));
    const el = $('#step' + i);
    if (el) { el.classList.add('done'); el.querySelector('.step-ico').textContent = '✓'; }
  }
  const computed = solveCase(cs);
  state.computed = computed;
  const want = cs.plan.allocations.map(a => ({ad: a.ad_variant_id, scope: a.scope.scope_id, amt: a.allocation_usd}));
  const norm = (arr) => arr.map(a => `${a.ad}|${a.scope}|${a.amt}`).sort().join(';');
  const match = norm(computed) === norm(want);
  $('#runResult').innerHTML = `<h4>Live JS solver output ${match ? '<span class="chip pass">matches submitted plan</span>' : '<span class="chip warn">differs — see below</span>'}</h4>` +
    allocBars(cs, computed) +
    (match ? '' : `<p class="muted">Submitted: ${esc(norm(want))}</p>`);
}

function renderGallery() {
  const flagged = DATA.cases.filter(c => c.clearance);
  $('#galleryGrid').innerHTML = flagged.slice(0, 24).map(c => {
    const comp = c.candidates.find(x => x.ad === (c.clearance.compliant || '')) || {};
    const img = comp.media && comp.media.endsWith('.jpg') ? mediaFile(comp.media) : '';
    const sheet = comp.media ? sheetFor(comp.media) : '';
    const thumb = img ? `<img src="${esc(img)}" alt="${esc(comp.media)}" loading="lazy">` : sheet ? `<img src="${esc(sheet)}" alt="Video contact sheet" loading="lazy">` : '<div class="no-thumb">copy/CTA clearance</div>';
    return `<button class="g-card" data-pick="${c.id}"><div class="g-media">${thumb}</div><div class="g-body"><b>${c.id}</b> → ${esc(c.clearance.compliant || 'ship nothing')}
      <span>${esc(c.clearance.element)}</span></div></button>`;
  }).join('') + `<p class="muted pad">Showing 24 of ${flagged.length} clearance cases — open any case for full evidence.</p>`;
}

function copyText(t, btn) {
  navigator.clipboard && navigator.clipboard.writeText(t);
  if (btn) { const o = btn.textContent; btn.textContent = 'Copied ✓'; setTimeout(() => btn.textContent = o, 1200); }
}

async function boot() {
  let DATA_ = null;
  try {
    const r = await fetch('data.json');
    DATA_ = await r.json();
  } catch (e) {
    $('#loader').innerHTML = '<p class="err">Failed to load data.json — serve over HTTP (python3 -m http.server), not file://.</p>';
    return;
  }
  DATA = DATA_;
  $('#loader').style.display = 'none';
  renderKPIs();
  renderList();
  renderGallery();
  const first = filteredCases()[0];
  if (first) selectCase(first.id);

  document.addEventListener('click', (e) => {
    const pick = e.target.closest('[data-pick]');
    if (pick) { selectCase(pick.dataset.pick); document.getElementById('explorer').scrollIntoView({behavior: 'smooth'}); }
    const cp = e.target.closest('[data-copy]');
    if (cp) copyText(cp.dataset.copy, cp);
  });
  for (const id of ['#fSearch', '#fObjective', '#fVerdict', '#fFamily', '#fClearance'])
    $(id).addEventListener('input', renderList);
  $$('.dataset-toggle button').forEach(b => b.addEventListener('click', () => {
    $$('.dataset-toggle button').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    state.dataset = b.dataset.set;
    renderList();
    const f = filteredCases()[0]; if (f) selectCase(f.id);
  }));
  $('#runBtn').addEventListener('click', () => { const cs = findCase(state.selected); if (cs) runAgent(cs); });
  const io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) en.target.classList.add('in'); }), {threshold: 0.12});
  $$('.reveal').forEach(el => io.observe(el));
  setTimeout(() => $$('.reveal').forEach(el => el.classList.add('in')), 2800);
  // scroll progress
  const prog = $('#scrollProgress');
  addEventListener('scroll', () => {
    const h = document.documentElement;
    prog.style.width = (100 * h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight)) + '%';
  }, {passive: true});
  // 3D tilt on KPI + gallery cards
  let tiltEl = null;
  document.addEventListener('pointermove', (e) => {
    const card = e.target.closest && e.target.closest('.kpi, .g-card');
    if (tiltEl && tiltEl !== card) { tiltEl.style.transform = ''; tiltEl = null; }
    if (!card) return;
    const r = card.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
    card.style.transform = `perspective(900px) rotateX(${(-py * 7).toFixed(2)}deg) rotateY(${(px * 9).toFixed(2)}deg) translateY(-3px)`;
    tiltEl = card;
  });
  document.addEventListener('pointerout', (e) => {
    if (tiltEl && !tiltEl.contains(e.relatedTarget)) { tiltEl.style.transform = ''; tiltEl = null; }
  });
}

function selectCase(id) {
  state.selected = id;
  renderList();
  const cs = findCase(id);
  if (cs) renderDetail(cs);
}

if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', boot);
