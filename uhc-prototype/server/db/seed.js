// Same synthetic seed values as js/store.js's seed() (facilities/practitioners/nidRegistry subset
// actually used by the registration->booking flow). Inserts are idempotent (ON CONFLICT DO NOTHING).

const FACILITIES = [
  ['FAC-SAV', 'SAV', 'সাভার উপজেলা স্বাস্থ্য কমপ্লেক্স (প্রস্তাবিত পাইলট · ডেমো)', 'Savar Upazila Health Complex (proposed pilot - demo)', 'UHC', 'hospital'],
  ['FAC-DH', 'DH1', 'জেলা সদর হাসপাতাল (ডেমো)', 'District Hospital (demo)', 'DH', 'hospital'],
  ['FAC-MCH', 'MCH', 'মেডিকেল কলেজ হাসপাতাল (ডেমো)', 'Medical College Hospital (demo)', 'MCH', 'hospital'],
];

const PRACTITIONERS = [
  ['PR-1001', 'ডা. ফারহানা ইসলাম (ডেমো)', 'Dr. Farhana Islam (demo)', 'medicine', 'F', 9, 'FAC-SAV', ['video', 'in_person'], 0, 'on_duty'],
  ['PR-1002', 'ডা. মাহমুদ হাসান (ডেমো)', 'Dr. Mahmud Hasan (demo)', 'medicine', 'M', 6, 'FAC-SAV', ['in_person', 'video'], 0, 'on_duty'],
  ['PR-1003', 'ডা. নাসরিন আক্তার (ডেমো)', 'Dr. Nasrin Akter (demo)', 'gynae', 'F', 12, 'FAC-SAV', ['in_person', 'video'], 0, 'on_duty'],
  ['PR-1004', 'ডা. রফিকুল ইসলাম (ডেমো)', 'Dr. Rafiqul Islam (demo)', 'paediatrics', 'M', 8, 'FAC-SAV', ['in_person'], 0, 'on_leave'],
  ['PR-1005', 'ডা. শারমিন সুলতানা (ডেমো)', 'Dr. Sharmin Sultana (demo)', 'cardiology', 'F', 15, 'FAC-DH', ['in_person', 'video'], 0, 'on_duty'],
  ['PR-1006', 'ডা. তানভীর আহমেদ (ডেমো)', 'Dr. Tanvir Ahmed (demo)', 'cardiology', 'M', 11, 'FAC-MCH', ['in_person'], 0, 'on_duty'],
  ['PR-1007', 'ডা. সাবরিনা রহমান (ডেমো)', 'Dr. Sabrina Rahman (demo)', 'dermatology', 'F', 7, 'FAC-DH', ['video'], 300, 'on_duty'],
];

const NID_REGISTRY = [
  ['DEMO-NID-7001', '1968-03-12', 'আমেনা খাতুন'],
  ['DEMO-NID-7002', '1958-04-02', 'রহিম উদ্দিন'],
  ['DEMO-NID-7005', '1975-06-30', 'নূরজাহান বেগম'],
];

async function seed(pool) {
  for (const [id, code, bn, en, tier, kind] of FACILITIES)
    await pool.query('INSERT INTO facilities (id, code, name_bn, name_en, tier, kind) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING', [id, code, bn, en, tier, kind]);
  for (const [id, bn, en, specialty, gender, years, facilityId, modes, fee, roster] of PRACTITIONERS)
    await pool.query('INSERT INTO practitioners (id, name_bn, name_en, specialty, gender, years, facility_id, modes, fee, roster) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING', [id, bn, en, specialty, gender, years, facilityId, JSON.stringify(modes), fee, roster]);
  for (const [nid, dob, nameBn] of NID_REGISTRY)
    await pool.query('INSERT INTO nid_registry (nid, dob, name_bn) VALUES ($1,$2,$3) ON CONFLICT (nid) DO NOTHING', [nid, dob, nameBn]);
}

module.exports = { seed, FACILITIES, PRACTITIONERS, NID_REGISTRY };
