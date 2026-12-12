/* L4 prototype store: synthetic seed data, persistence, ABAC-checked actions, offline outbox + delta sync,
 * signed domain events, simulated integration deliveries, the scripted 15-step journey and the 18 demo scenarios.
 * Persistence: browser localStorage — NOT encrypted (production: SQLCipher / encrypted IndexedDB). */
(function (root, factory) {
  const D = (root.UHC && root.UHC.D) || (typeof require === 'function' ? require('./domain.js') : null);
  const api = factory(D);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.UHC = root.UHC || {}).S = api;
})(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  const KEY = 'uhc-l4-prototype-state', SCHEMA = 3;
  const DAY = 86400000, HOLD_MS = 5 * 60e3, BACKOFF_MS = 2000, MAX_ATTEMPTS = 5;
  const DEMO_PIN = '2468', CONSENT_VERSION = 'CONSENT-DEMO-v1.2';
  const memory = {};
  const storage = (() => {
    try { if (typeof localStorage !== 'undefined') { localStorage.setItem('__uhc', '1'); localStorage.removeItem('__uhc'); return localStorage; } } catch (e) { /* fall through */ }
    return { getItem: k => (k in memory ? memory[k] : null), setItem: (k, v) => { memory[k] = String(v); }, removeItem: k => { delete memory[k]; } };
  })();

  const S = { KEY, DEMO_PIN, st: null, clock: () => Date.now() };
  const now = () => S.clock();
  const iso = t => new Date(t === undefined ? now() : t).toISOString();
  const pad = n => String(n).padStart(2, '0');
  const dayStr = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const need = (c, msg) => { if (!c) throw new Error(msg); };
  const conflictErr = (type, msg) => Object.assign(new Error(msg), { conflict: type });
  // An error whose state changes must survive the rollback (failed-OTP counter, MPI review entry).
  const keepErr = msg => Object.assign(new Error(msg), { keep: true });
  const digits = n => Array.from(D.rnd(n), b => b % 10).join('');
  const clone = o => JSON.parse(JSON.stringify(o));

  const SPECIALTIES = { medicine: ['মেডিসিন', 'Medicine'], gynae: ['গাইনি ও প্রসূতি', 'Gynae & Obstetrics'], paediatrics: ['শিশু', 'Paediatrics'], cardiology: ['হৃদরোগ', 'Cardiology'], dermatology: ['চর্মরোগ', 'Dermatology'] };
  const KINDS = {
    bp: { label: 'Blood pressure', bn: 'রক্তচাপ', unit: 'mmHg', range: [[50, 260], [30, 160]] },
    spo2: { label: 'SpO2', bn: 'অক্সিজেন (SpO2)', unit: '%', range: [[50, 100]] },
    glucose: { label: 'Blood glucose', bn: 'রক্তে শর্করা', unit: 'mmol/L', range: [[1, 35]] },
    temp: { label: 'Body temperature', bn: 'শরীরের তাপমাত্রা', unit: '°C', range: [[30, 43]] },
  };
  const PERSONAS = { 'DEMO-001': { id: 'DEMO-001', nameBn: 'আমেনা খাতুন (নমুনা)', nameEn: 'Amena Khatun (sample)', sex: 'F', dob: '1968-03-12', phone: 'DEMO-01700000001', nid: 'DEMO-NID-7001' } };
  const ACTOR = { patient: 'patient-app', operator: 'operator-demo-01', triage_nurse: 'nurse-demo-01', doctor: 'PR-1001', hospital_admin: 'facility-desk-demo', pharmacist: 'pharmacist-demo-01', lab_technician: 'labtech-demo-01', lab_reviewer: 'labreviewer-demo-01', inventory_officer: 'store-officer-demo', dghs_analyst: 'dghs-analyst-demo', security_auditor: 'auditor-demo', ai_service: 'ai-service', system_admin: 'integration-ops-demo', ai_governance: 'ai-governance-demo', program_manager: 'pmo-demo' };

  /* ---------------- seed ---------------- */
  function newPatient(id, x, extra) {
    return Object.assign({ id, name: { bn: x.nameBn, en: x.nameEn || x.nameBn }, sex: x.sex || 'U', dob: x.dob || null, phone: x.phone, healthId: null, idStatus: 'unverified', nidToken: null, nidMasked: null, guardianId: null, passkey: null, otpVerified: false, passportActive: false, allergies: { status: 'not_documented', items: [] }, address: { union: 'ডেমো ইউনিয়ন', upazila: 'সাভার' }, version: 1, createdAt: iso(), channel: 'app' }, extra || {});
  }

  function seed() {
    const t0 = now();
    const fac = (id, code, bn, en, tier, kind) => ({ id, code, name: { bn, en }, tier, kind });
    const facilities = {
      'FAC-SAV': fac('FAC-SAV', 'SAV', 'সাভার উপজেলা স্বাস্থ্য কমপ্লেক্স (প্রস্তাবিত পাইলট · ডেমো)', 'Savar Upazila Health Complex (proposed pilot · demo)', 'UHC', 'hospital'),
      'FAC-DH': fac('FAC-DH', 'DH1', 'জেলা সদর হাসপাতাল (ডেমো)', 'District Hospital (demo)', 'DH', 'hospital'),
      'FAC-MCH': fac('FAC-MCH', 'MCH', 'মেডিকেল কলেজ হাসপাতাল (ডেমো)', 'Medical College Hospital (demo)', 'MCH', 'hospital'),
      'PHA-SAV': fac('PHA-SAV', 'SAVP', 'সাভার UHC সরকারি ফার্মেসি (ডেমো)', 'Savar UHC government pharmacy (demo)', 'UHC', 'pharmacy'),
      'PHA-PART': fac('PHA-PART', 'PP1', 'ডেমো পার্টনার ফার্মেসি', 'Demo Partner Pharmacy', 'partner', 'pharmacy'),
      'LAB-SAV': fac('LAB-SAV', 'SAVL', 'সাভার UHC ল্যাব (ডেমো)', 'Savar UHC laboratory (demo)', 'UHC', 'lab'),
      'LAB-PART': fac('LAB-PART', 'PL1', 'ডেমো পার্টনার ডায়াগনস্টিক ল্যাব', 'Demo Partner Diagnostic Lab', 'partner', 'lab'),
      'WH-CMSD': fac('WH-CMSD', 'CMSD', 'কেন্দ্রীয় ঔষধাগার (সিমুলেটেড)', 'Central Medical Stores — simulated', 'central', 'warehouse'),
    };
    const pr = (id, bn, en, specialty, gender, years, facilityId, modes, fee) => ({ id, role: 'doctor', name: { bn, en }, specialty, gender, years, facilityId, modes, fee, langs: ['bn', 'en'], regRef: 'BMDC-DEMO-' + id.slice(3), roster: 'on_duty', keyId: 'KEY-' + id, verified: true });
    const practitioners = {
      'PR-1001': pr('PR-1001', 'ডা. ফারহানা ইসলাম (ডেমো)', 'Dr. Farhana Islam (demo)', 'medicine', 'F', 9, 'FAC-SAV', ['video', 'in_person'], 0),
      'PR-1002': pr('PR-1002', 'ডা. মাহমুদ হাসান (ডেমো)', 'Dr. Mahmud Hasan (demo)', 'medicine', 'M', 6, 'FAC-SAV', ['in_person', 'video'], 0),
      'PR-1003': pr('PR-1003', 'ডা. নাসরিন আক্তার (ডেমো)', 'Dr. Nasrin Akter (demo)', 'gynae', 'F', 12, 'FAC-SAV', ['in_person', 'video'], 0),
      'PR-1004': pr('PR-1004', 'ডা. রফিকুল ইসলাম (ডেমো)', 'Dr. Rafiqul Islam (demo)', 'paediatrics', 'M', 8, 'FAC-SAV', ['in_person'], 0),
      'PR-1005': pr('PR-1005', 'ডা. শারমিন সুলতানা (ডেমো)', 'Dr. Sharmin Sultana (demo)', 'cardiology', 'F', 15, 'FAC-DH', ['in_person', 'video'], 0),
      'PR-1006': pr('PR-1006', 'ডা. তানভীর আহমেদ (ডেমো)', 'Dr. Tanvir Ahmed (demo)', 'cardiology', 'M', 11, 'FAC-MCH', ['in_person'], 0),
      'PR-1007': pr('PR-1007', 'ডা. সাবরিনা রহমান (ডেমো)', 'Dr. Sabrina Rahman (demo)', 'dermatology', 'F', 7, 'FAC-DH', ['video'], 300),
    };
    practitioners['PR-1004'].roster = 'on_leave'; // roster sync: no bookable slots while on leave
    const exp = days => dayStr(t0 + days * DAY);
    const item = (batches, dd, lt, ss) => ({ batches: batches.map(([batch, d, qty, q]) => ({ batch, expiry: exp(d), onHand: qty, quarantined: q || 0 })), reserved: 0, incoming: 0, dailyDemand: dd, leadTimeDays: lt, safetyStock: ss, lastVerifiedAt: iso(t0 - 2 * 3600e3), alertOpen: false });
    const st = {
      schema: SCHEMA, createdAt: iso(t0), deviceId: 'DEV-DEMO-' + D.hex(D.rnd(3)).toUpperCase(), seq: 0, cursor: 0, patientSeq: 4,
      net: 'online', prefs: { lang: 'bn', large: false, voice: false, privacy: false, aiDown: false },
      counters: {}, tokenSeq: {}, facilities, practitioners, slots: {},
      nidRegistry: { 'DEMO-NID-7001': { dob: '1968-03-12', nameBn: 'আমেনা খাতুন' }, 'DEMO-NID-7002': { dob: '1958-04-02', nameBn: 'রহিম উদ্দিন' }, 'DEMO-NID-7005': { dob: '1975-06-30', nameBn: 'নূরজাহান বেগম' } },
      patients: {}, auth: { pendingOtp: null, session: null }, otpLog: [], nidLog: [], consents: [], triage: {}, appointments: {}, encounters: {},
      documents: {}, extractions: {}, advisories: {}, cdssFeedback: [], ocrLog: [], prescriptions: {}, pharmacyOrders: {}, labOrders: {}, referrals: {},
      catalog: {
        meds: {
          'MED-D001': { code: 'MED-D001', name: 'Demo Analgesic A', bn: 'ডেমো ব্যথানাশক-A', strength: '500 mg', form: 'tablet', cls: 'CLS-ANALG-A', unit: 'tablet' },
          'MED-D002': { code: 'MED-D002', name: 'Demo ORS', bn: 'ডেমো ওআরএস', strength: '20.5 g', form: 'sachet', cls: 'CLS-ORS', unit: 'sachet' },
          'MED-D003': { code: 'MED-D003', name: 'Demo Antihypertensive B', bn: 'ডেমো রক্তচাপ-B', strength: '5 mg', form: 'tablet', cls: 'CLS-ANTIHTN-B', unit: 'tablet' },
          'MED-D004': { code: 'MED-D004', name: 'Demo Antibiotic C', bn: 'ডেমো অ্যান্টিবায়োটিক-C', strength: '500 mg', form: 'capsule', cls: 'CLS-ANTIBIO-C', unit: 'capsule' },
          'MED-D005': { code: 'MED-D005', name: 'Demo Antidiabetic D', bn: 'ডেমো ডায়াবেটিস-D', strength: '500 mg', form: 'tablet', cls: 'CLS-ANTIDM-D', unit: 'tablet' },
        },
        labs: {
          'LAB-GLU': { code: 'LAB-GLU', loinc: 'DEMO-LOINC-GLU', name: 'Blood glucose (demo)', unit: 'mmol/L', low: 3.9, high: 7.8, critHigh: 20 },
          'LAB-HB': { code: 'LAB-HB', loinc: 'DEMO-LOINC-HB', name: 'Haemoglobin (demo)', unit: 'g/dL', low: 11.5, high: 16.5, critLow: 7 },
          'LAB-CRE': { code: 'LAB-CRE', loinc: 'DEMO-LOINC-CRE', name: 'Serum creatinine (demo)', unit: 'mg/dL', low: 0.5, high: 1.2, critHigh: 4 },
          'LAB-ECG': { code: 'LAB-ECG', loinc: 'DEMO-LOINC-ECG', name: 'ECG (demo narrative)', unit: null, narrative: true },
        },
      },
      inventory: {
        'PHA-SAV': {
          'MED-D001': item([['B-2401', 75, 40], ['B-2402', 240, 60]], 4, 5, 10),
          'MED-D002': item([['B-2410', 180, 36]], 4, 5, 10),
          'MED-D003': item([['B-2420', 300, 300]], 12, 5, 30),
          'MED-D004': item([['B-2430', 20, 10, 10]], 5, 7, 15),
          'MED-D005': item([['B-2440', 400, 150]], 6, 7, 20),
        },
        'WH-CMSD': Object.fromEntries(['MED-D001', 'MED-D002', 'MED-D003', 'MED-D004', 'MED-D005'].map((c, i) => [c, item([[`CM-${2500 + i}`, 420, 5000]], 0, 0, 0)])),
      },
      movements: [], alerts: [], requisitions: [],
      devices: {
        'DEV-BP-01': { id: 'DEV-BP-01', type: 'bp', name: 'BLE blood pressure monitor (validated demo pool)', calibrationValidUntil: exp(90), validated: true, paired: null },
        'DEV-OX-01': { id: 'DEV-OX-01', type: 'spo2', name: 'BLE pulse oximeter (validated demo pool)', calibrationValidUntil: exp(120), validated: true, paired: null },
        'DEV-GL-01': { id: 'DEV-GL-01', type: 'glucose', name: 'BLE glucometer (validated demo pool)', calibrationValidUntil: exp(-3), validated: true, paired: null },
        'DEV-TH-01': { id: 'DEV-TH-01', type: 'temp', name: 'BLE thermometer (validated demo pool)', calibrationValidUntil: exp(200), validated: true, paired: null },
      },
      observations: [], passport: {}, notifications: [], sms: [], staffInbox: [], events: [], audit: [],
      outbox: [], acks: [], conflicts: [], dupSuppressed: [], breakGlass: [], tasks: [], callbacks: [], workqueue: [],
      adapters: {}, deliveries: [], dhis2Reports: [], dhis2Meta: null, pipelineRuns: [], termReview: [],
      models: [
        { id: 'bangla-nlp-triage', zone: 'Pre-triage (patient-facing)', version: '0.3.0-demo', status: 'shadow', metric: 'Synthetic utterance set only', prev: '0.2.1-demo' },
        { id: 'document-ocr', zone: 'Zone A — extraction', version: '0.2.0-demo', status: 'restricted', metric: 'Synthetic documents only', prev: '0.1.0-demo' },
        { id: 'cdss-rules', zone: 'Zone B — advisory', version: '1.0.0-demo', status: 'approved-for-demo', metric: 'Rule unit tests', prev: '0.9.0-demo' },
        { id: 'forecast', zone: 'Population analytics', version: '0.1.0-demo', status: 'shadow', metric: 'Backtest on synthetic series', prev: null },
      ],
      reviews: {}, flags: {},
    };
    const ad = (id, name, purpose, iface) => ({ id, name, purpose, iface, mode: 'MOCK', up: true, lastAckAt: null });
    st.adapters = {
      nid: ad('nid', 'NID authority', 'Identity verification', 'Authorized secure API (mTLS / OAuth) — contract pending'),
      healthid: ad('healthid', 'National Health ID registry', 'Patient identity linkage', 'Registry API'),
      dghs: ad('dghs', 'DGHS gateway / Shared Health Record', 'Approved clinical exchange', 'FHIR R4 / REST adapter'),
      dhis2: ad('dhis2', 'DHIS2', 'Public-health reporting', 'Web API (dataValueSets)'),
      openmrs: ad('openmrs', 'OpenMRS (facility EMR)', 'Facility clinical records', 'FHIR2 module / REST'),
      ticketing: ad('ticketing', 'Government ticketing / roster', 'Appointment synchronization', 'Roster / booking API'),
      cmsd: ad('cmsd', 'CMSD / LMIS', 'Medicine supply & stock', 'Approved inventory API'),
      pharmacy: ad('pharmacy', 'Partner pharmacy network', 'Medication fulfilment', 'REST + webhook'),
      lab: ad('lab', 'Partner diagnostic lab', 'Orders & results', 'FHIR / REST, HL7 v2 adapter'),
      telecom: ad('telecom', 'Telecom operator', 'USSD, IVR, SMS', 'Provider API — shortcode pending approval'),
      weather: ad('weather', 'Weather data feed', 'Regional forecasting', 'Authorized data feed'),
      iot: ad('iot', 'IoT gateway', 'Vital signs', 'BLE → app → HTTPS / MQTT'),
      provider: ad('provider', 'Provider registry', 'Doctor verification', 'Authorized registry interface'),
    };
    S.st = st;
    ensureSlots(st);
    // pre-registered sample patients for the operator, nurse and hospital queues
    const mk = (id, nameBn, nameEn, sex, dob, n, extra) => (st.patients[id] = newPatient(id, { nameBn, nameEn, sex, dob, phone: 'DEMO-0170000000' + n }, Object.assign({ healthId: `HID-DEMO-${n}00${n}-${7700 + +n}`, idStatus: 'verified', otpVerified: true, passportActive: true, channel: 'seed' }, extra)));
    mk('DEMO-002', 'রহিম উদ্দিন (নমুনা)', 'Rahim Uddin (sample)', 'M', '1958-04-02', '2', { nidToken: D.sha256('DEMO-KEYED-TOKEN|DEMO-NID-7002'), nidMasked: '••••••7002' });
    mk('DEMO-003', 'সালমা বেগম (নমুনা)', 'Salma Begum (sample)', 'F', '1991-09-18', '3');
    mk('DEMO-004', 'করিম মিয়া (নমুনা)', 'Karim Mia (sample)', 'M', '1980-01-25', '4');
    for (const id of ['DEMO-002', 'DEMO-003', 'DEMO-004']) {
      const c = { id: counter('CON'), patientId: id, version: CONSENT_VERSION, scopes: { care: true, pharmacy: true, lab: true, referral: true, sms: true, research: false }, at: iso(t0 - 30 * DAY), method: 'verbal-operator', attestedBy: 'operator-demo-01', status: 'active' };
      c.receiptHash = D.hashOf(c); st.consents.push(c);
      passportAdd(id, { kind: 'identity', title: 'Health ID linked', summary: st.patients[id].healthId, classification: 'Identity', author: 'platform', source: 'seed' });
    }
    passportAdd('DEMO-002', { kind: 'diagnosis', title: 'Hypertension follow-up (prior record)', summary: 'Prior clinician-authored record (synthetic)', classification: 'Clinician-authored', author: 'Dr. Mahmud Hasan (demo)', source: 'seed' });
    const ex = D.extractSymptoms('পাঁচ দিন ধরে জ্বর, খুব দুর্বল লাগছে');
    st.triage['TRI-SEED-1'] = { id: 'TRI-SEED-1', patientId: 'DEMO-002', channel: 'operator', source: 'operator', text: 'পাঁচ দিন ধরে জ্বর, খুব দুর্বল লাগছে', extracted: ex, result: D.triage({ symptoms: ex.symptoms, durationDays: ex.durationDays, severity: ex.severity, age: 68, confidence: ex.confidence }), status: 'awaiting_review', at: iso(t0 - 40 * 60e3), aiAvailable: true };
    st.callbacks.push({ id: counter('CB'), patientId: 'DEMO-003', phone: 'DEMO-01700000003', reason: 'IVR: অপারেটর সহায়তা চেয়েছেন (অ্যাপয়েন্টমেন্ট)', channel: 'ivr', status: 'open', at: iso(t0 - 25 * 60e3) });
    st.workqueue.push({ id: counter('WQ'), kind: 'registration', title: 'Walk-in: assisted registration (no NID card with her)', person: { nameBn: 'নূরজাহান বেগম (নমুনা)', sex: 'F', dob: '1975-06-30', phone: 'DEMO-01700000005' }, status: 'new', at: iso(t0 - 10 * 60e3) });
    // two booked appointments so the doctor and reception queues are not empty
    const firstFree = (prId, mode) => Object.values(st.slots).filter(s => s.prId === prId && s.mode === mode && s.status === 'free' && s.start > t0).sort((a, b) => a.start - b.start)[0];
    for (const [pid, prId, mode] of [['DEMO-002', 'PR-1001', 'in_person'], ['DEMO-004', 'PR-1002', 'in_person']]) {
      const sl = firstFree(prId, mode);
      const a = { id: counter('APT'), patientId: pid, prId, facilityId: sl.facilityId, slotId: sl.id, start: sl.start, mode, status: 'confirmed', channel: 'operator', idemKey: D.uid('IDEM'), triageId: null, createdAt: iso(t0 - DAY), history: [{ status: 'confirmed', at: iso(t0 - DAY) }], bookedBy: 'operator' };
      a.token = nextToken(st.facilities[sl.facilityId], sl);
      sl.status = 'booked'; sl.apptId = a.id; st.appointments[a.id] = a;
    }
    // DEMO-003: booking captured by the operator while offline yesterday — still pending sync
    const s3 = firstFree('PR-1002', 'in_person');
    st.outbox.push(D.envelope({ opType: 'book', resourceType: 'Appointment', resourceId: 'DEMO-003', operation: 'create', payload: { patientId: 'DEMO-003', slotId: s3.id, idemKey: D.uid('IDEM'), channel: 'operator' }, deviceId: st.deviceId, localSequence: ++st.seq, at: t0 - 18 * 3600e3, ctx: { role: 'operator', channel: 'operator' } }));
    // DEMO-004: referral sent two days ago, awaiting the district hospital
    const r = { id: counter('REF'), patientId: 'DEMO-004', encounterId: 'ENC-SEED', from: 'FAC-SAV', to: 'FAC-DH', specialty: 'cardiology', urgency: 'routine', reason: 'Exertional chest discomfort — specialist opinion (synthetic)', code: D.opaqueCode('RF'), codeExpiresAt: t0 + 28 * DAY, status: 'sent', version: 1, history: [{ status: 'created', at: iso(t0 - 2 * DAY) }, { status: 'sent', at: iso(t0 - 2 * DAY) }], redirects: [], package: { summary: 'Synthetic referral summary', rxId: null, labOrderIds: [], documents: [] }, createdAt: iso(t0 - 2 * DAY) };
    st.referrals[r.id] = r;
    Object.keys(st.inventory['PHA-SAV']).forEach(c => checkThreshold('PHA-SAV', c)); // MED-D004 starts quarantined (recall) → stockout alert
    audit('system', 'seed', 'demo-dataset', 'success', 'Synthetic demo dataset created');
    return st;
  }

  // Rolling 3-day roster window, so persisted demo data stays bookable on later visits; old free slots are pruned.
  function ensureSlots(st) {
    const t0 = now();
    let changed = false;
    for (const sl of Object.values(st.slots)) if (sl.status === 'free' && sl.start < t0 - DAY) { delete st.slots[sl.id]; changed = true; }
    for (const p of Object.values(st.practitioners)) {
      if (p.roster !== 'on_duty') continue;
      for (const off of [0, 1, 2]) {
        const add = (h, m, mode) => {
          const d = new Date(t0); d.setDate(d.getDate() + off); d.setHours(h, m, 0, 0);
          const id = `SL-${p.id.slice(3)}-${dayStr(d.getTime()).replace(/-/g, '')}-${pad(h)}${pad(m)}`;
          if (!st.slots[id]) { st.slots[id] = { id, prId: p.id, facilityId: p.facilityId, start: d.getTime(), mode, status: 'free', hold: null, apptId: null }; changed = true; }
        };
        if (p.modes.includes('in_person')) [[9, 0], [9, 30], [10, 0], [10, 30], [11, 0]].forEach(([h, m]) => add(h, m, 'in_person'));
        if (p.modes.includes('video')) [[14, 0], [14, 30], [15, 0], [15, 30], [16, 0]].forEach(([h, m]) => add(h, m, 'video'));
      }
    }
    return changed;
  }

  /* ---------------- helpers that mutate S.st ---------------- */
  function counter(prefix) { const c = S.st.counters; c[prefix] = (c[prefix] || 0) + 1; return `${prefix}-${String(c[prefix]).padStart(4, '0')}`; }
  function nextToken(fac, sl) {
    const k = fac.code + dayStr(sl.start) + sl.mode, ts = S.st.tokenSeq;
    ts[k] = (ts[k] || 0) + 1;
    return `${fac.code}-${sl.mode === 'video' ? 'TM' : 'OPD'}-${String(ts[k]).padStart(3, '0')}`;
  }
  const P = id => { const p = S.st.patients[id]; need(p, 'Unknown patient ' + id); return p; };
  const ageOf = p => (p.dob ? Math.floor((now() - Date.parse(p.dob)) / (365.25 * DAY)) : null);
  const consentActive = (pid, scope) => S.st.consents.some(c => c.patientId === pid && c.status === 'active' && c.scopes[scope]);
  const breakGlassActive = pid => S.st.breakGlass.some(b => b.patientId === pid && Date.parse(b.until) > now());
  function passportAdd(pid, rec) {
    const list = (S.st.passport[pid] = S.st.passport[pid] || []);
    const r = Object.assign({ id: counter('REC'), at: iso(), version: 1, facilityId: 'FAC-SAV' }, rec);
    list.push(r);
    return r;
  }
  const ROUTES = {
    PatientRegistered: ['healthid'], AppointmentConfirmed: ['ticketing'], EncounterCompleted: ['dghs', 'openmrs'], LabResultVerified: ['dghs'],
    ReferralCreated: ['dghs'], ReferralCompleted: ['dghs', 'openmrs'], StockReserved: ['cmsd'], MedicationDispensed: ['cmsd'], StockBelowThreshold: ['cmsd'],
    RequisitionRaised: ['cmsd'], DhisReportPrepared: ['dhis2'], PartnerPharmacyOrder: ['pharmacy'], PartnerLabOrder: ['lab'], NidVerificationRequested: ['nid'],
  };
  const PAYLOAD_TYPE = { healthid: 'Registry API JSON', ticketing: 'Roster/booking JSON', dghs: 'FHIR R4 Bundle', openmrs: 'FHIR R4 (FHIR2 module)', cmsd: 'Stock movement JSON', dhis2: 'DHIS2 dataValueSet', pharmacy: 'Webhook (signed Rx reference)', lab: 'FHIR ServiceRequest', nid: 'mTLS JSON' };
  function emit(type, payload, meta) {
    meta = meta || {};
    const s = S.st;
    const ev = { eventId: D.uid('EV'), type, correlationId: meta.correlationId || payload.patientId || 'SYSTEM', schemaVersion: '1.0', producer: meta.producer || 'platform-core', timestamp: iso(), payloadHash: D.hashOf(payload), payload };
    ev.signature = D.systemSign(ev.payloadHash);
    s.events.push(ev);
    for (const a of meta.routes || ROUTES[type] || []) {
      s.deliveries.push({ id: counter('DLV'), adapter: a, eventType: type, eventId: ev.eventId, payloadType: PAYLOAD_TYPE[a] || 'JSON', ref: payload, status: 'pending', attempts: 0, nextAttemptAt: now(), ackId: null, lastError: null, at: iso() });
    }
    return ev;
  }
  const fmtWhen = (t, lang) => new Date(t).toLocaleString(lang === 'en' ? 'en-GB' : 'bn-BD', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
  function notify(pid, tpl, data, channels) {
    const s = S.st, pt = s.patients[pid];
    if (!pt) return null;
    channels = channels || ['push', 'sms'];
    const pick = lang => Object.fromEntries(Object.entries(data || {}).map(([k, v]) => [k, k === 'when' ? fmtWhen(v, lang) : v && typeof v === 'object' ? v[lang] : v]));
    const text = { bn: D.smsText(tpl, pick('bn'), 'bn'), en: D.smsText(tpl, pick('en'), 'en') };
    const dedupe = tpl + '|' + ((data && data.ref) || '');
    const recent = s.notifications.find(n => n.patientId === pid && n.dedupe === dedupe && now() - Date.parse(n.at) < 10 * 60e3);
    const n = { id: counter('NTF'), patientId: pid, template: tpl, channels, text, at: iso(), dedupe, suppressed: !!recent, receipt: recent ? 'duplicate-suppressed' : 'delivered (simulated)', read: false };
    s.notifications.push(n);
    if (!recent && channels.includes('sms') && consentActive(pid, 'sms')) s.sms.push({ id: counter('SMS'), to: pt.phone, text: text.bn, textEn: text.en, at: n.at });
    return n;
  }
  function sms(pt, bn, en) { S.st.sms.push({ id: counter('SMS'), to: pt.phone, text: bn, textEn: en, at: iso() }); }
  function audit(role, action, entity, outcome, reason, actor) {
    const s = S.st, prev = s.audit.length ? s.audit[s.audit.length - 1].hash : 'GENESIS';
    s.audit.push(D.chainEntry(prev, { id: counter('AUD'), at: iso(), role, actor: actor || ACTOR[role] || role, action, entity: String(entity), outcome, reason: String(reason || '').slice(0, 220) }));
  }
  function movement(facilityId, code, batch, type, qty, ref) { S.st.movements.push({ id: counter('MV'), at: iso(), facilityId, code, batch, type, qty, ref, integration: facilityId === 'PHA-SAV' || facilityId === 'WH-CMSD' ? 'pending' : 'n/a' }); }
  function checkThreshold(facilityId, code) {
    const it = S.st.inventory[facilityId][code];
    if (D.stockStatus(it) !== 'ok' && !it.alertOpen) {
      it.alertOpen = true;
      const ev = emit('StockBelowThreshold', { facilityId, code, available: D.available(it), rop: D.itemRop(it), suggested: D.suggestReorder(it) }, { correlationId: facilityId + ':' + code, producer: 'inventory' });
      S.st.alerts.push({ id: counter('ALR'), facilityId, code, at: iso(), available: D.available(it), rop: D.itemRop(it), status: 'open', eventId: ev.eventId, notified: ['Facility store officer', 'CMSD central warehouse'] });
    }
  }
  function releaseExpiredHolds() {
    let changed = false;
    for (const sl of Object.values(S.st.slots)) if (sl.status === 'held' && sl.hold && sl.hold.until < now()) { sl.status = 'free'; sl.hold = null; changed = true; }
    return changed;
  }
  function verifyNidCore(pt, nid, dob) {
    const s = S.st;
    need(/^DEMO-NID-\d{4}$/.test(nid || ''), 'Synthetic NID only in this demo (format DEMO-NID-0000)');
    const log = { reqId: D.uid('NIDREQ'), patientId: pt.id, at: iso(), purpose: 'identity-verification', status: null };
    s.nidLog.push(log);
    if (!s.adapters.nid.up) { pt.idStatus = 'pending_nid'; log.status = 'pending (NID API outage)'; emit('NidVerificationRequested', { patientId: pt.id, reqId: log.reqId }); return 'pending'; }
    const rec = s.nidRegistry[nid];
    if (!rec || rec.dob !== dob) { log.status = 'not_matched'; return 'not_matched'; }
    const token = D.sha256('DEMO-KEYED-TOKEN|' + nid);
    const dup = Object.values(s.patients).find(x => x.nidToken === token && x.id !== pt.id);
    if (dup) {
      log.status = 'duplicate';
      s.conflicts.push({ id: counter('CF'), type: 'identity_duplicate', detail: `${pt.id} matches existing ${dup.id} by NID token`, policy: D.conflictPolicy('identity_duplicate'), status: 'open', at: iso() });
      return 'duplicate';
    }
    Object.assign(pt, { nidToken: token, nidMasked: '••••••' + nid.slice(-4), idStatus: 'verified', version: pt.version + 1 });
    log.status = 'verified';
    s.adapters.nid.lastAckAt = iso();
    return 'verified';
  }
  function giveConsentCore(pid, scopes, method, attestedBy) {
    const s = S.st;
    s.consents.filter(c => c.patientId === pid && c.status === 'active').forEach(c => { c.status = 'superseded'; });
    const c = { id: counter('CON'), patientId: pid, version: CONSENT_VERSION, scopes: Object.assign({ care: true, pharmacy: true, lab: true, referral: true, sms: true, research: false }, scopes || {}), at: iso(), method: method || 'app', attestedBy: attestedBy || null, status: 'active' };
    c.receiptHash = D.hashOf(c);
    s.consents.push(c);
    emit('ConsentUpdated', { patientId: pid, consentId: c.id, scopes: c.scopes });
    return c;
  }
  function activateCore(pt) {
    if (!pt.healthId) pt.healthId = (pt.idStatus === 'provisional' ? 'PHID-DEMO-' : 'HID-DEMO-') + digits(4) + '-' + digits(4);
    if (!pt.passportActive) {
      pt.passportActive = true;
      passportAdd(pt.id, { kind: 'identity', title: 'Health ID linked', summary: `${pt.healthId} · ${pt.idStatus}`, classification: 'Identity', author: 'platform', source: 'National Health ID registry (simulated)' });
      emit('PatientRegistered', { patientId: pt.id, healthId: pt.healthId, idStatus: pt.idStatus, channel: pt.channel });
    }
    return pt.healthId;
  }
  function ensureEncounter(a) {
    const s = S.st;
    if (a.encounterId && s.encounters[a.encounterId]) return s.encounters[a.encounterId];
    const e = { id: counter('ENC'), apptId: a.id, patientId: a.patientId, prId: a.prId, facilityId: a.facilityId, mode: a.mode, status: 'in_progress', notes: { cc: '', hx: '', exam: '', assessment: '', plan: '' }, notesVersion: 0, noteHistory: [], orders: { rx: [], labs: null, referral: null }, video: null, createdAt: iso() };
    s.encounters[e.id] = e; a.encounterId = e.id;
    if (a.status === 'confirmed' || a.status === 'checked_in') D.move('appointment', a, 'in_progress', iso());
    return e;
  }
  function createPharmacyOrder(rx) {
    const o = { id: counter('PO'), rxId: rx.id, patientId: rx.patientId, pharmacyId: rx.routing.pharmacyId, status: 'created', items: rx.items.map(i => ({ code: i.code, name: i.name, qty: +i.quantity, reserved: 0, dispensed: 0 })), history: [{ status: 'created', at: iso() }], dispenseKeys: {}, createdAt: iso() };
    D.move('pharmacy', o, 'sent', iso());
    S.st.pharmacyOrders[o.id] = o;
    if (o.pharmacyId === 'PHA-PART') emit('PartnerPharmacyOrder', { patientId: rx.patientId, orderId: o.id, rxRef: rx.qrRef });
    return o;
  }
  function releaseReservation(o) {
    const inv = S.st.inventory[o.pharmacyId];
    for (const i of o.items) {
      if (inv && inv[i.code] && i.reserved) { inv[i.code].reserved -= i.reserved; movement(o.pharmacyId, i.code, null, 'release', i.reserved, o.id); }
      i.reserved = 0;
    }
  }
  function publishLab(o, corrected) {
    const s = S.st;
    passportAdd(o.patientId, { kind: 'lab', title: corrected ? `Corrected lab report (v${o.version})` : 'Lab report', summary: o.results.map(r => `${r.name}: ${r.value}${r.unit ? ' ' + r.unit : ''}${r.flag !== 'N' ? ' [' + r.flag + ']' : ''}`).join('; '), classification: 'Lab-validated', author: s.facilities[o.labId].name.en, source: o.labId, ref: o.id, version: o.version });
    emit('LabResultVerified', { patientId: o.patientId, labOrderId: o.id, version: o.version, corrected: !!corrected });
    notify(o.patientId, 'lab_released', { ref: o.id + ':v' + o.version });
    s.staffInbox.push({ id: counter('INB'), to: 'doctor', prId: o.prId, at: iso(), text: `${corrected ? 'Corrected' : 'New'} lab result for ${o.patientId} (${o.id})`, ref: o.id });
    if (o.results.some(r => r.flag === 'critical')) o.critical = { flag: true, ackBy: null, ackAt: null, at: iso() };
  }
  function latestTriage(pid) { return Object.values(S.st.triage).filter(t => t.patientId === pid).sort((a, b) => (a.at < b.at ? 1 : -1))[0] || null; }
  const fmtObs = o => (o.code === 'bp' ? `${o.value.sys}/${o.value.dia} ${o.unit}` : `${o.value} ${o.unit}`);

  /* ---------------- actions (each runs inside a rollback-on-error transaction) ---------------- */
  const A = {};
  function def(name, perm, offline, run, extra) { A[name] = Object.assign({ name, perm, offline, run, resource: 'Operation', operation: 'create' }, extra || {}); }
  const R = {}; // role shortcuts for the journey
  ['patient', 'operator', 'triage_nurse', 'doctor', 'hospital_admin', 'pharmacist', 'lab_technician', 'lab_reviewer', 'inventory_officer', 'dghs_analyst', 'system_admin', 'ai_service'].forEach(r => { R[r] = { role: r }; });

  // Identity, consent, passport (M01–M03)
  def('register_self', 'register_self', 'block', (s, p) => {
    const persona = PERSONAS[p.persona || 'DEMO-001'];
    need(persona, 'Unknown demo persona');
    const existing = s.patients[persona.id];
    need(!(existing && existing.otpVerified), 'এই নম্বরে নিবন্ধন আছে — লগইন করুন / Already registered — log in');
    const pt = existing || (s.patients[persona.id] = newPatient(persona.id, persona, { channel: 'app' }));
    sendOtp(pt);
    return { patientId: pt.id };
  }, { offlineMsg: 'ওটিপি পাঠাতে নেটওয়ার্ক প্রয়োজন / OTP needs a network', resource: 'Patient' });
  function sendOtp(pt) {
    const s = S.st, t = now();
    s.otpLog = s.otpLog.filter(x => t - x < 10 * 60e3);
    need(s.otpLog.length < 3, 'OTP rate limit reached — try again in 10 minutes');
    s.otpLog.push(t);
    const code = String(100000 + (Array.from(D.rnd(3)).reduce((a, b) => a * 256 + b, 0) % 900000));
    s.auth.pendingOtp = { patientId: pt.id, codeHash: D.sha256('OTP|' + code), until: t + 5 * 60e3, attempts: 0 };
    sms(pt, D.smsText('otp', { code }, 'bn'), D.smsText('otp', { code }, 'en'));
  }
  def('resend_otp', 'register_self', 'block', (s, p) => { sendOtp(P(p.patientId)); return true; });
  def('verify_otp', 'verify_otp', 'block', (s, p) => {
    const o = s.auth.pendingOtp;
    need(o && o.patientId === p.patientId, 'No OTP pending — request a new one');
    need(o.until > now(), 'OTP expired — request a new one');
    o.attempts++;
    need(o.attempts <= 5, 'Too many attempts — request a new OTP');
    if (D.sha256('OTP|' + String(p.code || '').trim()) !== o.codeHash) throw keepErr(`ওটিপি সঠিক নয় (${5 - o.attempts} বার বাকি) / Wrong OTP`);
    s.auth.pendingOtp = null; // single use
    const pt = P(p.patientId); pt.otpVerified = true;
    s.auth.session = { patientId: pt.id, method: 'otp', at: iso() };
    return true;
  }, { offlineMsg: 'ওটিপি যাচাইয়ে নেটওয়ার্ক প্রয়োজন / OTP check needs a network' });
  def('give_consent', 'give_consent', 'queue', (s, p, ctx) => giveConsentCore(P(p.patientId).id, p.scopes, ctx.role === 'operator' ? 'verbal-operator' : 'app', ctx.role === 'operator' ? ctx.actorId : null), { resource: 'Consent' });
  def('revoke_consent', 'revoke_consent', 'queue', (s, p) => {
    const cur = s.consents.find(c => c.patientId === p.patientId && c.status === 'active');
    need(cur, 'No active consent');
    const scopes = Object.assign({}, cur.scopes, { [p.scope]: false });
    const c = giveConsentCore(p.patientId, scopes, 'app');
    c.revokedScope = p.scope;
    return c;
  }, { resource: 'Consent', operation: 'update' });
  def('verify_nid', 'verify_nid', 'queue', (s, p) => {
    const pt = P(p.patientId), r = verifyNidCore(pt, p.nid, p.dob);
    if (r === 'not_matched') throw keepErr('এনআইডি তথ্য মেলেনি — অপারেটরের মাধ্যমে যাচাই করুন / NID attributes did not match — manual verification');
    if (r === 'duplicate') throw keepErr('সম্ভাব্য দ্বৈত পরিচয় — MPI পর্যালোচনায় পাঠানো হয়েছে / Possible duplicate identity — sent to MPI review');
    return { status: r };
  }, { resource: 'Patient', operation: 'update' });
  def('no_nid', 'no_nid', 'queue', (s, p) => { const pt = P(p.patientId); pt.idStatus = 'provisional'; pt.provisionalReason = p.reason || 'no_nid'; return activateCore(pt); }, { resource: 'Patient', operation: 'update' });
  def('activate_passport', 'activate_passport', 'block', (s, p) => {
    const pt = P(p.patientId);
    need(['verified', 'provisional'].includes(pt.idStatus), 'Identity must be verified (or provisional) first');
    return { healthId: activateCore(pt) };
  }, { offlineMsg: 'Health ID রেজিস্ট্রিতে সংযোগ প্রয়োজন / Health ID registry needs a connection' });
  def('setup_passkey', 'setup_passkey', 'local', (s, p) => {
    const pt = P(p.patientId);
    pt.passkey = { credentialId: D.uid('CRED'), method: p.method || 'fingerprint', publicKeyHash: D.sha256(D.hex(D.rnd(32))), deviceId: s.deviceId, createdAt: iso() };
    return pt.passkey;
  });
  def('login', 'login', 'local', (s, p) => {
    const pt = P(p.patientId);
    if (p.method === 'passkey') {
      need(pt.passkey && pt.passkey.deviceId === s.deviceId, 'No passkey on this device — use OTP');
      // simulated WebAuthn: device biometric unlocks a key; the server only ever sees the signed challenge
      s.auth.session = { patientId: pt.id, method: 'passkey (' + pt.passkey.method + ')', at: iso(), offlineUnlock: s.net === 'offline', challenge: D.hex(D.rnd(16)) };
    } else s.auth.session = { patientId: pt.id, method: 'otp', at: iso() };
    return s.auth.session;
  });

  // Triage (M07, M08)
  // Deterministic rules run on the device too, so red-flag guidance never waits for the network.
  function localTriage(s, p) {
    const pt = P(p.patientId), ai = !s.prefs.aiDown, text = String(p.text || '').slice(0, 500);
    const ex = ai && text ? D.extractSymptoms(text) : { symptoms: [], durationDays: null, severity: 'moderate', confidence: 0.9, ambiguous: false };
    for (const code of p.icons || []) if (D.SYMPTOM[code] && !ex.symptoms.some(x => x.code === code)) ex.symptoms.push({ code, label: D.SYMPTOM[code].label, negated: false, redFlag: D.SYMPTOM[code].red, span: 'icon' });
    if (!text) ex.confidence = ex.symptoms.length ? 0.9 : 0.2;
    if (p.durationDays !== undefined && p.durationDays !== null && p.durationDays !== '') ex.durationDays = +p.durationDays;
    if (p.severity) ex.severity = p.severity;
    delete ex.normalizedText;
    const result = D.triage({ symptoms: ex.symptoms, durationDays: ex.durationDays, severity: ex.severity, age: ageOf(pt), pregnant: !!p.pregnant, redFlagAnswers: p.redFlags || [], confidence: ex.confidence, aiAvailable: ai });
    return { pt, text, ex, result, ai };
  }
  def('submit_symptoms', 'submit_symptoms', 'queue', (s, p, ctx) => {
    const { pt, text, ex, result, ai } = localTriage(s, p);
    const t = { id: counter('TRI'), patientId: pt.id, channel: p.channel || 'app', source: ctx.role === 'operator' ? 'operator' : p.channel === 'voice' ? 'voice' : 'patient', text, extracted: ex, result, status: result.humanReview ? 'awaiting_review' : 'routed', at: p.at || iso(), aiAvailable: ai, capturedOffline: !!ctx.fromSync };
    s.triage[t.id] = t;
    passportAdd(pt.id, { kind: 'symptom', title: 'Symptom report', summary: ex.symptoms.map(x => (x.negated ? 'no ' : '') + x.label.en).join(', ') + (ex.durationDays ? ` · ${ex.durationDays} d` : ''), classification: 'Patient-reported', author: t.source, source: t.channel });
    emit('TriageCompleted', { patientId: pt.id, triageId: t.id, level: result.level, pathway: result.pathway, channel: t.channel });
    return t;
  }, { resource: 'QuestionnaireResponse', preview: (s, p) => { const { ex, result } = localTriage(s, p); return { extracted: ex, result }; } });
  def('triage_review', 'triage_review', 'block', (s, p, ctx) => {
    const t = s.triage[p.triageId];
    need(t, 'Unknown triage session');
    const pathway = p.pathway || t.result.pathway, override = pathway !== t.result.pathway;
    need(!override || String(p.reason || '').trim(), 'Override needs a documented reason');
    t.review = { by: ctx.actorId, pathway, reason: p.reason || 'Confirmed', at: iso(), override };
    t.status = 'reviewed';
    notify(t.patientId, 'triage_reviewed', { ref: t.id });
    return t;
  });
  def('escalate', 'escalate', 'queue', (s, p) => { const t = s.triage[p.triageId]; need(t, 'Unknown triage session'); t.status = 'awaiting_review'; t.escalatedBy = 'operator'; return t; }, { resource: 'Task' });

  // Booking & token (M09, M10)
  def('hold_slot', 'hold_slot', 'block', (s, p) => {
    const sl = s.slots[p.slotId];
    need(sl, 'Unknown slot');
    releaseExpiredHolds();
    if (sl.status === 'held' && sl.hold.key === p.holdKey) return sl;
    if (sl.status !== 'free') throw conflictErr('booking_collision', 'স্লটটি আর খালি নেই / Slot no longer available');
    need(sl.start > now(), 'Slot is in the past');
    sl.status = 'held'; sl.hold = { key: p.holdKey, by: p.patientId, until: now() + HOLD_MS };
    return sl;
  }, { offlineMsg: 'Live slot hold needs a connection — booking will be queued instead' });
  def('book', 'book', 'queue', (s, p, ctx) => {
    const pt = P(p.patientId);
    need(p.idemKey, 'Idempotency key required');
    const dup = Object.values(s.appointments).find(a => a.idemKey === p.idemKey);
    if (dup) { s.dupSuppressed.push({ kind: 'booking', key: p.idemKey, ref: dup.id, at: iso() }); return Object.assign({ duplicate: true }, dup); }
    const sl = s.slots[p.slotId];
    need(sl, 'Unknown slot');
    releaseExpiredHolds();
    const mine = sl.status === 'held' && sl.hold && sl.hold.key === p.holdKey;
    if (!mine) {
      if (sl.status !== 'free') throw conflictErr('booking_collision', 'Slot was taken — authoritative slot transaction rejected this booking');
      if (p.holdKey) throw new Error('স্লট হোল্ডের সময় শেষ — আবার বেছে নিন / Slot hold expired — choose again');
    }
    const fac = s.facilities[sl.facilityId];
    const a = { id: counter('APT'), patientId: pt.id, prId: sl.prId, facilityId: sl.facilityId, slotId: sl.id, start: sl.start, mode: sl.mode, status: 'requested', channel: p.channel || 'app', idemKey: p.idemKey, triageId: p.triageId || null, createdAt: iso(), history: [], bookedBy: ctx.role };
    D.move('appointment', a, ctx.fromSync ? 'pending_sync' : 'slot_held', iso());
    D.move('appointment', a, 'confirmed', iso());
    a.token = nextToken(fac, sl);
    sl.status = 'booked'; sl.hold = null; sl.apptId = a.id;
    s.appointments[a.id] = a;
    emit('AppointmentConfirmed', { patientId: pt.id, appointmentId: a.id, channel: a.channel, mode: a.mode, facilityId: fac.id });
    notify(pt.id, 'appointment_confirmed', { when: a.start, facility: fac.name, token: a.token, ref: a.id });
    return a;
  }, { resource: 'Appointment' });
  def('cancel_booking', 'cancel_booking', 'queue', (s, p) => {
    const a = s.appointments[p.apptId];
    need(a, 'Unknown appointment');
    need(!a.live, 'লাইভ বুকিং এখানে বাতিল করা যায় না / A live (server) booking cannot be cancelled locally — the server has no cancel route yet'); // js/live.js mirrors
    D.move('appointment', a, 'cancelled', iso());
    const sl = s.slots[a.slotId]; if (sl && sl.apptId === a.id) { sl.status = 'free'; sl.apptId = null; }
    notify(a.patientId, 'appointment_cancelled', { ref: a.id });
    return a;
  }, { resource: 'Appointment', operation: 'update' });
  def('checkin', 'checkin', 'block', (s, p) => { const a = s.appointments[p.apptId]; need(a, 'Unknown appointment'); return D.move('appointment', a, 'checked_in', iso()); });
  def('announce_delay', 'announce_delay', 'block', (s, p) => { const a = s.appointments[p.apptId]; need(a, 'Unknown appointment'); return notify(a.patientId, 'queue_delay', { minutes: p.minutes || 20, token: a.token, ref: a.id + ':delay' }, ['sms', 'push']); });

  // Consultation & clinical workspace (M11, M12)
  def('open_encounter', 'write_notes', 'local', (s, p) => { const a = s.appointments[p.apptId]; need(a, 'Unknown appointment'); return ensureEncounter(a); });
  def('start_video', 'start_video', 'block', (s, p) => {
    const a = s.appointments[p.apptId];
    need(a, 'Unknown appointment');
    const e = ensureEncounter(a);
    e.video = { state: 'ringing', quality: 'good', mode: 'video-hd', startedAt: null, recording: false };
    notify(a.patientId, 'callback', { ref: a.id + ':video' }, ['push']);
    return e;
  }, { offlineMsg: 'অফলাইনে লাইভ ভিডিও সম্ভব নয় / Live video is unavailable offline (§28)' });
  def('join_video', 'join_video', 'block', (s, p) => {
    const a = s.appointments[p.apptId], e = a && s.encounters[a.encounterId];
    need(e && e.video && e.video.state !== 'ended', 'ডাক্তার এখনো কল শুরু করেননি / The doctor has not started the call yet');
    e.video.state = 'connected'; e.video.startedAt = e.video.startedAt || iso();
    return e;
  }, { offlineMsg: 'অফলাইনে লাইভ ভিডিও সম্ভব নয় / Live video is unavailable offline (§28)' });
  const QUALITY = { good: 'video-hd', fair: 'video-low', poor: 'audio-only', lost: 'callback' };
  def('video_quality', 'video_quality', 'local', (s, p) => {
    const e = s.encounters[p.encId];
    need(e && e.video, 'No active call');
    e.video.quality = p.quality; e.video.mode = QUALITY[p.quality] || 'video-hd';
    if (p.quality === 'lost') { e.video.state = 'ended'; s.callbacks.push({ id: counter('CB'), patientId: e.patientId, phone: P(e.patientId).phone, reason: 'Video dropped — clinician-approved audio callback', channel: 'video', status: 'open', at: iso() }); }
    return e.video;
  });
  def('end_video', 'end_video', 'local', (s, p) => { const e = s.encounters[p.encId]; need(e && e.video, 'No active call'); e.video.state = 'ended'; e.video.endedAt = iso(); return e.video; });
  def('write_notes', 'write_notes', 'queue', (s, p) => {
    const e = s.encounters[p.encId];
    need(e, 'Unknown encounter');
    need(e.status !== 'completed', 'Encounter already signed — add an addendum instead');
    if (p.baseVersion !== undefined && p.baseVersion !== null && p.baseVersion !== e.notesVersion) throw conflictErr('diagnosis_conflict', 'Notes changed elsewhere — both versions preserved for clinician review');
    e.noteHistory.push({ version: e.notesVersion, notes: e.notes, at: iso() });
    e.notes = Object.assign({}, e.notes, ...['cc', 'hx', 'exam', 'assessment', 'plan'].filter(k => p.notes && p.notes[k] !== undefined).map(k => ({ [k]: String(p.notes[k]).slice(0, 2000) })));
    e.notesVersion++;
    return { version: e.notesVersion };
  }, { resource: 'Encounter', operation: 'update' });
  def('view_passport', 'view_passport', 'local', (s, p) => ({ records: (s.passport[p.patientId] || []).length }), { abac: (s, p) => ({ needsConsent: true, consentActive: consentActive(p.patientId, 'care'), breakGlass: breakGlassActive(p.patientId) }) });
  def('view_passport_summary', 'view_passport_summary', 'local', (s, p) => ({ records: (s.passport[p.patientId] || []).length }));
  def('break_glass', 'break_glass', 'local', (s, p, ctx) => {
    need(String(p.reason || '').trim().length >= 10, 'Break-glass needs a specific reason (10+ characters)');
    const b = { id: counter('BG'), patientId: p.patientId, by: ctx.actorId, reason: p.reason, at: iso(), until: iso(now() + 30 * 60e3) };
    s.breakGlass.push(b);
    return b;
  });

  // Documents, OCR (Zone A), CDSS (Zone B) — M20, M21
  def('upload_document', 'upload_document', 'queue', (s, p, ctx) => {
    const pt = P(p.patientId), tpl = D.SAMPLE_DOCS[p.sample];
    need(tpl, 'Choose one of the synthetic sample documents');
    const doc = Object.assign(clone(tpl), { id: counter('DOC'), patientId: pt.id, uploadedBy: ctx.role, at: p.at || iso(), status: 'uploaded', classification: 'Unverified source', sha256: D.hashOf(tpl.pages) });
    s.documents[doc.id] = doc;
    passportAdd(pt.id, { kind: 'document', title: tpl.kind === 'lab_report' ? 'Uploaded lab report image' : 'Uploaded prescription image', summary: doc.title, classification: 'Unverified source', author: ctx.role, source: 'upload', ref: doc.id });
    emit('DocumentUploaded', { patientId: pt.id, documentId: doc.id });
    return doc;
  }, { resource: 'DocumentReference' });
  def('run_extraction', 'run_extraction', 'block', (s, p) => {
    need(!s.prefs.aiDown, 'AI service unavailable — review the source document manually');
    const doc = s.documents[p.docId];
    need(doc, 'Unknown document');
    const ex = D.ocrExtract(doc);
    for (const f of ex.fields) if (f.field === 'patient.reference' && f.value !== doc.patientId) { f.reviewRequired = true; f.reason = 'Patient reference differs from this record — identity review'; }
    ex.at = iso(); s.extractions[doc.id] = ex; doc.status = 'extracted';
    passportAdd(doc.patientId, { kind: 'extraction', title: 'OCR extracted data', summary: `${ex.fields.length} field(s); ${ex.fields.filter(f => f.reviewRequired).length} need review`, classification: 'Pending validation', author: 'AI processing service (Zone A)', source: doc.id, ref: doc.id });
    return ex;
  }, { offlineMsg: 'AI inference is offline — continue with the manual workflow (§28)' });
  def('validate_extraction', 'validate_extraction', 'queue', (s, p, ctx) => {
    const ex = s.extractions[p.docId];
    need(ex, 'Run the extraction first');
    const f = ex.fields[p.index];
    need(f, 'Unknown field');
    need(['confirmed', 'rejected'].includes(p.decision), 'Decision must be confirmed or rejected');
    f.validation = p.decision; f.validatedBy = ctx.actorId; f.validatedAt = iso();
    s.ocrLog.push({ docId: p.docId, field: f.field, decision: p.decision, at: iso() });
    if (ex.fields.every(x => x.validation)) {
      ex.clinicalVerification = 'reviewed';
      const doc = s.documents[p.docId]; doc.status = 'validated';
      const kept = ex.fields.filter(x => x.validation === 'confirmed').map(x => `${x.field} = ${x.value === null ? '[not documented / not legible]' : x.value}${x.field === 'observation.value' ? (x.unit ? ' ' + x.unit : ' (unit not documented)') : ''}`);
      passportAdd(doc.patientId, { kind: 'external', title: 'Reviewed external record', summary: kept.join('; '), classification: 'Clinically reviewed', author: ctx.actorId, source: doc.id, ref: doc.id });
    }
    return f;
  }, { resource: 'Provenance' });
  def('cdss_evaluate', 'cdss_evaluate', 'block', (s, p) => {
    need(!s.prefs.aiDown, 'CDSS unavailable — continue with your own clinical assessment');
    const e = s.encounters[p.encId];
    need(e, 'Unknown encounter');
    const pt = P(e.patientId), tri = latestTriage(pt.id);
    const labs = Object.values(s.labOrders).filter(l => l.patientId === pt.id && ['released', 'corrected'].includes(l.status)).flatMap(l => l.results);
    const pending = Object.values(s.documents).filter(d => d.patientId === pt.id).reduce((n, d) => n + ((s.extractions[d.id] && s.extractions[d.id].fields.filter(f => !f.validation).length) || 0), 0);
    const cards = D.cdssEvaluate({ recordVersion: `${pt.id}@v${pt.version}.${(s.passport[pt.id] || []).length}`, observations: s.observations.filter(o => o.patientId === pt.id), allergyStatus: pt.allergies.status, symptoms: tri ? tri.extracted.symptoms.filter(x => !x.negated).map(x => x.code) : [], durationDays: tri && tri.extracted.durationDays, labs, pendingExtractions: pending });
    s.advisories[e.id] = cards;
    return cards;
  }, { offlineMsg: 'CDSS inference offline — continue with your own assessment (§28)' });
  def('cdss_decision', 'cdss_decision', 'queue', (s, p, ctx) => {
    const card = (s.advisories[p.encId] || []).find(c => c.advisoryId === p.advisoryId);
    need(card, 'Unknown advisory');
    need(['accepted', 'dismissed', 'overridden'].includes(p.decision), 'Unknown decision');
    need(p.decision === 'accepted' || String(p.rationale || '').trim(), 'Rationale is required to dismiss or override');
    card.decision = { type: p.decision, rationale: p.rationale || '', by: ctx.actorId, at: iso() };
    s.cdssFeedback.push({ encId: p.encId, advisoryId: card.advisoryId, guideline: card.guidelineReference, decision: p.decision, rationale: p.rationale || '', at: iso() });
    return card;
  }, { resource: 'Task', operation: 'update' });
  def('record_allergy', 'record_allergy', 'queue', (s, p, ctx) => {
    const pt = P(p.patientId);
    pt.allergies = { status: p.status, items: p.items || [] };
    pt.version++;
    passportAdd(pt.id, { kind: 'allergy', title: 'Allergy status', summary: p.status === 'none_known' ? 'No known allergy (clinician-recorded)' : 'Allergy: ' + (p.items || []).join(', '), classification: 'Clinician-authored', author: ctx.actorId, source: 'encounter' });
    return pt.allergies;
  }, { resource: 'AllergyIntolerance' });

  // Orders, signing, referral (M13, M14)
  def('draft_rx', 'draft_rx', 'local', (s, p) => {
    const e = s.encounters[p.encId];
    need(e && e.status !== 'completed', 'Encounter is not open');
    e.orders.rx = (p.items || []).map(i => {
      const m = s.catalog.meds[i.code] || {};
      return { code: i.code, name: m.name ? `${m.name} ${m.strength} ${m.form}` : i.code, dose: i.dose, unit: i.unit || m.unit, route: i.route || 'oral', frequency: i.frequency, durationDays: i.durationDays, quantity: i.quantity === '' ? '' : +i.quantity, refills: +i.refills || 0, instructionBn: i.instructionBn || '' };
    });
    return e.orders.rx.length ? D.rxChecks(e.orders.rx, P(e.patientId), s.catalog.meds) : []; // no medicine ordered → nothing to check (as in sign_rx)
  });
  def('order_lab', 'order_lab', 'local', (s, p) => {
    const e = s.encounters[p.encId];
    need(e && e.status !== 'completed', 'Encounter is not open');
    e.orders.labs = (p.tests || []).length ? { tests: p.tests.filter(t => s.catalog.labs[t]), labId: p.labId || 'LAB-SAV' } : null;
    return e.orders.labs;
  });
  def('create_referral', 'create_referral', 'local', (s, p) => {
    const e = s.encounters[p.encId];
    need(e && e.status !== 'completed', 'Encounter is not open');
    if (p.clear) { e.orders.referral = null; return null; }
    need(String(p.reason || '').trim(), 'Referral reason is required');
    need(p.to && p.to !== e.facilityId && s.facilities[p.to] && s.facilities[p.to].kind === 'hospital', 'Choose a different receiving hospital');
    e.orders.referral = { specialty: p.specialty, urgency: p.urgency || 'routine', reason: String(p.reason).slice(0, 400), to: p.to };
    return e.orders.referral;
  });
  def('sign_rx', 'sign_rx', 'block', (s, p, ctx) => {
    const e = s.encounters[p.encId];
    need(e, 'Unknown encounter');
    need(e.prId === ctx.actorId, `Only the treating clinician (${e.prId}) can sign this encounter — acting as ${ctx.actorId}`);
    need(e.status !== 'completed', 'Already signed and finalised');
    need(p.pin === DEMO_PIN, 'পুনঃযাচাই ব্যর্থ / Re-authentication failed (demo PIN 2468)');
    const pt = P(e.patientId), pr = s.practitioners[e.prId], items = e.orders.rx || [];
    const checks = items.length ? D.rxChecks(items, pt, s.catalog.meds) : [];
    const blocking = checks.filter(c => c.severity === 'block');
    need(!blocking.length, 'Fix before signing: ' + blocking.map(c => c.msg).join('; '));
    need(!checks.length || p.ackAlerts, 'Acknowledge the safety alerts before signing');
    need(String(e.notes.assessment || '').trim(), "The doctor's own assessment is required before finalising");
    const at = iso(), out = { encounterId: e.id };
    passportAdd(pt.id, { kind: 'diagnosis', title: 'Clinical assessment', summary: e.notes.assessment.slice(0, 200), classification: 'Clinician-authored', author: pr.name.en, source: e.id, facilityId: e.facilityId });
    if (items.length) {
      const rx = { id: counter('RX'), patientId: pt.id, encounterId: e.id, prId: pr.id, facilityId: e.facilityId, version: 1, status: 'signed', items, fulfillment: {}, routing: { pharmacyId: p.pharmacyId || 'PHA-SAV' }, qrRef: D.opaqueCode('RX'), expiresAt: now() + 30 * DAY, createdAt: at };
      rx.signed = D.signPayload({ rxId: rx.id, version: 1, patientId: pt.id, encounterId: e.id, prescriber: { id: pr.id, regRef: pr.regRef, facility: e.facilityId }, items, issuedAt: at }, pr, at);
      s.prescriptions[rx.id] = rx; out.rxId = rx.id;
      passportAdd(pt.id, { kind: 'prescription', title: 'Signed prescription', summary: items.map(i => `${i.name} × ${i.quantity}`).join(', '), classification: 'Verified clinical order', author: pr.name.en, source: rx.id, ref: rx.id });
      createPharmacyOrder(rx);
      emit('PrescriptionSigned', { patientId: pt.id, rxId: rx.id, payloadHash: rx.signed.payloadHash, pharmacyId: rx.routing.pharmacyId });
      notify(pt.id, 'rx_signed', { ref: rx.id });
    }
    if (e.orders.labs && e.orders.labs.tests.length) {
      const lo = { id: counter('LO'), patientId: pt.id, encounterId: e.id, prId: pr.id, labId: e.orders.labs.labId, tests: e.orders.labs.tests, status: 'created', results: [], version: 1, versions: [], history: [{ status: 'created', at }], critical: null, createdAt: at };
      s.labOrders[lo.id] = lo; out.labOrderId = lo.id;
      emit('LabOrderCreated', { patientId: pt.id, labOrderId: lo.id, labId: lo.labId, tests: lo.tests }, lo.labId === 'LAB-PART' ? { routes: ['lab'] } : undefined);
    }
    if (e.orders.referral) {
      const rf = e.orders.referral;
      const r = { id: counter('REF'), patientId: pt.id, encounterId: e.id, from: e.facilityId, to: rf.to, specialty: rf.specialty, urgency: rf.urgency, reason: rf.reason, code: D.opaqueCode('RF'), codeExpiresAt: now() + 30 * DAY, status: 'created', version: 0, history: [{ status: 'created', at }], redirects: [], createdAt: at,
        package: consentActive(pt.id, 'referral') ? { summary: e.notes.assessment, rxId: out.rxId || null, labOrderIds: out.labOrderId ? [out.labOrderId] : [], documents: Object.values(s.documents).filter(d => d.patientId === pt.id && d.status === 'validated').map(d => d.id) } : { summary: 'Consent for referral sharing not given — summary withheld' } };
      D.move('referral', r, 'sent', at); r.version = 1;
      s.referrals[r.id] = r; out.referralId = r.id;
      passportAdd(pt.id, { kind: 'referral', title: 'Referral created', summary: `${SPECIALTIES[r.specialty] ? SPECIALTIES[r.specialty][1] : r.specialty} → ${s.facilities[r.to].name.en} (${r.urgency})`, classification: 'Clinician-authored', author: pr.name.en, source: e.id, ref: r.id });
      emit('ReferralCreated', { patientId: pt.id, referralId: r.id, to: r.to, urgency: r.urgency });
    }
    e.status = 'completed'; e.completedAt = at; e.signedBy = pr.id;
    if (e.video && e.video.state !== 'ended') { e.video.state = 'ended'; e.video.endedAt = at; }
    const a = s.appointments[e.apptId];
    if (a && a.status === 'confirmed') D.move('appointment', a, 'in_progress', at);
    if (a && a.status === 'in_progress') D.move('appointment', a, 'completed', at);
    if (+p.followupDays > 0) s.tasks.push({ id: counter('TSK'), kind: 'followup', patientId: pt.id, encounterId: e.id, dueAt: iso(now() + p.followupDays * DAY), status: 'scheduled', note: p.followupNote || 'Clinician-approved follow-up', by: pr.id });
    emit('EncounterCompleted', { patientId: pt.id, encounterId: e.id, facilityId: e.facilityId, mode: e.mode });
    return out;
  }, { offlineMsg: 'অফলাইনে প্রেসক্রিপশন স্বাক্ষর সীমিত — অনুমোদিত অফলাইন সাইনিং নীতি প্রয়োজন / Signing is restricted offline (§28)' });
  def('amend_rx', 'amend_rx', 'block', (s, p, ctx) => {
    need(p.pin === DEMO_PIN, 'Re-authentication failed (demo PIN 2468)');
    need(String(p.reason || '').trim(), 'Amendment reason required');
    const old = s.prescriptions[p.rxId];
    need(old && old.status === 'signed', 'Only an active signed prescription can be amended');
    need(old.prId === ctx.actorId, `Only the prescriber (${old.prId}) can amend`);
    need(!Object.values(old.fulfillment).some(q => q > 0), 'Already (partly) dispensed — cancel the remainder and issue a new prescription');
    const pr = s.practitioners[old.prId], at = iso();
    old.status = 'amended'; old.amendedAt = at;
    Object.values(s.pharmacyOrders).filter(o => o.rxId === old.id && !['cancelled', 'dispensed'].includes(o.status)).forEach(o => { releaseReservation(o); D.move('pharmacy', o, 'cancelled', at); });
    const items = (p.items || old.items).map(i => Object.assign({}, i));
    const rx = Object.assign(clone(old), { id: counter('RX'), version: old.version + 1, status: 'signed', items, fulfillment: {}, supersedes: old.id, qrRef: D.opaqueCode('RX'), createdAt: at, amendReason: p.reason });
    rx.signed = D.signPayload({ rxId: rx.id, version: rx.version, supersedes: old.id, patientId: rx.patientId, encounterId: rx.encounterId, prescriber: { id: pr.id, regRef: pr.regRef, facility: rx.facilityId }, items, issuedAt: at, reason: p.reason }, pr, at);
    s.prescriptions[rx.id] = rx;
    createPharmacyOrder(rx);
    passportAdd(rx.patientId, { kind: 'prescription', title: `Amended prescription (v${rx.version}, supersedes ${old.id})`, summary: items.map(i => `${i.name} × ${i.quantity}`).join(', '), classification: 'Verified clinical order', author: pr.name.en, source: rx.id, ref: rx.id });
    emit('PrescriptionSigned', { patientId: rx.patientId, rxId: rx.id, amended: true, supersedes: old.id, payloadHash: rx.signed.payloadHash });
    notify(rx.patientId, 'rx_signed', { ref: rx.id });
    return rx;
  });
  def('cancel_rx', 'cancel_rx', 'block', (s, p, ctx) => {
    need(p.pin === DEMO_PIN, 'Re-authentication failed (demo PIN 2468)');
    const rx = s.prescriptions[p.rxId];
    need(rx && rx.status === 'signed', 'Only an active prescription can be cancelled');
    need(rx.prId === ctx.actorId, `Only the prescriber (${rx.prId}) can cancel`);
    rx.status = 'cancelled'; rx.cancelReason = p.reason || 'Clinician cancellation';
    Object.values(s.pharmacyOrders).filter(o => o.rxId === rx.id && !['cancelled', 'dispensed'].includes(o.status)).forEach(o => { releaseReservation(o); D.move('pharmacy', o, 'cancelled', iso()); });
    return rx;
  });
  def('choose_pharmacy', 'choose_pharmacy', 'queue', (s, p) => {
    const rx = s.prescriptions[p.rxId];
    need(rx && rx.status === 'signed', 'Prescription not active');
    need(['PHA-SAV', 'PHA-PART'].includes(p.pharmacyId), 'Unknown pharmacy');
    if (rx.routing.pharmacyId === p.pharmacyId) return rx.routing;
    need(p.pharmacyId !== 'PHA-PART' || consentActive(rx.patientId, 'pharmacy'), 'Pharmacy-sharing consent is off');
    const cur = Object.values(s.pharmacyOrders).find(o => o.rxId === rx.id && !['cancelled', 'dispensed'].includes(o.status));
    need(!cur || ['sent', 'acknowledged', 'created'].includes(cur.status), 'Order already reserved — ask the pharmacy to cancel first');
    if (cur) D.move('pharmacy', cur, 'cancelled', iso());
    rx.routing.pharmacyId = p.pharmacyId;
    return createPharmacyOrder(rx);
  }, { resource: 'MedicationRequest', operation: 'update' });
  def('ack_critical', 'ack_critical', 'local', (s, p, ctx) => { const o = s.labOrders[p.labOrderId]; need(o && o.critical, 'No critical result'); o.critical.ackBy = ctx.actorId; o.critical.ackAt = iso(); return o.critical; });
  def('schedule_followup', 'schedule_followup', 'queue', (s, p, ctx) => { const t = { id: counter('TSK'), kind: 'followup', patientId: P(p.patientId).id, dueAt: iso(now() + (+p.days || 7) * DAY), status: 'scheduled', note: p.note || 'Clinician-approved follow-up', by: ctx.actorId }; s.tasks.push(t); return t; }, { resource: 'Task' });
  def('trigger_followup', 'trigger_followup', 'block', (s, p) => {
    const t = s.tasks.find(x => x.id === p.taskId);
    need(t && t.status === 'scheduled', 'No scheduled follow-up');
    t.status = 'due'; t.dueAt = iso();
    emit('FollowUpDue', { patientId: t.patientId, taskId: t.id });
    notify(t.patientId, 'followup_due', { ref: t.id }, ['push', 'sms', 'ivr']);
    return t;
  });
  def('followup_respond', 'followup_respond', 'queue', (s, p) => {
    const t = s.tasks.find(x => x.id === p.taskId);
    need(t && t.status === 'due', 'No follow-up is due');
    need(['better', 'same', 'worse'].includes(p.response), 'Unknown response');
    t.status = 'completed'; t.response = p.response; t.respondedAt = iso();
    passportAdd(t.patientId, { kind: 'followup', title: 'Follow-up response', summary: { better: 'Feeling better', same: 'No change', worse: 'Feeling worse' }[p.response], classification: 'Patient-reported', author: 'patient', source: t.id });
    if (p.response === 'worse') {
      const id = counter('TRI');
      s.triage[id] = { id, patientId: t.patientId, channel: 'followup', source: 'patient', text: 'Follow-up: patient reports feeling worse', extracted: { symptoms: [], durationDays: null, severity: 'moderate', confidence: 1 }, result: { level: 'urgent', pathway: 'nurse-review', reasons: ['Follow-up: worsening reported'], humanReview: true, bookingRequired: true, ruleSet: D.TRIAGE_RULESET }, status: 'awaiting_review', at: iso() };
    }
    return t;
  }, { resource: 'QuestionnaireResponse' });

  // Pharmacy (M16)
  const PO = id => { const o = S.st.pharmacyOrders[id]; need(o, 'Unknown pharmacy order'); return o; };
  def('pharmacy_ack', 'pharmacy_ack', 'block', (s, p) => D.move('pharmacy', PO(p.orderId), 'acknowledged', iso()));
  def('pharmacy_reserve', 'pharmacy_reserve', 'block', (s, p) => {
    const o = PO(p.orderId), inv = s.inventory[o.pharmacyId];
    if (inv) {
      const short = o.items.filter(i => !inv[i.code] || D.available(inv[i.code]) < i.qty - i.dispensed - i.reserved);
      if (short.length) { D.move('pharmacy', o, 'unavailable', iso()); o.unavailable = short.map(i => i.code); return o; }
      for (const i of o.items) { const q = i.qty - i.dispensed - i.reserved; if (q > 0) { inv[i.code].reserved += q; i.reserved += q; movement(o.pharmacyId, i.code, null, 'reserve', q, o.id); } }
      emit('StockReserved', { patientId: o.patientId, orderId: o.id, pharmacyId: o.pharmacyId, items: o.items.map(i => ({ code: i.code, qty: i.reserved })) }, { producer: 'inventory' });
      o.items.forEach(i => checkThreshold(o.pharmacyId, i.code));
    } else o.items.forEach(i => { i.reserved = i.qty - i.dispensed; });
    o.unavailable = null;
    return D.move('pharmacy', o, 'reserved', iso());
  });
  def('pharmacy_verify', 'pharmacy_verify', 'block', (s, p) => {
    const o = PO(p.orderId), rx = s.prescriptions[o.rxId];
    need(rx && rx.status === 'signed', 'Prescription is not active (amended / cancelled / expired)');
    need(D.verifySignature(rx.signed), 'ডিজিটাল স্বাক্ষর অবৈধ — দেবেন না / Digital signature INVALID — do not dispense');
    need(rx.expiresAt > now(), 'Prescription expired');
    o.signatureVerifiedAt = iso();
    return D.move('pharmacy', o, 'verified', iso());
  });
  def('dispense', 'dispense', 'block', (s, p, ctx) => {
    const o = PO(p.orderId);
    need(p.idemKey, 'Idempotency key required');
    if (o.dispenseKeys[p.idemKey]) { s.dupSuppressed.push({ kind: 'dispense', key: p.idemKey, ref: o.id, at: iso() }); return Object.assign({ duplicate: true }, o.dispenseKeys[p.idemKey]); }
    need(['verified', 'partially_dispensed'].includes(o.status), 'Verify the prescription signature before dispensing');
    const rx = s.prescriptions[o.rxId];
    need(rx.status === 'signed', 'Prescription no longer active');
    const inv = s.inventory[o.pharmacyId], today = dayStr(now()), lines = [];
    const qtys = p.qtys || Object.fromEntries(o.items.map(i => [i.code, i.qty - i.dispensed]));
    for (const [code, q0] of Object.entries(qtys)) {
      const q = +q0;
      if (!q) continue;
      D.fulfillmentCheck(rx, code, q); // centralised balance across every pharmacy
      const line = o.items.find(i => i.code === code);
      let alloc = [];
      if (inv && inv[code]) {
        const it = inv[code];
        need(D.available(it) + line.reserved >= q, `${code}: stock reserved for other orders`);
        alloc = D.fefo(it, q, today);
        for (const a of alloc) { it.batches.find(b => b.batch === a.batch).onHand -= a.qty; movement(o.pharmacyId, code, a.batch, 'dispense', -a.qty, o.id); }
        const fromRes = Math.min(line.reserved, q); it.reserved -= fromRes; line.reserved -= fromRes;
      }
      line.dispensed += q;
      rx.fulfillment[code] = (rx.fulfillment[code] || 0) + q;
      lines.push({ code, qty: q, batches: alloc });
    }
    need(lines.length, 'Nothing to dispense');
    D.move('pharmacy', o, o.items.every(i => i.dispensed >= i.qty) ? 'dispensed' : 'partially_dispensed', iso());
    const result = { orderId: o.id, lines, status: o.status, at: iso() };
    o.dispenseKeys[p.idemKey] = result;
    emit('MedicationDispensed', { patientId: o.patientId, orderId: o.id, pharmacyId: o.pharmacyId, lines: lines.map(l => ({ code: l.code, qty: l.qty })) }, inv ? { producer: 'pharmacy' } : { routes: ['pharmacy'], producer: 'partner-pharmacy' });
    if (inv) lines.forEach(l => checkThreshold(o.pharmacyId, l.code));
    passportAdd(o.patientId, { kind: 'dispense', title: o.status === 'dispensed' ? 'Medicine dispensed' : 'Medicine partially dispensed', summary: lines.map(l => `${s.catalog.meds[l.code].name} × ${l.qty}`).join(', '), classification: 'Verified fulfillment', author: ctx.actorId, source: o.pharmacyId, ref: o.id });
    notify(o.patientId, 'medicine_status', { ref: o.id + ':' + o.status }, ['push']);
    return result;
  });
  def('pharmacy_cancel', 'pharmacy_cancel', 'block', (s, p) => { const o = PO(p.orderId); releaseReservation(o); o.cancelReason = p.reason || 'Pharmacist cancellation'; return D.move('pharmacy', o, 'cancelled', iso()); });

  // Laboratory (M15)
  const LO = id => { const o = S.st.labOrders[id]; need(o, 'Unknown lab order'); return o; };
  def('lab_ack', 'lab_ack', 'block', (s, p) => D.move('lab', LO(p.labOrderId), 'acknowledged', iso()));
  def('lab_collect', 'lab_collect', 'block', (s, p) => { const o = LO(p.labOrderId); o.specimenId = D.uid('SP'); o.specimenType = p.specimenType || 'Venous blood (demo)'; return D.move('lab', o, 'specimen_collected', iso()); });
  def('lab_process', 'lab_process', 'block', (s, p) => D.move('lab', LO(p.labOrderId), 'processing', iso()));
  function labResults(o, values) {
    const s = S.st;
    return o.tests.map(code => {
      const t = s.catalog.labs[code];
      if (t.narrative) return { code, name: t.name, value: String((values && values[code]) || 'No abnormality detected (demo narrative)').slice(0, 200), unit: null, range: '—', flag: 'N' };
      const v = +(values || {})[code];
      need(values && values[code] !== '' && Number.isFinite(v), `${t.name}: numeric result required`);
      const flag = (t.critHigh !== undefined && v >= t.critHigh) || (t.critLow !== undefined && v <= t.critLow) ? 'critical' : v > t.high ? 'H' : v < t.low ? 'L' : 'N';
      return { code, name: t.name, value: v, unit: t.unit, range: `${t.low}–${t.high}`, flag };
    });
  }
  def('lab_enter_result', 'lab_enter_result', 'block', (s, p) => { const o = LO(p.labOrderId); o.results = labResults(o, p.values); return D.move('lab', o, 'resulted', iso()); });
  def('lab_validate', 'lab_validate', 'block', (s, p, ctx) => { const o = LO(p.labOrderId); o.validatedBy = ctx.actorId; return D.move('lab', o, 'validated', iso()); });
  def('lab_release', 'lab_release', 'block', (s, p) => { const o = LO(p.labOrderId); D.move('lab', o, 'released', iso()); o.reportId = o.id + '-R1'; publishLab(o, false); return o; });
  def('lab_correct', 'lab_correct', 'block', (s, p) => {
    const o = LO(p.labOrderId);
    need(String(p.reason || '').trim(), 'Correction reason required');
    const results = labResults(o, p.values);
    o.versions.push({ version: o.version, results: o.results, at: iso() });
    o.version++; o.results = results; o.correctionReason = p.reason;
    D.move('lab', o, 'corrected', iso());
    publishLab(o, true);
    return o;
  });

  // Referral (M14)
  const RF = id => { const r = S.st.referrals[id]; need(r, 'Unknown referral'); return r; };
  def('referral_accept', 'referral_accept', 'block', (s, p) => {
    const r = RF(p.refId), fac = s.facilities[r.to];
    let when = +p.when;
    if (!when) { const d = new Date(now() + DAY); d.setHours(10, 0, 0, 0); when = d.getTime(); }
    D.move('referral', r, 'accepted', iso()); r.version++;
    const k = fac.code + 'REF', ts = s.tokenSeq; ts[k] = (ts[k] || 0) + 1;
    r.slot = when; r.token = `${fac.code}-REF-${String(ts[k]).padStart(3, '0')}`; r.acceptedAt = iso();
    emit('ReferralAccepted', { patientId: r.patientId, referralId: r.id, to: r.to });
    notify(r.patientId, 'referral_accepted', { facility: fac.name, when, token: r.token, ref: r.id });
    return r;
  });
  def('referral_redirect', 'referral_redirect', 'block', (s, p) => {
    const r = RF(p.refId);
    need(String(p.reason || '').trim(), 'Redirect reason required');
    need(p.to && p.to !== r.to && p.to !== r.from && s.facilities[p.to], 'Choose another receiving hospital');
    D.move('referral', r, 'redirected', iso());
    r.redirects.push({ from: r.to, to: p.to, reason: p.reason, at: iso() });
    r.to = p.to; r.version++;
    D.move('referral', r, 'sent', iso());
    return r;
  });
  def('referral_checkin', 'referral_checkin', 'block', (s, p) => {
    const chk = D.checkReferralCode(p.code, s.referrals, now());
    need(chk.ok, chk.msg);
    const r = chk.ref, pt = P(r.patientId);
    need(r.to === p.facilityId, 'This referral is addressed to another facility');
    need(pt.healthId && pt.healthId.slice(-4) === String(p.last4 || '').trim(), 'Identity match failed (Health ID last 4 digits)');
    D.move('referral', r, 'checked_in', iso()); r.version++; r.checkedInAt = iso();
    return r;
  });
  def('referral_start_care', 'referral_start_care', 'block', (s, p) => { const r = RF(p.refId); r.version++; return D.move('referral', r, 'in_care', iso()); });
  def('referral_outcome', 'referral_outcome', 'block', (s, p) => {
    const r = RF(p.refId);
    need(['completed', 'follow_up_required'].includes(p.outcome), 'Choose an outcome');
    need(String(p.counterNote || '').trim(), 'Counter-referral (return plan) note is required');
    D.move('referral', r, p.outcome, iso());
    r.outcome = p.outcome; r.counterNote = String(p.counterNote).slice(0, 600);
    D.move('referral', r, 'closed', iso()); r.version++; r.closedAt = iso();
    passportAdd(r.patientId, { kind: 'referral', title: 'Referral outcome', summary: `${p.outcome === 'completed' ? 'Completed' : 'Follow-up required'} at ${s.facilities[r.to].name.en}: ${r.counterNote}`, classification: 'Clinically reviewed', author: s.facilities[r.to].name.en, source: r.id, ref: r.id, facilityId: r.to });
    emit('ReferralCompleted', { patientId: r.patientId, referralId: r.id, outcome: p.outcome });
    notify(r.patientId, 'referral_closed', { ref: r.id });
    const referrer = (s.encounters[r.encounterId] || {}).prId; // closed loop: the counter-referral reaches the referring clinician
    if (referrer) s.staffInbox.push({ id: counter('INB'), to: 'doctor', prId: referrer, at: iso(), text: `Counter-referral for ${r.patientId} (${r.id}): ${p.outcome === 'completed' ? 'completed' : 'follow-up required'} — ${r.counterNote.slice(0, 120)}`, ref: r.id });
    if (p.outcome === 'follow_up_required') s.tasks.push({ id: counter('TSK'), kind: 'followup', patientId: r.patientId, dueAt: iso(now() + 14 * DAY), status: 'scheduled', note: 'Follow-up requested by receiving facility', by: r.to });
    return r;
  });

  // IoT remote monitoring (M19)
  def('pair_device', 'pair_device', 'local', (s, p) => { const d = s.devices[p.deviceId]; need(d && d.validated, 'Only validated devices can be paired'); d.paired = { patientId: p.patientId, at: iso() }; return d; });
  def('device_observation', 'device_observation', 'queue', (s, p, ctx) => {
    const pt = P(p.patientId), dev = p.deviceId ? s.devices[p.deviceId] : null, k = KINDS[p.kind];
    if (p.deviceId) need(dev && dev.validated, 'Unknown or unvalidated device');
    need(k, 'Unknown measurement type');
    const value = p.kind === 'bp' ? { sys: +p.sys, dia: +p.dia } : +p.value;
    const nums = p.kind === 'bp' ? [value.sys, value.dia] : [value];
    need(nums.every(Number.isFinite), 'Numeric value required');
    let quality = 'ok';
    if (!nums.every((v, i) => v >= k.range[i][0] && v <= k.range[i][1])) quality = 'implausible — repeat';
    else if (dev && dev.calibrationValidUntil < dayStr(now())) quality = 'calibration due';
    const o = { id: counter('OBS'), patientId: pt.id, code: p.kind, label: k.label, value, unit: k.unit, source: dev ? 'device' : ctx.role === 'operator' ? 'operator-manual' : 'patient-manual', deviceId: dev ? dev.id : null, at: p.at || iso(), quality, capturedOffline: !!ctx.fromSync };
    s.observations.push(o);
    passportAdd(pt.id, { kind: 'observation', title: k.label + (dev ? ' (device)' : ' (manual entry)'), summary: fmtObs(o) + (quality !== 'ok' ? ` — ${quality}` : ''), classification: 'Source-tagged observation', author: o.source, source: dev ? dev.id : 'manual', ref: o.id });
    emit('DeviceObservationRecorded', { patientId: pt.id, observationId: o.id, source: o.source, quality });
    return o;
  }, { resource: 'Observation' });

  // Operator-assisted service (M08)
  def('register_patient', 'register_patient', 'queue', (s, p, ctx) => {
    const name = String(p.nameBn || '').trim();
    need(name.length >= 2, 'Name is required');
    need(/^DEMO-01\d{9}$/.test(p.phone || ''), 'Synthetic number only (DEMO-01XXXXXXXXX)');
    const mode = p.mode || 'standard';
    if (p.nid) need(/^DEMO-NID-\d{4}$/.test(p.nid), 'Synthetic NID only (DEMO-NID-0000)');
    need(p.consentAttested === true || p.consentAttested === 'on' || mode === 'emergency', 'Read the Bangla consent script and record verbal consent');
    const shared = Object.values(s.patients).filter(x => x.phone === p.phone);
    need(!shared.length || p.sharedPhoneReviewed, `Phone already used by ${shared.map(x => x.id).join(', ')} — confirm a separate profile (shared-phone privacy)`);
    // verify before enrolling: a duplicate is recorded for MPI review and nothing is enrolled
    const pt = newPatient('NEW-REGISTRATION', { nameBn: name, nameEn: p.nameEn || name, sex: p.sex || 'U', dob: p.dob || null, phone: p.phone }, { channel: 'operator', guardianId: p.guardianId || null, registrationMode: mode, otpVerified: true });
    if (mode === 'standard' && p.nid) {
      const r = verifyNidCore(pt, p.nid, p.dob);
      if (r === 'duplicate') throw keepErr('Possible duplicate identity — sent to MPI review, not enrolled');
      if (r !== 'verified' && r !== 'pending') { pt.idStatus = 'provisional'; pt.provisionalReason = 'nid_not_matched'; }
    } else { pt.idStatus = 'provisional'; pt.provisionalReason = mode === 'standard' ? 'no_nid' : mode; }
    const id = pt.id = 'DEMO-' + String(++s.patientSeq).padStart(3, '0');
    s.nidLog.filter(l => l.patientId === 'NEW-REGISTRATION').forEach(l => { l.patientId = id; });
    s.patients[id] = pt;
    if (mode !== 'emergency') giveConsentCore(id, {}, 'verbal-operator', ctx.actorId);
    if (pt.idStatus !== 'pending_nid') activateCore(pt);
    if (p.wqId) { const w = s.workqueue.find(x => x.id === p.wqId); if (w) { w.status = 'done'; w.patientId = id; } }
    return pt;
  }, { resource: 'Patient' });
  def('update_demographics', 'update_demographics', 'queue', (s, p) => {
    const pt = P(p.patientId);
    if (p.baseVersion !== undefined && p.baseVersion !== null && +p.baseVersion !== pt.version) throw conflictErr('demographic_update', `Registry record is now v${pt.version}; this edit was based on v${p.baseVersion}`);
    pt.address = Object.assign({}, pt.address, { union: String(p.union || pt.address.union).slice(0, 80) });
    pt.version++;
    return pt;
  }, { resource: 'Patient', operation: 'update' });
  def('request_callback', 'request_callback', 'queue', (s, p, ctx) => {
    const c = { id: counter('CB'), patientId: p.patientId || null, phone: p.phone || (p.patientId && s.patients[p.patientId] ? s.patients[p.patientId].phone : 'unknown'), reason: String(p.reason || 'সহায়তা').slice(0, 200), channel: p.channel || ctx.channel || 'app', status: 'open', at: iso() };
    s.callbacks.push(c);
    if (p.patientId) notify(p.patientId, 'callback', { ref: c.id }, ['sms']);
    return c;
  }, { resource: 'CommunicationRequest' });
  def('resolve_callback', 'resolve_callback', 'block', (s, p) => { const c = s.callbacks.find(x => x.id === p.id); need(c, 'Unknown callback'); c.status = 'done'; c.note = p.note || 'Called back'; c.doneAt = iso(); return c; });

  // Inventory & supply chain (M17, M18)
  const INV = (f, c) => { const it = S.st.inventory[f] && S.st.inventory[f][c]; need(it, 'Unknown stock item'); return it; };
  const BATCH = (it, b) => { const x = it.batches.find(y => y.batch === b); need(x, 'Unknown batch'); return x; };
  def('inv_adjust', 'inv_adjust', 'block', (s, p) => {
    const it = INV(p.facilityId, p.code), b = BATCH(it, p.batch), q = Math.trunc(+p.qty);
    need(q && String(p.reason || '').trim(), 'Quantity and reason required');
    need(b.onHand + q >= b.quarantined && b.onHand + q >= 0, 'Adjustment would make stock negative');
    b.onHand += q; movement(p.facilityId, p.code, p.batch, 'adjust', q, p.reason);
    checkThreshold(p.facilityId, p.code);
    return b;
  });
  def('inv_quarantine', 'inv_quarantine', 'block', (s, p) => {
    const it = INV(p.facilityId, p.code), b = BATCH(it, p.batch), q = Math.trunc(+p.qty);
    need(q > 0 && String(p.reason || '').trim(), 'Quantity and reason (damaged / recall / expired) required');
    need(b.quarantined + q <= b.onHand, 'Cannot quarantine more than on hand');
    b.quarantined += q; movement(p.facilityId, p.code, p.batch, 'quarantine', -q, p.reason);
    checkThreshold(p.facilityId, p.code);
    return b;
  });
  def('inv_count', 'inv_count', 'block', (s, p) => {
    const it = INV(p.facilityId, p.code), b = BATCH(it, p.batch), counted = Math.trunc(+p.counted);
    need(counted >= 0 && counted >= b.quarantined, 'Counted quantity is invalid');
    const variance = counted - b.onHand;
    b.onHand = counted; it.lastVerifiedAt = iso();
    movement(p.facilityId, p.code, p.batch, 'count', variance, 'Physical count reconciliation');
    checkThreshold(p.facilityId, p.code);
    return { variance };
  });
  def('inv_requisition', 'inv_requisition', 'block', (s, p) => {
    const it = INV(p.facilityId, p.code), qty = Math.trunc(+p.qty || D.suggestReorder(it));
    need(qty > 0, 'Requisition quantity must be positive');
    const r = { id: counter('REQ'), facilityId: p.facilityId, code: p.code, qty, status: 'raised', at: iso() };
    s.requisitions.push(r);
    s.alerts.filter(a => a.facilityId === p.facilityId && a.code === p.code && a.status === 'open').forEach(a => { a.status = 'requisitioned'; a.reqId = r.id; });
    emit('RequisitionRaised', { facilityId: p.facilityId, reqId: r.id, code: p.code, qty }, { producer: 'inventory' });
    return r;
  });
  def('inv_dispatch', 'inv_dispatch', 'block', (s, p) => {
    const r = s.requisitions.find(x => x.id === p.reqId);
    need(r && r.status === 'raised', 'No raised requisition');
    const wh = INV('WH-CMSD', r.code), alloc = D.fefo(wh, r.qty, dayStr(now()));
    for (const a of alloc) { BATCH(wh, a.batch).onHand -= a.qty; movement('WH-CMSD', r.code, a.batch, 'transfer_out', -a.qty, r.id); }
    r.status = 'dispatched'; r.batches = alloc; r.dispatchedAt = iso();
    INV(r.facilityId, r.code).incoming += r.qty;
    return r;
  });
  def('inv_receive', 'inv_receive', 'block', (s, p) => {
    const r = s.requisitions.find(x => x.id === p.reqId);
    need(r && r.status === 'dispatched', 'Requisition not dispatched yet');
    const it = INV(r.facilityId, r.code);
    for (const a of r.batches) {
      const b = it.batches.find(x => x.batch === a.batch);
      if (b) b.onHand += a.qty; else it.batches.push({ batch: a.batch, expiry: a.expiry, onHand: a.qty, quarantined: 0 });
      movement(r.facilityId, r.code, a.batch, 'receive', a.qty, r.id);
    }
    it.incoming -= r.qty; r.status = 'received'; r.receivedAt = iso();
    if (D.stockStatus(it) === 'ok') { it.alertOpen = false; s.alerts.filter(a => a.facilityId === r.facilityId && a.code === r.code && a.status !== 'closed').forEach(a => { a.status = 'closed'; }); }
    return r;
  });

  // Integration, reporting, governance (M22–M30)
  def('adapter_toggle', 'adapter_toggle', 'local', (s, p) => { const a = s.adapters[p.id]; need(a, 'Unknown adapter'); a.up = !!p.up; return a; });
  def('replay_dlq', 'replay_dlq', 'block', (s, p) => {
    const list = s.deliveries.filter(d => d.status === 'dead_letter' && (!p.id || d.id === p.id));
    need(list.length, 'Dead-letter queue is empty');
    list.forEach(d => Object.assign(d, { status: 'pending', attempts: 0, nextAttemptAt: now(), replayed: true }));
    return list.length;
  });
  def('import_openmrs', 'import_openmrs', 'block', (s, p) => {
    const pid = s.patients['DEMO-001'] ? 'DEMO-001' : 'DEMO-002', pt = P(pid);
    const src = { system: 'OpenMRS (synthetic facility record)', encounter: 'OMRS-ENC-' + digits(5), patientHealthId: pt.healthId, obs: [{ local: 'BP-SYS', value: 134 }, { local: 'BP-DIA', value: 84 }, { local: 'LOCAL-KOSTO', value: 'kosto' }] };
    const MAP = { 'BP-SYS': 'DEMO-LOINC-8480 (systolic)', 'BP-DIA': 'DEMO-LOINC-8462 (diastolic)' };
    const unmapped = src.obs.filter(o => !MAP[o.local]);
    unmapped.forEach(o => s.termReview.push({ id: counter('TRM'), local: o.local, value: o.value, source: src.system, at: iso(), status: 'review' }));
    const stages = [
      ['OpenMRS or local EMR', 'Synthetic encounter ' + src.encounter], ['Source adapter', 'FHIR2 module / REST (simulated)'], ['Durable ingestion queue', 'Enqueued with checksum'],
      ['Identity resolution', `Matched ${pid} by Health ID`], ['Terminology mapping', `${src.obs.length - unmapped.length} mapped, ${unmapped.length} to review queue (AI does not guess codes)`],
      ['FHIR transformation', 'Observation × ' + (src.obs.length - unmapped.length)], ['Profile validation', 'Pass (demo profile)'], ['FHIR repository', 'Stored with provenance'],
      ['Approved clinical exchange', 'Queued to DGHS adapter'], ['Indicator aggregation', 'Counted in monthly indicators'], ['DHIS2 adapter', 'Included in next aggregate report'],
      ['Validation exception queue', unmapped.length ? unmapped.length + ' exception(s)' : 'None'], ['Delivery acknowledgement', 'Pending (see delivery queue)'], ['Reconciliation', 'Scheduled nightly (simulated)'],
    ];
    s.pipelineRuns.push({ id: counter('PIPE'), at: iso(), patientId: pid, stages });
    passportAdd(pid, { kind: 'external', title: 'OpenMRS encounter (imported)', summary: 'BP 134/84 mmHg (external source) — awaiting clinician review', classification: 'Unverified source', author: src.system, source: src.encounter });
    emit('ExternalRecordImported', { patientId: pid, source: 'openmrs', encounter: src.encounter }, { routes: ['dghs'] });
    return { stages, unmapped: unmapped.length };
  });
  def('prepare_dhis2', 'prepare_dhis2', 'queue', (s, p) => {
    const agg = aggregates(), period = p.period || dayStr(now()).slice(0, 7).replace('-', '');
    const rows = [['consultations', agg.consultations], ['telemedicine', agg.telemedicine], ['referrals_closed', agg.referralsClosed], ['dispensed_orders', agg.dispensedOrders], ['stock_alerts', agg.stockAlerts]];
    const report = { id: counter('DHIS'), period, at: iso(), status: 'queued',
      measureReport: { resourceType: 'MeasureReport', status: 'complete', type: 'summary', period: { start: period.slice(0, 4) + '-' + period.slice(4) + '-01' }, group: rows.map(([k, v]) => ({ code: { text: k }, measureScore: { value: v } })) },
      dataValueSet: { dataValues: rows.map(([k, v]) => ({ orgUnit: 'UNMAPPED-ORGUNIT', dataElement: 'UNMAPPED-' + k.toUpperCase(), period, value: String(v) })) },
      note: 'Placeholder UIDs — approved DHIS2 metadata mapping required before any real submission' };
    s.dhis2Reports.push(report);
    emit('DhisReportPrepared', { reportId: report.id, period }, { producer: 'reporting' });
    return report;
  }, { resource: 'MeasureReport' });
  def('pull_dhis2_metadata', 'pull_dhis2_metadata', 'block', (s) => { s.dhis2Meta = { at: iso(), orgUnits: ['Savar UHC (placeholder UID)', 'District Hospital (placeholder UID)'], periods: ['Monthly'], indicators: 5, note: 'Simulated pull — no real DHIS2 call' }; return s.dhis2Meta; });
  def('sync_resolve', 'sync_resolve', 'block', (s, p, ctx) => {
    const c = s.conflicts.find(x => x.id === p.conflictId);
    need(c && c.status === 'open', 'No open conflict');
    need(p.resolution !== 'alternative_slot' || c.type === 'booking_collision', 'Alternative slot applies only to booking collisions');
    need(p.resolution !== 'reapply' || (c.opType && A[c.opType]), 'Nothing to re-apply for this conflict');
    if (p.resolution === 'alternative_slot') {
      const old = s.slots[c.payload.slotId];
      const alt = Object.values(s.slots).filter(x => x.prId === old.prId && x.mode === old.mode && x.status === 'free' && x.start > now()).sort((a, b) => a.start - b.start)[0];
      need(alt, 'No alternative slot available');
      const r = A.book.run(s, Object.assign({}, c.payload, { slotId: alt.id, idemKey: c.payload.idemKey + '-ALT', holdKey: undefined }), Object.assign({}, ctx, { fromSync: true }));
      c.resolution = `Booked alternative slot ${alt.id} (${r.token})`;
    } else if (p.resolution === 'reapply') {
      const rerun = Object.assign({}, c.payload, { baseVersion: undefined });
      A[c.opType].run(s, rerun, Object.assign({}, ctx, { fromSync: true }));
      c.resolution = 'Authorised reviewer re-applied the local change on the current version (previous version preserved)';
    } else c.resolution = p.resolution === 'keep_server' ? 'Kept authoritative/server version; local change discarded (kept in audit)' : 'Sent for authorised review';
    c.status = 'resolved'; c.resolvedAt = iso();
    return c;
  });
  def('ai_toggle', 'ai_toggle', 'local', (s, p) => { s.prefs.aiDown = !!p.down; return s.prefs.aiDown; });
  def('model_promote', 'model_promote', 'local', (s, p) => {
    const m = s.models.find(x => x.id === p.id), ladder = ['shadow', 'restricted', 'approved-for-demo'];
    need(m, 'Unknown model');
    const i = ladder.indexOf(m.status);
    need(i >= 0 && i < ladder.length - 1, 'Already at the highest demo stage');
    m.status = ladder[i + 1]; m.note = 'Promotion requires Clinical Safety Board sign-off (simulated)';
    return m;
  });
  def('model_rollback', 'model_rollback', 'local', (s, p) => { const m = s.models.find(x => x.id === p.id); need(m && m.prev, 'No previous approved version'); [m.version, m.prev] = [m.prev, m.version]; m.status = 'restricted'; m.note = 'Rolled back to previous approved version'; return m; });
  def('review_requirement', 'review_requirement', 'local', (s, p) => { s.reviews[p.rid] = !!p.checked; return s.reviews[p.rid]; });

  /* ---------------- dispatcher ---------------- */
  function act(name, payload, ctx) {
    payload = payload || {}; ctx = ctx || {};
    const d = A[name];
    if (!d) throw new Error('Unknown action ' + name);
    const role = ctx.role || 'patient', s = S.st, actor = ctx.actorId || ACTOR[role] || role;
    const dec = D.can(role, d.perm, d.abac ? d.abac(s, payload) : {});
    const entity = payload.patientId || payload.encId || payload.orderId || payload.labOrderId || payload.refId || payload.apptId || payload.rxId || payload.docId || payload.slotId || payload.reqId || payload.code || payload.id || '-';
    if (!dec.allow) { audit(role, name, entity, 'denied', dec.reason, actor); save(); return { ok: false, denied: true, reason: dec.reason }; }
    // USSD/IVR/SMS sessions run on the telecom gateway → backend, so the app device being offline does not affect them (§11)
    const telecom = ['ussd', 'ivr', 'sms'].includes(ctx.channel);
    if (s.net === 'offline' && !ctx.fromSync && !telecom && d.offline !== 'local') {
      if (d.offline === 'queue') {
        const env = D.envelope({ opType: name, resourceType: d.resource, resourceId: String(entity), operation: d.operation, baseVersion: payload.baseVersion === undefined ? null : payload.baseVersion, payload, deviceId: s.deviceId, localSequence: ++s.seq, at: now(), ctx: { role, channel: ctx.channel || null, actorId: actor } });
        let preview = null;
        try { preview = d.preview ? d.preview(s, payload) : null; } catch (e) { /* preview is best-effort */ }
        s.outbox.push(env);
        audit(role, name, entity, 'queued-offline', 'operationId ' + env.operationId, actor);
        save();
        return { ok: true, queued: true, envelope: env, preview };
      }
      const reason = d.offlineMsg || 'এই কাজে সংযোগ প্রয়োজন / This action needs a connection';
      audit(role, name, entity, 'blocked-offline', reason, actor); save();
      return { ok: false, offline: true, reason };
    }
    const snap = JSON.stringify(s);
    try {
      const result = d.run(s, payload, Object.assign({}, ctx, { role, actorId: actor }));
      audit(role, name, entity, result && result.duplicate ? 'duplicate-suppressed' : 'success', dec.reason, actor);
      save();
      return { ok: true, result };
    } catch (e) {
      if (!e.keep) S.st = JSON.parse(snap); // transaction rollback
      audit(role, name, entity, e.conflict ? 'conflict' : 'error', e.message, actor);
      save();
      return { ok: false, error: e.message, conflict: e.conflict || null };
    }
  }

  /* ---------------- delta sync ---------------- */
  function setNet(status) {
    S.st.net = status === 'offline' ? 'offline' : 'online';
    save();
    return S.st.net === 'online' ? sync() : null;
  }
  function sync() {
    if (S.st.net !== 'online') return { ok: false, reason: 'offline' };
    const res = { applied: 0, duplicates: 0, conflicts: 0, rejected: 0, pulled: S.st.events.length - S.st.cursor };
    S.st.cursor = S.st.events.length; // pull: server delta since the last acknowledged cursor
    const ids = S.st.outbox.filter(e => e.syncStatus === 'pending').map(e => e.operationId);
    for (const id of ids) {
      const env0 = S.st.outbox.find(e => e.operationId === id && e.syncStatus === 'pending');
      if (!env0) continue;
      if (S.st.acks.some(a => a.operationId === id && a.result === 'applied')) {
        env0.syncStatus = 'acknowledged';
        S.st.acks.push({ operationId: id, opType: env0.opType, result: 'duplicate', note: 'Idempotency: already applied — not applied twice', at: iso() });
        res.duplicates++; continue;
      }
      const r = act(env0.opType, env0.payload, Object.assign({}, env0.ctx, { fromSync: true }));
      const env = S.st.outbox.find(e => e.operationId === id && e.syncStatus === 'pending') || env0; // state may have rolled back
      if (r.ok) {
        env.syncStatus = 'acknowledged';
        S.st.acks.push({ operationId: id, opType: env.opType, result: r.result && r.result.duplicate ? 'duplicate' : 'applied', serverRef: r.result && r.result.id, at: iso() });
        if (r.result && r.result.duplicate) res.duplicates++; else res.applied++;
      } else {
        const type = r.conflict || 'rejected_operation';
        env.syncStatus = r.conflict ? 'conflict' : 'rejected';
        S.st.conflicts.push({ id: counter('CF'), type, operationId: id, opType: env.opType, detail: r.error || r.reason, policy: r.conflict ? D.conflictPolicy(type) : 'Manual resolution queue', status: 'open', at: iso(), payload: env.payload });
        S.st.acks.push({ operationId: id, opType: env.opType, result: r.conflict ? 'conflict' : 'rejected', note: r.error || r.reason, at: iso() });
        emit('SyncConflictDetected', { operationId: id, type }, { producer: 'sync' });
        if (r.conflict) res.conflicts++; else res.rejected++;
      }
    }
    save();
    return Object.assign({ ok: true }, res);
  }
  function simulateServerChange() {
    const s = S.st, made = [];
    for (const env of s.outbox.filter(e => e.syncStatus === 'pending')) {
      const p = env.payload;
      if (env.opType === 'book' && s.slots[p.slotId] && s.slots[p.slotId].status === 'free') { const sl = s.slots[p.slotId]; sl.status = 'booked'; sl.apptId = 'OTHER-PATIENT (server-side)'; made.push(`Another patient booked ${sl.id} on the server`); }
      if (env.opType === 'update_demographics' && s.patients[p.patientId] && s.patients[p.patientId].version === +p.baseVersion) { const pt = s.patients[p.patientId]; pt.version++; pt.address.union = 'রেজিস্ট্রি হালনাগাদ (ডেমো)'; made.push(`Registry updated ${pt.id} to v${pt.version}`); }
      if (env.opType === 'write_notes' && s.encounters[p.encId] && s.encounters[p.encId].notesVersion === p.baseVersion) { const e = s.encounters[p.encId]; e.noteHistory.push({ version: e.notesVersion, notes: e.notes, at: iso() }); e.notes = Object.assign({}, e.notes, { exam: (e.notes.exam || '') + ' [edit by another clinician — demo]' }); e.notesVersion++; made.push(`Another clinician edited ${e.id} notes`); }
    }
    save();
    return made;
  }
  function simulateDuplicateRetry() {
    const s = S.st, last = [...s.acks].reverse().find(a => a.result === 'applied');
    if (!last) return null;
    const env = s.outbox.find(e => e.operationId === last.operationId);
    if (!env) return null;
    s.outbox.push(Object.assign(clone(env), { syncStatus: 'pending', retried: true }));
    save();
    return s.net === 'online' ? sync() : { queued: true };
  }

  /* ---------------- integration delivery worker (simulated) ---------------- */
  function onAck(d) {
    const s = S.st;
    const refId = d.ref.orderId || d.ref.reqId;
    if (d.adapter === 'cmsd' && refId) s.movements.forEach(m => { if (m.integration === 'pending' && m.ref === refId) m.integration = 'acked (simulated)'; });
    if (d.adapter === 'dhis2') s.dhis2Reports.forEach(r => { if (r.id === d.ref.reportId) { r.status = 'acknowledged (simulated)'; r.ackId = d.ackId; } });
    if (d.adapter === 'healthid' && s.patients[d.ref.patientId]) s.patients[d.ref.patientId].healthIdSynced = true;
  }
  function processDeliveries(force) {
    const s = S.st, t = now();
    let changed = false;
    for (const d of s.deliveries) {
      if (!['pending', 'retrying'].includes(d.status) || (!force && d.nextAttemptAt > t)) continue;
      const ad = s.adapters[d.adapter];
      d.attempts++; changed = true;
      if (ad.up) { d.status = 'acked'; d.ackId = 'SIM-ACK-' + D.hex(D.rnd(4)).toUpperCase(); d.ackedAt = iso(); d.lastError = null; ad.lastAckAt = d.ackedAt; onAck(d); }
      else if (d.attempts >= MAX_ATTEMPTS) { d.status = 'dead_letter'; d.lastError = '503 (simulated outage) — moved to dead-letter queue'; }
      else { d.status = 'retrying'; d.lastError = '503 (simulated outage)'; d.nextAttemptAt = t + BACKOFF_MS * 2 ** (d.attempts - 1); }
    }
    return changed;
  }
  function tick() {
    let changed = releaseExpiredHolds();
    if (processDeliveries(false)) changed = true;
    if (changed) save();
    return changed;
  }

  /* ---------------- read models ---------------- */
  function aggregates() {
    const s = S.st, enc = Object.values(s.encounters).filter(e => e.status === 'completed');
    const refs = Object.values(s.referrals);
    return {
      consultations: enc.length, telemedicine: enc.filter(e => e.mode === 'video').length, inPerson: enc.filter(e => e.mode !== 'video').length,
      referralsTotal: refs.length, referralsClosed: refs.filter(r => r.status === 'closed').length,
      dispensedOrders: Object.values(s.pharmacyOrders).filter(o => ['dispensed', 'partially_dispensed'].includes(o.status)).length,
      stockAlerts: s.alerts.filter(a => a.status !== 'closed').length, appointments: Object.values(s.appointments).length,
      syncApplied: s.acks.filter(a => a.result === 'applied').length, syncTotal: s.acks.filter(a => a.result !== 'duplicate').length,
      deliveriesAcked: s.deliveries.filter(d => d.status === 'acked').length, deliveriesTotal: s.deliveries.length,
      followupsCompleted: s.tasks.filter(t => t.status === 'completed').length,
      channels: Object.values(s.appointments).reduce((m, a) => { m[a.channel] = (m[a.channel] || 0) + 1; return m; }, {}),
    };
  }
  function history() {
    const out = [], end = new Date(now()); end.setDate(1);
    for (let i = 24; i >= 1; i--) {
      const d = new Date(end.getFullYear(), end.getMonth() - i, 1), m = d.getMonth() + 1;
      const season = [0, 0.6, 0.7, 0.9, 1.1, 1.4, 1.9, 2.1, 2.0, 1.6, 1.1, 0.8, 0.6][m];
      const rain = Math.round([0, 8, 20, 50, 120, 260, 420, 460, 380, 300, 160, 30, 10][m] * (1 + 0.15 * Math.sin(i * 1.7)));
      out.push({ period: `${d.getFullYear()}-${pad(m)}`, fever: Math.round(160 * season * (1 + 0.04 * (24 - i) / 12) + 18 * Math.sin(i * 2.3)), diarrhoea: Math.round(90 * (0.7 + 0.5 * season) + 10 * Math.cos(i * 1.3)), rain });
    }
    return out;
  }
  function patientBundle(pid) {
    const s = S.st, F = D.fhir, pt = s.patients[pid];
    if (!pt) return null;
    const res = [F.patient(pt)];
    s.consents.filter(c => c.patientId === pid).forEach(c => res.push(F.consent(c)));
    Object.values(s.appointments).filter(a => a.patientId === pid).forEach(a => res.push(F.appointment(a)));
    Object.values(s.encounters).filter(e => e.patientId === pid).forEach(e => res.push(F.encounter(e)));
    s.observations.filter(o => o.patientId === pid).forEach(o => res.push(F.observation(o)));
    Object.values(s.prescriptions).filter(r => r.patientId === pid).forEach(r => r.items.forEach((it, i) => res.push(F.medicationRequest(r, it, i))));
    Object.values(s.labOrders).filter(l => l.patientId === pid).forEach(l => { res.push(F.serviceRequest(l.id, pid, l.encounterId, l.tests.join(','), 'Lab order', 'laboratory')); if (l.results.length) res.push(F.diagnosticReport(l, l.results)); });
    Object.values(s.referrals).filter(r => r.patientId === pid).forEach(r => { res.push(F.serviceRequest(r.id + '-SR', pid, r.encounterId, r.specialty, 'Referral', 'referral')); res.push(F.task(r)); });
    return F.bundle('collection', res);
  }
  function status() {
    const s = S.st, pending = s.outbox.filter(e => e.syncStatus === 'pending').length, conflicts = s.conflicts.filter(c => c.status === 'open').length;
    return { net: s.net, pending, conflicts, label: s.net === 'offline' ? 'offline' : conflicts ? 'conflict' : pending ? 'pending' : 'online' };
  }

  /* ---------------- scripted 15-step journey (§68) ---------------- */
  const must = r => { if (!r.ok) throw new Error(r.error || r.reason || 'step failed'); return r.result; };
  const lastOtp = phone => { const m = [...S.st.sms].reverse().find(x => x.to === phone && /\d{6}/.test(x.textEn)); return m && m.textEn.match(/(\d{6})/)[1]; };
  const P1 = 'DEMO-001';
  const t1 = () => latestTriage(P1);
  const appt1 = () => Object.values(S.st.appointments).filter(a => a.patientId === P1).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
  const enc1 = () => { const a = appt1(); return a && a.encounterId ? S.st.encounters[a.encounterId] : null; };
  const rx1 = () => Object.values(S.st.prescriptions).find(r => r.patientId === P1 && r.status === 'signed');
  const JOURNEY = [
    { n: 1, view: 'patient', title: 'Patient registration & simulated NID verification', bn: 'রোগী নিবন্ধন ও সিমুলেটেড এনআইডি যাচাই',
      done: s => !!(s.patients[P1] && ['verified', 'provisional'].includes(s.patients[P1].idStatus)),
      run: () => {
        if (!(S.st.patients[P1] && S.st.patients[P1].otpVerified)) { must(act('register_self', { persona: P1 }, R.patient)); must(act('verify_otp', { patientId: P1, code: lastOtp(PERSONAS[P1].phone) }, R.patient)); }
        if (!S.st.consents.some(c => c.patientId === P1 && c.status === 'active')) must(act('give_consent', { patientId: P1 }, R.patient));
        must(act('verify_nid', { patientId: P1, nid: 'DEMO-NID-7001', dob: '1968-03-12' }, R.patient));
      } },
    { n: 2, view: 'patient', title: 'Health ID & Health Passport activation', bn: 'হেলথ আইডি ও হেলথ পাসপোর্ট চালু',
      done: s => !!(s.patients[P1] && s.patients[P1].passportActive),
      run: () => { must(act('activate_passport', { patientId: P1 }, R.patient)); must(act('setup_passkey', { patientId: P1, method: 'fingerprint' }, R.patient)); } },
    { n: 3, view: 'patient', title: 'Bangla voice-assisted symptom collection', bn: 'বাংলা ভয়েস-সহায়তায় উপসর্গ সংগ্রহ',
      done: s => Object.values(s.triage).some(t => t && t.patientId === P1),
      run: () => { must(act('submit_symptoms', { patientId: P1, text: 'আমার তিন দিন ধরে জ্বর আর কাশি। শ্বাসকষ্ট নেই।', channel: 'voice', at: iso() }, R.patient)); S.st.flags.voiceUsed = true; } },
    { n: 4, view: 'triage', title: 'Self-triage or operator-assisted routing', bn: 'স্ব-ট্রায়াজ বা অপারেটর-সহায়তায় রাউটিং',
      done: () => !!(t1() && ['routed', 'reviewed'].includes(t1().status)),
      run: () => { const t = t1(); if (t && t.status === 'awaiting_review') must(act('triage_review', { triageId: t.id, reason: 'Confirmed by nurse (demo)' }, R.triage_nurse)); } },
    { n: 5, view: 'patient', title: 'Doctor selection, booking & token', bn: 'ডাক্তার নির্বাচন, বুকিং ও টোকেন',
      done: () => !!appt1(),
      run: () => {
        const sl = Object.values(S.st.slots).filter(x => x.prId === 'PR-1001' && x.mode === 'video' && x.status === 'free' && x.start > now()).sort((a, b) => a.start - b.start)[0];
        const holdKey = D.uid('HOLD');
        must(act('hold_slot', { slotId: sl.id, holdKey, patientId: P1 }, R.patient));
        must(act('book', { patientId: P1, slotId: sl.id, holdKey, idemKey: D.uid('IDEM'), channel: 'app', triageId: t1() && t1().id }, R.patient));
      } },
    { n: 6, view: 'doctor', title: 'Simulated video consultation', bn: 'সিমুলেটেড ভিডিও কনসালটেশন',
      done: () => !!(enc1() && enc1().video),
      run: () => {
        must(act('pair_device', { deviceId: 'DEV-BP-01', patientId: P1 }, R.patient));
        must(act('device_observation', { patientId: P1, deviceId: 'DEV-BP-01', kind: 'bp', sys: 150, dia: 95, at: iso() }, R.patient));
        if (!Object.values(S.st.documents).some(d => d.patientId === P1)) must(act('upload_document', { patientId: P1, sample: 'lab', at: iso() }, R.patient));
        const a = appt1();
        must(act('view_passport', { patientId: P1, purpose: 'treatment' }, R.doctor));
        must(act('start_video', { apptId: a.id }, R.doctor));
        must(act('join_video', { apptId: a.id }, R.patient));
        must(act('write_notes', { encId: enc1().id, notes: { cc: 'জ্বর ও কাশি ৩ দিন (patient-reported)', hx: 'No breathlessness reported. Home BP reading 150/95 (device).', exam: 'Video examination limited (demo).' } }, R.doctor));
      } },
    { n: 7, view: 'doctor', title: 'OCR extraction & source verification', bn: 'ওসিআর এক্সট্রাকশন ও উৎস যাচাই',
      done: s => Object.values(s.documents).some(d => d.patientId === P1 && d.status === 'validated'),
      run: () => {
        const doc = Object.values(S.st.documents).find(d => d.patientId === P1);
        if (!S.st.extractions[doc.id]) must(act('run_extraction', { docId: doc.id }, R.doctor));
        S.st.extractions[doc.id].fields.forEach((f, i) => { if (!f.validation) must(act('validate_extraction', { docId: doc.id, index: i, decision: 'confirmed' }, R.doctor)); });
      } },
    { n: 8, view: 'doctor', title: 'Separate CDSS advisory & doctor decision', bn: 'পৃথক CDSS পরামর্শ ও চিকিৎসকের সিদ্ধান্ত',
      done: s => s.cdssFeedback.some(f => enc1() && f.encId === enc1().id),
      run: () => {
        const e = enc1();
        must(act('cdss_evaluate', { encId: e.id }, R.doctor));
        for (const c of S.st.advisories[e.id]) must(act('cdss_decision', { encId: e.id, advisoryId: c.advisoryId, decision: c.advisoryId.endsWith('BP') ? 'accepted' : 'overridden', rationale: c.advisoryId.endsWith('BP') ? '' : 'Clinical judgement documented in notes (demo)' }, R.doctor));
        must(act('record_allergy', { patientId: P1, status: 'none_known' }, R.doctor));
      } },
    { n: 9, view: 'doctor', title: 'Digitally signed prescription', bn: 'ডিজিটালি স্বাক্ষরিত প্রেসক্রিপশন',
      done: () => !!rx1() || Object.values(S.st.prescriptions).some(r => r.patientId === P1),
      run: () => {
        const e = enc1();
        must(act('write_notes', { encId: e.id, notes: { assessment: 'Doctor-authored assessment (synthetic demo text)', plan: 'Symptomatic care, lab test, specialist opinion for BP (demo)' } }, R.doctor));
        must(act('draft_rx', { encId: e.id, items: [
          { code: 'MED-D001', dose: '1', unit: 'tablet', route: 'oral', frequency: 'দিনে ৩ বার (demo)', durationDays: 5, quantity: 20, instructionBn: 'খাবারের পরে (ডেমো নির্দেশনা)' },
          { code: 'MED-D002', dose: '1', unit: 'sachet', route: 'oral', frequency: 'প্রয়োজনে (demo)', durationDays: 3, quantity: 10, instructionBn: 'পানিতে গুলে (ডেমো নির্দেশনা)' }] }, R.doctor));
        must(act('order_lab', { encId: e.id, tests: ['LAB-GLU'], labId: 'LAB-SAV' }, R.doctor));
        must(act('create_referral', { encId: e.id, specialty: 'cardiology', urgency: 'routine', reason: 'Raised home BP readings — specialist opinion (demo)', to: 'FAC-DH' }, R.doctor));
        must(act('sign_rx', { encId: e.id, pin: DEMO_PIN, ackAlerts: true, followupDays: 14 }, R.doctor));
      } },
    { n: 10, view: 'pharmacy', title: 'Pharmacy reservation & dispensing', bn: 'ফার্মেসিতে রিজার্ভেশন ও বিতরণ',
      done: s => Object.values(s.pharmacyOrders).some(o => o.patientId === P1 && ['dispensed', 'partially_dispensed'].includes(o.status)),
      run: () => {
        const o = Object.values(S.st.pharmacyOrders).find(x => x.patientId === P1 && !['cancelled', 'dispensed'].includes(x.status));
        for (const [st, a] of [['sent', 'pharmacy_ack'], ['acknowledged', 'pharmacy_reserve'], ['reserved', 'pharmacy_verify']]) if (S.st.pharmacyOrders[o.id].status === st) must(act(a, { orderId: o.id }, R.pharmacist));
        must(act('dispense', { orderId: o.id, idemKey: D.uid('DISP') }, R.pharmacist));
      } },
    { n: 11, view: 'lab', title: 'Laboratory order & result publication', bn: 'ল্যাব অর্ডার ও ফলাফল প্রকাশ',
      done: s => Object.values(s.labOrders).some(l => l.patientId === P1 && ['released', 'corrected'].includes(l.status)),
      run: () => {
        const l = Object.values(S.st.labOrders).find(x => x.patientId === P1);
        const steps = [['created', 'lab_ack', R.lab_technician], ['acknowledged', 'lab_collect', R.lab_technician], ['specimen_collected', 'lab_process', R.lab_technician], ['processing', 'lab_enter_result', R.lab_technician], ['resulted', 'lab_validate', R.lab_reviewer], ['validated', 'lab_release', R.lab_reviewer]];
        for (const [st, a, role] of steps) if (S.st.labOrders[l.id].status === st) must(act(a, { labOrderId: l.id, values: { 'LAB-GLU': 6.1 } }, role));
      } },
    { n: 12, view: 'hospital', title: 'Referral code & receiving facility workflow', bn: 'রেফারেল কোড ও গ্রহণকারী হাসপাতালের কার্যপ্রবাহ',
      done: s => Object.values(s.referrals).some(r => r.patientId === P1 && r.status === 'closed'),
      run: () => {
        const r = Object.values(S.st.referrals).find(x => x.patientId === P1);
        if (S.st.referrals[r.id].status === 'sent') must(act('referral_accept', { refId: r.id }, R.hospital_admin));
        if (S.st.referrals[r.id].status === 'accepted') must(act('referral_checkin', { code: r.code, facilityId: r.to, last4: S.st.patients[P1].healthId.slice(-4) }, R.hospital_admin));
        if (S.st.referrals[r.id].status === 'checked_in') must(act('referral_start_care', { refId: r.id }, R.hospital_admin));
        if (S.st.referrals[r.id].status === 'in_care') must(act('referral_outcome', { refId: r.id, outcome: 'completed', counterNote: 'Specialist reviewed; return to UHC care with plan (demo)' }, R.hospital_admin));
      } },
    { n: 13, view: 'sync', title: 'Offline record creation & delta sync', bn: 'অফলাইনে রেকর্ড তৈরি ও ডেল্টা সিঙ্ক',
      done: s => s.acks.some(a => a.result === 'applied' && a.opType === 'device_observation'),
      run: () => {
        setNet('offline');
        must(act('device_observation', { patientId: P1, deviceId: 'DEV-BP-01', kind: 'bp', sys: 138, dia: 86, at: iso() }, R.patient));
        setNet('online');
      } },
    { n: 14, view: 'integration', title: 'Government integration acknowledgement (simulated)', bn: 'সরকারি ইন্টিগ্রেশন স্বীকৃতি (সিমুলেটেড)',
      done: s => s.deliveries.some(d => d.adapter === 'dhis2' && d.status === 'acked') && s.deliveries.some(d => d.adapter === 'dghs' && d.status === 'acked'),
      run: () => { must(act('prepare_dhis2', {}, R.dghs_analyst)); for (let i = 0; i < 6 && processDeliveries(true); i++); save(); } },
    { n: 15, view: 'government', title: 'Follow-up, outcome & government analytics', bn: 'ফলো-আপ, ফলাফল ও সরকারি অ্যানালিটিক্স',
      done: s => s.tasks.some(t => t.patientId === P1 && t.status === 'completed'),
      run: () => {
        const t = S.st.tasks.find(x => x.patientId === P1 && x.status !== 'completed');
        if (t.status === 'scheduled') must(act('trigger_followup', { taskId: t.id }, R.hospital_admin));
        must(act('followup_respond', { taskId: t.id, response: 'better' }, R.patient));
      } },
  ];
  function runJourneyTo(n) {
    const done = [];
    for (const step of JOURNEY) {
      if (step.n > n) break;
      if (step.done(S.st)) continue;
      try { step.run(); done.push(step.n); } catch (e) { save(); return { ok: false, step: step.n, error: e.message, done }; }
      if (!step.done(S.st)) { save(); return { ok: false, step: step.n, error: 'Step did not reach its done state', done }; }
    }
    save();
    return { ok: true, done };
  }

  /* ---------------- the 18 demonstration scenarios (§70) ---------------- */
  const has = (s, pred) => s.audit.some(pred);
  const SCENARIOS = [
    ['DEMO-01', 'গ্রামের একজন রোগী নিজে ডাক্তার বুকিং করছেন', 'Village patient self-books a doctor', 'patient', s => Object.values(s.appointments).some(a => a.channel === 'app')],
    ['DEMO-02', 'একজন বয়স্ক রোগী voice guidance ব্যবহার করছেন', 'Elderly patient uses voice guidance', 'patient', s => !!(s.flags.voiceUsed || s.flags.voiceGuidance)],
    ['DEMO-03', 'অপারেটর একজন প্রযুক্তিজ্ঞানহীন রোগীকে সহায়তা করছেন', 'Operator assists a non-technical patient', 'operator', s => Object.values(s.patients).some(p => p.channel === 'operator') || Object.values(s.triage).some(t => t && t.source === 'operator' && t.id !== 'TRI-SEED-1') || has(s, a => a.role === 'operator' && a.action === 'book' && a.outcome === 'success')],
    ['DEMO-04', 'Feature phone থেকে USSD/IVR booking', 'USSD / IVR booking from a feature phone', 'phone', s => Object.values(s.appointments).some(a => a.channel === 'ussd' || a.channel === 'ivr')],
    ['DEMO-05', 'ইন্টারনেট বিচ্ছিন্ন অবস্থায় তথ্য সংরক্ষণ', 'Save data while offline', 'sync', s => has(s, a => a.outcome === 'queued-offline')],
    ['DEMO-06', 'সংযোগ ফিরে এলে delta sync', 'Delta sync when connectivity returns', 'sync', s => s.acks.some(a => a.result === 'applied')],
    ['DEMO-07', 'Doctor dashboard-এ Health Passport', 'Health Passport in the doctor dashboard', 'doctor', s => has(s, a => a.action === 'view_passport' && a.outcome === 'success')],
    ['DEMO-08', 'OCR ভুল বা অনুপস্থিত তথ্য অনুমান করছে না', 'OCR does not guess wrong or missing data', 'doctor', s => Object.values(s.extractions).some(x => x.fields.some(f => f.reviewRequired && (f.value === null || f.unit === null)))],
    ['DEMO-09', 'AI advisory থেকে পৃথক চিকিৎসকের সিদ্ধান্ত', 'Doctor decision separate from the AI advisory', 'doctor', s => s.cdssFeedback.length > 0],
    ['DEMO-10', 'Digital prescription থেকে pharmacy order', 'Pharmacy order from a digital prescription', 'pharmacy', s => Object.keys(s.pharmacyOrders).length > 0],
    ['DEMO-11', 'Medicine reservation ও physical stock deduction', 'Reservation, then physical stock deduction', 'inventory', s => s.movements.some(m => m.type === 'reserve') && s.movements.some(m => m.type === 'dispense')],
    ['DEMO-12', 'Lab report ফিরে আসছে Health Passport-এ', 'Lab report returns to the Health Passport', 'lab', s => Object.values(s.labOrders).some(l => ['released', 'corrected'].includes(l.status))],
    ['DEMO-13', 'সরকারি হাসপাতালে digital referral', 'Digital referral to a government hospital', 'hospital', s => Object.values(s.referrals).some(r => ['checked_in', 'in_care', 'closed'].includes(r.status))],
    ['DEMO-14', 'Bluetooth device থেকে vital signs', 'Vital signs from a Bluetooth device', 'patient', s => s.observations.some(o => o.source === 'device')],
    ['DEMO-15', 'DGHS/DHIS2 simulated integration', 'Simulated DGHS / DHIS2 integration', 'integration', s => s.deliveries.some(d => ['dghs', 'dhis2'].includes(d.adapter) && d.status === 'acked')],
    ['DEMO-16', 'Government API outage ও recovery', 'Government API outage and recovery', 'integration', s => s.deliveries.some(d => d.status === 'acked' && (d.attempts > 1 || d.replayed))],
    ['DEMO-17', 'Duplicate booking ও dispensing prevention', 'Duplicate booking and dispensing prevention', 'pharmacy', s => s.dupSuppressed.length > 0 || has(s, a => a.outcome === 'conflict' && /slot|Slot/.test(a.reason))],
    ['DEMO-18', 'Government outcome dashboard', 'Government outcome dashboard', 'government', s => !!s.flags.govViewed],
  ].map(([id, bn, en, view, done]) => ({ id, bn, en, view, done }));

  /* ---------------- persistence ---------------- */
  function save() { try { storage.setItem(KEY, JSON.stringify(S.st)); } catch (e) { /* quota: keep running in memory */ } }
  function load() {
    try { const raw = storage.getItem(KEY); if (raw) { const st = JSON.parse(raw); if (st && st.schema === SCHEMA) { S.st = st; return true; } } } catch (e) { /* corrupt → reseed */ }
    return false;
  }
  function reset() { storage.removeItem(KEY); seed(); save(); return S.st; }
  function init() { if (!load()) reset(); else if (ensureSlots(S.st)) save(); return S.st; }
  function flag(name) { if (!S.st.flags[name]) { S.st.flags[name] = iso(); save(); } }

  return Object.assign(S, {
    init, load, save, reset, act, sync, setNet, tick, processDeliveries, simulateServerChange, simulateDuplicateRetry,
    aggregates, history, patientBundle, status, flag, runJourneyTo, JOURNEY, SCENARIOS, A,
    newPatient, giveConsentCore, activateCore, // used by js/live.js to mirror server records with the same shapes
    SPECIALTIES, KINDS, PERSONAS, DAY, consentActive, breakGlassActive, latestTriage, ageOf, fmtWhen, dayStr, now, iso,
  });
});
