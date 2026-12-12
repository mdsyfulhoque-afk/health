/* Governance views: demo guide, government analytics (aggregate only), security & audit, AI governance, programme & pilot. */
(function (root) {
  const V = (root && root.UHC && root.UHC.V) || require('./views-common.js');
  const { D, S, html, raw, when, btn, badge, card, table, kv, note, opts, roleHead, run, short } = V;
  const A = V.act;

  /* ---------- charts: one y-axis per chart, hairline grid, thin marks, legend + selective labels, hover/focus tooltip, table view ---------- */
  const C = ['#257de0', '#f47230', '#00b894', '#f2a600']; // validated categorical slots 1–4 (scripts/validate_palette.js, light surface)
  const GRID = '#e7e7e7', AXIS = '#c2c2c2';
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mlabel = p => `${MON[+p.slice(5, 7) - 1]} ${p.slice(2, 4)}`;
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const niceStep = v => { const p = 10 ** Math.floor(Math.log10(v || 1)), m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };
  const scale = v => { const step = niceStep(Math.max(v, 1) / 4), n = Math.max(1, Math.ceil(v / step)); return { max: step * n, ticks: Array.from({ length: n + 1 }, (_, i) => step * i) }; };
  // column: 4px rounded data-end, square at the baseline
  const colPath = (x, y, w, h) => { if (h <= 0) return ''; const r = Math.min(4, w / 2, h); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };
  const grid = (ticks, y, L, W, R) => ticks.map((v, i) => html`<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${i ? GRID : AXIS}" stroke-width="1"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`);
  const tableView = (cols, rows) => html`<details><summary>Table view</summary>${table(cols, rows)}</details>`;

  const CHANNEL = [['M1', 840, 180], ['M2', 810, 260], ['M3', 760, 390], ['M4', 720, 520]]; // §52 illustrative values
  function channelChart() {
    const W = 480, H = 220, L = 48, R = 12, T = 16, B = 28, ph = H - T - B, pw = W - L - R, bw = 24;
    const { max, ticks } = scale(Math.max(...CHANNEL.flatMap(r => [r[1], r[2]])));
    const gw = pw / CHANNEL.length, y = v => T + ph - (ph * v) / max, names = ['In-person', 'Telemedicine'];
    return html`<svg class="chart" width="${W}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Consultation volume by channel, M1 to M4: in-person 840, 810, 760, 720; telemedicine 180, 260, 390, 520 (illustrative)">
      ${grid(ticks, y, L, W, R)}
      ${CHANNEL.map(([m, a, b], i) => { const cx = L + gw * i + gw / 2; return html`${[a, b].map((v, k) => { const x = cx - bw - 1 + k * (bw + 2); return html`<path class="mk" d="${colPath(x, y(v), bw, T + ph - y(v))}" fill="${C[k]}" tabindex="0" data-tip="${fmt(v)}|${names[k]} · ${m}" aria-label="${names[k]}, ${m}: ${v}"/>`; })}
        <text x="${cx}" y="${H - 9}" text-anchor="middle">${m}</text>
        ${i === CHANNEL.length - 1 ? html`<text x="${cx - bw / 2 - 1}" y="${y(a) - 6}" text-anchor="middle">${fmt(a)}</text><text x="${cx + bw / 2 + 1}" y="${y(b) - 6}" text-anchor="middle">${fmt(b)}</text>` : ''}`; })}
    </svg>`;
  }
  function diseaseChart(series, fc, name) {
    const n = series.length, all = n + fc.points.length, W = 960, H = 260, L = 48, R = 60, T = 18, B = 28, ph = H - T - B, pw = W - L - R;
    const { max, ticks } = scale(Math.max(...series.map(p => p.value), ...fc.points.map(p => p.hi)));
    const sw = pw / all, x = i => L + sw * (i + 0.5), y = v => T + ph - (ph * v) / max, last = series[n - 1], lastF = fc.points[fc.points.length - 1];
    const obs = series.map((p, i) => `${x(i)},${y(p.value)}`).join(' ');
    const mean = [`${x(n - 1)},${y(last.value)}`, ...fc.points.map((p, j) => `${x(n + j)},${y(p.mean)}`)].join(' ');
    const band = [`${x(n - 1)},${y(last.value)}`, ...fc.points.map((p, j) => `${x(n + j)},${y(p.hi)}`), ...fc.points.map((p, j) => `${x(n + j)},${y(p.lo)}`).reverse()].join(' ');
    const xd = L + sw * n;
    const tipOf = i => (i < n ? `${fmt(series[i].value)} ${name} cases|${mlabel(series[i].period)} · observed|Rainfall ${fmt(series[i].rain)} mm`
      : `${fmt(fc.points[i - n].mean)} forecast|${mlabel(fc.points[i - n].period)} · 95% interval ${fmt(fc.points[i - n].lo)}–${fmt(fc.points[i - n].hi)}`);
    return html`<svg class="chart" width="${W}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${name} cases per month: 24 observed months, then a 6-month forecast with a 95% prediction interval (synthetic)">
      ${grid(ticks, y, L, W, R)}
      <polygon points="${band}" fill="${C[0]}" fill-opacity="0.1"/>
      <line x1="${xd}" x2="${xd}" y1="${T - 6}" y2="${T + ph}" stroke="${AXIS}" stroke-width="1"/><text x="${xd + 4}" y="${T - 6}">Forecast →</text>
      <polyline points="${obs}" fill="none" stroke="${C[0]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      <polyline points="${mean}" fill="none" stroke="${C[0]}" stroke-width="2" stroke-dasharray="5 4" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${x(n - 1)}" cy="${y(last.value)}" r="4" fill="${C[0]}" stroke="#fff" stroke-width="2"/>
      <text x="${x(n - 1) - 7}" y="${y(last.value) - 7}" text-anchor="end">${fmt(last.value)}</text>
      <text x="${x(all - 1) + 7}" y="${y(lastF.mean) + 4}">${fmt(lastF.mean)}</text>
      ${[0, 6, 12, 18, n, all - 1].map(i => html`<text x="${x(i)}" y="${H - 9}" text-anchor="middle">${mlabel(i < n ? series[i].period : fc.points[i - n].period)}</text>`)}
      ${Array.from({ length: all }, (_, i) => html`<g class="hit" tabindex="0" data-tip="${tipOf(i)}" aria-label="${tipOf(i).replace(/\|/g, ', ')}"><rect x="${L + sw * i}" y="${T}" width="${sw}" height="${ph}" fill="transparent"/><line class="xh" x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${T + ph}" stroke="#8a979c" stroke-width="1"/></g>`)}
    </svg>`;
  }
  function rainChart(series, future) {
    const n = series.length, all = n + future.length, W = 960, H = 118, L = 48, R = 60, T = 10, B = 24, ph = H - T - B, pw = W - L - R;
    const vals = [...series.map(p => p.rain), ...future.map(f => f.rain)], { max, ticks } = scale(Math.max(...vals));
    const sw = pw / all, bw = Math.min(24, sw - 2), y = v => T + ph - (ph * v) / max;
    const periodOf = i => (i < n ? series[i].period : future[i - n].period);
    return html`<svg class="chart" width="${W}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Monthly rainfall in millimetres, same months as the chart above; the last six months are seasonal-average assumptions">
      ${grid([ticks[0], ticks[ticks.length - 1]], y, L, W, R)}
      ${vals.map((v, i) => html`<path class="mk" d="${colPath(L + sw * i + (sw - bw) / 2, y(v), bw, T + ph - y(v))}" fill="${C[2]}" fill-opacity="${i < n ? 1 : 0.35}" tabindex="0" data-tip="${fmt(v)} mm|${mlabel(periodOf(i))} · ${i < n ? 'observed rainfall' : 'assumed (seasonal average)'}" aria-label="${mlabel(periodOf(i))}: ${fmt(v)} mm${i < n ? '' : ' assumed'}"/>`)}
      ${[0, 6, 12, 18, n, all - 1].map(i => html`<text x="${L + sw * (i + 0.5)}" y="${H - 8}" text-anchor="middle">${mlabel(periodOf(i))}</text>`)}
    </svg>`;
  }
  // tall segmented bar: one whole split into parts; a part too narrow for its label prints none (value stays in the legend)
  const segBar = (parts, unit) => { const total = parts.reduce((s, p) => s + p.v, 0) || 1; return html`<div class="seg" role="img" aria-label="${parts.map(p => `${p.name} ${fmt(p.v)}${unit || ''}`).join(', ')}">${parts.filter(p => p.v > 0).map((p, i) => html`<span style="flex:${p.v} 1 0;background:${p.c};color:${p.c === C[3] ? '#0b0b0b' : '#fff'}" data-tip="${fmt(p.v)}${unit || ''}|${p.name}">${p.v / total >= 0.09 ? fmt(p.v) + (unit || '') : ''}</span>`)}</div>
    <div class="legend">${parts.map(p => html`<span><i style="background:${p.c}"></i>${p.name}${p.v / total < 0.09 ? ` (${fmt(p.v)}${unit || ''})` : ''}</span>`)}</div>`; };
  const tile = (label, value, sub) => html`<div class="tile"><div class="k">${label}</div><div class="v">${value}</div>${sub ? html`<div class="k">${sub}</div>` : ''}</div>`;

  /* ================= Demo guide ================= */
  function guide(ui) {
    const s = S.st, J = S.JOURNEY, nDone = J.filter(j => j.done(s)).length, SC = S.SCENARIOS, scDone = SC.filter(r => r.done(s)).length;
    return html`<header class="page-h"><div><h1>Demo guide &amp; scenarios</h1><p class="sub">One synthetic patient — Amena Khatun (sample), DEMO-001 — travels through every channel and portal: patient app → operator → doctor → pharmacy → laboratory → hospital → government dashboard.</p></div></header>
      ${note('L4 interactive functional prototype with persistent synthetic data — not production (not L8). Every person, ID, phone number, facility and value is synthetic. All 13 integrations are mock adapters; this page makes no network requests.', 'warn')}
      <div class="grid-2"><div>
        ${card(`End-to-end journey · ${nDone}/15 complete`, html`<p class="muted">Do each step by hand in its portal, or use “Run to here” to have the demo perform the steps for you (it acts through the same permission-checked, audited actions).</p>
          <ol class="steps">${J.map(j => html`<li class="${j.done(s) ? 'done' : ''}"><span class="n">${j.n}</span><span><b>${j.title}</b><br><small lang="bn">${j.bn}</small></span><span class="row">${btn('Open', 'shell.go', { view: j.view }, 'ghost sm')}${j.done(s) ? badge('done', 'ok') : btn('Run to here', 'guide.run', { n: j.n }, 'sm')}</span></li>`)}</ol>`, '', nDone < 15 ? btn('Run the whole journey', 'guide.run', { n: 15 }, 'sm') : badge('journey complete', 'ok'))}
      </div><div>
        ${card(`Government demonstration scenarios · ${scDone}/18 shown`, table(['Scenario', 'What it shows', 'Status', ''], SC.map(({ id, bn, en, view, done }) => [html`<code>${id}</code>`, html`<b>${en}</b><br><small lang="bn">${bn}</small>`, done(s) ? badge('shown', 'ok') : badge('not yet', 'warn'), btn('Go', 'shell.go', { view }, 'ghost sm')])))}
        ${card('How to drive the demo', html`<ul><li><b>Left menu</b> switches the acting role (a demo switch, not authentication).</li><li><b>Go offline</b> in the top bar to see queued work (Pending Sync), then go online to watch delta sync, duplicates and conflicts.</li><li><b>English / বাংলা</b>, <b>A+</b> (large text) and <b>Privacy</b> (shared-device mode) apply everywhere.</li><li><b>Events ▸</b> opens the live domain-event stream.</li><li><b>Reset demo</b> restores the synthetic seed. Data persists in this browser until you reset.</li><li>The acceptance checklist is in <code>ACCEPTANCE.md</code> beside this page.</li></ul>`)}
      </div></div>`;
  }
  A['guide.run'] = (ui, d) => {
    if (S.st.net === 'offline') S.setNet('online');
    const r = S.runJourneyTo(+d.n);
    ui.toast = r.ok ? { kind: 'ok', msg: `Journey advanced to step ${d.n}${r.done && r.done.length ? ` (ran ${r.done.length} step(s))` : ''}` } : { kind: 'bad', msg: `Step ${r.step} could not run: ${r.error}` };
  };

  /* ================= Government analytics (aggregate only) ================= */
  const DISEASES = [['fever', 'Fever'], ['diarrhoea', 'Diarrhoea']];
  function government(ui) {
    const a = S.aggregates(), dis = (ui.gov && ui.gov.disease) || 'fever', dname = (DISEASES.find(x => x[0] === dis) || DISEASES[0])[1];
    const hist = S.history(), series = hist.map(h => ({ period: h.period, value: h[dis], rain: h.rain }));
    const fc = D.forecast(series, 6, []);
    const rainAvg = m => { const xs = series.filter(p => +p.period.slice(5, 7) === m); return xs.reduce((s, p) => s + p.rain, 0) / xs.length; };
    const future = fc.points.map(p => ({ period: p.period, rain: Math.round(rainAvg(+p.period.slice(5, 7))) }));
    const pct = (x, y) => (y ? Math.round((x / y) * 100) + '%' : '—');
    const inv = S.st.inventory['PHA-SAV'], stock = Object.values(inv).reduce((m, it) => { const k = D.stockStatus(it); m[k] = (m[k] || 0) + 1; return m; }, {});
    const ch = Object.entries(a.channels).sort((x, y) => y[1] - x[1]), chMax = Math.max(1, ...ch.map(c => c[1]));
    const rep = S.st.dhis2Reports[S.st.dhis2Reports.length - 1];
    return html`${roleHead('Government analytics dashboard', 'dghs_analyst', 'District healthcare operations — aggregate indicators only. Individual-level sensitive data is never shown on this dashboard.')}
      ${note('Illustrative analytics only — not actual Bangladesh government data. All values are synthetic and do not demonstrate actual pilot impact.', 'warn')}
      <h2>Live from this demo session (synthetic)</h2>
      <div class="tiles">${tile('Consultations completed', fmt(a.consultations), `${a.telemedicine} telemedicine · ${a.inPerson} in person`)}${tile('Referral closure', pct(a.referralsClosed, a.referralsTotal), `${a.referralsClosed} of ${a.referralsTotal} referrals closed`)}${tile('Orders dispensed', fmt(a.dispensedOrders), 'fully or partly')}${tile('Open stock alerts', fmt(a.stockAlerts), `${stock.ok || 0} ok · ${stock.reorder || 0} reorder · ${stock.stockout || 0} stock-out at UHC pharmacy`)}${tile('Sync success', pct(a.syncApplied, a.syncTotal), `${a.syncApplied} of ${a.syncTotal} operations applied`)}${tile('Deliveries acknowledged', pct(a.deliveriesAcked, a.deliveriesTotal), 'simulated adapters')}${tile('Follow-ups completed', fmt(a.followupsCompleted), 'closed loop')}${tile('Appointments', fmt(a.appointments), 'all channels')}</div>
      <h2 style="margin-top:1.2rem">District healthcare operations · illustrative panel (§52)</h2>
      <div class="tiles">${tile('Consultations', '1,240', 'Demo monthly volume')}${tile('Referral closure', '82%', 'Demo completion rate')}${tile('Median wait', '34 min', 'Demo facility performance')}${tile('Stock alerts', '7', 'Demo replenishment queue')}</div>
      <div class="grid-2" style="margin-top:1rem">
        ${card('Consultation volume by channel', html`<p class="muted">Consultations per month · illustrative months M1–M4</p><div class="legend"><span><i style="background:${C[0]}"></i>In-person</span><span><i style="background:${C[1]}"></i>Telemedicine</span></div>${channelChart()}
          ${tableView(['Month', 'In-person', 'Telemedicine'], CHANNEL.map(r => [r[0], fmt(r[1]), fmt(r[2])]))}<small class="muted">All chart values are synthetic and do not demonstrate actual pilot impact.</small>`)}
        ${card('Appointments by access channel (this demo)', html`<p class="muted">Count of appointments, all statuses</p>${ch.length ? ch.map(([k, v]) => html`<div class="hbar"><span>${k}</span><div class="bar"><span style="width:${Math.max(2, (v / chMax) * 100)}%"></span></div><b>${v}</b></div>`) : html`<p class="empty">No appointments yet.</p>`}
          <h3 style="margin-top:1rem">DHIS2 reporting</h3><p>${rep ? html`Latest aggregate report <code>${rep.id}</code> · period ${rep.period} · ${badge(rep.status, /acknowledged/.test(rep.status) ? 'ok' : 'warn')}` : 'No report prepared yet (Integration console → Prepare monthly report).'}</p><small class="muted">Aggregate indicators only; placeholder metadata UIDs until an approved DHIS2 mapping exists.</small>`)}
      </div>
      <div class="row" data-scope="gov.f" style="margin:.4rem 0 .6rem"><label for="gdis" class="inline">Indicator</label><select id="gdis" name="disease" data-change="gov.disease" style="width:auto">${opts(DISEASES, dis)}</select><small class="muted">Scopes the trend, forecast and rainfall charts below.</small></div>
      ${card(`${dname} — cases per month, 24 months observed and 6-month forecast`, html`<div class="legend"><span><span class="ln" style="border-color:${C[0]}"></span>Observed</span><span><span class="ln dash" style="border-color:${C[0]}"></span>Forecast mean</span><span><i style="background:${C[0]};opacity:.25"></i>95% prediction interval</span></div>
        ${diseaseChart(series, fc, dname.toLowerCase())}
        <p class="muted" style="margin:.6rem 0 0">Rainfall, mm per month — same months; covariate in the forecast</p>
        <div class="legend"><span><i style="background:${C[2]}"></i>Observed</span><span><i style="background:${C[2]};opacity:.35"></i>Assumed (seasonal average)</span></div>
        ${rainChart(series, future)}
        ${kv([['Model', html`${fc.model} ${badge('shadow · not validated', 'warn')}`], ['Uncertainty', `95% prediction interval · residual SD ${fc.residualSd}`], ['Rain effect beyond the seasonal pattern', `${fc.beta} cases per mm above the month's average (synthetic fit)`], ['Year-on-year trend', `× ${fc.trend}`], ['Data freshness', `last observed month ${mlabel(series[series.length - 1].period)}`]])}
        ${note('Planning input only — a forecast is never a confirmed outbreak and never triggers an automatic action. Production would compare seasonal baseline, SARIMAX and gradient-boosted models on approved DGHS/DHIS2 aggregates and weather data.', 'warn')}
        ${tableView(['Month', 'Observed', 'Forecast mean', '95% interval', 'Rainfall (mm)'], [...series.map(p => [mlabel(p.period), fmt(p.value), '—', '—', fmt(p.rain)]), ...fc.points.map((p, i) => [mlabel(p.period), '—', fmt(p.mean), `${fmt(p.lo)}–${fmt(p.hi)}`, `${fmt(future[i].rain)} (assumed)`])])}`)}`;
  }
  A['gov.disease'] = (ui, d) => { ui.gov = Object.assign({}, ui.gov, { disease: d.value }); };

  /* ================= Security & audit (M27, M29) ================= */
  const THREATS = [['Stolen phone', 'Device-bound keys, encrypted cache, revocation'], ['OTP abuse', 'Rate limiting, risk detection'], ['SIM swap', 'Step-up verification'], ['Cross-patient access', 'Object-level authorization'], ['Cross-facility leakage', 'Facility/tenant isolation'], ['Insider misuse', 'Least privilege, access audit'], ['Prescription tampering', 'Digital signature and immutable version'], ['Fake referral code', 'High-entropy code, expiry, server validation'], ['Duplicate dispensing', 'Idempotency and fulfillment balance'], ['Offline record manipulation', 'Signed operations, server validation'], ['Ransomware', 'Isolated backups and restore drills'], ['Malicious document upload', 'File validation, malware scan, sandboxing'], ['AI prompt injection', 'Treat document content as untrusted data'], ['AI data leakage', 'Restricted processing and provider controls'], ['API compromise', 'mTLS, credential rotation, circuit breaker'], ['Supply-chain compromise', 'SBOM, dependency scan, signed releases']];
  const IN_DEMO = { 'OTP abuse': 'OTP: 3 per 10 min, 5-minute expiry, lockout after 5 tries', 'Cross-patient access': 'ABAC consent check on every passport read', 'Prescription tampering': 'Signature check before dispense; amendment supersedes', 'Fake referral code': '75-bit code + check character, expiry, single use, facility match', 'Duplicate dispensing': 'Idempotency key + central fulfilment balance', 'Insider misuse': 'Hash-chained audit incl. denials', 'AI prompt injection': 'Extraction copies source text only; nothing is executed' };
  const KEY_ACTIONS = ['register_patient', 'book', 'triage_review', 'view_passport', 'sign_rx', 'dispense', 'lab_validate', 'referral_accept', 'inv_adjust', 'view_aggregate', 'view_audit', 'adapter_toggle', 'model_promote'];
  function security(ui) {
    const s = S.st, chain = D.verifyChain(s.audit), sec = ui.sec || {}, f = sec.filter || 'all';
    const rows = s.audit.filter(e => f === 'all' || e.outcome === f).slice(-25).reverse();
    const ab = ui.abac, needs = ab.action === 'view_passport';
    const dec = D.can(ab.role, ab.action, needs ? { needsConsent: true, consentActive: ab.consent === 'yes', breakGlass: ab.glass === 'yes' } : {});
    const roles = Object.keys(D.PERMS), actions = [...new Set(Object.values(D.PERMS).flat())].sort();
    const outcomes = ['all', ...new Set(s.audit.map(e => e.outcome))];
    return html`${roleHead('Security & audit', 'security_auditor', 'Hash-chained audit trail (including denials), role- and attribute-based access control, consent receipts, break-glass and NID handling, and the threat model.')}
      ${note('Demo limits: browser storage here is NOT encrypted, role switching is not authentication, and the PKI/HSM, OAuth 2.0/OIDC and mTLS are simulated. Production needs encrypted storage, device-bound keys and server-side authorization.', 'warn')}
      <div class="grid-2"><div>
        ${card('Audit trail', html`<p>${chain.ok ? badge(`hash chain intact · ${chain.length} entries`, 'ok') : badge(`chain broken at entry ${chain.brokenAt}`, 'bad')} ${btn('Tamper with a copy', 'sec.tamper', {}, 'ghost sm')}
            ${sec.tamper ? html`<br>${sec.tamper.ok ? badge('copy still verifies — unexpected', 'bad') : badge(`copy broken at entry ${sec.tamper.brokenAt} — tampering detected`, 'ok')} <small class="muted">The live log was not changed.</small>` : ''}</p>
          <div data-scope="sec.f" class="row"><label for="saf" class="inline">Outcome</label><select id="saf" name="v" data-change="sec.filter" style="width:auto">${opts(outcomes.map(o => [o, o]), f)}</select></div>
          ${table(['When', 'Role · actor', 'Action', 'Entity', 'Outcome', 'Hash'], rows.map(e => [when(e.at), html`${e.role}<br><small>${e.actor}</small>`, html`${e.action}${e.reason ? html`<br><small>${e.reason}</small>` : ''}`, html`<code>${e.entity}</code>`, badge(e.outcome, e.outcome === 'success' ? 'ok' : e.outcome === 'denied' || e.outcome === 'error' ? 'bad' : 'warn'), html`<code>${short(e.hash)}</code>`]), 'No entries.')}`)}
        ${card('Threat model (§48)', table(['Threat', 'Mitigation (target design)', 'Shown in this prototype'], THREATS.map(([t, m]) => [t, m, IN_DEMO[t] || html`<span class="muted">design only</span>`])))}
      </div><div>
        ${card('Access decision tester (ABAC)', html`<div class="form-grid" data-scope="sec.abac">
            <div><label for="ar">Role</label><select id="ar" name="role" data-change="sec.abac">${opts(roles.map(r => [r, r]), ab.role)}</select></div>
            <div><label for="aa">Action</label><select id="aa" name="action" data-change="sec.abac">${opts(actions.concat(['publish_diagnosis', 'discharge', 'authorize_referral']).filter((x, i, a) => a.indexOf(x) === i).map(x => [x, x]), ab.action)}</select></div>
            <div><label for="ac">Active consent (care)</label><select id="ac" name="consent" data-change="sec.abac" ${needs ? '' : raw('disabled')}>${opts([['yes', 'yes'], ['no', 'no']], ab.consent)}</select></div>
            <div><label for="ag">Break-glass active</label><select id="ag" name="glass" data-change="sec.abac" ${needs ? '' : raw('disabled')}>${opts([['no', 'no'], ['yes', 'yes']], ab.glass)}</select></div></div>
          <p>${dec.allow ? badge('ALLOW', 'ok') : badge('DENY', 'bad')} ${dec.reason}</p><small class="muted">Same function the platform calls before every action (D.can).</small>`)}
        ${card('Role permissions (key actions)', html`<div class="tbl-wrap">${table(['Role', ...KEY_ACTIONS.map(a => a.replace(/_/g, ' '))], roles.map(r => [html`<b>${r}</b>`, ...KEY_ACTIONS.map(a => (D.can(r, a).allow ? '✓' : '·'))]))}</div><small class="muted">The AI service is hard-forbidden from signing, publishing a diagnosis, discharging or authorising a referral, whatever permissions it is given.</small>`)}
        ${card('Consent receipts', table(['Receipt', 'Patient', 'Version', 'Scopes', 'Status', 'Hash'], s.consents.slice(-8).reverse().map(c => [html`<code>${c.id}</code><br><small>${when(c.at)}</small>`, html`<code>${c.patientId}</code>`, c.version, Object.keys(c.scopes).filter(k => c.scopes[k]).join(', '), badge(c.status), html`<code>${short(c.receiptHash)}</code>`]), 'No consents.'))}
        ${card('Break-glass log', table(['When', 'Patient', 'By', 'Reason', 'Window'], s.breakGlass.slice().reverse().map(b => [when(b.at), html`<code>${b.patientId}</code>`, b.by, b.reason, Date.parse(b.until) > S.now() ? badge('active', 'bad') : badge('expired', 'info')]), 'No break-glass access.'))}
        ${card('NID handling', html`<p>The full NID is never stored: the platform keeps a keyed token and the masked last 4 digits only.</p>${table(['Patient', 'Masked NID', 'ID status'], Object.values(s.patients).filter(p => p.nidMasked).map(p => [html`<code>${p.id}</code>`, html`<code>${p.nidMasked}</code>`, badge(p.idStatus)]), 'None yet.')}
          ${table(['Request', 'Patient', 'Purpose', 'Status', 'When'], s.nidLog.slice(-6).reverse().map(n => [html`<code>${n.reqId}</code>`, html`<code>${n.patientId}</code>`, n.purpose, badge(n.status), when(n.at)]), 'No NID verification requests yet.')}`)}
      </div></div>`;
  }
  A['sec.filter'] = (ui, d) => { ui.sec = Object.assign({}, ui.sec, { filter: d.value }); };
  A['sec.abac'] = (ui, d) => { ui.abac = Object.assign({}, ui.abac, { [d.name]: d.value }); };
  A['sec.tamper'] = ui => {
    const copy = JSON.parse(JSON.stringify(S.st.audit));
    if (!copy.length) { ui.toast = { kind: 'info', msg: 'The audit log is empty — do something first.' }; return; }
    const k = Math.max(0, copy.length - 5);
    copy[k].outcome = copy[k].outcome === 'denied' ? 'success' : 'denied'; // an insider quietly rewrites one entry
    ui.sec = Object.assign({}, ui.sec, { tamper: D.verifyChain(copy) });
  };

  /* ================= AI governance (M05, M20–M22, §30–§37) ================= */
  const MLOPS = [['Data acquisition', 'Lawful authorization, approved purpose'], ['De-identification', 'Direct identifier removal, pseudonymization'], ['Privacy review', 'Re-identification risk assessment'], ['Annotation', 'Trained Bengali annotators and clinical reviewers'], ['Dataset versioning', 'Immutable dataset manifest'], ['Train/test split', 'Patient, time and facility leakage prevention'], ['Training', 'Controlled CPU/GPU environment'], ['Evaluation', 'Clinical safety, accuracy, subgroup performance'], ['Registry', 'Versioned models and approval status'], ['Deployment', 'Shadow mode → restricted rollout'], ['Monitoring', 'Drift, errors, abstention, incidents'], ['Rollback', 'Previous approved model'], ['Retirement', 'Controlled model withdrawal']];
  const NLP_SAMPLES = ['আমার তিন দিন ধরে জ্বর আর কাশি। শ্বাসকষ্ট নেই।', 'জ্বর নেই কাশি আছে', 'জ্বর কাশি নেই', 'sordi 2 din, khub durbol', 'বুকে খুব ব্যথা আর ঘাম হচ্ছে', 'I scold him'];
  const FORBIDDEN = ['sign_rx', 'amend_rx', 'publish_diagnosis', 'discharge', 'authorize_referral'];
  function ai(ui) {
    const s = S.st, text = ui.nlp || '', ex = text ? D.extractSymptoms(text) : null;
    const tr = ex ? D.triage({ symptoms: ex.symptoms, durationDays: ex.durationDays, severity: ex.severity, confidence: ex.confidence }) : null;
    const exs = Object.values(s.extractions), fb = s.cdssFeedback;
    const fbCount = k => fb.filter(x => x.decision === k).length;
    const reviewed = Object.values(s.triage).filter(t => t.review), overrides = reviewed.filter(t => t.review.override).length;
    return html`${roleHead('AI governance', 'ai_governance', 'Two separate clinical AI boundaries, plus patient-facing pre-triage and population analytics as separate services. AI assists; the clinician decides.')}
      <div class="split-zones">
        ${card('Zone A — extraction & visualisation', html`<p><b>Existing facts only.</b> OCR, NLP and FHIR mapping with source links. Never creates a clinical fact; missing values stay empty and are flagged for review.</p>`)}
        ${card('Zone B — clinical decision support', html`<p><b>Advisory only.</b> Approved guidelines and safety alerts as cards the doctor accepts, dismisses or overrides with a rationale. Reads a snapshot; cannot write to the record.</p>`)}
        ${card('Pre-triage (patient-facing)', html`<p>Bangla NLP only structures what the patient said. Deterministic, versioned demo rules route; red flags show emergency guidance; nurses review uncertain cases.</p>`)}
        ${card('Population analytics', html`<p>Forecasts for planning — never individual diagnosis, never automatic action. Shown with interval, model version and data freshness.</p>`)}
      </div>
      <div class="grid-2"><div>
        ${card('Model registry', html`${table(['Model', 'Zone', 'Version', 'Status', 'Evidence', ''], s.models.map(m => [html`<b>${m.id}</b>${m.note ? html`<br><small>${m.note}</small>` : ''}`, m.zone, html`${m.version}${m.prev ? html`<br><small>prev ${m.prev}</small>` : ''}`, badge(m.status, m.status === 'approved-for-demo' ? 'ok' : 'warn'), m.metric,
            html`${m.status !== 'approved-for-demo' ? btn('Promote', 'ai.promote', { id: m.id }, 'ghost sm') : ''}${m.prev ? btn('Roll back', 'ai.rollback', { id: m.id }, 'ghost sm') : ''}`]))}
          <small class="muted">Ladder: shadow → restricted → approved-for-demo. Real promotion needs Clinical Safety Board sign-off (simulated here). No model in this prototype is clinically validated.</small>`)}
        ${card('Bangla NLP playground (pre-triage)', html`<form data-form="ai.nlp"><label for="nlp">Utterance (Bangla, Roman-Bangla or English)</label><textarea id="nlp" name="text" lang="bn">${text}</textarea><button class="btn sm" type="submit">Extract</button></form>
          <div class="chips-row">${NLP_SAMPLES.map(t => btn(t, 'ai.sample', { text: t }, 'ghost sm'))}</div>
          ${ex ? html`<div class="doc-card"><div class="chips-row">${ex.symptoms.length ? ex.symptoms.map(x => html`<span class="chip c-${x.negated ? 'info' : x.redFlag ? 'bad' : 'ok'}">${x.negated ? 'no ' : ''}${x.label.en}${x.contradiction ? ' ⚠' : ''}</span>`) : html`<span class="muted">No symptom recognised — nothing is guessed.</span>`}</div>
            ${kv([['Duration', ex.durationDays === null ? 'not stated' : ex.durationDays + ' day(s)'], ['Severity', ex.severity], ['Confidence', Math.round(ex.confidence * 100) + '%' + (ex.ambiguous ? ' · ambiguous → human review' : '')], ['Rules', html`${badge(tr.level, tr.level === 'emergency' ? 'bad' : ['urgent', 'uncertain'].includes(tr.level) ? 'warn' : 'ok')} → ${tr.pathway}<br><small>${tr.reasons.join(' · ')} · ${tr.ruleSet}</small>`]])}</div>` : ''}`)}
        ${card('MLOps controls (§37)', html`<ol class="steps">${MLOPS.map(([t, c], i) => html`<li><span class="n">${i + 1}</span><span><b>${t}</b><br><small>${c}</small></span><span></span></li>`)}</ol>`)}
      </div><div>
        ${card('Isolation test', html`<p>Ask the AI service to sign or amend a prescription. The platform refuses, and the attempt is written to the audit trail as “denied”.</p><div class="row">${btn('AI: sign a prescription', 'ai.try', { action: 'sign_rx' }, 'danger sm')}${btn('AI: amend a prescription', 'ai.try', { action: 'amend_rx' }, 'danger sm')}</div>
          ${table(['Clinician-only action', 'Policy decision for ai_service'], FORBIDDEN.map(a => { const r = D.can('ai_service', a); return [a.replace(/_/g, ' '), html`${r.allow ? badge('allowed', 'bad') : badge('forbidden', 'ok')}<br><small>${r.reason}</small>`]; }))}`)}
        ${card('AI service outage', html`<p>${s.prefs.aiDown ? badge('AI services DOWN (simulated)', 'bad') : badge('AI services up', 'ok')}</p><p>When AI is unavailable, pre-triage falls back to picture/structured questions and documents wait for manual review — care continues.</p>${btn(s.prefs.aiDown ? 'Restore AI services' : 'Simulate AI outage', 'ai.toggle', {}, s.prefs.aiDown ? 'sm' : 'ghost sm')}`)}
        ${card('OCR no-hallucination contract (Zone A)', table(['Document', 'Model', 'Fields', 'Needs review', 'Confirmed', 'Inferred facts', 'Contract'], exs.map(x => [html`<code>${x.documentId}</code>`, x.model, x.fields.length, x.fields.filter(f => f.reviewRequired).length, x.fields.filter(f => f.validation === 'confirmed').length, x.inferredClinicalFacts.length, D.noHallucination(x) ? badge('pass', 'ok') : badge('FAIL', 'bad')]), 'No extractions yet (patient uploads a sample → doctor runs extraction).'))}
        ${card('Clinician feedback on CDSS (Zone B)', html`<p>${badge(`${fbCount('accepted')} accepted`, 'ok')} ${badge(`${fbCount('dismissed')} dismissed`, 'info')} ${badge(`${fbCount('overridden')} overridden`, 'warn')}</p>${table(['When', 'Advisory', 'Guideline', 'Decision', 'Rationale'], fb.slice(-8).reverse().map(x => [when(x.at), html`<code>${x.advisoryId}</code>`, x.guideline, badge(x.decision), x.rationale || '—']), 'No decisions yet.')}
          <small class="muted">Feedback feeds guideline review; it never auto-retrains a model.</small>`)}
        ${card('Human review of pre-triage', html`<p>${reviewed.length} case(s) reviewed by a nurse · ${overrides} override(s) with a recorded reason.</p>`)}
      </div></div>`;
  }
  A['ai.nlp'] = (ui, d) => { ui.nlp = String(d.text || '').slice(0, 500); return { clearForm: 'ai.nlp' }; };
  A['ai.sample'] = (ui, d) => { ui.nlp = d.text; return { clearForm: 'ai.nlp' }; };
  A['ai.promote'] = (ui, d) => { run(ui, 'model_promote', { id: d.id }, { ok: m => `${m.id} → ${m.status} (Clinical Safety Board sign-off simulated)` }); };
  A['ai.rollback'] = (ui, d) => { run(ui, 'model_rollback', { id: d.id }, { ok: m => `${m.id} rolled back to ${m.version}` }); };
  A['ai.toggle'] = ui => { run(ui, 'ai_toggle', { down: !S.st.prefs.aiDown }, { ok: down => (down ? 'AI outage simulated — triage falls back to structured questions' : 'AI services restored') }); };
  A['ai.try'] = (ui, d) => { run(ui, d.action, {}, { role: 'ai_service', actorId: 'ai-service' }); }; // no PIN: the AI never holds clinician credentials

  /* ================= Programme & pilot (§61–§80) ================= */
  const REQS = [['R01', 'Identity', 'NID / Health ID integration', 'patient'], ['R02', 'Identity', 'OTP verification & consent', 'patient'], ['R03', 'Identity', 'Fingerprint / face login (passkey)', 'patient'], ['R04', 'Accessibility', 'Bangla voice guidance', 'patient'], ['R05', 'Accessibility', 'USSD / IVR / SMS access', 'phone'], ['R06', 'Accessibility', 'Large icons, simple navigation', 'patient'], ['R07', 'Data', 'Offline-first operation', 'sync'], ['R08', 'Data', 'Encrypted local cache', 'security'], ['R09', 'Data', 'Delta sync & conflict handling', 'sync'], ['R10', 'Interoperability', 'HL7 FHIR data model', 'integration'], ['R11', 'Interoperability', 'DGHS gateway', 'integration'], ['R12', 'Interoperability', 'DHIS2 bidirectional sync', 'integration'], ['R13', 'Interoperability', 'OpenMRS / EMR integration', 'integration'], ['R14', 'Security', 'OAuth 2.0 & access control', 'security'], ['R15', 'Clinical', 'Health Passport', 'patient'], ['R16', 'Workflow', 'Symptom pre-triage', 'patient'], ['R17', 'Workflow', 'Specialty & doctor-gender choice', 'patient'], ['R18', 'Workflow', 'Hybrid (video / in-person) booking', 'patient'], ['R19', 'Workflow', 'Doctor roster sync', 'doctor'], ['R20', 'Workflow', 'Token & notifications', 'hospital'], ['R21', 'Clinical', 'Video consultation', 'doctor'], ['R22', 'Clinical', 'Doctor dashboard', 'doctor'], ['R23', 'Clinical', 'Digital prescription & signature', 'doctor'], ['R24', 'Clinical', 'QR & referral code', 'hospital'], ['R25', 'Clinical', 'Referral acknowledgement & closure', 'hospital'], ['R26', 'Ecosystem', 'Pharmacy integration', 'pharmacy'], ['R27', 'Ecosystem', 'Laboratory integration', 'lab'], ['R28', 'Ecosystem', 'Government medicine inventory', 'inventory'], ['R29', 'Ecosystem', 'CMSD / LMIS link', 'inventory'], ['R30', 'Ecosystem', 'Reorder automation', 'inventory'], ['R31', 'IoT', 'Bluetooth medical devices', 'patient'], ['R32', 'IoT', 'Remote vitals monitoring', 'doctor'], ['R33', 'AI', 'Bangla NLP triage', 'ai'], ['R34', 'AI', 'OCR incl. handwriting', 'doctor'], ['R35', 'AI', 'Source-only visualisation', 'doctor'], ['R36', 'AI', 'Separate CDSS', 'doctor'], ['R37', 'AI', 'Doctor makes the final decision', 'doctor'], ['R38', 'AI', 'DGHS & weather-based forecasting', 'government'], ['R39', 'AI', 'Labelled, anonymised training data', 'ai'], ['R40', 'AI', 'Local-language model training', 'ai'], ['R41', 'Strategy', 'Upazila pilot', 'program'], ['R42', 'Strategy', 'Outcome-based financing', 'program'], ['R43', 'Strategy', 'PPP / CSR partnerships', 'program'], ['R44', 'Strategy', 'Government adoption', 'program'], ['R45', 'Strategy', 'National roadmap', 'program'], ['R46', 'Prototype', 'Interactive prototype', 'guide'], ['R47', 'Prototype', 'Multi-role dashboards', 'guide'], ['R48', 'Prototype', 'Offline & closed-loop simulation', 'sync'], ['R49', 'Strategy', 'International adaptation', 'program'], ['R50', 'Strategy', 'NGO / telemedicine differentiation', 'program']];
  const MODULES = ['NID Integration', 'Authentication & Biometrics', 'Health Passport', 'Multichannel UI', 'Bengali Voice & NLP', 'USSD / IVR / SMS', 'Self-led Pre-Triage', 'Operator-led Assisted Service', 'Doctor Discovery & Hybrid Booking', 'Appointment, Queue & Token', 'Telemedicine', 'Doctor Clinical Workspace', 'Digital Prescription & Signature', 'Digital Referral', 'Laboratory', 'Pharmacy', 'Government Medicine Inventory', 'Supply Chain & Reorder', 'Remote Patient Monitoring & IoT', 'OCR', 'CDSS', 'Predictive Analytics', 'FHIR Clinical Data Repository', 'DGHS Gateway', 'OpenMRS / EMR / DHIS2', 'Offline & Delta Sync', 'Consent, Privacy & Security', 'Notification & Follow-up', 'Admin, Monitoring & Audit', 'Pilot, Financing & Scaling'];
  const MODULE_VIEW = ['patient', 'patient', 'patient', 'phone', 'ai', 'phone', 'patient', 'operator', 'patient', 'hospital', 'doctor', 'doctor', 'doctor', 'hospital', 'lab', 'pharmacy', 'inventory', 'inventory', 'patient', 'doctor', 'doctor', 'government', 'integration', 'integration', 'integration', 'sync', 'security', 'hospital', 'security', 'program'];
  const PILOT = [['Primary facility', '1 Upazila Health Complex (candidate: Savar UHC, Dhaka — not an approved site)'], ['Community access', 'Selected catchment areas'], ['Pilot users', '1,000–3,000 enrolled participants'], ['Doctors', '5–10 participating clinicians'], ['Operators', '3–5 trained operators'], ['Clinical triage', 'Designated authorized staff'], ['Pharmacy', 'Government facility pharmacy + selected partner'], ['Laboratory', 'Facility laboratory + selected partner'], ['IoT', 'Limited validated device pool'], ['Channels', 'Mobile, assisted web, SMS, approved IVR/USSD'], ['Duration', 'Approximately 6 months'], ['Government integration', 'Sandbox / approved restricted integration']];
  const PHASES = [['Phase 0', 'Discovery & governance', 1, 4], ['Phase 1', 'Functional prototype', 5, 8], ['Phase 2', 'Sandbox MVP & validation', 9, 14], ['Phase 3', 'Controlled clinical pilot', 15, 22], ['Phase 4', 'Evaluation & government review', 23, 26]];
  const KPIS = [['Median outpatient waiting time', '20% reduction'], ['Clinically suitable visits handled remotely', '20–30%'], ['Referral completion', 'At least 80%'], ['Patient satisfaction', 'At least 85% positive'], ['Successful assisted/self-service booking', 'At least 90%'], ['Verified prescription delivery', 'At least 95%'], ['Medicine stockout days', '15% reduction'], ['Eligible synchronization success', 'At least 99%'], ['Serious unauthorized data disclosure', 'Zero tolerated'], ['Unsafe autonomous clinical decision', 'Zero tolerated'], ['Rural accessibility', 'Measurable improvement from baseline']];
  const FINANCE = [['Government / development funding', 35], ['Telecom and bank CSR', 25], ['Startup / innovation grants', 25], ['Outcome-linked funding', 15]];
  const STAGES = [['Stage 0', 'Functional prototype', 'Stakeholder validation'], ['Stage 1', 'One Upazila', 'Clinical safety and operational evidence'], ['Stage 2', '3–5 Upazilas', 'Replicable implementation model'], ['Stage 3', 'District deployment', 'District integration and support readiness'], ['Stage 4', 'Multi-district deployment', 'Capacity and governance verification'], ['Stage 5', 'Division-level expansion', 'Regional reliability'], ['Stage 6', 'National rollout', 'Government approval, funding and national-scale validation']];
  const GATES = [['G01', 'Requirements', 'Source requirements mapped and approved'], ['G02', 'Architecture', 'ADR, threat model, data ownership approved'], ['G03', 'Identity', 'Authentication and authorization verified'], ['G04', 'Clinical safety', 'Clinical workflows independently reviewed'], ['G05', 'Storage', 'Durability, backup and recovery tested'], ['G06', 'Synchronization', 'Offline, retry, conflict and duplicate tests'], ['G07', 'Interoperability', 'FHIR validation and adapter contracts'], ['G08', 'AI safety', 'Extraction fidelity and advisory isolation'], ['G09', 'Supply chain', 'Stock ledger and fulfillment integrity'], ['G10', 'Accessibility', 'Rural usability and WCAG assessment'], ['G11', 'Security', 'Penetration test and remediation'], ['G12', 'Pilot', 'Ethics, legal and operational authorization'], ['G13', 'Production', 'Independent acceptance and release approval']];
  const BUILD = ['Requirements, design system, navigation', 'Identity, consent, RBAC/ABAC', 'Patient registry & Health Passport', 'FHIR repository & terminology', 'Local storage & delta sync', 'Self-triage & operator workflow', 'Doctor directory, roster, booking, token', 'Consultation & clinical workspace', 'Prescription & digital signature', 'Referral & receiving facility', 'Laboratory & pharmacy integration', 'Inventory & supply chain', 'Notification, USSD, IVR, voice', 'OCR & source-linked dashboard', 'CDSS & clinical AI governance', 'IoT remote monitoring', 'Government interoperability adapters', 'Predictive analytics', 'Government dashboard', 'Integrated testing, security, pilot readiness'];
  const PRIORITY = [['P0 — Foundation', 'Identity, consent, authorization, data integrity, clinical safety, offline sync'], ['P1 — Core service', 'Triage, booking, consultation, Passport, prescription, referral'], ['P2 — Ecosystem', 'Pharmacy, lab, inventory, government integration'], ['P3 — Accessibility expansion', 'Full voice, USSD, IVR, enhanced assisted access'], ['P4 — Intelligence', 'Advanced OCR, CDSS, forecasting, IoT expansion'], ['P5 — National scale', 'Multi-region deployment, capacity optimization']];
  const STATUS = [['Master architecture', 'Designed'], ['Product module registry', 'Designed'], ['Requirements consolidation', '50 requirement groups'], ['UI/UX concept', 'Drafted'], ['Interactive demonstrations', 'Simulated'], ['Technology stack', 'Proposed'], ['Government API availability', 'Not verified'], ['NID access authorization', 'Not obtained'], ['Clinical guideline approval', 'Pending'], ['Actual AI training dataset', 'Not verified'], ['Production source code', 'Not implemented'], ['Security penetration testing', 'Not performed'], ['Clinical validation', 'Not performed'], ['Pilot site approval', 'Not obtained'], ['Funding commitment', 'Not obtained'], ['Production deployment', 'Not authorized']];
  const PRINCIPLES = [['One Patient', 'একটি সংযুক্ত স্বাস্থ্য পরিচয়'], ['One Health Passport', 'যাচাইকৃত ও দীর্ঘমেয়াদি স্বাস্থ্য রেকর্ড'], ['Multiple Access Channels', 'প্রযুক্তিগত সক্ষমতা নির্বিশেষে সেবার সুযোগ'], ['Human-Controlled Clinical Intelligence', 'AI সহায়তা করবে, চিকিৎসক সিদ্ধান্ত নেবেন'], ['Closed-loop Healthcare', 'রেফারেল, ল্যাব, ফার্মেসি, ওষুধ সরবরাহ ও ফলো-আপ পর্যন্ত সংযুক্ত']];
  const statusKind = v => (/^(Designed|Drafted|Simulated|50 requirement)/.test(v) ? 'info' : /^(Proposed|Pending)/.test(v) ? 'warn' : 'bad');
  const numInput = (scope, k, label, v, step) => html`<div><label for="${scope}-${k}">${label}</label><input id="${scope}-${k}" name="${k}" type="number" min="0" step="${step || 1}" value="${v}" data-change="${scope}"></div>`;
  function program(ui) {
    const s = S.st, p = ui.prog, out = D.pilotOutcome(p), bud = D.pilotBudget(p), reviewed = REQS.filter(r => s.reviews[r[0]]).length;
    return html`${roleHead('Programme & pilot', 'program_manager', 'Requirements traceability, pilot design, KPIs, financing, scaling and engineering gates — planning material, not evidence of implementation.')}
      ${note('This build is an L4 interactive functional prototype with persistent synthetic data. It is not L8 (production) and must never be presented as one. MOCK / DRAFT — requires human approval before implementation.', 'warn')}
      <div class="tiles">${PRINCIPLES.map(([en, bn]) => tile(en, '', bn))}</div>
      <div class="grid-2" style="margin-top:1rem"><div>
        ${card(`Requirements R01–R50 · ${reviewed}/50 marked reviewed`, html`${note('Checkboxes indicate your document review only, not implementation, testing or formal approval.', 'warn')}
          ${table(['', 'ID', 'Group', 'Requirement', 'See it in'], REQS.map(([id, g, t, v]) => [html`<input type="checkbox" aria-label="Mark ${id} reviewed" data-change="prog.review" data-rid="${id}" ${s.reviews[id] ? raw('checked') : ''}>`, html`<code>${id}</code>`, g, t, html`<a href="#/${v}">${v}</a>`]))}`)}
      </div><div>
        ${card('Proposed pilot configuration (§61)', html`${kv(PILOT)}<small class="muted">All numbers are initial planning assumptions; a workload study will change them.</small>`)}
        ${card('Pilot roadmap · 26 weeks (§62)', html`${table(['Phase', 'Focus', 'Weeks', 'Timeline'], PHASES.map(([ph, f, a, b]) => [ph, f, `${a}–${b}`, html`<div class="gantt" role="img" aria-label="Weeks ${a} to ${b} of 26"><span style="left:${((a - 1) / 26) * 100}%;width:${((b - a + 1) / 26) * 100}%"></span></div>`]))}`)}
        ${card('Outcome-based pilot KPIs (§63)', html`${table(['KPI', 'Proposed target'], KPIS)}<small class="muted">Outcome funding must never reward withholding a needed hospital referral.</small>`)}
        ${card('Pilot outcome simulator (§64)', html`<p class="muted">Hypothetical planning model — not measured results.</p><div class="form-grid" data-scope="prog.set">${numInput('prog.set', 'demand', 'Monthly outpatient demand', p.demand)}${numInput('prog.set', 'suitablePct', 'Clinically suitable for remote care (%)', p.suitablePct)}${numInput('prog.set', 'completionPct', 'Remote completion among eligible (%)', p.completionPct)}${numInput('prog.set', 'saving', 'Assumed travel/time saving per visit (৳)', p.saving)}</div>
          ${segBar([{ name: 'Remote completion', v: out.avoided, c: C[0] }, { name: 'Other visits', v: out.other, c: C[1] }])}
          ${kv([['Potential in-person visits avoided', fmt(out.avoided)], ['Potential monthly patient savings', '৳' + fmt(out.savings)]])}<small class="muted">Shows possible patient-side savings only; it does not prove hospital budget savings or clinical benefit.</small>`)}
        ${card('Financing architecture (§65)', html`${segBar(FINANCE.map(([n, v], i) => ({ name: n, v, c: C[i] })), '%')}<small class="muted">Illustrative financing mix; no funding commitment secured. Outcome-linked funding depends on independent verification.</small>`)}
        ${card('Pilot budget calculator (§66)', html`<p class="muted">Illustrative BDT assumptions (lakh); not vendor quotations.</p><div class="form-grid" data-scope="prog.set">${numInput('prog.set', 'months', 'Duration (months)', p.months)}${numInput('prog.set', 'team', 'Monthly team cost (lakh ৳)', p.team, 0.1)}${numInput('prog.set', 'setup', 'Initial setup & integration (lakh ৳)', p.setup, 0.1)}${numInput('prog.set', 'ops', 'Monthly operations (lakh ৳)', p.ops, 0.1)}${numInput('prog.set', 'contingencyPct', 'Contingency (%)', p.contingencyPct)}</div>
          ${kv([['Subtotal', `৳${bud.subtotal.toFixed(2)} lakh`], ['Contingency', `৳${bud.contingency.toFixed(2)} lakh`], ['Estimated total pilot budget', html`<b>৳${bud.total.toFixed(2)} lakh</b>`]])}<small class="muted">A real budget needs a staffing plan, vendor quotations, government integration and clinical service costs, taxes and procurement review.</small>`)}
      </div></div>
      <div class="grid-2"><div>
        ${card('National scaling roadmap (§67)', html`${table(['Stage', 'Scope', 'Exit condition'], STAGES)}<small class="muted">Expansion is evidence-based, not calendar-based: the next stage starts only when the current stage's acceptance criteria are met.</small>`)}
        ${card('Engineering acceptance gates (§73)', html`${table(['Gate', 'Area', 'Verification requirement', 'Status'], GATES.map(([g, a, r]) => [html`<code>${g}</code>`, a, r, badge('not passed', 'warn')]))}${note('Gate bypass ≠ pass. A prototype demonstration does not pass any gate.', 'bad')}`)}
        ${card('Verification status (§79)', table(['Item', 'Current status'], STATUS.map(([k, v]) => [k, badge(v, statusKind(v))])))}
      </div><div>
        ${card('Dependency-based build order (§74)', html`${table(['Stage', 'Components', 'In this L4 prototype'], BUILD.map((c, i) => [html`<code>B${String(i + 1).padStart(2, '0')}</code>`, c, badge('simulated', 'info')]))}<small class="muted">Government API discovery and clinical governance run in parallel from B01.</small>`)}
        ${card('Development priority (§75)', table(['Priority', 'Scope'], PRIORITY))}
        ${card('Modules M01–M30', table(['Module', 'Name', 'Demonstrated in'], MODULES.map((m, i) => [html`<code>M${String(i + 1).padStart(2, '0')}</code>`, m, html`<a href="#/${MODULE_VIEW[i]}">${MODULE_VIEW[i]}</a>`])))}
      </div></div>`;
  }
  A['prog.review'] = (ui, d) => { run(ui, 'review_requirement', { rid: d.rid, checked: !!d.value }); };
  A['prog.set'] = (ui, d) => { const v = +d.value; if (Number.isFinite(v) && v >= 0) ui.prog = Object.assign({}, ui.prog, { [d.name]: v }); };

  V.routes.guide = { render: guide };
  V.routes.government = { render: government };
  V.routes.security = { render: security };
  V.routes.ai = { render: ai };
  V.routes.program = { render: program };
  if (typeof module === 'object' && module.exports) module.exports = V;
})(typeof self !== 'undefined' ? self : this);
