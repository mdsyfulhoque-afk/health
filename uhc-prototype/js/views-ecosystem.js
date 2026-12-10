/* Ecosystem & platform consoles: pharmacy (M16), laboratory (M15), medicine inventory (M17–M18), offline & sync centre (M26), integration console (M22–M25). Staff portals are in English. */
(function (root) {
  const V = (root && root.UHC && root.UHC.V) || require('./views-common.js');
  const { D, S, html, when, btn, badge, card, table, kv, note, opts, roleHead, run, nm, prName, facName, short } = V;
  const A = V.act;
  const P = id => S.st.patients[id];
  const today = () => S.dayStr(S.now());
  const mmss = t => { const left = Math.max(0, t - S.now()); return `${String(Math.floor(left / 60000)).padStart(2, '0')}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`; };
  // workflow position as chips: done ✓, current ●, still to come
  const track = (flow, at) => html`<div class="chips-row" aria-label="Workflow state">${flow.map((s, i) => html`<span class="chip ${i < at ? 'c-ok' : i === at ? 'c-info' : ''}">${i < at ? '✓ ' : i === at ? '● ' : ''}${s.replace(/_/g, ' ')}</span>`)}</div>`;
  const merge = (ui, k, patch) => { ui[k] = Object.assign({}, ui[k], patch); };
  const facSelect = (id, label, act, list, cur) => html`<span data-scope="${act}"><label for="${id}" class="inline">${label}</label><select id="${id}" name="v" data-change="${act}" style="width:auto">${opts(list.map(f => [f, facName(f)]), cur)}</select></span>`;
  const stockBadge = it => { const s = D.stockStatus(it); return badge(s, s === 'ok' ? 'ok' : s === 'reorder' ? 'warn' : 'bad'); };

  /* ================= Pharmacy (M16) ================= */
  const PH_FLOW = ['sent', 'acknowledged', 'reserved', 'verified', 'dispensed'];
  const PH_AT = { created: 0, sent: 0, acknowledged: 1, unavailable: 1, reserved: 2, verified: 3, partially_dispensed: 4, dispensed: 5 };
  function pharmacy(ui) {
    const fac = ui.pharmacy, inv = S.st.inventory[fac], ph = ui.ph || {}, meds = S.st.catalog.meds;
    const orders = Object.values(S.st.pharmacyOrders).filter(o => o.pharmacyId === fac).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    const o = orders.find(x => x.id === ph.sel) || orders.find(x => !['dispensed', 'cancelled'].includes(x.status)) || orders[0] || null;
    return html`${roleHead('Pharmacy', 'pharmacist', 'Receives signed e-prescriptions, reserves stock, verifies the digital signature and dispenses by FEFO. A pharmacist can never change a prescription.', facSelect('phf', 'Pharmacy', 'ph.fac', ['PHA-SAV', 'PHA-PART'], fac))}
      <div class="grid-2"><div>
        ${card('Prescription orders', table(['Order', 'Patient', 'Prescription', 'Status', ''], orders.map(x => [html`<code>${x.id}</code><br><small>${when(x.createdAt)}</small>`, nm(P(x.patientId)), html`<code>${x.rxId}</code>`, badge(x.status), btn(o && o.id === x.id ? 'Open ✓' : 'Open', 'ph.sel', { order: x.id }, 'ghost sm')]), 'No orders here yet. A doctor signs a prescription first (Doctor workspace → Orders & sign).'))}
        ${inv ? card('Stock at this pharmacy', table(['Medicine', 'On hand', 'Reserved', 'Quarantined', 'Available', 'Status'], Object.entries(inv).map(([c, it]) => [html`${meds[c].name} <code>${c}</code>`, D.onHand(it), it.reserved, D.quarantined(it), html`<b>${D.available(it)}</b>`, stockBadge(it)])), '', btn('Open inventory', 'shell.go', { view: 'inventory' }, 'ghost sm'))
          : card('Partner pharmacy', note('A private partner pharmacy: its own system confirms stock through the pharmacy adapter (simulated). The same signature and fulfilment-balance checks apply.'))}
      </div><div>${o ? orderPanel(ui, o, inv) : card('Order', html`<p class="empty">No order selected.</p>`)}</div></div>`;
  }
  function orderPanel(ui, o, inv) {
    const rx = S.st.prescriptions[o.rxId], sigOk = !!rx && D.verifySignature(rx.signed), pt = P(o.patientId), ph = ui.ph || {};
    const canDispense = ['verified', 'partially_dispensed'].includes(o.status);
    const lines = o.items.map(i => {
      const left = i.qty - i.dispensed;
      let plan = inv ? '—' : 'partner system';
      if (inv && inv[i.code] && left > 0) { try { plan = D.fefo(inv[i.code], left, today()).map(a => `${a.batch} × ${a.qty} (exp ${a.expiry})`).join(', '); } catch (e) { plan = html`${badge('insufficient', 'bad')} ${e.message}`; } }
      return [html`<b>${i.name}</b><br><code>${i.code}</code>`, i.qty, i.reserved, i.dispensed, canDispense && left > 0 ? html`<input name="q_${i.code}" type="number" min="0" max="${left}" value="${left}" aria-label="Quantity to dispense: ${i.name}" style="width:5.5rem">` : left, plan];
    });
    return card(`Order ${o.id}`, html`
      ${kv([['Patient', pt ? html`${nm(pt)} <code>${pt.id}</code>` : o.patientId], ['Prescription', rx ? html`<code>${rx.id}</code> v${rx.version} ${badge(rx.status)} · ${prName(rx.prId)}` : '—'],
        ['Signature', rx ? (sigOk ? html`${badge('valid', 'ok')} <code>${rx.signed.keyId}</code> · hash <code>${short(rx.signed.payloadHash)}</code>` : badge('INVALID — do not dispense', 'bad')) : '—'],
        ['Verified', o.signatureVerifiedAt ? when(o.signatureVerifiedAt) : 'not yet'], ['Valid until', rx ? when(rx.expiresAt) : '—']])}
      ${track(PH_FLOW, o.status === 'cancelled' ? -1 : PH_AT[o.status])}
      ${o.status === 'cancelled' ? note('Cancelled: ' + (o.cancelReason || ''), 'bad') : ''}
      ${o.unavailable ? note('Not enough available stock for ' + o.unavailable.join(', ') + ' — raise a requisition in Medicine inventory, then reserve again.', 'warn') : ''}
      ${rx && rx.status !== 'signed' ? note(`This prescription version is ${rx.status} — never dispense against it.`, 'bad') : ''}
      <form data-form="ph.dispense" data-key="${o.id}" data-order="${o.id}"><input type="hidden" name="idemKey" value="DISP-${o.id}-${o.history.length}">
        ${table(['Medicine', 'Prescribed', 'Reserved', 'Dispensed', canDispense ? 'Dispense now' : 'Remaining', 'FEFO batches'], lines)}
        <div class="row">
          ${o.status === 'sent' ? btn('Acknowledge order', 'ph.step', { order: o.id, step: 'pharmacy_ack' }) : ''}
          ${['acknowledged', 'unavailable'].includes(o.status) ? btn('Reserve stock', 'ph.step', { order: o.id, step: 'pharmacy_reserve' }) : ''}
          ${o.status === 'reserved' ? btn('Verify signature & validity', 'ph.step', { order: o.id, step: 'pharmacy_verify' }) : ''}
          ${canDispense ? html`<button class="btn" type="submit">Dispense (FEFO)</button>` : ''}
        </div>
        ${!['dispensed', 'cancelled'].includes(o.status) ? html`<details><summary>Cancel this order</summary><input name="reason" type="text" placeholder="Reason (e.g. patient chose another pharmacy)" aria-label="Cancellation reason">${btn('Cancel order & release reservation', 'ph.cancel', { order: o.id }, 'danger sm')}</details>` : ''}</form>
      ${ph.last && ph.last.orderId === o.id ? html`<p>${btn('Simulate a network retry of the last dispense (same idempotency key)', 'ph.retry', {}, 'ghost sm')}</p>` : ''}
      <details><summary>Tamper test (read-only)</summary><p>Changes one quantity in a copy of the signed payload and verifies it again. Nothing is saved.</p>${btn('Verify a tampered copy', 'ph.tamper', { rx: o.rxId }, 'ghost sm')} ${ph.tamper && ph.tamper.rx === o.rxId ? (ph.tamper.ok ? badge('accepted — unexpected', 'bad') : badge('INVALID — tampering detected', 'ok')) : ''}</details>
      <small class="muted">History: ${o.history.map(h => `${h.status.replace(/_/g, ' ')} ${when(h.at)}`).join(' → ')}</small>`);
  }
  A['ph.fac'] = (ui, d) => { ui.pharmacy = d.value; ui.ph = {}; };
  A['ph.sel'] = (ui, d) => merge(ui, 'ph', { sel: d.order });
  A['ph.step'] = (ui, d) => {
    merge(ui, 'ph', { sel: d.order });
    run(ui, d.step, { orderId: d.order }, { ok: { pharmacy_ack: 'Order acknowledged', pharmacy_reserve: o => (o.status === 'unavailable' ? 'Insufficient stock — order marked unavailable' : 'Stock reserved (reserved now, deducted only at dispense)'), pharmacy_verify: 'Signature valid · prescription active · not expired' }[d.step] });
  };
  A['ph.dispense'] = (ui, d) => {
    const o = S.st.pharmacyOrders[d.order], qtys = {};
    for (const i of o.items) if (d['q_' + i.code] !== undefined) qtys[i.code] = +d['q_' + i.code] || 0;
    const r = run(ui, 'dispense', { orderId: o.id, idemKey: d.idemKey, qtys }, { ok: x => (x.duplicate ? 'Same request already processed — not dispensed twice' : `Dispensed (${x.status.replace(/_/g, ' ')}): ${x.lines.map(l => `${l.code} × ${l.qty} from ${l.batches.map(b => b.batch).join('+') || 'partner stock'}`).join(', ')}`) });
    if (r.ok) merge(ui, 'ph', { last: { orderId: o.id, idemKey: d.idemKey, qtys } });
    return r.ok ? { clearForm: 'ph.dispense' } : undefined;
  };
  A['ph.retry'] = ui => { const l = ui.ph && ui.ph.last; if (l) run(ui, 'dispense', { orderId: l.orderId, idemKey: l.idemKey, qtys: l.qtys }, { ok: x => (x.duplicate ? 'Retry received with the same idempotency key — suppressed, nothing dispensed twice' : 'Dispensed') }); };
  A['ph.cancel'] = (ui, d) => { const r = run(ui, 'pharmacy_cancel', { orderId: d.order, reason: d.reason }, { ok: 'Order cancelled; reserved stock released' }); return r.ok ? { clearForm: 'ph.dispense' } : undefined; };
  A['ph.tamper'] = (ui, d) => {
    const copy = JSON.parse(JSON.stringify(S.st.prescriptions[d.rx].signed));
    copy.payload.items[0].quantity = (+copy.payload.items[0].quantity || 0) + 10;
    merge(ui, 'ph', { tamper: { rx: d.rx, ok: D.verifySignature(copy) } });
  };

  /* ================= Laboratory (M15) ================= */
  const LAB_FLOW = ['created', 'acknowledged', 'specimen_collected', 'processing', 'resulted', 'validated', 'released'];
  const demoValue = (t, kind) => (t.narrative ? 'No abnormality detected (demo narrative)' : kind === 'critical' ? (t.critHigh !== undefined ? t.critHigh + 2 : Math.max(0, t.critLow - 1)) : +((t.low + t.high) / 2).toFixed(1));
  function lab(ui) {
    const fac = ui.lab, tech = ui.labRole === 'lab_technician', lb = ui.lb || {};
    const orders = Object.values(S.st.labOrders).filter(o => o.labId === fac).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    const o = orders.find(x => x.id === lb.sel) || orders.find(x => !['released', 'corrected', 'cancelled'].includes(x.status)) || orders[0] || null;
    const aside = html`${facSelect('lbf', 'Laboratory', 'lab.fac', ['LAB-SAV', 'LAB-PART'], fac)} <span data-scope="lab.role"><label for="lbr" class="inline">Acting as</label><select id="lbr" name="v" data-change="lab.role" style="width:auto">${opts([['lab_technician', 'Lab technician'], ['lab_reviewer', 'Lab reviewer (validates & releases)']], ui.labRole)}</select></span>`;
    return html`${roleHead('Laboratory', ui.labRole, 'Order → specimen → result → independent validation → release to doctor and patient. Corrections create a new version; the earlier one is kept.', aside)}
      <div class="grid-2"><div>${card('Lab orders', table(['Order', 'Patient', 'Tests', 'Status', ''], orders.map(x => [html`<code>${x.id}</code><br><small>${when(x.createdAt)}</small>`, nm(P(x.patientId)), x.tests.map(c => S.st.catalog.labs[c].name).join(', '), html`${badge(x.status)}${x.critical ? html` ${badge('critical', 'bad')}` : ''}`, btn(o && o.id === x.id ? 'Open ✓' : 'Open', 'lab.sel', { lo: x.id }, 'ghost sm')]), 'No lab orders here yet. A doctor orders a test when signing the encounter.'))}
        ${card('Segregation of duties', html`<p>The technician enters results; a different person (the reviewer) validates and releases them. Switch “Acting as” above — the platform enforces the split by role, and every step is audited.</p>`)}</div>
      <div>${o ? labPanel(ui, o, tech) : card('Order', html`<p class="empty">No order selected.</p>`)}</div></div>`;
  }
  function labPanel(ui, o, tech) {
    const pt = P(o.patientId), tests = o.tests.map(c => S.st.catalog.labs[c]), fill = (ui.lb || {}).fill || {};
    const at = o.status === 'corrected' ? LAB_FLOW.length : LAB_FLOW.indexOf(o.status);
    const valueInputs = (prefix, current) => tests.map(t => html`<div><label for="${prefix}${t.code}">${t.name}${t.unit ? ` (${t.unit})` : ''}</label>${t.narrative ? html`<textarea id="${prefix}${t.code}" name="v_${t.code}">${fill[t.code] !== undefined ? fill[t.code] : current[t.code] !== undefined ? current[t.code] : ''}</textarea>`
      : html`<input id="${prefix}${t.code}" name="v_${t.code}" type="number" step="0.1" value="${fill[t.code] !== undefined ? fill[t.code] : current[t.code] !== undefined ? current[t.code] : ''}" placeholder="ref ${t.low}–${t.high}" required>`}</div>`);
    const cur = Object.fromEntries(o.results.map(r => [r.code, r.value]));
    let actions;
    if (tech) actions = o.status === 'created' ? btn('Acknowledge order', 'lab.step', { lo: o.id, step: 'lab_ack' })
      : o.status === 'acknowledged' ? html`<form data-form="lab.collect" data-lo="${o.id}" class="row"><label for="spt" class="inline">Specimen</label><select id="spt" name="specimenType" style="width:auto">${opts([['Venous blood (demo)', 'Venous blood'], ['Capillary blood (demo)', 'Capillary blood'], ['Urine (demo)', 'Urine'], ['ECG tracing (demo)', 'ECG tracing']])}</select><button class="btn" type="submit">Record specimen collection</button></form>`
      : o.status === 'specimen_collected' ? btn('Start processing', 'lab.step', { lo: o.id, step: 'lab_process' })
      : o.status === 'processing' ? html`<form data-form="lab.result" data-lo="${o.id}"><div class="form-grid">${valueInputs('lv-', {})}</div><div class="row"><button class="btn" type="submit">Save results</button>${btn('Fill normal demo values', 'lab.fill', { lo: o.id, kind: 'normal' }, 'ghost sm')}${btn('Fill a critical demo value', 'lab.fill', { lo: o.id, kind: 'critical' }, 'ghost sm danger')}</div></form>`
      : note(['resulted', 'validated'].includes(o.status) ? 'Waiting for independent validation and release by the lab reviewer.' : 'Report released. Corrections are issued by the reviewer.');
    else actions = o.status === 'resulted' ? btn('Validate results', 'lab.step', { lo: o.id, step: 'lab_validate' })
      : o.status === 'validated' ? btn('Release report to doctor & patient', 'lab.step', { lo: o.id, step: 'lab_release' })
      : ['released', 'corrected'].includes(o.status) ? html`<details><summary>Issue a corrected report</summary><form data-form="lab.correct" data-lo="${o.id}"><div class="form-grid">${valueInputs('lc-', cur)}</div><label for="lcr">Correction reason (required)</label><input id="lcr" name="reason" type="text" required><button class="btn sm" type="submit">Issue corrected report (v${o.version + 1})</button></form></details>`
      : note('Technician steps are still pending (acknowledge → collect → process → enter results).');
    return card(`Lab order ${o.id}`, html`${kv([['Patient', pt ? html`${nm(pt)} <code>${pt.id}</code>` : o.patientId], ['Ordered by', prName(o.prId)], ['Tests', tests.map(t => `${t.name} (${t.loinc})`).join(', ')], ['Specimen', o.specimenId ? html`<code>${o.specimenId}</code> · ${o.specimenType}` : 'not collected'], ['Report', o.reportId ? html`<code>${o.reportId}</code> · version ${o.version}` : '—'], ['Validated by', o.validatedBy || '—']])}
      ${track(LAB_FLOW, at)}
      ${o.critical ? note(o.critical.ackBy ? `Critical result acknowledged by ${o.critical.ackBy} at ${when(o.critical.ackAt)}.` : 'Critical result — escalated to the ordering doctor (staff inbox, simulated call); awaiting acknowledgement.', o.critical.ackBy ? 'warn' : 'bad') : ''}
      ${o.results.length ? table(['Test', 'Result', 'Reference', 'Flag'], o.results.map(r => [r.name, html`<b>${r.value}</b> ${r.unit || ''}`, r.range, r.flag === 'N' ? badge('normal', 'ok') : badge(r.flag === 'critical' ? 'critical' : r.flag === 'H' ? 'high' : 'low', r.flag === 'critical' ? 'bad' : 'warn')])) : ''}
      ${o.correctionReason ? note(`Corrected (v${o.version}): ${o.correctionReason}`, 'warn') : ''}
      ${o.versions.length ? html`<details><summary>Earlier versions (${o.versions.length}) — kept, never overwritten</summary>${o.versions.map(v => html`<p>v${v.version} · ${when(v.at)}: ${v.results.map(r => `${r.name} ${r.value}`).join(', ')}</p>`)}</details>` : ''}
      ${actions}`);
  }
  A['lab.fac'] = (ui, d) => { ui.lab = d.value; ui.lb = {}; };
  A['lab.role'] = (ui, d) => { ui.labRole = d.value; };
  A['lab.sel'] = (ui, d) => { ui.lb = { sel: d.lo }; };
  A['lab.step'] = (ui, d) => { merge(ui, 'lb', { sel: d.lo }); run(ui, d.step, { labOrderId: d.lo }, { ok: { lab_ack: 'Order acknowledged', lab_process: 'Processing', lab_validate: 'Results validated', lab_release: 'Report released — doctor and patient notified; LabResultVerified published' }[d.step] }); };
  A['lab.collect'] = (ui, d) => { run(ui, 'lab_collect', { labOrderId: d.lo, specimenType: d.specimenType }, { ok: o => 'Specimen ' + o.specimenId + ' collected' }); };
  A['lab.fill'] = (ui, d) => { const o = S.st.labOrders[d.lo]; merge(ui, 'lb', { sel: d.lo, fill: Object.fromEntries(o.tests.map((c, i) => [c, demoValue(S.st.catalog.labs[c], d.kind === 'critical' && i === 0 ? 'critical' : 'normal')])) }); return { clearForm: 'lab.result' }; };
  const valuesOf = (o, d) => Object.fromEntries(o.tests.map(c => [c, d['v_' + c]]));
  A['lab.result'] = (ui, d) => { const o = S.st.labOrders[d.lo]; const r = run(ui, 'lab_enter_result', { labOrderId: o.id, values: valuesOf(o, d) }, { ok: x => (x.results.some(z => z.flag === 'critical') ? 'Results saved — CRITICAL value: validate and release promptly' : 'Results saved — awaiting validation') }); if (r.ok) { merge(ui, 'lb', { fill: null }); return { clearForm: 'lab.result' }; } return undefined; };
  A['lab.correct'] = (ui, d) => { const o = S.st.labOrders[d.lo]; const r = run(ui, 'lab_correct', { labOrderId: o.id, values: valuesOf(o, d), reason: d.reason }, { ok: x => `Corrected report v${x.version} released; the earlier version is kept` }); return r.ok ? { clearForm: 'lab.correct' } : undefined; };

  /* ================= Medicine inventory (M17, M18, §41) ================= */
  function inventory(ui) {
    const fac = (ui.inv && ui.inv.fac) || 'PHA-SAV', inv = S.st.inventory[fac], meds = S.st.catalog.meds;
    const cb = Object.entries(inv).flatMap(([code, it]) => it.batches.map(b => [code + '|' + b.batch, `${code} · ${b.batch} (exp ${b.expiry}, on hand ${b.onHand})`]));
    const alerts = S.st.alerts.filter(a => a.facilityId === fac).slice().reverse();
    const reqs = S.st.requisitions.slice().reverse();
    const mv = S.st.movements.filter(m => m.facilityId === fac).slice(-15).reverse();
    return html`${roleHead('Medicine inventory', 'inventory_officer', 'Batch-level ledger: Available = On hand − Reserved − Quarantined. Reorder point = Daily demand × Lead time + Safety stock. FEFO issue order. Reorder alerts raise a requisition to the central store (simulated CMSD/LMIS).', facSelect('ivf', 'Store', 'inv.fac', ['PHA-SAV', 'WH-CMSD'], fac))}
      ${card('Stock ledger', table(['Medicine', 'On hand', 'Reserved', 'Quarantined', 'Available', 'Incoming', 'Reorder point', 'Status', 'Batches (FEFO order)'], Object.entries(inv).map(([code, it]) => [html`<b>${meds[code].name}</b> ${meds[code].strength}<br><code>${code}</code>`, D.onHand(it), it.reserved, D.quarantined(it), html`<b>${D.available(it)}</b>`, it.incoming, D.itemRop(it), stockBadge(it),
        html`${it.batches.slice().sort((a, b) => (a.expiry < b.expiry ? -1 : 1)).map(b => html`<div><code>${b.batch}</code> exp ${b.expiry} · ${b.onHand}${b.quarantined ? ` (${b.quarantined} quarantined)` : ''}${b.expiry <= today() ? html` ${badge('expired', 'bad')}` : ''}</div>`)}`])))}
      <div class="grid-2"><div>
        ${card('Stock operations', html`<div class="split-zones">
          <form data-form="inv.adjust"><b>Adjust</b><select name="cb" aria-label="Batch">${opts(cb)}</select><input name="qty" type="number" placeholder="± quantity" aria-label="Quantity change" required><input name="reason" type="text" placeholder="Reason" aria-label="Reason" required><button class="btn sm" type="submit">Post adjustment</button></form>
          <form data-form="inv.quarantine"><b>Quarantine</b><select name="cb" aria-label="Batch">${opts(cb)}</select><input name="qty" type="number" min="1" placeholder="Quantity" aria-label="Quantity" required><select name="reason" aria-label="Reason">${opts([['Damaged', 'Damaged'], ['Recall notice (demo)', 'Recall'], ['Expired', 'Expired'], ['Cold-chain break (demo)', 'Cold-chain break']])}</select><button class="btn sm" type="submit">Quarantine</button></form>
          <form data-form="inv.count"><b>Physical count</b><select name="cb" aria-label="Batch">${opts(cb)}</select><input name="counted" type="number" min="0" placeholder="Counted quantity" aria-label="Counted quantity" required><button class="btn sm" type="submit">Reconcile</button></form>
          <form data-form="inv.requisition"><b>Requisition</b><select name="code" aria-label="Medicine">${opts(Object.keys(inv).map(c => [c, `${c} · ${meds[c].name}`]))}</select><input name="qty" type="number" min="1" placeholder="Quantity (blank = suggested)" aria-label="Quantity"><button class="btn sm" type="submit">Raise requisition</button></form>
        </div><small class="muted">Every operation is a ledger movement with a reason; nothing is edited in place.</small>`)}
        ${card('Reorder alerts', table(['When', 'Medicine', 'Available', 'Reorder point', 'Status', 'Notified'], alerts.map(a => [when(a.at), html`<code>${a.code}</code>`, a.available, a.rop, badge(a.status, a.status === 'closed' ? 'ok' : a.status === 'open' ? 'bad' : 'warn'), a.notified.join(', ')]), 'No alerts for this store.'))}
        ${card('Requisitions (simulated CMSD / LMIS)', table(['Requisition', 'Store', 'Medicine', 'Qty', 'Status', ''], reqs.map(r => [html`<code>${r.id}</code><br><small>${when(r.at)}</small>`, facName(r.facilityId), html`<code>${r.code}</code>`, r.qty, badge(r.status, r.status === 'received' ? 'ok' : 'warn'),
          r.status === 'raised' ? btn('Dispatch from central store', 'inv.dispatch', { req: r.id }, 'sm') : r.status === 'dispatched' ? btn('Receive at facility', 'inv.receive', { req: r.id }, 'sm') : '']), 'No requisitions yet.'))}
      </div><div>
        ${simulator(ui)}
        ${card('Movement ledger (latest 15)', table(['When', 'Medicine', 'Batch', 'Type', 'Qty', 'Reference', 'CMSD sync'], mv.map(m => [when(m.at), html`<code>${m.code}</code>`, m.batch || '—', m.type, m.qty > 0 ? '+' + m.qty : m.qty, m.ref || '—', m.integration]), 'No movements yet.'))}
      </div></div>`;
  }
  function simulator(ui) {
    const s = Object.assign({ physical: 100, reserved: 0, dispensed: 0, rxQty: 20, dailyDemand: 4, leadTimeDays: 5, safetyStock: 10 }, ui.inv && ui.inv.sim);
    const it = { batches: [{ onHand: s.physical, quarantined: 0 }], reserved: s.reserved, incoming: 0, dailyDemand: +s.dailyDemand, leadTimeDays: +s.leadTimeDays, safetyStock: +s.safetyStock };
    const avail = D.available(it), rop = D.itemRop(it), st = D.stockStatus(it), total = Math.max(1, s.physical + s.dispensed);
    const pct = v => Math.max(0, Math.round((v / total) * 100));
    const msg = st === 'ok' ? 'Available stock is above the configured threshold.' : st === 'reorder' ? 'Available stock is at or below the reorder point — a reorder alert would be raised.' : 'Stock-out: nothing available to reserve.';
    return card('Interactive inventory simulator (§41.2)', html`<p class="muted">Demo item · units. Reserve at prescription, deduct only at dispense.</p>
      <div class="tiles"><div class="tile"><div class="v">${s.physical}</div><div class="k">Physical stock</div></div><div class="tile"><div class="v">${s.reserved}</div><div class="k">Reserved</div></div><div class="tile"><div class="v">${avail}</div><div class="k">Available</div></div><div class="tile"><div class="v">${s.dispensed}</div><div class="k">Dispensed</div></div></div>
      <div class="bar" style="display:flex;margin:.7rem 0 .3rem" role="img" aria-label="Available ${avail}, reserved ${s.reserved}, dispensed ${s.dispensed}"><span style="width:${pct(avail)}%"></span><span style="width:${pct(s.reserved)}%;background:var(--warn)"></span><span style="width:${pct(s.dispensed)}%;background:#9aa9ad"></span></div>
      <div class="legend"><span><i style="background:var(--teal)"></i>Available</span><span><i style="background:var(--warn)"></i>Reserved</span><span><i style="background:#9aa9ad"></i>Dispensed</span></div>
      ${note(msg, st === 'ok' ? 'ok' : st === 'reorder' ? 'warn' : 'bad')}
      <div class="form-grid" data-scope="inv.sim">${[['rxQty', 'Prescription quantity'], ['dailyDemand', 'Daily demand'], ['leadTimeDays', 'Lead time (days)'], ['safetyStock', 'Safety stock']].map(([k, l]) => html`<div><label for="sim-${k}">${l}</label><input id="sim-${k}" name="${k}" type="number" min="0" value="${s[k]}" data-change="inv.sim"></div>`)}</div>
      <p>Reorder threshold = ${s.dailyDemand} × ${s.leadTimeDays} + ${s.safetyStock} = <b>${rop} units</b></p>
      <div class="row">${btn(`Reserve prescription (${s.rxQty})`, 'inv.simAct', { op: 'reserve' }, 'sm')}${btn('Dispense reserved', 'inv.simAct', { op: 'dispense' }, 'ghost sm')}${btn('Release reservation', 'inv.simAct', { op: 'release' }, 'ghost sm')}${btn('Reset', 'inv.simAct', { op: 'reset' }, 'link')}</div>`);
  }
  const splitCb = d => { const [code, batch] = String(d.cb || '').split('|'); return { code, batch }; };
  const invFac = ui => (ui.inv && ui.inv.fac) || 'PHA-SAV';
  A['inv.fac'] = (ui, d) => merge(ui, 'inv', { fac: d.value });
  A['inv.adjust'] = (ui, d) => { const r = run(ui, 'inv_adjust', Object.assign({ facilityId: invFac(ui), qty: d.qty, reason: d.reason }, splitCb(d)), { ok: 'Adjustment posted to the ledger' }); return r.ok ? { clearForm: 'inv.adjust' } : undefined; };
  A['inv.quarantine'] = (ui, d) => { const r = run(ui, 'inv_quarantine', Object.assign({ facilityId: invFac(ui), qty: d.qty, reason: d.reason }, splitCb(d)), { ok: 'Quantity moved to quarantine (not available, not dispensable)' }); return r.ok ? { clearForm: 'inv.quarantine' } : undefined; };
  A['inv.count'] = (ui, d) => { const r = run(ui, 'inv_count', Object.assign({ facilityId: invFac(ui), counted: d.counted }, splitCb(d)), { ok: x => `Count reconciled (variance ${x.variance > 0 ? '+' : ''}${x.variance})` }); return r.ok ? { clearForm: 'inv.count' } : undefined; };
  A['inv.requisition'] = (ui, d) => { const r = run(ui, 'inv_requisition', { facilityId: invFac(ui), code: d.code, qty: d.qty || undefined }, { ok: x => `Requisition ${x.id} raised for ${x.qty} — RequisitionRaised sent to CMSD (simulated)` }); return r.ok ? { clearForm: 'inv.requisition' } : undefined; };
  A['inv.dispatch'] = (ui, d) => { run(ui, 'inv_dispatch', { reqId: d.req }, { ok: x => `Dispatched by FEFO: ${x.batches.map(b => b.batch + ' × ' + b.qty).join(', ')}` }); };
  A['inv.receive'] = (ui, d) => { run(ui, 'inv_receive', { reqId: d.req }, { ok: 'Received into stock; alert closed if stock is healthy again' }); };
  A['inv.sim'] = (ui, d) => { merge(ui, 'inv', { sim: Object.assign({}, ui.inv && ui.inv.sim, { [d.name]: Math.max(0, Math.trunc(+d.value) || 0) }) }); };
  A['inv.simAct'] = (ui, d) => {
    const s = Object.assign({ physical: 100, reserved: 0, dispensed: 0, rxQty: 20, dailyDemand: 4, leadTimeDays: 5, safetyStock: 10 }, ui.inv && ui.inv.sim);
    const avail = s.physical - s.reserved;
    if (d.op === 'reserve') { if (s.rxQty > avail) { ui.toast = { kind: 'bad', msg: `Cannot reserve ${s.rxQty}: only ${avail} available` }; return; } s.reserved += s.rxQty; }
    if (d.op === 'dispense') { if (!s.reserved) { ui.toast = { kind: 'warn', msg: 'Nothing reserved to dispense' }; return; } s.physical -= s.reserved; s.dispensed += s.reserved; s.reserved = 0; }
    if (d.op === 'release') s.reserved = 0;
    if (d.op === 'reset') Object.assign(s, { physical: 100, reserved: 0, dispensed: 0 });
    merge(ui, 'inv', { sim: s });
  };

  /* ================= Offline & sync centre (M26, §25–§28) ================= */
  const RESOLUTIONS = {
    booking_collision: [['alternative_slot', 'Book the next free slot'], ['keep_server', 'Keep server state (discard local request)']],
    demographic_update: [['keep_server', 'Keep registry version'], ['reapply', 'Re-apply after authorised review'], ['review', 'Send for review']],
    diagnosis_conflict: [['reapply', 'Clinician re-applies on current version'], ['keep_server', 'Keep current version'], ['review', 'Send for clinician review']],
    identity_duplicate: [['review', 'Send to MPI review']],
  };
  const SEQUENCE = ['Save data and outbox entry in the same local transaction', 'Connectivity returns: re-check authentication and authorisation', 'Pull the server delta since the last acknowledged cursor', 'Push pending local changes as a batch', 'Server validates idempotency, ownership, consent and base version', 'Server commits and returns an operation-specific acknowledgement', 'Client stores the acknowledgement durably', 'Conflicts and rejected operations go to the manual resolution queue', 'Periodic reconciliation finds missing or inconsistent records'];
  function syncView(ui) {
    const s = S.st, st = S.status(), open = s.conflicts.filter(c => c.status === 'open'), done = s.conflicts.filter(c => c.status !== 'open').slice(-5).reverse();
    const acked = s.outbox.filter(e => e.syncStatus === 'acknowledged').length;
    const dup = s.acks.filter(a => a.result === 'duplicate').length + s.dupSuppressed.length;
    return html`${roleHead('Offline & sync centre', 'system_admin', 'Offline-first outbox with delta sync. Every local change carries an envelope (operation ID, base version, device, sequence, payload hash). No silent last-write-wins: conflicts follow the matrix below.')}
      ${note('State-based demonstration in this browser — not a test of a real database or network synchronization. Browser storage here is NOT encrypted (production: encrypted local database).', 'warn')}
      <div class="tiles"><div class="tile"><div class="v">${st.net === 'online' ? 'Online' : 'Offline'}</div><div class="k">Connectivity</div></div><div class="tile"><div class="v">${st.pending}</div><div class="k">Local pending</div></div><div class="tile"><div class="v">${acked}</div><div class="k">Acknowledged</div></div><div class="tile"><div class="v">${open.length}</div><div class="k">Conflicts (open)</div></div><div class="tile"><div class="v">${dup}</div><div class="k">Duplicates suppressed</div></div><div class="tile"><div class="v">${s.cursor} / ${s.events.length}</div><div class="k">Event cursor</div></div></div>
      <div class="row" style="margin:.8rem 0">${st.net === 'online' ? btn('Go offline', 'shell.net', { to: 'offline' }, 'ghost') : btn('Go online & sync', 'shell.net', { to: 'online' })}${btn('Sync now', 'shell.sync', {}, 'ghost')}${btn('Simulate a server-side change', 'sync.server', {}, 'ghost')}${btn('Simulate a duplicate retry', 'sync.dup', {}, 'ghost')}</div>
      <div class="grid-2"><div>
        ${card('Try it', html`<ol><li>Go offline. In the patient app save a measurement and book a slot; in the operator console change an address.</li><li>Click “Simulate a server-side change”: another patient takes that slot, the registry updates the address.</li><li>Go online: the measurement is applied (independent observations append); the booking and the address become conflicts.</li><li>Resolve them below, then “Simulate a duplicate retry” — the server suppresses it.</li></ol>`)}
        ${card(`Conflicts & manual resolution queue (${open.length})`, html`${open.map(c => html`<div class="doc-card">${badge(c.type, 'bad')} <code>${c.id}</code> · ${when(c.at)}<br>${c.detail}<br><small>Policy: <b>${c.policy}</b>${c.operationId ? html` · op <code>${short(c.operationId)}</code> (${c.opType})` : ''}</small>
            <div class="row">${(RESOLUTIONS[c.type] || [['keep_server', 'Discard local change'], ['review', 'Send for review']]).map(([k, l]) => btn(l, 'sync.resolve', { cf: c.id, res: k }, 'sm ghost'))}</div></div>`)}
          ${open.length ? '' : html`<p class="empty">No open conflicts.</p>`}
          ${done.length ? html`<h3>Recently resolved</h3>${done.map(c => html`<div class="sms">${badge(c.type)} ${c.resolution || c.status}<small>${when(c.resolvedAt || c.at)}</small></div>`)}` : ''}`)}
        ${card('Synchronization sequence (§26.1)', html`<ol class="steps">${SEQUENCE.map((t, i) => html`<li><span class="n">${i + 1}</span><span>${t}</span><span></span></li>`)}</ol>`)}
      </div><div>
        ${card('Outbox (sync envelopes)', table(['Operation', 'Type', 'Resource', 'Base v.', 'Device · seq', 'Payload hash', 'Created', 'Status'], s.outbox.slice(-14).reverse().map(e => [html`<code title="${e.operationId}">${short(e.operationId)}</code>`, e.opType, `${e.resourceType}${e.resourceId ? ' ' + e.resourceId : ''}`, e.baseVersion === null || e.baseVersion === undefined ? '—' : e.baseVersion, html`<code>${e.deviceId}</code> · ${e.localSequence}`, html`<code>${short(e.payloadHash)}</code>`, when(e.createdAt), html`${badge(e.syncStatus, e.syncStatus === 'acknowledged' ? 'ok' : e.syncStatus === 'pending' ? 'warn' : 'bad')}${e.retried ? html` ${badge('retry', 'info')}` : ''}`]), 'Outbox is empty.'))}
        ${card('Acknowledgements (latest 12)', table(['Operation', 'Type', 'Result', 'Detail', 'At'], s.acks.slice(-12).reverse().map(a => [html`<code>${short(a.operationId)}</code>`, a.opType, badge(a.result, a.result === 'applied' ? 'ok' : a.result === 'duplicate' ? 'info' : 'bad'), a.serverRef || a.note || '—', when(a.at)]), 'No acknowledgements yet.'))}
      </div></div>
      <div class="grid-2">${card('Conflict resolution matrix (§26.2)', table(['Situation', 'Rule'], D.CONFLICT_MATRIX.map(r => [html`${r[1]}<br><code>${r[0]}</code>`, r[2]])))}
        ${card('Offline capability matrix (§28)', table(['Capability', 'Offline behaviour', 'Policy'], D.OFFLINE_MATRIX.map(r => [r[0], r[1], badge(r[2], r[2] === 'block' ? 'bad' : r[2] === 'queue' ? 'warn' : 'info')])))}</div>`;
  }
  A['sync.server'] = ui => { const made = S.simulateServerChange(); ui.toast = made.length ? { kind: 'warn', msg: made.join(' · ') } : { kind: 'info', msg: 'Nothing pending that the server could change — go offline and queue a booking, an address edit or doctor notes first.' }; };
  A['sync.dup'] = ui => { const r = S.simulateDuplicateRetry(); ui.toast = !r ? { kind: 'info', msg: 'Nothing applied yet to retry — sync an operation first.' } : r.queued ? { kind: 'warn', msg: 'Retry queued (offline) — it will be suppressed on sync.' } : { kind: 'ok', msg: `Retried an already-applied operation: ${r.duplicates} duplicate(s) suppressed, ${r.applied} applied twice` }; };
  A['sync.resolve'] = (ui, d) => { run(ui, 'sync_resolve', { conflictId: d.cf, resolution: d.res }, { ok: c => 'Resolved: ' + c.resolution }); };

  /* ================= Integration console (M22–M25, §24) ================= */
  function integration(ui) {
    const s = S.st, dl = s.deliveries.slice().reverse(), run1 = s.pipelineRuns[s.pipelineRuns.length - 1], rep = s.dhis2Reports[s.dhis2Reports.length - 1];
    const cnt = st => s.deliveries.filter(d => st.includes(d.status)).length;
    const pid = ui.fhirPid, bundle = S.patientBundle(pid);
    const types = bundle ? bundle.entry.reduce((m, e) => { m[e.resource.resourceType] = (m[e.resource.resourceType] || 0) + 1; return m; }, {}) : {};
    const evOk = e => e.payloadHash === D.hashOf(e.payload) && e.signature === D.systemSign(e.payloadHash);
    return html`${roleHead('Integration console', 'system_admin', 'All 13 integrations are MOCK adapters behind stable interfaces. Domain events are hashed and system-signed, delivered per adapter with retries (exponential backoff) and a dead-letter queue.')}
      ${note('SIMULATED ACK — a “SIM-ACK-…” reference is produced by a mock adapter. It is NOT a real government or partner acknowledgement. No network call is made.', 'warn')}
      <div class="grid-2"><div>
        ${card('Adapters', table(['Adapter', 'Purpose', 'Interface', 'Mode', 'Status', ''], Object.values(s.adapters).map(a => [html`<b>${a.name}</b><br><code>${a.id}</code>`, a.purpose, a.iface, badge(a.mode, 'info'), html`${a.up ? badge('up', 'ok') : badge('outage', 'bad')}${a.lastAckAt ? html`<br><small>ack ${when(a.lastAckAt)}</small>` : ''}`, btn(a.up ? 'Simulate outage' : 'Restore', 'int.toggle', { id: a.id, up: a.up ? '' : '1' }, a.up ? 'ghost sm' : 'sm')])))}
        ${card('§24 OpenMRS → FHIR → DHIS2 pipeline', html`<p>${btn('Import a synthetic OpenMRS encounter', 'int.import')}</p>
          ${run1 ? html`<small class="muted">Run <code>${run1.id}</code> · ${when(run1.at)} · patient <code>${run1.patientId}</code></small><ol class="steps">${run1.stages.map(([t, d], i) => html`<li class="done"><span class="n">${i + 1}</span><span><b>${t}</b><br><small>${d}</small></span><span></span></li>`)}</ol>` : html`<p class="empty">Not run yet.</p>`}
          <h3>Terminology review queue</h3>${table(['Local code', 'Value', 'Source', 'Status'], s.termReview.map(t => [html`<code>${t.local}</code>`, t.value, t.source, badge(t.status, 'warn')]), 'Empty. Unmapped local codes land here — the AI never guesses a code.')}`)}
      </div><div>
        ${card('Deliveries', html`<div class="tiles"><div class="tile"><div class="v">${cnt(['pending', 'retrying'])}</div><div class="k">Pending / retrying</div></div><div class="tile"><div class="v">${cnt(['acked'])}</div><div class="k">Acknowledged (simulated)</div></div><div class="tile"><div class="v">${cnt(['dead_letter'])}</div><div class="k">Dead-letter queue</div></div></div>
          <div class="row" style="margin:.6rem 0">${btn('Process due deliveries now', 'int.process', {}, 'ghost sm')}${cnt(['dead_letter']) ? btn('Replay dead-letter queue', 'int.replay', {}, 'sm') : ''}</div>
          ${table(['Delivery', 'Adapter', 'Event', 'Status', 'Attempts', 'Next try / ack'], dl.slice(0, 14).map(d => [html`<code>${d.id}</code>`, d.adapter, d.eventType, html`${badge(d.status, d.status === 'acked' ? 'ok' : d.status === 'dead_letter' ? 'bad' : 'warn')}${d.replayed ? html` ${badge('replayed', 'info')}` : ''}`, d.attempts,
            d.status === 'acked' ? html`<code>${d.ackId}</code>` : d.status === 'dead_letter' ? html`<small>${d.lastError}</small>` : d.status === 'retrying' ? html`in <span data-countdown="${d.nextAttemptAt}">${mmss(d.nextAttemptAt)}</span><br><small>${d.lastError}</small>` : 'due']), 'No deliveries yet.')}
          <small class="muted">Backoff: 2 s × 2^(attempt−1); after 5 failed attempts → dead-letter queue. Try “Simulate outage” on dghs, then complete a step that reports to it.</small>`)}
        ${card('DHIS2 reporting (aggregate only)', html`<div class="row">${btn('Prepare monthly report', 'int.dhis2', {}, 'sm')}${btn('Pull metadata (simulated)', 'int.meta', {}, 'ghost sm')}</div>
          ${s.dhis2Meta ? html`<p><small>Metadata ${when(s.dhis2Meta.at)}: ${s.dhis2Meta.orgUnits.join(', ')} · ${s.dhis2Meta.periods.join(', ')} · ${s.dhis2Meta.indicators} indicators. ${s.dhis2Meta.note}</small></p>` : ''}
          ${table(['Report', 'Period', 'Status', 'Ack'], s.dhis2Reports.slice().reverse().map(r => [html`<code>${r.id}</code>`, r.period, badge(r.status, /acknowledged/.test(r.status) ? 'ok' : 'warn'), r.ackId || '—']), 'No reports prepared.')}
          ${rep ? html`${note(rep.note, 'warn')}<pre>${JSON.stringify(rep.dataValueSet, null, 2)}</pre>` : ''}`)}
      </div></div>
      ${card('FHIR R4 bundle viewer (synthetic, shapes only)', html`<div data-scope="int.fhir" class="row"><label for="fpid" class="inline">Patient</label><select id="fpid" name="v" data-change="int.fhir" style="width:auto">${opts(Object.values(s.patients).map(p => [p.id, `${p.id} · ${nm(p)}`]), pid)}</select></div>
        ${bundle ? html`<p>${Object.entries(types).map(([t, n]) => html`<span class="chip c-info">${t} × ${n}</span> `)}</p><pre>${JSON.stringify(bundle, null, 2)}</pre>` : html`<p class="empty">This patient is not registered yet.</p>`}
        <small class="muted">Profiles follow FHIR R4 base resources; national implementation-guide profiles are pending. Every resource is tagged SYNTHETIC.</small>`)}
      ${card('Domain events (latest 12)', table(['Event', 'Type', 'Producer', 'Correlation', 'Payload hash', 'System signature'], s.events.slice(-12).reverse().map(e => [html`<code>${short(e.eventId)}</code><br><small>${when(e.timestamp)}</small>`, e.type, e.producer, html`<code>${short(e.correlationId)}</code>`, html`<code>${short(e.payloadHash)}</code>`, evOk(e) ? badge('verified', 'ok') : badge('INVALID', 'bad')]), 'No events yet.'))}`;
  }
  A['int.toggle'] = (ui, d) => { run(ui, 'adapter_toggle', { id: d.id, up: !!d.up }, { ok: a => `${a.name}: ${a.up ? 'restored' : 'simulated outage — deliveries will retry, then dead-letter'}` }); };
  A['int.process'] = ui => { if (S.processDeliveries(true)) S.save(); ui.toast = { kind: 'info', msg: 'Delivery worker ran (simulated)' }; };
  A['int.replay'] = ui => { run(ui, 'replay_dlq', {}, { ok: n => `${n} delivery(ies) moved back to the queue` }); };
  A['int.import'] = ui => { run(ui, 'import_openmrs', {}, { ok: r => `Imported: ${r.stages.length} pipeline stages · ${r.unmapped} code(s) sent to terminology review` }); };
  A['int.dhis2'] = ui => { run(ui, 'prepare_dhis2', {}, { role: 'dghs_analyst', ok: r => `Report ${r.id} prepared for ${r.period} (placeholder UIDs)` }); };
  A['int.meta'] = ui => { run(ui, 'pull_dhis2_metadata', {}, { ok: 'Metadata pulled (simulated)' }); };
  A['int.fhir'] = (ui, d) => { ui.fhirPid = d.value; };

  V.routes.pharmacy = { render: pharmacy };
  V.routes.lab = { render: lab };
  V.routes.inventory = { render: inventory };
  V.routes.sync = { render: syncView };
  V.routes.integration = { render: integration };
  if (typeof module === 'object' && module.exports) module.exports = V;
})(typeof self !== 'undefined' ? self : this);
