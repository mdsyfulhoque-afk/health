/* Bangladesh Digital Health Platform — L4 functional prototype · domain rules.
 * Pure functions shared by the browser app and the Node tests. Synthetic data only.
 * Triage, CDSS, interaction and inventory parameters are DEMO rules — not clinically validated.
 * MOCK / DRAFT — requires human approval before implementation. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.UHC = root.UHC || {}).D = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------------- hashing, ids, opaque codes ---------------- */
  const K = [], H0 = [];
  for (let n = 2, c = 0; c < 64; n++) {
    let prime = true;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
    if (!prime) continue;
    if (c < 8) H0.push((Math.sqrt(n) * 4294967296) | 0);
    K.push((Math.cbrt(n) * 4294967296) | 0);
    c++;
  }
  const ror = (x, n) => (x >>> n) | (x << (32 - n));
  const utf8 = new TextEncoder();

  function sha256(text) {
    const msg = utf8.encode(String(text)), len = msg.length;
    const total = ((len + 9 + 63) >> 6) << 6, buf = new Uint8Array(total);
    buf.set(msg); buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(total - 8, Math.floor(len / 0x20000000));
    dv.setUint32(total - 4, (len * 8) >>> 0);
    const H = H0.slice(), W = new Int32Array(64);
    for (let o = 0; o < total; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getInt32(o + i * 4);
      for (let i = 16; i < 64; i++) {
        const x = W[i - 15], y = W[i - 2];
        W[i] = (W[i - 16] + (ror(x, 7) ^ ror(x, 18) ^ (x >>> 3)) + W[i - 7] + (ror(y, 17) ^ ror(y, 19) ^ (y >>> 10))) | 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
        const t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      const v = [a, b, c, d, e, f, g, h];
      for (let i = 0; i < 8; i++) H[i] = (H[i] + v[i]) | 0;
    }
    return H.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }

  // Canonical JSON (sorted keys) so the same content always hashes the same.
  function canon(v) {
    if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort()
      .map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  }
  const hashOf = v => sha256(canon(v));

  function rnd(n) {
    const a = new Uint8Array(n);
    if (globalThis.crypto && globalThis.crypto.getRandomValues) globalThis.crypto.getRandomValues(a);
    else for (let i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256); // shortcut: non-crypto fallback, only for very old runtimes
    return a;
  }
  const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  const uid = prefix => prefix + '-' + hex(rnd(5)).toUpperCase();
  function uuid() {
    const b = rnd(16); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const h = hex(b);
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  // Crockford base32: 15 random chars = 75 bits of entropy, plus one check char against typos.
  const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const checkChar = (prefix, body) => B32[parseInt(sha256(prefix + '|' + body).slice(0, 2), 16) & 31];
  function opaqueCode(prefix) {
    let body = '';
    for (const x of rnd(15)) body += B32[x & 31];
    return `${prefix}-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}-${body.slice(12)}${checkChar(prefix, body)}`;
  }
  // accept a code as people type it from SMS or paper: any case, spaces or missing dashes
  const normCode = code => { const raw = String(code || '').trim().toUpperCase(), s = raw.replace(/[^A-Z0-9]/g, ''); return s.length === 18 ? `${s.slice(0, 2)}-${s.slice(2, 6)}-${s.slice(6, 10)}-${s.slice(10, 14)}-${s.slice(14)}` : raw; };
  function codeWellFormed(code) {
    const m = /^([A-Z]{2})-([0-9A-HJKMNP-TV-Z]{4})-([0-9A-HJKMNP-TV-Z]{4})-([0-9A-HJKMNP-TV-Z]{4})-([0-9A-HJKMNP-TV-Z]{3})([0-9A-HJKMNP-TV-Z])$/.exec(normCode(code));
    if (!m) return false;
    const body = m[2] + m[3] + m[4] + m[5];
    return checkChar(m[1], body) === m[6];
  }

  /* ---------------- Bangla numerals ---------------- */
  const BN = '০১২৩৪৫৬৭৮৯';
  const toBn = s => String(s).replace(/[0-9]/g, d => BN[d]);
  const fromBn = s => String(s).replace(/[০-৯]/g, d => String(BN.indexOf(d)));
  const nfc = s => String(s || '').normalize('NFC');

  /* ---------------- Bengali NLP pre-triage (demo lexicon) ---------------- */
  const LEX = [
    ['fever', 'জ্বর', 'Fever', ['জ্বর', 'jor', 'jwor', 'jhor', 'fever', 'temperature']],
    ['cough', 'কাশি', 'Cough', ['কাশি', 'kashi', 'cough']],
    ['cold', 'সর্দি', 'Cold / runny nose', ['সর্দি', 'নাক দিয়ে পানি', 'sordi', 'runny nose', 'cold']],
    ['breathless', 'শ্বাসকষ্ট', 'Breathlessness', ['শ্বাসকষ্ট', 'শ্বাস কষ্ট', 'নিঃশ্বাস নিতে কষ্ট', 'shashkoshto', 'breathless', 'shortness of breath', 'breathing difficulty']],
    ['chest_pain', 'বুকে ব্যথা', 'Chest pain', ['বুকে ব্যথা', 'বুক ব্যথা', 'বুকে চাপ', 'buke betha', 'buk betha', 'chest pain'], 'red'],
    ['sweating', 'ঘাম', 'Sweating', ['ঘাম', 'gham', 'sweating']],
    ['headache', 'মাথা ব্যথা', 'Headache', ['মাথা ব্যথা', 'মাথাব্যথা', 'matha betha', 'headache']],
    ['abdominal_pain', 'পেট ব্যথা', 'Abdominal pain', ['পেট ব্যথা', 'পেটব্যথা', 'পেটে ব্যথা', 'pet betha', 'abdominal pain', 'stomach pain']],
    ['diarrhoea', 'পাতলা পায়খানা', 'Diarrhoea', ['ডায়রিয়া', 'পাতলা পায়খানা', 'patla paikhana', 'diarrhoea', 'diarrhea', 'loose motion']],
    ['vomiting', 'বমি', 'Vomiting', ['বমি', 'bomi', 'vomiting']],
    ['weakness', 'দুর্বলতা', 'Weakness', ['দুর্বল', 'durbol', 'weakness', 'weak']],
    ['rash', 'চুলকানি / র‍্যাশ', 'Rash / itching', ['চুলকানি', 'ফুসকুড়ি', 'র‍্যাশ', 'chulkani', 'rash', 'itching']],
    ['bleeding', 'রক্তপাত', 'Bleeding', ['রক্তপাত', 'রক্ত যাচ্ছে', 'roktopat', 'bleeding']],
    ['heavy_bleeding', 'প্রচুর রক্তপাত', 'Heavy bleeding', ['প্রচুর রক্তপাত', 'অনেক রক্ত', 'heavy bleeding'], 'red'],
    ['unconscious', 'অজ্ঞান', 'Unconscious / fainting', ['অজ্ঞান', 'জ্ঞান হারা', 'ogyan', 'unconscious', 'fainted'], 'red'],
    ['convulsion', 'খিঁচুনি', 'Convulsion', ['খিঁচুনি', 'khichuni', 'seizure', 'convulsion'], 'red'],
    ['stroke_signs', 'মুখ বেঁকে যাওয়া / কথা জড়ানো', 'Face droop / slurred speech', ['মুখ বেঁকে', 'কথা জড়িয়ে', 'হাত অবশ', 'face drooping', 'slurred speech', 'arm weakness'], 'red'],
    ['pregnant', 'গর্ভাবস্থা', 'Pregnancy', ['গর্ভবতী', 'অন্তঃসত্ত্বা', 'gorbhoboti', 'pregnant']],
  ].map(([code, bn, en, terms, red]) => ({
    code, label: { bn, en }, red: red === 'red',
    // multi-word terms tolerate one word in between ("বুকে খুব ব্যথা"); Latin terms need word boundaries
    res: terms.map(t => {
      const words = nfc(t).toLowerCase().split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      const body = words.join('(?:\\s+\\S+)?\\s+');
      return new RegExp(/^[a-z ]+$/.test(t) ? '\\b' + body + '\\b' : body);
    }),
  }));
  const matchTerm = (s, clause) => { for (const re of s.res) { const m = re.exec(clause); if (m) return m[0]; } return null; };
  const SYMPTOM = Object.fromEntries(LEX.map(s => [s.code, s]));
  const NEG_BN = ['নেই', 'নাই', 'হয়নি', 'নয়', ' না '].map(nfc);
  const NEG_EN = /\b(no|not|none|without|nai|nei|nahi)\b/;
  const CLAUSE_VERBS = ['আছে', 'নেই', 'নাই', 'হয়নি', 'হচ্ছে', 'হয়েছে', 'ache', 'nai', 'nei', 'hocche'].map(nfc).join('|');
  const NUMW = Object.fromEntries(Object.entries({
    'এক': 1, 'দুই': 2, 'দু': 2, 'তিন': 3, 'চার': 4, 'পাঁচ': 5, 'ছয়': 6, 'সাত': 7, 'আট': 8, 'নয়': 9, 'দশ': 10,
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  }).map(([k, v]) => [nfc(k), v]));
  const UNIT_DAYS = { [nfc('দিন')]: 1, din: 1, days: 1, day: 1, [nfc('সপ্তাহ')]: 7, soptaho: 7, weeks: 7, week: 7, [nfc('মাস')]: 30, mash: 30, months: 30, month: 30 };

  function extractSymptoms(text) {
    const norm = fromBn(nfc(text).toLowerCase());
    // an existential verb ends its clause: "জ্বর নেই কাশি আছে" = no fever | cough present (negation must not leak forward)
    const clauses = norm.replace(new RegExp('(^|\\s)(' + CLAUSE_VERBS + ')(?=\\s|$)', 'g'), '$1$2।').split(new RegExp('[,.;!?\\n।]|\\s+(?:' + ['আর', 'এবং', 'ও', 'কিন্তু', 'and', 'but'].map(nfc).join('|') + ')\\s+'));
    const found = new Map();
    let ambiguous = false;
    for (const clause of clauses) {
      if (!clause.trim()) continue;
      const padded = ' ' + clause + ' ';
      const negated = NEG_BN.some(n => padded.includes(n)) || NEG_EN.test(clause);
      const hits = LEX.map(s => [s, matchTerm(s, clause)]).filter(([, span]) => span);
      if (negated && hits.length > 1) ambiguous = true;
      for (const [s, span] of hits) {
        const prev = found.get(s.code);
        if (prev && prev.negated !== negated) { prev.contradiction = true; ambiguous = true; }
        else if (!prev) found.set(s.code, { code: s.code, label: s.label, negated, redFlag: s.red, span });
      }
    }
    let durationDays = null;
    const m = new RegExp('(\\d+|[^\\s\\d]+)\\s*(' + Object.keys(UNIT_DAYS).join('|') + ')').exec(norm);
    if (m) {
      const n = /^\d+$/.test(m[1]) ? +m[1] : NUMW[m[1]];
      if (n) durationDays = n * UNIT_DAYS[m[2]];
    }
    if (durationDays === null && /(গতকাল|yesterday)/.test(norm)) durationDays = 1;
    const severity = new RegExp(nfc('(খুব|তীব্র|প্রচণ্ড|অনেক বেশি|\\bkhub\\b|\\bsevere\\b|\\bvery\\b|\\bintense\\b)')).test(norm) ? 'severe'
      : new RegExp(nfc('(হালকা|অল্প|সামান্য|\\bhalka\\b|\\bmild\\b|\\bslight\\b)')).test(norm) ? 'mild' : 'moderate';
    const symptoms = [...found.values()];
    const confidence = !symptoms.length ? 0.2 : ambiguous ? 0.5 : 0.9;
    return { symptoms, durationDays, severity, confidence, ambiguous, normalizedText: norm };
  }

  const TELE_OK = ['fever', 'cough', 'cold', 'rash', 'headache'];
  const TRIAGE_RULESET = 'DEMO-TRIAGE-0.1 (demo rules — not clinically validated)';
  // Deterministic, clinician-approvable rules. NLP only structures what the patient said.
  function triage({ symptoms = [], durationDays = null, severity = 'moderate', age = null, pregnant = false, redFlagAnswers = [], confidence = 0.9, aiAvailable = true } = {}) {
    const present = new Set(symptoms.filter(s => !s.negated).map(s => s.code));
    if (pregnant) present.add('pregnant');
    const reasons = [];
    const red = [...present].filter(c => SYMPTOM[c] && SYMPTOM[c].red);
    if (redFlagAnswers.length) red.push(...redFlagAnswers);
    if (present.has('breathless') && severity === 'severe') red.push('breathless');
    if (present.has('bleeding') && present.has('pregnant')) red.push('bleeding');
    if (red.length) {
      reasons.push('Red flag: ' + [...new Set(red)].join(', '));
      return { level: 'emergency', pathway: 'emergency', reasons, humanReview: true, bookingRequired: false, ruleSet: TRIAGE_RULESET };
    }
    if (!present.size || confidence < 0.6) {
      reasons.push(!present.size ? 'No symptom understood' : 'Low confidence / contradictory statement');
      return { level: 'uncertain', pathway: 'nurse-review', reasons, humanReview: true, bookingRequired: false, ruleSet: TRIAGE_RULESET };
    }
    const elderOrChild = age !== null && (age >= 60 || age < 5);
    if ((present.has('fever') && (durationDays || 0) >= 3 && (elderOrChild || present.has('pregnant')))
      || severity === 'severe' || (present.has('diarrhoea') && present.has('weakness')) || present.has('pregnant') || present.has('bleeding')) {
      reasons.push('Urgency rule matched (age/pregnancy/severity/duration)');
      return { level: 'urgent', pathway: 'nurse-review', reasons, humanReview: true, bookingRequired: true, ruleSet: TRIAGE_RULESET };
    }
    if ([...present].every(c => c === 'cold') && (durationDays === null || durationDays < 3) && severity !== 'severe') {
      reasons.push('Mild cold, short duration — approved home-care protocol DEMO-HC-01 (placeholder)');
      return { level: 'self-care', pathway: 'home-care', reasons, humanReview: false, bookingRequired: false, ruleSet: TRIAGE_RULESET };
    }
    const tele = [...present].every(c => TELE_OK.includes(c));
    reasons.push(tele ? 'Suitable for telemedicine (demo rule)' : 'Needs examination in person (demo rule)');
    if (!aiAvailable) reasons.push('AI unavailable — structured answers only');
    return { level: 'routine', pathway: tele ? 'telemedicine' : 'in-person', reasons, humanReview: false, bookingRequired: true, ruleSet: TRIAGE_RULESET };
  }

  /* ---------------- state machines ---------------- */
  const FSM = {
    appointment: {
      requested: ['slot_held', 'pending_sync', 'cancelled'], pending_sync: ['confirmed', 'cancelled'],
      slot_held: ['confirmed', 'expired', 'cancelled'], confirmed: ['checked_in', 'in_progress', 'cancelled', 'rescheduled', 'no_show'],
      checked_in: ['in_progress', 'no_show'], in_progress: ['completed'], completed: [], cancelled: [], expired: [], no_show: [], rescheduled: [],
    },
    pharmacy: {
      created: ['sent', 'cancelled'], sent: ['acknowledged', 'cancelled', 'expired'], acknowledged: ['reserved', 'unavailable', 'cancelled'],
      unavailable: ['reserved', 'cancelled'], reserved: ['verified', 'cancelled'], verified: ['partially_dispensed', 'dispensed', 'cancelled'],
      partially_dispensed: ['partially_dispensed', 'dispensed', 'cancelled'], dispensed: [], cancelled: [], expired: [],
    },
    lab: {
      created: ['acknowledged', 'cancelled'], acknowledged: ['specimen_collected', 'cancelled'], specimen_collected: ['processing'],
      processing: ['resulted'], resulted: ['validated'], validated: ['released'], released: ['corrected'], corrected: ['corrected'], cancelled: [],
    },
    referral: {
      created: ['sent'], sent: ['accepted', 'redirected', 'cancelled'], redirected: ['sent'], accepted: ['checked_in', 'cancelled', 'expired'],
      checked_in: ['in_care'], in_care: ['completed', 'follow_up_required'], completed: ['closed'], follow_up_required: ['closed'],
      closed: [], cancelled: [], expired: [],
    },
  };
  function move(kind, obj, to, at) {
    if (!(FSM[kind][obj.status] || []).includes(to)) throw new Error(`Illegal ${kind} transition: ${obj.status} → ${to}`);
    obj.status = to;
    (obj.history = obj.history || []).push({ status: to, at });
    return obj;
  }

  /* ---------------- prescription safety + digital signature (simulated PKI) ---------------- */
  const INTERACTIONS = [['CLS-ANTIHTN-B', 'CLS-ANALG-A', 'Demo interaction rule (synthetic): review this combination']];
  function rxChecks(items, patient, catalog) {
    const out = [];
    if (!items.length) out.push({ type: 'empty', severity: 'block', msg: 'No medication lines' });
    const seen = new Set();
    for (const it of items) {
      const med = catalog[it.code];
      if (!med) { out.push({ type: 'unmapped', severity: 'block', msg: `${it.code}: not in approved catalog — terminology review` }); continue; }
      for (const f of ['dose', 'unit', 'route', 'frequency', 'durationDays', 'quantity'])
        if (it[f] === undefined || it[f] === null || it[f] === '') out.push({ type: 'missing', severity: 'block', msg: `${med.name}: ${f} is required` });
      if (!(Number.isInteger(+it.quantity) && +it.quantity > 0)) out.push({ type: 'quantity', severity: 'block', msg: `${med.name}: quantity must be a positive whole number` });
      if (seen.has(med.cls)) out.push({ type: 'duplicate', severity: 'warn', msg: `${med.name}: duplicate therapy class` });
      seen.add(med.cls);
      if (patient && patient.allergies && patient.allergies.items.includes(med.cls)) out.push({ type: 'allergy', severity: 'block', msg: `${med.name}: documented allergy to ${med.cls}` });
    }
    for (const [a, b, msg] of INTERACTIONS) if (seen.has(a) && seen.has(b)) out.push({ type: 'interaction', severity: 'warn', msg });
    if (patient && patient.allergies && patient.allergies.status === 'not_documented') out.push({ type: 'allergy-unknown', severity: 'info', msg: 'Allergy status not documented — acknowledge before signing' });
    return out;
  }
  const sigOf = (keyId, payloadHash) => sha256('DEMO-PKI|' + keyId + '|' + payloadHash);
  function signPayload(payload, signer, at) {
    const payloadHash = hashOf(payload);
    return { payload, payloadHash, signature: sigOf(signer.keyId, payloadHash), certificateRef: 'CERT-DEMO-' + signer.keyId, keyId: signer.keyId, signedAt: at, alg: 'SIMULATED-HSM-SHA256 (demo — not PKI)' };
  }
  const verifySignature = s => !!s && hashOf(s.payload) === s.payloadHash && sigOf(s.keyId, s.payloadHash) === s.signature;
  // System (transaction) signature is separate from the clinical signature.
  const systemSign = hash => sha256('DEMO-SYSTEM-KEY|' + hash);

  /* ---------------- inventory ledger ---------------- */
  const onHand = it => it.batches.reduce((s, b) => s + b.onHand, 0);
  const quarantined = it => it.batches.reduce((s, b) => s + b.quarantined, 0);
  const available = it => onHand(it) - it.reserved - quarantined(it);  // Available = OnHand − Reserved − Quarantined
  const rop = (dailyDemand, leadTimeDays, safetyStock) => dailyDemand * leadTimeDays + safetyStock;  // ROP = DailyDemand × LeadTime + SafetyStock
  const itemRop = it => rop(it.dailyDemand, it.leadTimeDays, it.safetyStock);
  const stockStatus = it => available(it) <= 0 ? 'stockout' : available(it) <= itemRop(it) ? 'reorder' : 'ok';
  function fefo(it, qty, today) {
    const usable = it.batches.filter(b => b.expiry > today && b.onHand - b.quarantined > 0).sort((a, b) => (a.expiry < b.expiry ? -1 : 1));
    const alloc = [];
    let left = qty;
    for (const b of usable) {
      const take = Math.min(left, b.onHand - b.quarantined);
      if (take > 0) { alloc.push({ batch: b.batch, qty: take, expiry: b.expiry }); left -= take; }
      if (!left) break;
    }
    if (left) throw new Error('Insufficient non-expired stock (FEFO)');
    return alloc;
  }
  const suggestReorder = it => Math.max(0, Math.ceil(itemRop(it) + it.dailyDemand * 30 - available(it) - it.incoming));
  function fulfillmentCheck(rx, code, qty) {
    const line = rx.items.find(i => i.code === code);
    if (!line) throw new Error(`${code} is not on this prescription`);
    if (!(Number.isInteger(qty) && qty > 0)) throw new Error('Dispense quantity must be a positive whole number');
    const done = (rx.fulfillment && rx.fulfillment[code]) || 0;
    if (done + qty > +line.quantity) throw new Error(`Exceeds prescription balance for ${code} (${+line.quantity - done} left)`);
  }

  /* ---------------- referral codes ---------------- */
  function checkReferralCode(code, referrals, now) {
    const c = normCode(code);
    if (!codeWellFormed(c)) return { ok: false, reason: 'forged', msg: 'Code fails format/check-character validation (forged or mistyped)' };
    const r = Object.values(referrals).find(x => x.code === c);
    if (!r) return { ok: false, reason: 'unknown', msg: 'No referral with this code on the server' };
    if (r.codeExpiresAt < now) return { ok: false, reason: 'expired', msg: 'Referral code expired', ref: r };
    if (['checked_in', 'in_care', 'completed', 'follow_up_required', 'closed'].includes(r.status)) return { ok: false, reason: 'used', msg: 'Code already used for check-in', ref: r };
    if (r.status !== 'accepted') return { ok: false, reason: 'not_accepted', msg: 'Receiving facility has not accepted this referral yet', ref: r };
    return { ok: true, ref: r };
  }

  /* ---------------- offline-first & delta sync ---------------- */
  function envelope({ opType, resourceType, resourceId, operation, baseVersion = null, payload, deviceId, localSequence, at, ctx }) {
    return { operationId: uuid(), resourceType, resourceId, operation, baseVersion, deviceId, localSequence, payloadHash: hashOf(payload), createdAt: new Date(at).toISOString(), syncStatus: 'pending', opType, payload, ctx };
  }
  const CONFLICT_MATRIX = [
    ['duplicate_retry', 'Same operation retried', 'Idempotency key দিয়ে deduplicate'],
    ['independent_observation', 'Independent observations', 'Append, preserve provenance'],
    ['demographic_update', 'Demographic update', 'Registry priority / authorized review'],
    ['signed_rx_change', 'Signed prescription change', 'Reject overwrite; amendment required'],
    ['diagnosis_conflict', 'Clinical diagnosis / note conflict', 'Preserve versions; clinician review'],
    ['booking_collision', 'Booking collision', 'Authoritative slot transaction'],
    ['inventory_conflict', 'Inventory conflict', 'Ledger reconciliation'],
    ['deleted_record', 'Deleted record', 'Authorized tombstone/version marker'],
    ['consent_revoked', 'Consent revoked', 'Stop further access and purge applicable cache'],
    ['identity_duplicate', 'Identity duplicate', 'Master Patient Index review'],
  ];
  const conflictPolicy = type => (CONFLICT_MATRIX.find(r => r[0] === type) || [type, type, 'Manual review'])[2];
  const OFFLINE_MATRIX = [
    ['View authorized cached record', 'Available within access validity', 'local'],
    ['Collect symptoms', 'Local draft', 'queue'],
    ['Capture IoT measurements', 'Local storage (this prototype: localStorage, NOT encrypted)', 'queue'],
    ['Upload report', 'Queued', 'queue'],
    ['Doctor notes', 'Local draft', 'queue'],
    ['New NID verification', 'Pending', 'queue'],
    ['New appointment confirmation', 'Pending authoritative confirmation', 'queue'],
    ['Live video consultation', 'Unavailable', 'block'],
    ['Prescription signing', 'Restricted; approved offline signing policy required', 'block'],
    ['External pharmacy order', 'Queued', 'queue'],
    ['Remote stock confirmation', 'Unavailable; cached value marked stale', 'stale'],
    ['Referral transmission', 'Pending', 'queue'],
    ['Emergency guidance', 'Approved local instructions', 'local'],
    ['DHIS2 reporting', 'Queued', 'queue'],
    ['AI inference', 'Limited local model if validated; otherwise manual workflow', 'manual'],
  ];

  /* ---------------- OCR extraction (Zone A: existing facts only) ---------------- */
  const SAMPLE_DOCS = {
    lab: {
      kind: 'lab_report', title: 'SYNTHETIC LAB REPORT', titleBn: 'নমুনা ল্যাব রিপোর্ট (সিনথেটিক)',
      pages: [{ page: 1, lines: [
        { text: 'SYNTHETIC LAB REPORT', conf: 0.99, bbox: [8, 6, 84, 10] },
        { text: 'Patient: DEMO-001', conf: 0.97, bbox: [8, 22, 50, 8] },
        { text: 'Test A: 120', conf: 0.95, bbox: [8, 36, 40, 8] },
        { text: 'Unit: —', conf: 0.93, bbox: [8, 48, 30, 8] },
        { text: 'Date: 01/12/2026', conf: 0.94, bbox: [8, 60, 46, 8] },
        { text: 'Not a real medical report', conf: 0.99, bbox: [8, 80, 70, 8] },
      ] }],
    },
    rx: {
      kind: 'prescription_image', title: 'SYNTHETIC HANDWRITTEN PRESCRIPTION', titleBn: 'নমুনা হাতে লেখা প্রেসক্রিপশন (সিনথেটিক)',
      pages: [{ page: 1, lines: [
        { text: 'Rx — synthetic handwritten sample', conf: 0.9, bbox: [8, 6, 80, 10] },
        { text: 'Patient: DEMO-001', conf: 0.9, bbox: [8, 22, 50, 8] },
        { text: 'Medication: Demo Antihypertensive B', conf: 0.62, bbox: [8, 36, 80, 8] },
        { text: 'Dose: 5?g ১+০+১', conf: 0.31, bbox: [8, 48, 50, 8] },
        { text: 'Not a real prescription', conf: 0.99, bbox: [8, 80, 70, 8] },
      ] }],
    },
  };
  function ocrField(field, sourceText, value, unit, page, ln, reason) {
    const review = !!reason || value === null;
    return { field, sourceText, sourceLine: ln.text, value, unit, sourcePage: page.page, bbox: ln.bbox, ocrConfidence: ln.conf, reviewRequired: review, reason: reason || (value === null ? 'Not legible — not inferred' : null), validation: null };
  }
  function ocrExtract(doc) {
    const fields = [];
    for (const page of doc.pages) for (const ln of page.lines) {
      const t = ln.text, low = ln.conf < 0.8 ? 'Low OCR confidence — verify against source' : null;
      let m;
      if ((m = /^Patient:\s*(DEMO-\d+)$/.exec(t))) fields.push(ocrField('patient.reference', m[1], m[1], null, page, ln, low));
      else if ((m = /^(Test [A-Z]):\s*(\d+(?:\.\d+)?)\s*([A-Za-z/%µ]+)?$/.exec(t))) fields.push(ocrField('observation.value', m[2], +m[2], m[3] || null, page, ln, m[3] ? low : 'Measurement unit not documented'));
      else if ((m = /^Date:\s*(\d{1,2}\/\d{1,2}\/\d{4})$/.exec(t))) fields.push(ocrField('observation.effectiveDate', m[1], null, null, page, ln, 'Day/month order not stated — source text kept, not normalised'));
      else if ((m = /^Medication:\s*(.+)$/.exec(t))) fields.push(ocrField('medication.name', m[1], m[1], null, page, ln, low));
      else if ((m = /^Dose:\s*(.+)$/.exec(t))) fields.push(ocrField('medication.dose', m[1], ln.conf < 0.5 ? null : m[1], null, page, ln, ln.conf < 0.5 ? 'Illegible handwriting — dose not inferred' : low));
    }
    return { documentId: doc.id, extractionStatus: fields.some(f => f.reviewRequired) ? 'review_required' : 'extracted', fields, clinicalVerification: 'pending', inferredClinicalFacts: [], model: 'document-ocr 0.2.0-demo (synthetic rule engine)' };
  }
  // Contract check: every non-null value must literally appear in its source line.
  const noHallucination = ex => ex.inferredClinicalFacts.length === 0 && ex.fields.every(f => f.value === null || f.sourceLine.includes(String(f.value)));

  /* ---------------- CDSS (Zone B: advisory only) ---------------- */
  function cdssEvaluate(ctx) {
    const cards = [];
    const card = (id, guideline, relevantFindings, missingInformation, clinicalConsiderations, limitations) => ({
      advisoryId: 'CDSS-DEMO-' + id, type: 'clinical_guidance', patientDataVersion: ctx.recordVersion, guidelineReference: guideline,
      guidelineVersion: 'v0.1-placeholder', relevantFindings, missingInformation, clinicalConsiderations,
      limitations: [...limitations, 'Demo rule — not clinically validated'], status: 'advisory_only', requiresClinicianReview: true, decision: null,
    });
    const bp = [...(ctx.observations || [])].reverse().find(o => o.code === 'bp');
    if (bp && (bp.value.sys >= 140 || bp.value.dia >= 90))
      cards.push(card('BP', 'DEMO-GL-HTN-001', [`BP ${bp.value.sys}/${bp.value.dia} mmHg (${bp.source}${bp.deviceId ? ' · ' + bp.deviceId : ''})`], ['Repeat measurement', 'Medication history review'], ['Reading above the demo threshold 140/90 — review against the approved national guideline'], ['Single reading' + (bp.quality !== 'ok' ? ', quality flag: ' + bp.quality : '')]));
    if (ctx.allergyStatus === 'not_documented')
      cards.push(card('ALG', 'DEMO-GL-SAFETY-001', [], ['Allergy status not documented'], ['Document allergy status before signing medication orders'], []));
    if ((ctx.symptoms || []).includes('fever') && (ctx.durationDays || 0) >= 3)
      cards.push(card('FEV', 'DEMO-GL-FEVER-001', [`Fever reported for ${ctx.durationDays} days (patient-reported)`], ['Measured temperature'], ['Consider the evaluation pathway in the approved fever guideline'], ['Patient-reported symptom data']));
    for (const l of ctx.labs || []) if (l.flag && l.flag !== 'N')
      cards.push(card('LAB-' + l.code, 'DEMO-GL-LAB-001', [`${l.name}: ${l.value} ${l.unit || ''} (flag ${l.flag})`], [], ['Value outside the demo reference range — review'], ['Demo reference range']));
    if (ctx.pendingExtractions) for (const c of cards) c.limitations.push(`${ctx.pendingExtractions} extracted field(s) pending validation were excluded`);
    return cards;
  }

  /* ---------------- RBAC + ABAC ---------------- */
  const PERMS = {
    patient: ['register_self', 'verify_otp', 'give_consent', 'revoke_consent', 'verify_nid', 'no_nid', 'activate_passport', 'setup_passkey', 'login', 'submit_symptoms', 'hold_slot', 'book', 'cancel_booking', 'view_own_passport', 'upload_document', 'pair_device', 'device_observation', 'choose_pharmacy', 'request_callback', 'join_video', 'video_quality', 'followup_respond'],
    operator: ['register_patient', 'verify_nid', 'no_nid', 'give_consent', 'submit_symptoms', 'hold_slot', 'book', 'cancel_booking', 'escalate', 'request_callback', 'resolve_callback', 'update_demographics', 'device_observation', 'view_queue'],
    triage_nurse: ['triage_review', 'escalate', 'view_passport_summary'],
    doctor: ['view_passport', 'start_video', 'video_quality', 'end_video', 'write_notes', 'run_extraction', 'validate_extraction', 'cdss_evaluate', 'cdss_decision', 'record_allergy', 'draft_rx', 'order_lab', 'create_referral', 'sign_rx', 'amend_rx', 'cancel_rx', 'publish_diagnosis', 'discharge', 'authorize_referral', 'ack_critical', 'schedule_followup', 'break_glass'],
    hospital_admin: ['checkin', 'referral_accept', 'referral_redirect', 'referral_checkin', 'referral_start_care', 'referral_outcome', 'announce_delay', 'trigger_followup'],
    pharmacist: ['pharmacy_ack', 'pharmacy_reserve', 'pharmacy_verify', 'dispense', 'pharmacy_cancel'],
    lab_technician: ['lab_ack', 'lab_collect', 'lab_process', 'lab_enter_result'],
    lab_reviewer: ['lab_validate', 'lab_release', 'lab_correct'],
    inventory_officer: ['inv_adjust', 'inv_quarantine', 'inv_count', 'inv_requisition', 'inv_dispatch', 'inv_receive'],
    dghs_analyst: ['view_aggregate', 'prepare_dhis2'],
    security_auditor: ['view_audit'],
    ai_service: ['run_extraction', 'cdss_evaluate', 'triage_extract'],
    system_admin: ['adapter_toggle', 'replay_dlq', 'import_openmrs', 'sync_resolve', 'pull_dhis2_metadata'],
    ai_governance: ['ai_toggle', 'model_promote', 'model_rollback'],
    program_manager: ['review_requirement'],
  };
  const AI_FORBIDDEN = ['sign_rx', 'amend_rx', 'publish_diagnosis', 'discharge', 'authorize_referral'];
  const CLINICAL_ONLY = ['sign_rx', 'amend_rx', 'cancel_rx', 'publish_diagnosis', 'discharge', 'authorize_referral'];
  function can(role, action, ctx = {}) {
    if (role === 'ai_service' && AI_FORBIDDEN.includes(action)) return { allow: false, reason: 'AI service may not sign, publish a diagnosis, discharge or authorise a referral (advisory only)' };
    if (role !== 'doctor' && CLINICAL_ONLY.includes(action)) return { allow: false, reason: `Only an authorised clinician may ${action.replace(/_/g, ' ')} — role "${role}" denied` };
    if (!(PERMS[role] || []).includes(action)) return { allow: false, reason: `Role "${role}" lacks permission "${action}"` };
    if (ctx.needsConsent && !ctx.consentActive && !ctx.breakGlass) return { allow: false, reason: 'No active patient consent for this purpose' };
    if (ctx.facility && ctx.actorFacility && ctx.facility !== ctx.actorFacility && !ctx.crossFacility) return { allow: false, reason: 'Facility isolation: record belongs to another facility' };
    return { allow: true, reason: ctx.breakGlass ? 'Break-glass access (reason recorded, audited)' : 'Permitted by role + attributes' };
  }

  /* ---------------- audit hash chain ---------------- */
  function chainEntry(prevHash, entry) {
    const body = Object.assign({}, entry, { prevHash });
    return Object.assign(body, { hash: sha256(prevHash + '|' + canon(Object.assign({}, body, { hash: undefined }))) });
  }
  function verifyChain(entries) {
    let prev = 'GENESIS';
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const expect = sha256(prev + '|' + canon(Object.assign({}, e, { hash: undefined })));
      if (e.prevHash !== prev || e.hash !== expect) return { ok: false, brokenAt: i };
      prev = e.hash;
    }
    return { ok: true, length: entries.length };
  }

  /* ---------------- notifications (no clinical detail in SMS/IVR/USSD) ---------------- */
  const SMS = {
    otp: ['স্বাস্থ্যসাথী (ডেমো): আপনার ওটিপি {code}। ৫ মিনিট বৈধ। কাউকে জানাবেন না।', 'ShasthyaSathi (demo): your OTP is {code}. Valid 5 minutes. Do not share it.'],
    appointment_confirmed: ['অ্যাপয়েন্টমেন্ট নিশ্চিত: {when}, {facility}। টোকেন {token}।', 'Appointment confirmed: {when}, {facility}. Token {token}.'],
    appointment_reminder: ['মনে করিয়ে দিচ্ছি: {when} আপনার অ্যাপয়েন্টমেন্ট। টোকেন {token}।', 'Reminder: appointment at {when}. Token {token}.'],
    queue_delay: ['দুঃখিত, অপেক্ষার সময় আনুমানিক {minutes} মিনিট বেড়েছে। টোকেন {token}।', 'Sorry, the estimated wait increased by {minutes} min. Token {token}.'],
    appointment_cancelled: ['আপনার অ্যাপয়েন্টমেন্ট বাতিল হয়েছে। নতুন বুকিংয়ের জন্য অ্যাপ বা ডেমো USSD কোড *০০০# ব্যবহার করুন।', 'Your appointment was cancelled. Rebook in the app or via demo USSD code *000#.'],
    rx_signed: ['আপনার প্রেসক্রিপশন প্রস্তুত। অ্যাপে নিরাপদে দেখুন বা ফার্মেসিতে আপনার টোকেন দেখান।', 'Your prescription is ready. View it securely in the app.'],
    medicine_status: ['আপনার ওষুধ সরবরাহের অবস্থা হালনাগাদ হয়েছে।', 'Your medicine fulfilment status was updated.'],
    lab_released: ['আপনার পরীক্ষার রিপোর্ট প্রস্তুত। অ্যাপে দেখুন।', 'Your test report is ready. View it in the app.'],
    referral_accepted: ['রেফারেল গৃহীত: {facility}, {when}। টোকেন {token}। পরিচয়পত্র সঙ্গে আনুন।', 'Referral accepted: {facility}, {when}. Token {token}. Bring your ID.'],
    referral_closed: ['আপনার রেফারেল সম্পন্ন হয়েছে। ফলো-আপ নির্দেশনা অ্যাপে দেখুন।', 'Your referral is complete. Follow-up instructions are in the app.'],
    followup_due: ['ফলো-আপের সময় হয়েছে। অ্যাপে উত্তর দিন বা ডেমো USSD কোড *০০০# ডায়াল করুন।', 'Your follow-up is due. Reply in the app or dial demo USSD code *000#.'],
    triage_reviewed: ['একজন নার্স আপনার তথ্য দেখেছেন। পরবর্তী ধাপ অ্যাপে দেখুন।', 'A nurse reviewed your information. See next steps in the app.'],
    callback: ['অপারেটর শীঘ্রই আপনাকে কল করবেন।', 'An operator will call you back shortly.'],
  };
  function smsText(tpl, data = {}, lang = 'bn') {
    const t = SMS[tpl];
    if (!t) throw new Error('Unknown template ' + tpl);
    return t[lang === 'en' ? 1 : 0].replace(/\{(\w+)\}/g, (_, k) => (data[k] === undefined ? '' : String(data[k])));
  }
  const SENSITIVE = /(diagnos|রোগ নির্ণয়|\bmg\b|tablet|capsule|ট্যাবলেট|ক্যাপসুল|demo analgesic|demo antibiotic|demo antihypertensive|demo antidiabetic|demo ors|NID-\d)/i;
  const smsSafe = text => !SENSITIVE.test(text);

  /* ---------------- forecasting (population level only) ---------------- */
  const avg = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
  function forecast(series, horizon, futureRain) {
    const byMonth = {};
    for (const p of series) (byMonth[+p.period.slice(5, 7)] = byMonth[+p.period.slice(5, 7)] || []).push(p);
    const seasonal = m => avg(byMonth[m].map(p => p.value)), rainAvg = m => avg(byMonth[m].map(p => p.rain));
    const res = series.map(p => { const m = +p.period.slice(5, 7); return { r: p.value - seasonal(m), x: p.rain - rainAvg(m) }; });
    const sxx = res.reduce((s, o) => s + o.x * o.x, 0);
    const beta = sxx ? res.reduce((s, o) => s + o.r * o.x, 0) / sxx : 0;
    const sd = Math.sqrt(avg(res.map(o => (o.r - beta * o.x) ** 2)));
    const last12 = series.slice(-12).map(p => p.value), prev12 = series.slice(-24, -12).map(p => p.value);
    const trend = prev12.length ? avg(last12) / (avg(prev12) || 1) : 1;
    const [y, mo] = series[series.length - 1].period.split('-').map(Number);
    const points = [];
    for (let h = 1; h <= horizon; h++) {
      const d = new Date(Date.UTC(y, mo - 1 + h, 1)), m = d.getUTCMonth() + 1;
      const mean = Math.max(0, seasonal(m) * trend + beta * ((futureRain[h - 1] ?? rainAvg(m)) - rainAvg(m)));
      const band = 1.96 * sd * Math.sqrt(1 + h / 6);
      points.push({ period: `${d.getUTCFullYear()}-${String(m).padStart(2, '0')}`, mean: Math.round(mean), lo: Math.max(0, Math.round(mean - band)), hi: Math.round(mean + band) });
    }
    return { model: 'forecast 0.1.0-demo — seasonal baseline × trend + rainfall covariate', points, residualSd: Math.round(sd), beta: +beta.toFixed(2), trend: +trend.toFixed(2) };
  }

  /* ---------------- pilot planning calculators (§64, §66) ---------------- */
  function pilotOutcome({ demand, suitablePct, completionPct, saving }) {
    const avoided = Math.round(demand * (suitablePct / 100) * (completionPct / 100));
    return { avoided, other: demand - avoided, savings: avoided * saving };
  }
  function pilotBudget({ months, team, setup, ops, contingencyPct }) {
    const subtotal = months * (team + ops) + setup;
    return { subtotal, contingency: Math.round(subtotal * contingencyPct) / 100, total: Math.round(subtotal * (100 + contingencyPct)) / 100 };
  }

  /* ---------------- HL7 FHIR R4 mapping (shapes only; profiles pending national IG) ---------------- */
  const TAG = { tag: [{ system: 'urn:demo:tag', code: 'SYNTHETIC', display: 'Synthetic demo data' }] };
  const ref = (type, id) => ({ reference: `${type}/${id}` });
  const fhir = {
    patient: p => ({ resourceType: 'Patient', id: p.id, meta: TAG, identifier: [{ system: 'urn:demo:internal-uuid', value: p.id }, ...(p.healthId ? [{ system: 'urn:demo:national-health-id', value: p.healthId }] : []), ...(p.nidToken ? [{ system: 'urn:demo:nid-verification-token', value: p.nidToken.slice(0, 16) }] : [])], name: [{ text: p.name.en }, { text: p.name.bn, extension: [{ url: 'urn:demo:lang', valueCode: 'bn' }] }], gender: p.sex === 'F' ? 'female' : p.sex === 'M' ? 'male' : 'unknown', birthDate: p.dob, telecom: [{ system: 'phone', value: p.phone }] }),
    appointment: a => ({ resourceType: 'Appointment', id: a.id, meta: TAG, status: a.status === 'confirmed' ? 'booked' : a.status === 'completed' ? 'fulfilled' : a.status === 'cancelled' ? 'cancelled' : a.status === 'checked_in' ? 'checked-in' : 'pending', start: new Date(a.start).toISOString(), participant: [{ actor: ref('Patient', a.patientId), status: 'accepted' }, { actor: ref('Practitioner', a.prId), status: 'accepted' }], slot: [ref('Slot', a.slotId)], identifier: [{ system: 'urn:demo:token', value: a.token }] }),
    encounter: e => ({ resourceType: 'Encounter', id: e.id, meta: TAG, status: e.status === 'completed' ? 'finished' : 'in-progress', class: { code: e.mode === 'video' ? 'VR' : 'AMB' }, subject: ref('Patient', e.patientId), participant: [{ individual: ref('Practitioner', e.prId) }], serviceProvider: ref('Organization', e.facilityId) }),
    observation: o => ({ resourceType: 'Observation', id: o.id, meta: TAG, status: 'final', code: { text: o.label }, subject: ref('Patient', o.patientId), effectiveDateTime: o.at, ...(o.code === 'bp' ? { component: [{ code: { text: 'Systolic' }, valueQuantity: { value: o.value.sys, unit: 'mmHg', system: 'http://unitsofmeasure.org', code: 'mm[Hg]' } }, { code: { text: 'Diastolic' }, valueQuantity: { value: o.value.dia, unit: 'mmHg', system: 'http://unitsofmeasure.org', code: 'mm[Hg]' } }] } : { valueQuantity: { value: o.value, unit: o.unit } }), ...(o.deviceId ? { device: ref('Device', o.deviceId) } : {}), extension: [{ url: 'urn:demo:source', valueCode: o.source }, { url: 'urn:demo:quality', valueCode: o.quality }] }),
    medicationRequest: (rx, it, i) => ({ resourceType: 'MedicationRequest', id: `${rx.id}-${i + 1}`, meta: TAG, status: rx.status === 'signed' ? 'active' : rx.status === 'cancelled' ? 'cancelled' : 'completed', intent: 'order', medicationCodeableConcept: { coding: [{ system: 'urn:demo:national-drug-catalog', code: it.code, display: it.name }] }, subject: ref('Patient', rx.patientId), encounter: ref('Encounter', rx.encounterId), requester: ref('Practitioner', rx.prId), dosageInstruction: [{ text: it.instructionBn, doseAndRate: [{ doseQuantity: { value: +it.dose, unit: it.unit } }], route: { text: it.route }, timing: { code: { text: it.frequency } } }], dispenseRequest: { quantity: { value: +it.quantity }, expectedSupplyDuration: { value: +it.durationDays, unit: 'd', system: 'http://unitsofmeasure.org', code: 'd' }, numberOfRepeatsAllowed: +it.refills || 0 } }),
    serviceRequest: (id, patientId, encounterId, code, display, category) => ({ resourceType: 'ServiceRequest', id, meta: TAG, status: 'active', intent: 'order', category: [{ text: category }], code: { coding: [{ system: 'urn:demo:loinc-placeholder', code, display }] }, subject: ref('Patient', patientId), encounter: ref('Encounter', encounterId) }),
    diagnosticReport: (lo, results) => ({ resourceType: 'DiagnosticReport', id: lo.reportId || lo.id + '-R', meta: TAG, status: lo.status === 'corrected' ? 'corrected' : 'final', subject: ref('Patient', lo.patientId), basedOn: [ref('ServiceRequest', lo.id)], result: results.map((r, i) => ({ display: `${r.name}: ${r.value} ${r.unit || ''}`, reference: `Observation/${lo.id}-${i + 1}` })) }),
    task: r => ({ resourceType: 'Task', id: r.id, meta: TAG, status: { created: 'requested', sent: 'requested', accepted: 'accepted', checked_in: 'in-progress', in_care: 'in-progress', completed: 'completed', follow_up_required: 'completed', closed: 'completed', redirected: 'rejected', cancelled: 'cancelled', expired: 'cancelled' }[r.status] || 'requested', intent: 'order', for: ref('Patient', r.patientId), identifier: [{ system: 'urn:demo:referral-code', value: r.code }], owner: ref('Organization', r.to), requester: ref('Organization', r.from) }),
    consent: c => ({ resourceType: 'Consent', id: c.id, meta: TAG, status: c.status === 'active' ? 'active' : 'inactive', patient: ref('Patient', c.patientId), dateTime: c.at, policy: [{ uri: 'urn:demo:consent:' + c.version }], provision: { provision: Object.entries(c.scopes).map(([k, v]) => ({ type: v ? 'permit' : 'deny', purpose: [{ code: k }] })) } }),
    bundle: (type, resources) => ({ resourceType: 'Bundle', type, meta: TAG, timestamp: new Date().toISOString(), entry: resources.map(r => ({ fullUrl: `urn:demo:${r.resourceType}/${r.id}`, resource: r })) }),
  };

  return {
    sha256, canon, hashOf, rnd, hex, uid, uuid, opaqueCode, codeWellFormed, toBn, fromBn, nfc,
    LEX, SYMPTOM, extractSymptoms, triage, TRIAGE_RULESET,
    FSM, move, rxChecks, signPayload, verifySignature, systemSign,
    onHand, quarantined, available, rop, itemRop, stockStatus, fefo, suggestReorder, fulfillmentCheck,
    checkReferralCode, envelope, CONFLICT_MATRIX, conflictPolicy, OFFLINE_MATRIX,
    SAMPLE_DOCS, ocrExtract, noHallucination, cdssEvaluate,
    PERMS, can, chainEntry, verifyChain, SMS, smsText, smsSafe, forecast, pilotOutcome, pilotBudget, fhir,
  };
});
