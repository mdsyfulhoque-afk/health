/* Citizen channels: the patient app (phone frame, Bangla default) and the feature phone (USSD · IVR · SMS). */
(function (root) {
  const V = (root && root.UHC && root.UHC.V) || require('./views-common.js');
  const { D, S, html, raw, L, num, pick, when, day, btn, badge, note, opts, qr, pending, run, nm, classChip, fmtObs, prName, facName, medName, spec } = V;
  const PID = 'DEMO-001';
  const me = () => S.st.patients[PID];
  const loggedIn = () => !!(S.st.auth.session && S.st.auth.session.patientId === PID);
  const speak = text => btn('🔊 ' + L('শুনুন', 'Listen'), 'shell.speak', { text }, 'ghost sm', 'aria-label="' + L('পড়ে শোনান', 'Read aloud') + '"');
  const EMERGENCY_BN = 'এটি জরুরি অবস্থা হতে পারে। দেরি না করে নিকটস্থ হাসপাতালের জরুরি বিভাগে যান অথবা ৯৯৯ (জাতীয় জরুরি সেবা) নম্বরে কল করুন। একা থাকলে আশেপাশের কাউকে ডাকুন।';
  const EMERGENCY_EN = 'This may be an emergency. Go to the nearest hospital emergency department now or call 999 (national emergency service). If you are alone, call someone nearby.';
  const KIND_BN = { identity: 'পরিচয়', symptom: 'উপসর্গ', observation: 'পরিমাপ', document: 'আপলোড করা নথি', extraction: 'স্বয়ংক্রিয় পাঠ (যাচাই বাকি)', external: 'বাইরের রেকর্ড', diagnosis: 'চিকিৎসকের মূল্যায়ন', allergy: 'অ্যালার্জি', prescription: 'প্রেসক্রিপশন', dispense: 'ওষুধ বিতরণ', lab: 'ল্যাব রিপোর্ট', referral: 'রেফারেল', followup: 'ফলো-আপ' };
  const CLASS_BN = { Identity: 'পরিচয়', 'Patient-reported': 'রোগীর দেওয়া তথ্য', 'Source-tagged observation': 'উৎস-চিহ্নিত পরিমাপ', 'Unverified source': 'অযাচাইকৃত উৎস', 'Pending validation': 'যাচাই বাকি', 'Clinically reviewed': 'চিকিৎসক যাচাই করেছেন', 'Clinician-authored': 'চিকিৎসকের লেখা', 'Verified clinical order': 'যাচাইকৃত চিকিৎসা আদেশ', 'Verified fulfillment': 'যাচাইকৃত বিতরণ', 'Lab-validated': 'ল্যাব-যাচাইকৃত' };
  const cls = c => (V.lang() === 'en' ? classChip(c) : html`<span title="${c}">${classChip(CLASS_BN[c] || c)}</span>`);
  const LEVEL = { emergency: ['জরুরি', 'Emergency', 'bad'], urgent: ['দ্রুত দেখা দরকার', 'Urgent', 'warn'], uncertain: ['নার্স দেখবেন', 'Nurse will review', 'warn'], routine: ['সাধারণ', 'Routine', 'ok'], 'self-care': ['বাড়িতে যত্ন', 'Self-care', 'ok'] };
  const PATHWAY = { emergency: ['জরুরি নির্দেশনা', 'Emergency guidance'], 'nurse-review': ['নার্সের পর্যালোচনা', 'Nurse review'], telemedicine: ['ভিডিও পরামর্শ', 'Video consultation'], 'in-person': ['সরাসরি সাক্ষাৎ', 'In-person visit'], 'home-care': ['বাড়িতে যত্ন', 'Home care'] };
  const SYM_ICONS = [['fever', '🌡'], ['cough', '😮‍💨'], ['cold', '🤧'], ['headache', '🤕'], ['abdominal_pain', '🫃'], ['diarrhoea', '🚻'], ['vomiting', '🤢'], ['weakness', '🛌'], ['rash', '🖐'], ['breathless', '🫁'], ['chest_pain', '❤'], ['bleeding', '🩸']];
  const RED_Q = [['unconscious', 'অজ্ঞান হয়ে যাওয়া', 'Fainting / unconscious'], ['convulsion', 'খিঁচুনি', 'Convulsion'], ['stroke_signs', 'মুখ বেঁকে যাওয়া বা কথা জড়ানো', 'Face droop or slurred speech'], ['heavy_bleeding', 'প্রচুর রক্তপাত', 'Heavy bleeding'], ['severe_breathless', 'তীব্র শ্বাসকষ্ট', 'Severe breathlessness'], ['chest_pain', 'বুকে তীব্র ব্যথা বা চাপ', 'Severe chest pain or pressure']];
  const SAMPLES = ['আমার তিন দিন ধরে জ্বর আর কাশি। শ্বাসকষ্ট নেই।', 'বুকে খুব ব্যথা আর ঘাম হচ্ছে', 'সর্দি ২ দিন', 'পাতলা পায়খানা আর খুব দুর্বল লাগছে', 'জ্বর নেই কাশি আছে', 'gorbhoboti, roktopat hocche'];

  /* ---------------- screens ---------------- */
  function emergencyBox() {
    return html`<div class="emergency-box" role="alert"><h2><span aria-hidden="true">⚠</span> ${L('জরুরি নির্দেশনা', 'Emergency guidance')}</h2>
      <p><b>${L(EMERGENCY_BN, EMERGENCY_EN)}</b></p>
      <p class="muted">${L('বুকিং বাধ্যতামূলক নয়। এই নির্দেশনা অফলাইনেও কাজ করে। (ডেমো লেখা — অনুমোদিত স্থানীয় নির্দেশনা প্রয়োজন)', 'No booking is required. This guidance works offline. (Demo text — approved local instructions required)')}</p>
      ${speak(L(EMERGENCY_BN, EMERGENCY_EN))}</div>`;
  }
  function welcome(ui) {
    return html`<h2>${L('আপনি কী সেবা চান?', 'What service do you need?')}</h2>
      <p class="muted">${L('সেবা নিতে প্রথমে নিবন্ধন করুন। জরুরি নির্দেশনা নিবন্ধন ছাড়াই পাওয়া যায়।', 'Register first to use services. Emergency guidance works without registration.')}</p>
      ${btn(L('নিবন্ধন করুন', 'Register'), 'p.screen', { screen: 'register' }, 'block')}
      <button type="button" class="emerg" data-act="p.screen" data-screen="emergency"><span class="ic" aria-hidden="true">⚠</span>${L('জরুরি সাহায্য (নিবন্ধন লাগবে না)', 'Emergency help (no registration needed)')}</button>
      ${note(L('এটি একটি ডেমো। কোনো বাস্তব রোগীর তথ্য বা সরকারি সেবা সংযুক্ত নেই।', 'This is a demo. No real patient data or government service is connected.'))}`;
  }
  function register(ui) {
    const p = me(), o = S.st.auth.pendingOtp;
    if (!p || !p.otpVerified) {
      if (o && o.patientId === PID) return html`<h2>${L('ওটিপি দিন', 'Enter the OTP')}</h2>
        <p>${L('DEMO-01700000001 নম্বরে ৬ অঙ্কের কোড পাঠানো হয়েছে (পাশের সিমুলেটেড SMS দেখুন)। কোড ৫ মিনিট বৈধ।', 'A 6-digit code was sent to DEMO-01700000001 (see the simulated SMS beside the phone). Valid for 5 minutes.')}</p>
        <form data-form="p.otp"><label for="otp">${L('ওটিপি', 'OTP')}</label><input id="otp" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required>
        <button class="btn block" type="submit">${L('যাচাই করুন', 'Verify')}</button></form>${btn(L('আবার কোড পাঠান', 'Resend code'), 'p.resend', {}, 'ghost block')}`;
      return html`<h2>${L('নিবন্ধন', 'Registration')}</h2>${speak(L('মোবাইল নম্বর দিন, আমরা একটি কোড পাঠাব।', 'Enter your mobile number and we will send a code.'))}
        <div class="doc-card">${L('ডেমো চরিত্র', 'Demo persona')}: <b>${L('আমেনা খাতুন (নমুনা)', 'Amena Khatun (sample)')}</b> · ${L('৫৮ বছর', '58 yrs')}<br><small>DEMO-001 · DEMO-01700000001</small></div>
        <label for="ph">${L('মোবাইল নম্বর (সিনথেটিক)', 'Mobile number (synthetic)')}</label><input id="ph" type="text" value="DEMO-01700000001" readonly>
        ${btn(L('ওটিপি পাঠান', 'Send OTP'), 'p.register', {}, 'block')}`;
    }
    if (!S.st.consents.some(c => c.patientId === PID && c.status === 'active')) {
      if (pending(PID, 'give_consent').length) return note(L('সম্মতি এই ডিভাইসে সংরক্ষিত — সিঙ্ক বাকি।', 'Consent saved on this device — pending sync.'), 'warn');
      return html`<h2>${L('আপনার সম্মতি', 'Your consent')}</h2>${speak(L('আপনার তথ্য কে কীভাবে ব্যবহার করবে তা বেছে নিন।', 'Choose how your information may be used.'))}
        <p>${L('আপনার স্বাস্থ্য তথ্য শুধু আপনার চিকিৎসার জন্য ব্যবহার হবে। যেকোনো সময় সম্মতি প্রত্যাহার করতে পারবেন।', 'Your health information is used only for your care. You can withdraw consent at any time.')}</p>
        <form data-form="p.consent"><fieldset><legend>${L('অনুমতি', 'Permissions')} (CONSENT-DEMO-v1.2)</legend>
        <label class="inline"><input type="checkbox" checked disabled> ${L('চিকিৎসার জন্য (আবশ্যক)', 'For my care (required)')}</label>
        <label class="inline"><input type="checkbox" name="pharmacy" checked> ${L('ফার্মেসির সাথে প্রেসক্রিপশন শেয়ার', 'Share prescriptions with pharmacy')}</label>
        <label class="inline"><input type="checkbox" name="lab" checked> ${L('ল্যাবের সাথে শেয়ার', 'Share with laboratory')}</label>
        <label class="inline"><input type="checkbox" name="referral" checked> ${L('রেফারেল হাসপাতালের সাথে শেয়ার', 'Share with referral hospital')}</label>
        <label class="inline"><input type="checkbox" name="sms" checked> ${L('SMS বার্তা', 'SMS messages')}</label>
        <label class="inline"><input type="checkbox" name="research"> ${L('বেনামি গবেষণা (ঐচ্ছিক)', 'Anonymised research (optional)')}</label></fieldset>
        <button class="btn block" type="submit">${L('সম্মতি দিন', 'Give consent')}</button></form>`;
    }
    if (!['verified', 'provisional'].includes(p.idStatus)) {
      const q = pending(PID, 'verify_nid').length;
      return html`<h2>${L('জাতীয় পরিচয়পত্র যাচাই', 'National ID verification')}</h2>${speak(L('আপনার জাতীয় পরিচয়পত্র নম্বর ও জন্মতারিখ দিন।', 'Enter your national ID number and date of birth.'))}
        ${p.idStatus === 'pending_nid' ? note(L('এনআইডি সেবা সাময়িক বন্ধ — যাচাই বাকি আছে। পরে আবার চেষ্টা করুন অথবা এনআইডি ছাড়া এগিয়ে যান।', 'The NID service is temporarily unavailable — verification is pending. Retry later or continue without NID.'), 'warn') : ''}
        ${q ? note(L('যাচাই অনুরোধ এই ডিভাইসে সংরক্ষিত — সংযোগ ফিরলে যাচাই হবে।', 'Verification request saved on this device — it will run when connectivity returns.'), 'warn') : ''}
        <form data-form="p.nid"><label for="nid">${L('এনআইডি নম্বর (ডেমো)', 'NID number (demo)')}</label><input id="nid" name="nid" type="text" placeholder="DEMO-NID-7001" required>
        <label for="dob">${L('জন্মতারিখ', 'Date of birth')}</label><input id="dob" name="dob" type="date" value="1968-03-12" required>
        <p class="muted">${L('ডেমো: DEMO-NID-7001 · ১৯৬৮-০৩-১২। পূর্ণ এনআইডি সংরক্ষণ করা হয় না — শুধু কী-যুক্ত টোকেন ও শেষ ৪ অঙ্ক।', 'Demo: DEMO-NID-7001 · 1968-03-12. The full NID is never stored — only a keyed token and the last 4 digits.')}</p>
        <button class="btn block" type="submit">${L('যাচাই করুন', 'Verify')}</button></form>
        ${btn(L('আমার এনআইডি নেই — অস্থায়ী আইডি নিন', 'I have no NID — get a provisional ID'), 'p.nonid', {}, 'ghost block')}`;
    }
    if (!p.passportActive) return html`<h2>${L('হেলথ আইডি ও হেলথ পাসপোর্ট', 'Health ID & Health Passport')}</h2>
      <p>${L('পরিচয় যাচাই হয়েছে', 'Identity verified')}: ${badge(p.idStatus)} ${p.nidMasked ? html`<code>${p.nidMasked}</code>` : ''}</p>
      ${btn(L('হেলথ পাসপোর্ট চালু করুন', 'Activate Health Passport'), 'p.activate', {}, 'block')}`;
    return html`<h2>${L('দ্রুত ও নিরাপদ লগইন', 'Fast, secure login')}</h2>
      <p>${L('এই ফোনে আঙুলের ছাপ বা মুখ দিয়ে লগইনের ব্যবস্থা (পাসকি) চালু করবেন? বায়োমেট্রিক তথ্য ফোনেই থাকে — সার্ভারে যায় না।', 'Set up fingerprint or face login (passkey) on this phone? Biometrics stay on the phone — never sent to the server.')}</p>
      ${btn(L('আঙুলের ছাপ', 'Fingerprint'), 'p.passkey', { method: 'fingerprint' }, 'block')}${btn(L('মুখ শনাক্তকরণ', 'Face'), 'p.passkey', { method: 'face' }, 'ghost block')}${btn(L('এখন নয়', 'Not now'), 'p.skipPasskey', {}, 'link')}`;
  }
  function login() {
    const p = me(), o = S.st.auth.pendingOtp;
    return html`<h2>${L('লগইন', 'Log in')}</h2><p>${nm(p)} · <code>${p.healthId}</code></p>
      ${p.passkey ? btn(L('আঙুলের ছাপ/মুখ দিয়ে লগইন (পাসকি)', 'Log in with passkey'), 'p.login', { method: 'passkey' }, 'block') : ''}
      ${o && o.patientId === PID ? html`<form data-form="p.otp"><label for="otp2">${L('ওটিপি', 'OTP')}</label><input id="otp2" name="code" inputmode="numeric" maxlength="6" type="text" required><button class="btn block" type="submit">${L('লগইন', 'Log in')}</button></form>`
        : btn(L('ওটিপি দিয়ে লগইন', 'Log in with OTP'), 'p.resend', {}, 'ghost block')}
      ${p.passkey ? note(L('পাসকি অফলাইনেও এই ডিভাইস আনলক করে।', 'The passkey unlocks this device even offline.')) : ''}`;
  }
  function home(ui) {
    const p = me();
    const appts = Object.values(S.st.appointments).filter(a => a.patientId === PID && ['confirmed', 'checked_in', 'in_progress'].includes(a.status)).sort((a, b) => a.start - b.start);
    const live = appts.find(a => a.encounterId && S.st.encounters[a.encounterId] && S.st.encounters[a.encounterId].video && S.st.encounters[a.encounterId].video.state === 'ringing');
    const due = S.st.tasks.filter(t => t.patientId === PID && t.status === 'due');
    const notes = S.st.notifications.filter(n => n.patientId === PID && !n.suppressed).slice(-3).reverse();
    const pend = pending(PID).length;
    return html`<p class="row"><span>${L('স্বাগতম', 'Welcome')}, <b>${nm(p)}</b></span><span class="right">${badge(p.idStatus)}</span></p>
      <p class="muted"><code>${p.healthId}</code>${pend ? html` · ${badge(L(num(pend) + 'টি সিঙ্ক বাকি', pend + ' pending sync'), 'warn')}` : ''}</p>
      ${live ? html`<div class="note n-ok"><b>${L('ডাক্তার ভিডিও কলে আপনাকে ডাকছেন', 'The doctor is calling you')}</b> — ${prName(live.prId)}<br>${btn(L('কলে যোগ দিন', 'Join call'), 'p.join', { appt: live.id })}</div>` : ''}
      ${due.map(t => html`<div class="note n-warn"><b>${L('ফলো-আপ: আপনি এখন কেমন আছেন?', 'Follow-up: how are you feeling now?')}</b><div class="row">${btn(L('ভালো', 'Better'), 'p.followup', { task: t.id, response: 'better' }, 'sm')}${btn(L('একই রকম', 'Same'), 'p.followup', { task: t.id, response: 'same' }, 'ghost sm')}${btn(L('খারাপ', 'Worse'), 'p.followup', { task: t.id, response: 'worse' }, 'danger sm')}</div></div>`)}
      <h2>${L('আপনি কী সেবা চান?', 'What service do you need?')} ${speak(L('আপনি কী সেবা চান? ডাক্তার দেখাব, অ্যাপয়েন্টমেন্ট, হেলথ পাসপোর্ট, প্রেসক্রিপশন, পরীক্ষার রিপোর্ট, সহায়তা।', 'What service do you need? See a doctor, appointments, health passport, prescriptions, test reports, help.'))}</h2>
      <div class="svc">
        <button type="button" data-act="p.screen" data-screen="symptoms"><span class="ic" aria-hidden="true">🩺</span>${L('ডাক্তার দেখাব', 'See a doctor')}</button>
        <button type="button" data-act="p.tab" data-tab="appts"><span class="ic" aria-hidden="true">📅</span>${L('অ্যাপয়েন্টমেন্ট', 'Appointments')}</button>
        <button type="button" data-act="p.tab" data-tab="passport"><span class="ic" aria-hidden="true">📘</span>${L('হেলথ পাসপোর্ট', 'Health Passport')}</button>
        <button type="button" data-act="p.screen" data-screen="rx"><span class="ic" aria-hidden="true">💊</span>${L('প্রেসক্রিপশন', 'Prescriptions')}</button>
        <button type="button" data-act="p.screen" data-screen="labs"><span class="ic" aria-hidden="true">🧪</span>${L('পরীক্ষার রিপোর্ট', 'Test reports')}</button>
        <button type="button" data-act="p.tab" data-tab="help"><span class="ic" aria-hidden="true">🤝</span>${L('সহায়তা চাই', 'Get help')}</button>
      </div>
      <div class="row" style="margin-top:.6rem">${btn(L('ডিভাইস দিয়ে মাপুন', 'Measure with a device'), 'p.screen', { screen: 'devices' }, 'ghost')}${btn(L('রিপোর্ট আপলোড', 'Upload a report'), 'p.screen', { screen: 'upload' }, 'ghost')}</div>
      <button type="button" class="emerg" data-act="p.screen" data-screen="emergency"><span class="ic" aria-hidden="true">⚠</span>${L('জরুরি সাহায্য', 'Emergency help')}</button>
      ${appts.length ? html`<h3 style="margin-top:1rem">${L('পরবর্তী অ্যাপয়েন্টমেন্ট', 'Next appointment')}</h3><div class="doc-card"><b>${when(appts[0].start)}</b> · ${prName(appts[0].prId)}<br>${L('টোকেন', 'Token')} <code>${appts[0].token}</code> · ${appts[0].mode === 'video' ? L('ভিডিও', 'Video') : L('সরাসরি', 'In person')}</div>` : ''}
      ${notes.length ? html`<h3>${L('বার্তা', 'Notifications')}</h3>${notes.map(n => html`<div class="sms">${S.st.prefs.privacy ? L('নতুন বার্তা — দেখতে অ্যাপ আনলক করুন (গোপনীয়তা মোড)', 'New message — unlock to view (privacy mode)') : n.text[V.lang()]}<small>${when(n.at)}</small></div>`)}` : ''}`;
  }
  function symptoms(ui) {
    const p = me(), f = ui.p.form || {}, text = f.text !== undefined ? f.text : ui.p.text;
    const icons = [].concat(f.icons || []), reds = [].concat(f.redFlags || []);
    const pv = ui.p.understood ? D.extractSymptoms(text) : null;
    const female = p.sex === 'F' && (V.ageOf(p) || 0) < 55;
    return html`<h2>${L('আপনার সমস্যা বলুন', 'Tell us your problem')} ${speak(L('আপনার সমস্যা লিখুন বা বলুন, অথবা ছবি থেকে বেছে নিন।', 'Type or say your problem, or choose from the pictures.'))}</h2>
      ${S.st.prefs.aiDown ? note(L('স্বয়ংক্রিয় ভাষা বোঝার সেবা এখন বন্ধ — নিচের ছবি থেকে বেছে নিন।', 'Automatic language understanding is unavailable — choose from the pictures below.'), 'warn') : ''}
      <form data-form="p.symptoms">
        <label for="sx">${L('লিখুন বা বলুন', 'Type or speak')}</label>
        <textarea id="sx" name="text" lang="bn" placeholder="${L('যেমন: তিন দিন ধরে জ্বর আর কাশি', 'e.g. fever and cough for three days')}">${text || ''}</textarea>
        <div class="row">${btn('🎤 ' + L('বলুন', 'Speak'), 'p.voice', {}, 'ghost sm', `aria-expanded="${!!ui.p.voice}"`)}${ui.p.transcript ? badge(L('কণ্ঠ → লেখা (সিমুলেটেড)', 'voice → text (simulated)'), 'info') : ''}</div>
        ${ui.p.voice ? html`<p class="muted">${L('সিমুলেটেড ট্রান্সক্রিপ্ট: একটি বাক্য বেছে নিন (বাস্তব বাংলা ASR পাইলটে যাচাই হবে; এই ডেমো কোনো অডিও রেকর্ড বা পাঠায় না)।', 'Simulated transcript: pick an utterance (real Bangla ASR is validated in the pilot; this demo records and sends no audio).')}</p>
          <div class="chips-row">${SAMPLES.map(s => btn(s, 'p.sample', { text: s }, 'ghost'))}</div>` : ''}
        <fieldset><legend>${L('অথবা ছবি থেকে বেছে নিন', 'Or choose from pictures')}</legend><div class="symptoms">${SYM_ICONS.map(([c, ic]) => html`<label class="${D.SYMPTOM[c].red ? 'red' : ''}"><input type="checkbox" name="icons" value="${c}" data-multi ${icons.includes(c) ? raw('checked') : ''}><span class="ic" aria-hidden="true">${ic}</span>${pick(D.SYMPTOM[c].label)}</label>`)}</div></fieldset>
        <div class="form-grid"><div><label for="dd">${L('কত দিন ধরে?', 'For how long?')}</label><select id="dd" name="durationDays">${opts([['', L('বলা নেই', 'Not said')], ['0', L('আজ থেকে', 'Since today')], ['1', L('১ দিন', '1 day')], ['2', L('২ দিন', '2 days')], ['3', L('৩ দিন', '3 days')], ['5', L('৫ দিন', '5 days')], ['7', L('১ সপ্তাহ', '1 week')], ['14', L('২ সপ্তাহের বেশি', '2+ weeks')]], f.durationDays)}</select></div>
        <div><label for="sv">${L('কতটা কষ্ট?', 'How bad?')}</label><select id="sv" name="severity">${opts([['', L('বলা নেই', 'Not said')], ['mild', L('হালকা', 'Mild')], ['moderate', L('মাঝারি', 'Moderate')], ['severe', L('তীব্র', 'Severe')]], f.severity)}</select></div></div>
        ${female ? html`<label class="inline"><input type="checkbox" name="pregnant" ${f.pregnant ? raw('checked') : ''}> ${L('আমি গর্ভবতী', 'I am pregnant')}</label>` : ''}
        <fieldset><legend>${L('এগুলোর কোনোটি কি হচ্ছে?', 'Is any of these happening?')}</legend>${RED_Q.map(([c, bn, en]) => html`<label class="inline"><input type="checkbox" name="redFlags" value="${c}" data-multi ${reds.includes(c) ? raw('checked') : ''}> ${L(bn, en)}</label>`)}</fieldset>
        ${pv ? html`<div class="doc-card"><b>${L('আমরা যা বুঝেছি', 'What we understood')}</b> <small>(${L('নিশ্চিত করুন বা লেখা ঠিক করুন', 'confirm or edit the text')})</small><div class="chips-row">${pv.symptoms.length ? pv.symptoms.map(s => html`<span class="chip c-${s.negated ? 'info' : s.redFlag ? 'bad' : 'ok'}">${s.negated ? L('নেই: ', 'no ') : ''}${pick(s.label)}</span>`) : html`<span class="muted">${L('কিছু বোঝা যায়নি', 'Nothing understood')}</span>`}</div>
          <small>${L('সময়কাল', 'Duration')}: ${pv.durationDays === null ? '—' : num(pv.durationDays) + L(' দিন', ' d')} · ${L('তীব্রতা', 'Severity')}: ${pv.severity} · ${L('আস্থা', 'Confidence')}: ${num(Math.round(pv.confidence * 100))}%${pv.ambiguous ? html` · ${badge(L('দ্ব্যর্থক', 'ambiguous'), 'warn')}` : ''}</small></div>` : ''}
        <div class="row">${btn(L('আমরা কী বুঝলাম দেখুন', 'Check what we understood'), 'p.understood', {}, 'ghost')}<button class="btn" type="submit">${L('পাঠান', 'Submit')}</button></div>
      </form>
      ${note(L('এটি রোগ নির্ণয় নয়। নির্ধারিত (ডেমো) নিয়মে কোথায় যাবেন তা জানানো হয়; জরুরি লক্ষণ থাকলে সঙ্গে সঙ্গে জরুরি নির্দেশনা দেখানো হয়।', 'This is not a diagnosis. Fixed (demo) rules suggest where to go; red-flag symptoms immediately show emergency guidance.'))}`;
  }
  function result(ui) {
    const t = ui.p.triageId ? S.st.triage[ui.p.triageId] : null;
    const r = t ? t.result : ui.p.preview && ui.p.preview.result, ex = t ? t.extracted : ui.p.preview && ui.p.preview.extracted;
    if (!r) return html`<p class="empty">${L('কোনো ফলাফল নেই', 'No result')}</p>`;
    const [bn, en, kind] = LEVEL[r.level];
    const pathway = t && t.review ? t.review.pathway : r.pathway;
    return html`<h2>${L('ফলাফল', 'Result')} ${speak(L(bn + '। ' + PATHWAY[pathway][0], en + '. ' + PATHWAY[pathway][1]))}</h2>
      <p>${badge(L(bn, en), kind)} → <b>${L(PATHWAY[pathway][0], PATHWAY[pathway][1])}</b>${t ? '' : html` ${badge(L('অফলাইনে নির্ধারিত · সিঙ্ক বাকি', 'decided offline · pending sync'), 'warn')}`}</p>
      ${r.level === 'emergency' ? emergencyBox() : ''}
      ${ex ? html`<div class="chips-row">${ex.symptoms.map(s => html`<span class="chip c-${s.negated ? 'info' : s.redFlag ? 'bad' : 'ok'}">${s.negated ? L('নেই: ', 'no ') : ''}${pick(s.label)}</span>`)}</div>` : ''}
      <small class="muted">${r.reasons.join(' · ')}<br>${r.ruleSet}</small>
      ${t && t.status === 'awaiting_review' ? note(L('একজন নার্স আপনার তথ্য দেখবেন এবং প্রয়োজনে কল করবেন।', 'A nurse will review your information and call you if needed.'), 'warn') : ''}
      ${t && t.review ? note(L('নার্স পর্যালোচনা করেছেন', 'Reviewed by a nurse') + ': ' + L(PATHWAY[t.review.pathway][0], PATHWAY[t.review.pathway][1]) + (t.review.override ? ' — ' + t.review.reason : ''), 'ok') : ''}
      ${pathway === 'home-care' ? note(L('বাড়িতে বিশ্রাম নিন, প্রচুর পানি পান করুন। ৩ দিনের বেশি থাকলে বা খারাপ হলে আবার জানান। (প্রোটোকল DEMO-HC-01 — অনুমোদন সাপেক্ষ)', 'Rest at home and drink plenty of fluids. Tell us again if it lasts over 3 days or gets worse. (Protocol DEMO-HC-01 — pending approval)'), 'ok') : ''}
      ${r.level !== 'emergency' && pathway !== 'home-care' ? btn(L('ডাক্তারের সময় নিন', 'Book a doctor'), 'p.bookFrom', { mode: pathway === 'telemedicine' ? 'video' : 'in_person' }, 'block') : ''}
      ${btn(L('অপারেটরের কলব্যাক চাই', 'Request an operator callback'), 'p.quickCallback', { reason: 'Triage follow-up' }, 'ghost block')}`;
  }
  function book(ui) {
    const off = S.st.net === 'offline', h = ui.p.hold;
    const docs = Object.values(S.st.practitioners).filter(pr => pr.specialty === ui.p.spec && (ui.p.gender === 'any' || pr.gender === ui.p.gender));
    const free = pr => Object.values(S.st.slots).filter(s => s.prId === pr.id && s.mode === ui.p.mode && s.status === 'free' && s.start > S.now()).sort((a, b) => a.start - b.start).slice(0, 6);
    if (h && S.st.slots[h.slotId]) {
      const sl = S.st.slots[h.slotId];
      return html`<h2>${L('স্লট সংরক্ষিত', 'Slot held')}</h2><div class="doc-card"><b>${when(sl.start)}</b><br>${prName(sl.prId)} · ${facName(sl.facilityId)}<br>${sl.mode === 'video' ? L('ভিডিও পরামর্শ', 'Video consultation') : L('সরাসরি সাক্ষাৎ', 'In-person visit')}</div>
        <p>${L('নিশ্চিত করার সময় বাকি', 'Time left to confirm')}: <b data-countdown="${sl.hold ? sl.hold.until : 0}">05:00</b></p>
        ${btn(L('বুকিং নিশ্চিত করুন', 'Confirm booking'), 'p.confirm', {}, 'block')}${btn(L('অন্য সময় বাছুন', 'Choose another time'), 'p.unhold', {}, 'ghost block')}`;
    }
    return html`<h2>${L('ডাক্তার ও সময় বাছুন', 'Choose a doctor and time')} ${speak(L('বিশেষজ্ঞ, ডাক্তারের লিঙ্গ ও পরামর্শের ধরন বেছে নিন।', 'Choose the specialty, doctor gender and consultation type.'))}</h2>
      <div class="form-grid" data-scope="p.filters">
        <div><label for="bs">${L('বিশেষজ্ঞ', 'Specialty')}</label><select id="bs" name="spec" data-change="p.filter">${opts(Object.keys(S.SPECIALTIES).map(k => [k, spec(k)]), ui.p.spec)}</select></div>
        <div><label for="bg">${L('ডাক্তার', 'Doctor')}</label><select id="bg" name="gender" data-change="p.filter">${opts([['any', L('যেকোনো', 'Any')], ['F', L('নারী ডাক্তার', 'Female doctor')], ['M', L('পুরুষ ডাক্তার', 'Male doctor')]], ui.p.gender)}</select></div>
        <div><label for="bm">${L('ধরন', 'Type')}</label><select id="bm" name="mode" data-change="p.filter">${opts([['video', L('ভিডিও', 'Video')], ['in_person', L('সরাসরি', 'In person')]], ui.p.mode)}</select></div></div>
      ${off && S.st.live && S.st.live.on ? note(L('অফলাইন: লাইভ মোডে বুকিংয়ের জন্য সংযোগ প্রয়োজন — "Go online" চাপুন।', 'Offline: live-mode booking needs a connection — press "Go online".'), 'warn') : off ? note(L('অফলাইন: লাইভ স্লট হোল্ড সম্ভব নয়। বুকিং অনুরোধ এই ডিভাইসে সংরক্ষিত হবে এবং সংযোগ ফিরলে চূড়ান্ত নিশ্চিতকরণ হবে।', 'Offline: live slot holds are unavailable. Your request is saved on this device and confirmed authoritatively when connectivity returns.'), 'warn') : ''}
      ${docs.length ? docs.map(pr => {
        const fs = pr.modes.includes(ui.p.mode) ? free(pr) : [];
        return html`<div class="doc-card"><b>${pick(pr.name)}</b> ${pr.roster === 'on_duty' ? badge(L('ডিউটিতে', 'on duty'), 'ok') : badge(L('ছুটিতে', 'on leave'), 'warn')}<br>
          <small>${spec(pr.specialty)} · ${L(num(pr.years) + ' বছরের অভিজ্ঞতা', pr.years + ' yrs experience')} · ${facName(pr.facilityId)} · ${pr.fee ? L('ফি ৳' + num(pr.fee) + ' (ডেমো)', 'Fee ৳' + pr.fee + ' (demo)') : L('বিনামূল্যে (সরকারি)', 'Free (government)')}</small>
          ${!pr.modes.includes(ui.p.mode) ? html`<p class="muted">${L('এই ধরনের পরামর্শ দেন না', 'Does not offer this consultation type')}</p>`
            : fs.length ? html`<div class="slots">${fs.map(s => btn(day(s.start) + ' ' + new Date(s.start).toTimeString().slice(0, 5), 'p.hold', { slot: s.id }, 'ghost sm'))}</div>`
            : html`<p class="muted">${pr.roster === 'on_duty' ? L('খালি সময় নেই', 'No free slots') : L('রোস্টার অনুযায়ী এখন বুকিং বন্ধ', 'Bookings closed per roster')}</p>`}</div>`;
      }) : html`<p class="empty">${L('এই বাছাইয়ে কোনো ডাক্তার নেই', 'No doctor matches')}</p>`}`;
  }
  function tokenScreen(ui) {
    const a = S.st.appointments[ui.p.lastAppt];
    if (!a) return appts(ui);
    return html`<h2>${L('বুকিং নিশ্চিত', 'Booking confirmed')} ${speak(L('আপনার বুকিং নিশ্চিত হয়েছে। টোকেন ' + a.token, 'Your booking is confirmed. Token ' + a.token))}</h2>
      <div class="token"><div class="muted">${L('আপনার টোকেন', 'Your token')}</div><div class="big">${a.token}</div><div>${when(a.start)}</div><div>${prName(a.prId)}</div><small>${facName(a.facilityId)}</small></div>
      ${qr(a.token + '|' + a.id, 120)}${note(L('SMS-এ টোকেন পাঠানো হয়েছে। সময়মতো আসুন বা ভিডিও কলের জন্য অ্যাপ খোলা রাখুন।', 'The token was sent by SMS. Arrive on time, or keep the app open for the video call.'), 'ok')}
      ${ui.p.keepHold ? btn(L('ডেমো: “নিশ্চিত করুন” আবার চাপুন (একই idempotency key)', 'Demo: tap “Confirm” again (same idempotency key)'), 'p.retryBook', {}, 'ghost block') : ''}
      ${btn(L('আমার অ্যাপয়েন্টমেন্ট', 'My appointments'), 'p.tab', { tab: 'appts' }, 'ghost block')}`;
  }
  function appts(ui) {
    const list = Object.values(S.st.appointments).filter(a => a.patientId === PID).sort((a, b) => b.start - a.start);
    const pend = pending(PID, 'book');
    const refs = Object.values(S.st.referrals).filter(r => r.patientId === PID);
    return html`<h2>${L('অ্যাপয়েন্টমেন্ট', 'Appointments')}</h2>
      ${pend.map(e => html`<div class="doc-card">${badge(L('নিশ্চিতকরণের অপেক্ষায়', 'Pending authoritative confirmation'), 'warn')}<br>${S.st.slots[e.payload.slotId] ? when(S.st.slots[e.payload.slotId].start) + ' · ' + prName(S.st.slots[e.payload.slotId].prId) : e.payload.slotId}<br><small>${L('অফলাইনে সংরক্ষিত — সিঙ্ক হলে টোকেন পাবেন', 'Saved offline — you get a token after sync')}</small></div>`)}
      ${list.length || pend.length ? list.map(a => {
        const e = a.encounterId && S.st.encounters[a.encounterId], v = e && e.video;
        return html`<div class="doc-card"><b>${when(a.start)}</b> ${badge(a.status)}<br>${prName(a.prId)} · ${a.mode === 'video' ? L('ভিডিও', 'Video') : L('সরাসরি', 'In person')}<br><small>${L('টোকেন', 'Token')} <code>${a.token}</code> · ${facName(a.facilityId)}</small>
          <div class="row">${v && v.state !== 'ended' ? btn(L('ভিডিও কলে যোগ দিন', 'Join video call'), 'p.join', { appt: a.id }, 'sm') : ''}${a.status === 'confirmed' && a.start > S.now() ? btn(L('বাতিল', 'Cancel'), 'p.cancel', { appt: a.id }, 'danger sm') : ''}</div></div>`;
      }) : html`<p class="empty">${L('কোনো অ্যাপয়েন্টমেন্ট নেই', 'No appointments yet')}</p>`}
      ${btn(L('নতুন বুকিং', 'New booking'), 'p.screen', { screen: 'symptoms' }, 'block')}
      ${refs.length ? html`<h2 style="margin-top:1rem">${L('রেফারেল', 'Referrals')}</h2>${refs.map(r => html`<div class="doc-card"><b>${facName(r.to)}</b> ${badge(r.status)}<br><small>${spec(r.specialty)} · ${r.urgency}</small>
        ${r.token ? html`<br>${L('সময়', 'Time')}: <b>${when(r.slot)}</b> · ${L('টোকেন', 'Token')} <code>${r.token}</code>` : ''}
        ${['sent', 'accepted'].includes(r.status) ? html`${qr(r.code, 110)}<small>${L('হাসপাতালের ডেস্কে এই কোড ও হেলথ আইডির শেষ ৪ অঙ্ক দেখান।', 'Show this code and the last 4 digits of your Health ID at the hospital desk.')}</small>` : ''}
        ${r.counterNote ? html`<p><b>${L('ফেরত পরিকল্পনা', 'Return plan')}:</b> ${r.counterNote}</p>` : ''}</div>`)}` : ''}`;
  }
  function video(ui) {
    const a = S.st.appointments[ui.p.videoAppt], e = a && S.st.encounters[a.encounterId], v = e && e.video;
    if (!v) return appts(ui);
    const MODE = { 'video-hd': L('ভিডিও (ভালো সংযোগ)', 'Video (good connection)'), 'video-low': L('কম মানের ভিডিও', 'Low-quality video'), 'audio-only': L('শুধু অডিও', 'Audio only'), callback: L('কল বিচ্ছিন্ন — কলব্যাক আসবে', 'Call dropped — you will be called back') };
    return html`<h2>${L('ভিডিও পরামর্শ', 'Video consultation')}</h2>
      <div class="video"><div><b>${prName(a.prId)}</b><br>${badge(v.state)} ${badge(MODE[v.mode] || v.mode, 'info')}<p>${v.state === 'connected' ? L('সংযুক্ত — ডাক্তার আপনার কথা শুনছেন (সিমুলেটেড)', 'Connected — the doctor can hear you (simulated)') : v.state === 'ringing' ? L('ডাক্তার কল করছেন…', 'The doctor is calling…') : L('কল শেষ', 'Call ended')}</p></div><div class="self">${L('আপনি', 'You')}</div></div>
      ${v.state === 'ringing' ? btn(L('যোগ দিন', 'Join'), 'p.join', { appt: a.id }, 'block') : ''}${btn(L('বের হন', 'Leave'), 'p.tab', { tab: 'appts' }, 'ghost block')}
      ${note(L('সিমুলেটেড কল — ক্যামেরা বা মাইক্রোফোন ব্যবহার হয় না। সংযোগ দুর্বল হলে স্বয়ংক্রিয়ভাবে কম মানের ভিডিও → অডিও → কলব্যাক।', 'Simulated call — no camera or microphone is used. On a weak connection it degrades video → low video → audio → callback.'))}`;
  }
  function passport(ui) {
    const p = me(), recs = (S.st.passport[PID] || []).slice().reverse(), k = ui.p.kind || 'all';
    const pend = pending(PID).filter(e => ['submit_symptoms', 'device_observation', 'upload_document'].includes(e.opType));
    const kinds = ['all', 'prescription', 'lab', 'observation', 'document', 'referral'];
    return html`<h2>${L('হেলথ পাসপোর্ট', 'Health Passport')} ${speak(L('এখানে আপনার সব স্বাস্থ্য তথ্য উৎসসহ দেখা যায়।', 'All your health records, with their source.'))}</h2>
      <p><code>${p.healthId}</code> · ${badge(p.idStatus)} ${p.nidMasked ? html`· NID <code>${p.nidMasked}</code>` : ''}</p>
      <div class="chips-row" role="group" aria-label="${L('ছাঁকনি', 'Filter')}">${kinds.map(x => btn(x === 'all' ? L('সব', 'All') : L(KIND_BN[x], x), 'p.kind', { kind: x }, k === x ? 'sm' : 'ghost sm', `aria-pressed="${k === x}"`))}</div>
      ${pend.length ? html`<h3>${L('এই ডিভাইসে সংরক্ষিত — সিঙ্ক বাকি', 'Saved on this device — pending sync')}</h3><ul class="timeline">${pend.map(e => html`<li class="pending-rec"><b>${{ submit_symptoms: L('উপসর্গ', 'Symptoms'), device_observation: L('পরিমাপ', 'Measurement'), upload_document: L('আপলোড', 'Upload') }[e.opType]}</b> ${badge(L('সিঙ্ক বাকি', 'pending sync'), 'warn')}<br><small>${e.opType === 'device_observation' ? (e.payload.kind === 'bp' ? `${e.payload.sys}/${e.payload.dia} mmHg` : e.payload.value) : e.opType === 'submit_symptoms' ? e.payload.text || (e.payload.icons || []).join(', ') : e.payload.sample} · ${when(e.createdAt)}</small></li>`)}</ul>` : ''}
      <ul class="timeline">${recs.filter(r => k === 'all' || r.kind === k || (k === 'document' && ['extraction', 'external'].includes(r.kind))).map(r => html`<li><b>${L(KIND_BN[r.kind] || r.title, r.title)}</b> ${cls(r.classification)}<br><small>${r.summary}</small><br><small class="muted">${when(r.at)} · ${r.author}</small></li>`)}</ul>
      ${btn(L('প্রেসক্রিপশন দেখুন', 'View prescriptions'), 'p.screen', { screen: 'rx' }, 'ghost block')}`;
  }
  function rxScreen(ui) {
    const list = Object.values(S.st.prescriptions).filter(r => r.patientId === PID).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    return html`<h2>${L('প্রেসক্রিপশন', 'Prescriptions')}</h2>${list.length ? list.map(rx => {
      const ok = D.verifySignature(rx.signed), o = Object.values(S.st.pharmacyOrders).filter(x => x.rxId === rx.id).pop();
      return html`<div class="doc-card"><b>${rx.id}</b> v${rx.version} ${badge(rx.status)} ${ok ? badge(L('স্বাক্ষর যাচাই সফল', 'signature valid'), 'ok') : badge(L('স্বাক্ষর অবৈধ', 'signature INVALID'), 'bad')}<br><small>${prName(rx.prId)} · ${when(rx.createdAt)}</small>
        <ul>${rx.items.map(i => html`<li>${i.name} — ${i.dose} ${i.unit}, ${i.frequency}, ${num(i.durationDays)} ${L('দিন', 'days')} (${num(i.quantity)})${i.instructionBn ? html`<br><small>${i.instructionBn}</small>` : ''}</li>`)}</ul>
        ${rx.status === 'signed' ? html`${qr(rx.qrRef, 110)}<p>${L('ফার্মেসি', 'Pharmacy')}: <b>${facName(rx.routing.pharmacyId)}</b> ${o ? badge(o.status) : ''}</p>
          <div class="row">${['PHA-SAV', 'PHA-PART'].filter(x => x !== rx.routing.pharmacyId).map(x => btn(L('ফার্মেসি বদলান: ', 'Switch to: ') + facName(x), 'p.pharmacy', { rx: rx.id, pharmacy: x }, 'ghost sm'))}</div>` : ''}
        ${rx.supersedes ? html`<small>${L('আগের সংস্করণ বাতিল করে নতুন', 'Supersedes')} ${rx.supersedes}</small>` : ''}</div>`;
    }) : html`<p class="empty">${L('কোনো প্রেসক্রিপশন নেই', 'No prescriptions yet')}</p>`}
      ${note(L('ওষুধের নাম ও ডোজ শুধু এই নিরাপদ অ্যাপে দেখানো হয় — SMS-এ কখনো নয়।', 'Medicine names and doses appear only in this secure app — never in SMS.'))}`;
  }
  function labsScreen(ui) {
    const list = Object.values(S.st.labOrders).filter(l => l.patientId === PID);
    return html`<h2>${L('পরীক্ষার রিপোর্ট', 'Test reports')}</h2>${list.length ? list.map(l => html`<div class="doc-card"><b>${l.tests.map(t => S.st.catalog.labs[t].name).join(', ')}</b> ${badge(l.status)}<br><small>${facName(l.labId)} · ${when(l.createdAt)}</small>
      ${['released', 'corrected'].includes(l.status) ? html`<table><thead><tr><th>${L('পরীক্ষা', 'Test')}</th><th>${L('ফল', 'Result')}</th><th>${L('রেফারেন্স', 'Reference')}</th></tr></thead><tbody>${l.results.map(r => html`<tr><td>${r.name}</td><td><b>${r.value}</b> ${r.unit || ''} ${r.flag !== 'N' ? badge(r.flag === 'critical' ? 'critical' : r.flag, r.flag === 'critical' ? 'bad' : 'warn') : ''}</td><td>${r.range}</td></tr>`)}</tbody></table>
        ${l.status === 'corrected' ? note(L('সংশোধিত রিপোর্ট (সংস্করণ ', 'Corrected report (version ') + l.version + '): ' + l.correctionReason, 'warn') : ''}${cls('Lab-validated')}`
        : html`<p class="muted">${L('রিপোর্ট এখনো প্রকাশ হয়নি', 'Report not released yet')}</p>`}</div>`) : html`<p class="empty">${L('কোনো পরীক্ষা নেই', 'No tests yet')}</p>`}`;
  }
  function devices(ui) {
    const obs = S.st.observations.filter(o => o.patientId === PID).slice(-6).reverse(), pend = pending(PID, 'device_observation'), r = ui.p.reading || {};
    return html`<h2>${L('ডিভাইস দিয়ে মাপুন', 'Measure with a device')}</h2>
      ${Object.values(S.st.devices).map(d => html`<div class="doc-card"><b>${d.name}</b> <small><code>${d.id}</code></small><br><small>${L('ক্যালিব্রেশন বৈধ', 'Calibration valid until')}: ${d.calibrationValidUntil}</small> ${d.calibrationValidUntil < S.dayStr(S.now()) ? badge(L('ক্যালিব্রেশন দরকার', 'calibration due'), 'warn') : ''}
        ${d.paired && d.paired.patientId === PID ? html`<form data-form="p.measure" data-key="${d.id}" data-device="${d.id}" data-kind="${d.type}"><div class="form-grid">${d.type === 'bp' ? html`<div><label>${L('সিস্টোলিক', 'Systolic')}</label><input name="sys" type="number" value="${r[d.id] ? r[d.id].sys : ''}" required></div><div><label>${L('ডায়াস্টোলিক', 'Diastolic')}</label><input name="dia" type="number" value="${r[d.id] ? r[d.id].dia : ''}" required></div>`
          : html`<div><label>${S.KINDS[d.type].bn} (${S.KINDS[d.type].unit})</label><input name="value" type="number" step="0.1" value="${r[d.id] ? r[d.id].value : ''}" required></div>`}</div>
          <div class="row">${btn(L('ডিভাইস থেকে পড়ুন (সিমুলেটেড BLE)', 'Read from device (simulated BLE)'), 'p.simulate', { device: d.id }, 'ghost sm')}<button class="btn sm" type="submit">${L('সংরক্ষণ', 'Save')}</button></div></form>`
          : btn(L('পেয়ার করুন (সিমুলেটেড ব্লুটুথ)', 'Pair (simulated Bluetooth)'), 'p.pair', { device: d.id }, 'ghost sm')}</div>`)}
      <details><summary>${L('ডিভাইস ছাড়া নিজে লিখুন', 'Enter manually without a device')}</summary><form data-form="p.manual"><div class="form-grid"><div><label>${L('ধরন', 'Type')}</label><select name="kind">${opts(Object.entries(S.KINDS).filter(([k]) => k !== 'bp').map(([k, x]) => [k, x.bn]))}</select></div><div><label>${L('মান', 'Value')}</label><input name="value" type="number" step="0.1" required></div></div><button class="btn sm" type="submit">${L('সংরক্ষণ', 'Save')}</button></form></details>
      <h3>${L('সাম্প্রতিক পরিমাপ', 'Recent measurements')}</h3>
      ${pend.map(e => html`<div class="sms">${e.payload.kind === 'bp' ? `${e.payload.sys}/${e.payload.dia} mmHg` : e.payload.value} ${badge(L('সিঙ্ক বাকি', 'pending sync'), 'warn')}</div>`)}
      ${obs.length ? obs.map(o => html`<div class="sms"><b>${fmtObs(o)}</b> · ${S.KINDS[o.code].bn} ${badge(o.source, 'info')} ${o.quality !== 'ok' ? badge(o.quality) : ''}<small>${when(o.at)}${o.deviceId ? ' · ' + o.deviceId : ''}</small></div>`) : pend.length ? '' : html`<p class="empty">${L('এখনো কোনো পরিমাপ নেই', 'No measurements yet')}</p>`}
      ${note(L('পরিমাপ উৎসসহ সংরক্ষিত হয় (ডিভাইস/নিজে লেখা)। অস্বাভাবিক মান আবার মাপতে বলা হয়।', 'Readings are stored with their source (device/manual). Implausible values ask for a repeat.'))}`;
  }
  function upload(ui) {
    const docs = Object.values(S.st.documents).filter(d => d.patientId === PID), pend = pending(PID, 'upload_document');
    return html`<h2>${L('রিপোর্ট আপলোড', 'Upload a report')}</h2>
      ${note(L('এই ডেমোতে আসল ফাইল আপলোড বন্ধ — শুধু সিনথেটিক নমুনা।', 'Real file upload is disabled in this demo — synthetic samples only.'), 'warn')}
      ${['lab', 'rx'].map(k => html`<div class="doc-card"><b>${L(D.SAMPLE_DOCS[k].titleBn, D.SAMPLE_DOCS[k].title)}</b><br>${btn(L('এই নমুনা আপলোড করুন', 'Upload this sample'), 'p.upload', { sample: k }, 'sm')}</div>`)}
      <h3>${L('আপলোড করা', 'Uploaded')}</h3>${pend.map(e => html`<div class="sms">${e.payload.sample} ${badge(L('সিঙ্ক বাকি', 'pending sync'), 'warn')}</div>`)}
      ${docs.map(d => html`<div class="sms"><b>${d.title}</b> ${badge(d.status)} ${cls(d.status === 'validated' ? 'Clinically reviewed' : 'Unverified source')}<small>${when(d.at)} · ${d.id}</small></div>`)}`;
  }
  function help(ui) {
    const cbs = S.st.callbacks.filter(c => c.patientId === PID).slice(-3).reverse();
    return html`<h2>${L('সহায়তা', 'Help')} ${speak(L('অপারেটরের সাহায্য চাইলে কলব্যাক অনুরোধ করুন।', 'Request a callback to get help from an operator.'))}</h2>
      <form data-form="p.callback"><label for="cr">${L('কী বিষয়ে সাহায্য দরকার?', 'What do you need help with?')}</label><select id="cr" name="reason">${opts([['বুকিং', L('বুকিং', 'Booking')], ['প্রেসক্রিপশন', L('প্রেসক্রিপশন', 'Prescription')], ['অ্যাপ ব্যবহার', L('অ্যাপ ব্যবহার', 'Using the app')], ['অন্যান্য', L('অন্যান্য', 'Other')]])}</select>
      <button class="btn block" type="submit">${L('অপারেটরের কলব্যাক চাই', 'Request an operator callback')}</button></form>
      ${cbs.map(c => html`<div class="sms">${c.reason} ${badge(c.status)}<small>${when(c.at)}</small></div>`)}
      <button type="button" class="emerg" data-act="p.screen" data-screen="emergency"><span class="ic" aria-hidden="true">⚠</span>${L('জরুরি সাহায্য', 'Emergency help')}</button>
      ${note(L('ইন্টারনেট নেই? সাধারণ ফোন থেকে ডেমো USSD কোড *০০০# ডায়াল করুন বা IVR-এ কল করুন (শর্টকোড অনুমোদন বাকি)।', 'No internet? Dial demo USSD code *000# or call the IVR from any phone (shortcode pending approval).'))}`;
  }
  function settings(ui) {
    const p = me(), pr = S.st.prefs, c = S.st.consents.filter(x => x.patientId === PID && x.status === 'active').pop();
    const SC = [['care', 'চিকিৎসা', 'Care'], ['pharmacy', 'ফার্মেসি', 'Pharmacy'], ['lab', 'ল্যাব', 'Laboratory'], ['referral', 'রেফারেল', 'Referral'], ['sms', 'SMS', 'SMS'], ['research', 'গবেষণা', 'Research']];
    return html`<h2>${L('সেটিংস', 'Settings')}</h2>
      ${[['lang', L('ভাষা: বাংলা', 'Language: English'), 'shell.lang'], ['large', L('বড় লেখা', 'Large text'), 'shell.large'], ['privacy', L('শেয়ার করা ডিভাইস মোড (নাম ও বার্তা লুকান)', 'Shared-device mode (hide names & messages)'), 'shell.privacy']].map(([k, label, a]) => html`<div class="row" style="justify-content:space-between;border-bottom:1px solid var(--line);padding:.3rem 0"><span>${label}</span>${btn(k === 'lang' ? (pr.lang === 'bn' ? 'English' : 'বাংলা') : pr[k] ? L('চালু', 'On') : L('বন্ধ', 'Off'), a, {}, 'ghost sm', `aria-pressed="${!!pr[k]}"`)}</div>`)}
      <h3 style="margin-top:.8rem">${L('সম্মতি', 'Consent')} ${c ? html`<small>${c.version}</small>` : ''}</h3>
      ${c ? SC.map(([k, bn, en]) => html`<div class="row" style="justify-content:space-between"><span>${L(bn, en)} ${c.scopes[k] ? badge(L('অনুমতি আছে', 'allowed'), 'ok') : badge(L('বন্ধ', 'off'), 'warn')}</span>${k === 'care' ? '' : c.scopes[k] ? btn(L('প্রত্যাহার', 'Withdraw'), 'p.revoke', { scope: k }, 'danger sm') : btn(L('অনুমতি দিন', 'Allow'), 'p.grant', { scope: k }, 'ghost sm')}</div>`) : html`<p class="empty">—</p>`}
      ${c ? btn(L('চিকিৎসার সম্মতি প্রত্যাহার', 'Withdraw consent for care'), 'p.revoke', { scope: 'care' }, 'danger sm') : ''}
      <h3 style="margin-top:.8rem">${L('নিরাপত্তা', 'Security')}</h3>
      <p>${L('পাসকি', 'Passkey')}: ${p.passkey ? badge(p.passkey.method, 'ok') : badge(L('নেই', 'none'), 'warn')} ${!p.passkey ? btn(L('চালু করুন', 'Set up'), 'p.passkey', { method: 'fingerprint' }, 'ghost sm') : ''}</p>
      <p class="muted">${L('ডিভাইস আইডি', 'Device ID')}: <code>${S.st.deviceId}</code><br>${L('এই ডেমোর তথ্য ব্রাউজারে সংরক্ষিত, এনক্রিপ্ট করা নয় (প্রোডাকশনে এনক্রিপ্টেড স্টোরেজ)।', 'Demo data is stored in this browser, NOT encrypted (production: encrypted storage).')}</p>
      ${btn(L('লগআউট', 'Log out'), 'p.logout', {}, 'ghost block')}`;
  }

  /* ---------------- patient app frame ---------------- */
  const TABS = [['home', '🏠', 'হোম', 'Home'], ['passport', '📘', 'পাসপোর্ট', 'Passport'], ['appts', '📅', 'অ্যাপয়েন্টমেন্ট', 'Appointments'], ['help', '🤝', 'সহায়তা', 'Help'], ['settings', '⚙', 'সেটিংস', 'Settings']];
  function phoneBody(ui) {
    const p = me(), s = ui.p.screen;
    if (s === 'emergency') return html`${emergencyBox()}${p && loggedIn() ? btn(L('অপারেটরের কলব্যাক চাই', 'Request an operator callback'), 'p.quickCallback', { reason: 'Emergency guidance shown' }, 'ghost block') : ''}${btn(L('ফিরে যান', 'Back'), 'p.screen', { screen: '' }, 'ghost block')}`;
    if (!p || !p.passportActive) { // onboarding wizard; its step is derived from the stored state
      const started = s === 'register' || (p && p.otpVerified) || (S.st.auth.pendingOtp && S.st.auth.pendingOtp.patientId === PID);
      return started ? register(ui) : welcome(ui);
    }
    if (!loggedIn()) return login(ui);
    if (!p.passkey && !ui.p.passkeyAsked) return register(ui); // one-time passkey offer
    const SCREENS = { symptoms, result, book, token: tokenScreen, video, rx: rxScreen, labs: labsScreen, devices, upload };
    if (s && SCREENS[s]) return html`${btn('← ' + L('ফিরে যান', 'Back'), 'p.screen', { screen: '' }, 'link')}${SCREENS[s](ui)}`;
    return { home, passport, appts, help, settings }[ui.p.tab](ui);
  }
  function patientView(ui) {
    const p = me(), st = S.status(), showTabs = p && p.passportActive && loggedIn();
    const smsList = S.st.sms.filter(m => m.to === 'DEMO-01700000001').slice(-6).reverse();
    return html`${V.roleHead('Patient app', 'patient', 'Bangla-first citizen app in a phone frame. Persona: Amena Khatun (sample), DEMO-001. Everything is synthetic.')}
      <div class="phone-wrap"><div class="phone" lang="${V.lang()}"><div class="status"><span>${new Date(S.now()).toTimeString().slice(0, 5)}</span><span>${st.net === 'offline' ? L('অফলাইন', 'Offline') : st.pending ? L('সিঙ্ক বাকি', 'Pending Sync') : L('অনলাইন', 'Online')} ${st.net === 'offline' ? '✈' : '📶'}</span></div>
        <div class="app-h"><b>স্বাস্থ্যসাথী</b><small>${L('ডিজিটাল স্বাস্থ্যসেবা · ডেমো', 'Digital healthcare · Demo')}</small></div>
        <div class="screen">${phoneBody(ui)}</div>
        ${showTabs ? html`<nav class="tabbar" aria-label="${L('অ্যাপ মেনু', 'App menu')}">${TABS.map(([id, ic, bn, en]) => html`<button type="button" data-act="p.tab" data-tab="${id}" ${!ui.p.screen && ui.p.tab === id ? raw('aria-current="page"') : ''}><span class="ic" aria-hidden="true">${ic}</span>${L(bn, en)}</button>`)}</nav>` : ''}</div>
      <div class="side-col">
        ${V.liveCard ? V.liveCard(ui) : ''}
        ${V.card('Simulated SMS inbox · DEMO-01700000001', smsList.length ? smsList.map(m => html`<div class="sms">${V.lang() === 'en' ? m.textEn : m.text}<small>${when(m.at)}</small></div>`) : html`<p class="empty">No messages yet.</p>`)}
        ${V.card('What to try here', html`<ol><li>Register → read the OTP from the SMS inbox → consent → NID <code>DEMO-NID-7001</code> / 1968-03-12 → activate the passport.</li><li>“See a doctor”: pick a sample utterance (simulated voice) → submit → book a video slot (5-minute hold).</li><li>Try the red-flag sample <i>বুকে খুব ব্যথা আর ঘাম হচ্ছে</i>: emergency guidance appears even offline, and booking is never forced.</li><li>Go offline (top bar) and save a measurement — it shows as Pending Sync until you go online.</li></ol>`)}
        ${V.card('Privacy by design', html`<ul><li>The full NID is never stored — only a keyed token and the masked last 4 digits.</li><li>SMS never contains diagnoses, medicine names or the full NID.</li><li>Voice input is a simulated transcript; text-to-speech uses on-device voices only.</li></ul>`)}
      </div></div>`;
  }

  /* ---------------- feature phone (USSD · IVR · SMS) ---------------- */
  const FP_SPECS = ['medicine', 'gynae', 'paediatrics', 'cardiology', 'dermatology'];
  const fpPt = ui => S.st.patients[ui.fp.persona];
  function fpDays() { const out = []; for (let i = 0; i < 3; i++) { const d = new Date(S.now()); d.setDate(d.getDate() + i); out.push(S.dayStr(d.getTime())); } return out; }
  function fpSlots(ui) { const c = ui.fp.ctx; return Object.values(S.st.slots).filter(s => s.mode === 'in_person' && s.status === 'free' && s.start > S.now() && S.dayStr(s.start) === c.day && S.st.practitioners[s.prId].specialty === c.spec).sort((a, b) => a.start - b.start).slice(0, 5); }
  const fpAppts = ui => Object.values(S.st.appointments).filter(a => a.patientId === ui.fp.persona && ['confirmed', 'checked_in'].includes(a.status) && a.start > S.now() - 3600e3).sort((a, b) => a.start - b.start);
  function fpText(ui) {
    const f = ui.fp, c = f.ctx, ivr = f.channel === 'ivr', b = s => D.toBn(s);
    const head = ivr ? 'IVR · বাংলা স্বয়ংক্রিয় নির্দেশনা' : 'USSD *০০০# (ডেমো)';
    const T = {
      idle: ivr ? 'ডেমো হেল্পলাইনে কল করতে\nসবুজ বোতাম চাপুন।\n\n(নম্বর অনুমোদন বাকি)' : 'ডায়াল করুন: *০০০#\nতারপর সবুজ বোতাম।\n\n(শর্টকোড অনুমোদন বাকি)',
      menu: ivr ? 'স্বাগতম। (ডেমো)\n১ চাপুন — বুকিং\n২ চাপুন — টোকেন\n৩ চাপুন — বাতিল\n৯ চাপুন — জরুরি নির্দেশনা\n০ চাপুন — অপারেটর' : 'স্বাস্থ্যসেবা (ডেমো)\n1. ডাক্তার বুকিং\n2. টোকেন দেখুন\n3. বুকিং বাতিল\n4. অপারেটর সহায়তা\n9. জরুরি নির্দেশনা\n0. ফিরে যান',
      spec: 'বিশেষজ্ঞ বাছুন:\n' + FP_SPECS.map((k, i) => `${i + 1}. ${S.SPECIALTIES[k][0]}`).join('\n') + '\n0. ফিরে যান',
      day: 'দিন বাছুন:\n' + fpDays().map((d, i) => `${i + 1}. ${new Date(d + 'T00:00').toLocaleDateString('bn-BD', { weekday: 'short', day: 'numeric', month: 'short' })}`).join('\n') + '\n0. ফিরে যান',
      slot: (() => { const sl = fpSlots(ui); return sl.length ? 'সময় বাছুন:\n' + sl.map((s, i) => `${i + 1}. ${b(new Date(s.start).toTimeString().slice(0, 5))} ${S.st.facilities[s.facilityId].code}`).join('\n') + '\n0. ফিরে যান' : 'এই দিনে খালি সময় নেই।\n0. ফিরে যান'; })(),
      confirm: c.slot && S.st.slots[c.slot] ? `নিশ্চিত করবেন?\n${new Date(S.st.slots[c.slot].start).toLocaleString('bn-BD', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}\n${S.st.facilities[S.st.slots[c.slot].facilityId].code}\n1. হ্যাঁ\n0. না` : 'স্লট পাওয়া যায়নি।\n0. ফিরে যান',
      done: c.msg || '',
      tokens: (() => { const a = fpAppts(ui); return a.length ? 'আপনার টোকেন:\n' + a.map(x => `${x.token}\n ${new Date(x.start).toLocaleString('bn-BD', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`).join('\n') + '\n0. ফিরে যান' : 'কোনো বুকিং নেই।\n0. ফিরে যান'; })(),
      cancel: (() => { const a = fpAppts(ui).filter(x => x.status === 'confirmed'); return a.length ? 'কোনটি বাতিল করবেন?\n' + a.map((x, i) => `${i + 1}. ${x.token}`).join('\n') + '\n0. ফিরে যান' : 'বাতিলের মতো বুকিং নেই।\n0. ফিরে যান'; })(),
      emergency: 'জরুরি অবস্থায় নিকটস্থ হাসপাতালের জরুরি বিভাগে যান বা ৯৯৯-এ কল করুন।\n(ডেমো নির্দেশনা)\n0. ফিরে যান',
    };
    return { head, body: T[f.screen] || '' };
  }
  function fpInput(ui, v) {
    const f = ui.fp, c = f.ctx, back = () => { f.screen = 'menu'; f.ctx = {}; };
    const n = parseInt(D.fromBn(v), 10);
    if (v === '0' && !['menu', 'idle'].includes(f.screen)) return back();
    switch (f.screen) {
      case 'menu':
        if (n === 1) f.screen = 'spec'; else if (n === 2) f.screen = 'tokens'; else if (n === 3) f.screen = 'cancel'; else if (n === 9) f.screen = 'emergency';
        else if ((n === 4 && f.channel === 'ussd') || (n === 0 && f.channel === 'ivr')) {
          const r = run(ui, 'request_callback', { patientId: f.persona, reason: f.channel.toUpperCase() + ': অপারেটর সহায়তা', channel: f.channel }, { channel: f.channel });
          f.screen = 'done'; c.msg = r.ok ? 'অনুরোধ গ্রহণ করা হয়েছে।\nএকজন অপারেটর আপনাকে কল করবেন।' : 'দুঃখিত, এখন সম্ভব নয়।';
        } else if (n === 0) { f.screen = 'idle'; f.ctx = {}; }
        return;
      case 'spec': if (n >= 1 && n <= FP_SPECS.length) { c.spec = FP_SPECS[n - 1]; f.screen = 'day'; } return;
      case 'day': if (n >= 1 && n <= 3) { c.day = fpDays()[n - 1]; f.screen = 'slot'; } return;
      case 'slot': { const sl = fpSlots(ui)[n - 1]; if (sl) { c.slot = sl.id; c.idem = D.uid('IDEM'); f.screen = 'confirm'; } return; }
      case 'confirm':
        if (n === 1) {
          const r = run(ui, 'book', { patientId: f.persona, slotId: c.slot, idemKey: c.idem, channel: f.channel }, { channel: f.channel });
          f.screen = 'done';
          c.msg = r.ok ? `বুকিং সফল।\nটোকেন ${r.result.token}\nSMS-এ বিস্তারিত পাঠানো হয়েছে।\n\n0. মূল মেনু` : `বুকিং হয়নি:\n${(r.error || r.reason || '').split(' / ')[0]}\n\n0. মূল মেনু`;
        }
        return;
      case 'cancel': {
        const a = fpAppts(ui).filter(x => x.status === 'confirmed')[n - 1];
        if (a) { const r = run(ui, 'cancel_booking', { apptId: a.id }, { channel: f.channel }); f.screen = 'done'; c.msg = r.ok ? 'বুকিং বাতিল হয়েছে।\nSMS পাঠানো হয়েছে।\n\n0. মূল মেনু' : 'বাতিল করা যায়নি।\n0. মূল মেনু'; }
        return;
      }
      default: return;
    }
  }
  function phoneView(ui) {
    const f = ui.fp, pt = fpPt(ui), t = fpText(ui);
    const persons = Object.values(S.st.patients).filter(p => p.channel !== 'app' || p.passportActive);
    const sms = pt ? S.st.sms.filter(m => m.to === pt.phone).slice(-8).reverse() : [];
    return html`${V.roleHead('Feature phone — USSD · IVR · SMS', 'patient', 'For citizens without a smartphone or internet. Same patient identity and workflow as the app. Sessions never show diagnoses, prescriptions or the full NID.')}
      <div class="phone-wrap">
        <div>
          <div class="row" data-scope="fp"><label for="fpp" class="inline">Persona</label><select id="fpp" name="persona" data-change="fp.persona" style="width:auto">${V.opts(persons.map(p => [p.id, `${p.id} · ${pick(p.name)}`]), f.persona)}</select></div>
          <div class="tabs" role="tablist">${[['ussd', 'USSD'], ['ivr', 'IVR'], ['sms', 'SMS']].map(([k, label]) => html`<button type="button" class="btn" role="tab" aria-selected="${f.channel === k}" data-act="fp.channel" data-channel="${k}">${label}</button>`)}</div>
          <div class="fp">${f.channel === 'sms'
            ? html`<div class="lcd" aria-live="polite"><div class="h">SMS · ${pt ? pt.phone : ''}</div>${sms.length ? sms.map(m => html`<div style="margin-bottom:.4rem">› ${m.text}</div>`) : 'কোনো বার্তা নেই।'}</div>`
            : html`<div class="lcd" aria-live="polite" lang="bn"><div class="h">${t.head}</div>${t.body}${f.screen !== 'idle' && f.screen !== 'done' ? html`<div class="entry" aria-label="Your input">${f.input || '_'}</div>` : ''}</div>
              <div class="keys">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map(k => html`<button type="button" class="key" data-act="fp.key" data-k="${k}" aria-label="Key ${k}">${k}</button>`)}
                <button type="button" class="key call" data-act="${f.screen === 'idle' ? 'fp.dial' : 'fp.ok'}" aria-label="${f.screen === 'idle' ? 'Call / dial' : 'Send'}">${f.screen === 'idle' ? '☎' : 'OK'}</button>
                <button type="button" class="key" data-act="fp.del" aria-label="Delete">⌫</button>
                <button type="button" class="key end" data-act="fp.end" aria-label="End session">✕</button></div>`}
          </div>
          ${f.channel === 'ivr' && f.screen !== 'idle' ? html`<p>${btn('🔊 Play prompt (on-device voice)', 'shell.speak', { text: t.body.replace(/\n/g, '। ') }, 'ghost sm')}</p>` : ''}
        </div>
        <div class="side-col">
          ${V.card('Channel rules (§11)', html`<ul><li>USSD and IVR run over the telecom network: they keep working when the app device is offline (try it with the top-bar toggle).</li><li>No clinical history, diagnosis, prescription or full NID in any session or SMS.</li><li>Limited identity check, rate limits, session expiry (180 s in production) and operator callback.</li><li>Shortcode and IVR number are <b>placeholders pending approval</b> — <code>*000#</code> is not a real code.</li></ul>`)}
          ${V.card('Persona', pt ? V.kv([['Patient', html`${pick(pt.name)} <code>${pt.id}</code>`], ['Phone', html`<code>${pt.phone}</code>`], ['Health ID', pt.healthId ? html`<code>${pt.healthId}</code>` : '—'], ['Upcoming tokens', fpAppts(ui).map(a => a.token).join(', ') || '—']]) : html`<p class="empty">Choose a persona.</p>`)}
          ${V.card('Try', html`<ol><li>USSD: press ☎ (dials *000#) → 1 → 1 → 1 → pick a time → 1 to confirm. A token arrives by SMS.</li><li>Go offline in the top bar and repeat: USSD still books (telecom channel), while the app queues.</li><li>IVR: press ☎ → 0 to request an operator callback; it appears in the operator console.</li></ol>`)}
        </div></div>`;
  }

  /* ---------------- handlers ---------------- */
  const A = V.act;
  A['p.tab'] = (ui, d) => { ui.p.tab = d.tab; ui.p.screen = null; };
  A['p.screen'] = (ui, d) => { ui.p.screen = d.screen || null; if (d.screen === 'symptoms') { ui.p.understood = false; ui.p.form = null; } };
  A['p.register'] = ui => { run(ui, 'register_self', { persona: PID }, { ok: L('ওটিপি পাঠানো হয়েছে (সিমুলেটেড SMS দেখুন)', 'OTP sent (see the simulated SMS)') }); ui.p.screen = 'register'; };
  A['p.resend'] = ui => { run(ui, 'resend_otp', { patientId: PID }, { ok: L('নতুন ওটিপি পাঠানো হয়েছে', 'New OTP sent') }); };
  A['p.otp'] = (ui, d) => { const r = run(ui, 'verify_otp', { patientId: PID, code: d.code }, { ok: L('মোবাইল নম্বর যাচাই হয়েছে', 'Mobile number verified') }); return r.ok ? { clearForm: 'p.otp' } : undefined; };
  A['p.consent'] = (ui, d) => { run(ui, 'give_consent', { patientId: PID, scopes: { pharmacy: !!d.pharmacy, lab: !!d.lab, referral: !!d.referral, sms: !!d.sms, research: !!d.research } }, { ok: L('সম্মতি সংরক্ষিত হয়েছে (রসিদসহ)', 'Consent recorded (with receipt)') }); };
  A['p.nid'] = (ui, d) => { run(ui, 'verify_nid', { patientId: PID, nid: String(d.nid || '').trim().toUpperCase(), dob: d.dob }, { ok: r => (r.status === 'pending' ? L('এনআইডি সেবা বন্ধ — যাচাই বাকি', 'NID service down — verification pending') : L('এনআইডি যাচাই সফল', 'NID verified')) }); };
  A['p.nonid'] = ui => { run(ui, 'no_nid', { patientId: PID, reason: 'no_nid' }, { ok: L('অস্থায়ী হেলথ আইডি তৈরি হয়েছে', 'Provisional Health ID created') }); };
  A['p.activate'] = ui => { run(ui, 'activate_passport', { patientId: PID }, { ok: L('হেলথ পাসপোর্ট চালু হয়েছে', 'Health Passport activated') }); };
  A['p.passkey'] = (ui, d) => { ui.p.passkeyAsked = true; run(ui, 'setup_passkey', { patientId: PID, method: d.method }, { ok: L('পাসকি চালু হয়েছে (সিমুলেটেড)', 'Passkey set up (simulated)') }); };
  A['p.skipPasskey'] = ui => { ui.p.skipPasskey = true; ui.p.passkeyAsked = true; };
  A['p.login'] = (ui, d) => { run(ui, 'login', { patientId: PID, method: d.method }, { ok: L('লগইন সফল', 'Logged in') }); };
  A['p.logout'] = ui => { S.st.auth.session = null; S.save(); ui.p.tab = 'home'; ui.p.screen = null; };
  A['p.voice'] = ui => { ui.p.voice = !ui.p.voice; };
  A['p.sample'] = (ui, d) => { ui.p.form = Object.assign({}, d, { text: d.text }); ui.p.text = d.text; ui.p.transcript = true; ui.p.understood = true; S.flag('voiceUsed'); return { clearForm: 'p.symptoms' }; };
  A['p.understood'] = (ui, d) => { ui.p.form = d; ui.p.text = d.text; ui.p.understood = true; return { clearForm: 'p.symptoms' }; };
  A['p.symptoms'] = (ui, d) => {
    const reds = [].concat(d.redFlags || []).map(x => (x === 'severe_breathless' ? 'breathless' : x));
    const r = run(ui, 'submit_symptoms', { patientId: PID, text: d.text || '', icons: [].concat(d.icons || []), durationDays: d.durationDays, severity: d.severity || undefined, pregnant: !!d.pregnant, redFlags: reds, channel: ui.p.transcript ? 'voice' : 'app', at: S.iso() });
    if (!r.ok) return undefined;
    ui.p.triageId = r.queued ? null : r.result.id; ui.p.preview = r.queued ? r.preview : null; ui.p.screen = 'result';
    ui.p.form = null; ui.p.text = ''; ui.p.transcript = false; ui.p.understood = false;
    if (!r.queued) ui.toast = null;
    return { clearForm: 'p.symptoms' };
  };
  A['p.bookFrom'] = (ui, d) => { ui.p.mode = d.mode; ui.p.screen = 'book'; ui.p.hold = null; };
  A['p.filter'] = (ui, d) => { ui.p[d.name] = d.value; };
  A['p.hold'] = (ui, d) => {
    if (S.st.net === 'offline') { const r = run(ui, 'book', { patientId: PID, slotId: d.slot, idemKey: D.uid('IDEM'), channel: 'app', triageId: ui.p.triageId }); if (r.ok) { ui.p.tab = 'appts'; ui.p.screen = null; } return; }
    const holdKey = D.uid('HOLD'), r = run(ui, 'hold_slot', { slotId: d.slot, holdKey, patientId: PID });
    if (r.ok) ui.p.hold = { slotId: d.slot, holdKey, idemKey: D.uid('IDEM') };
  };
  A['p.confirm'] = ui => {
    const h = ui.p.hold; if (!h) return;
    const r = run(ui, 'book', { patientId: PID, slotId: h.slotId, holdKey: h.holdKey, idemKey: h.idemKey, channel: 'app', triageId: ui.p.triageId }, { ok: res => (res.duplicate ? L('আগেই বুক করা — দ্বিতীয়বার বুকিং হয়নি', 'Already booked — no duplicate created') : L('বুকিং নিশ্চিত', 'Booking confirmed')) });
    if (r.ok) { ui.p.lastAppt = r.result.id; ui.p.screen = 'token'; ui.p.keepHold = h; ui.p.hold = null; }
    else if (/expired|মেয়াদ|শেষ/.test(r.error || '')) ui.p.hold = null;
  };
  A['p.retryBook'] = ui => { const h = ui.p.keepHold; if (h) run(ui, 'book', { patientId: PID, slotId: h.slotId, holdKey: h.holdKey, idemKey: h.idemKey, channel: 'app' }, { ok: res => (res.duplicate ? L('একই অনুরোধ আবার এসেছে — দ্বিতীয় বুকিং তৈরি হয়নি (idempotency)', 'Same request received again — no second booking created (idempotency)') : 'Booked') }); };
  A['p.unhold'] = ui => { ui.p.hold = null; };
  A['p.cancel'] = (ui, d) => { run(ui, 'cancel_booking', { apptId: d.appt }, { ok: L('বুকিং বাতিল হয়েছে', 'Booking cancelled') }); };
  A['p.join'] = (ui, d) => { const r = run(ui, 'join_video', { apptId: d.appt }); if (r.ok) { ui.p.videoAppt = d.appt; ui.p.screen = 'video'; } };
  A['p.pair'] = (ui, d) => { run(ui, 'pair_device', { deviceId: d.device, patientId: PID }, { ok: L('ডিভাইস পেয়ার হয়েছে', 'Device paired') }); };
  A['p.simulate'] = (ui, d) => {
    const dev = S.st.devices[d.device], rnd = (a, b) => Math.round(a + Math.random() * (b - a));
    const v = dev.type === 'bp' ? { sys: rnd(118, 156), dia: rnd(76, 98) } : dev.type === 'spo2' ? { value: rnd(93, 99) } : dev.type === 'glucose' ? { value: (rnd(48, 92) / 10).toFixed(1) } : { value: (rnd(366, 384) / 10).toFixed(1) };
    ui.p.reading = Object.assign({}, ui.p.reading, { [d.device]: v });
    return { clearForm: 'p.measure' };
  };
  A['p.measure'] = (ui, d) => { const r = run(ui, 'device_observation', { patientId: PID, deviceId: d.device, kind: d.kind, sys: d.sys, dia: d.dia, value: d.value, at: S.iso() }, { ok: o => L('সংরক্ষিত', 'Saved') + (o.quality !== 'ok' ? ' — ' + o.quality : '') }); if (r.ok) { ui.p.reading = {}; return { clearForm: 'p.measure' }; } return undefined; };
  A['p.manual'] = (ui, d) => { const r = run(ui, 'device_observation', { patientId: PID, kind: d.kind, value: d.value, at: S.iso() }, { ok: L('সংরক্ষিত (নিজে লেখা)', 'Saved (manual entry)') }); return r.ok ? { clearForm: 'p.manual' } : undefined; };
  A['p.upload'] = (ui, d) => { run(ui, 'upload_document', { patientId: PID, sample: d.sample, at: S.iso() }, { ok: L('আপলোড হয়েছে — চিকিৎসক যাচাই করবেন', 'Uploaded — a clinician will verify it') }); };
  A['p.pharmacy'] = (ui, d) => { run(ui, 'choose_pharmacy', { rxId: d.rx, pharmacyId: d.pharmacy }, { ok: L('ফার্মেসি বদলানো হয়েছে', 'Pharmacy changed') }); };
  A['p.followup'] = (ui, d) => { run(ui, 'followup_respond', { taskId: d.task, response: d.response }, { ok: d.response === 'worse' ? L('ধন্যবাদ — একজন নার্স দ্রুত যোগাযোগ করবেন', 'Thank you — a nurse will contact you soon') : L('ধন্যবাদ', 'Thank you') }); };
  A['p.callback'] = (ui, d) => { run(ui, 'request_callback', { patientId: PID, reason: d.reason, channel: 'app' }, { ok: L('অনুরোধ গ্রহণ করা হয়েছে — অপারেটর কল করবেন', 'Request received — an operator will call you') }); };
  A['p.quickCallback'] = (ui, d) => { run(ui, 'request_callback', { patientId: PID, reason: d.reason, channel: 'app' }, { ok: L('অনুরোধ গ্রহণ করা হয়েছে — অপারেটর কল করবেন', 'Request received — an operator will call you') }); };
  A['p.revoke'] = (ui, d) => { run(ui, 'revoke_consent', { patientId: PID, scope: d.scope }, { ok: L('সম্মতি প্রত্যাহার করা হয়েছে — নতুন রসিদ তৈরি', 'Consent withdrawn — new receipt issued') }); };
  A['p.grant'] = (ui, d) => { const c = S.st.consents.filter(x => x.patientId === PID && x.status === 'active').pop(); run(ui, 'give_consent', { patientId: PID, scopes: Object.assign({}, c ? c.scopes : {}, { [d.scope]: true }) }, { ok: L('অনুমতি দেওয়া হয়েছে', 'Permission granted') }); };
  A['p.kind'] = (ui, d) => { ui.p.kind = d.kind; };
  A['fp.persona'] = (ui, d) => { ui.fp.persona = d.value; ui.fp.screen = 'idle'; ui.fp.input = ''; ui.fp.ctx = {}; };
  A['fp.channel'] = (ui, d) => { ui.fp.channel = d.channel; ui.fp.screen = 'idle'; ui.fp.input = ''; ui.fp.ctx = {}; };
  A['fp.dial'] = ui => { ui.fp.screen = 'menu'; ui.fp.input = ''; ui.fp.ctx = {}; };
  A['fp.key'] = (ui, d) => { if (ui.fp.screen === 'idle') return; if (ui.fp.channel === 'ivr') { fpInput(ui, d.k); ui.fp.input = ''; } else ui.fp.input = (ui.fp.input + d.k).slice(0, 4); };
  A['fp.del'] = ui => { ui.fp.input = ui.fp.input.slice(0, -1); };
  A['fp.ok'] = ui => { const v = ui.fp.input; ui.fp.input = ''; if (ui.fp.screen === 'done') { ui.fp.screen = 'menu'; ui.fp.ctx = {}; return; } fpInput(ui, v); };
  A['fp.end'] = ui => { ui.fp.screen = 'idle'; ui.fp.input = ''; ui.fp.ctx = {}; };

  V.routes.patient = { render: patientView };
  V.routes.phone = { render: phoneView };
  V.patientInternals = { fpText, fpInput };
  if (typeof module === 'object' && module.exports) module.exports = V;
})(typeof self !== 'undefined' ? self : this);
