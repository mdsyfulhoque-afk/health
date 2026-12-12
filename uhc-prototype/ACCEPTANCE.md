# Acceptance checklist — L4 functional prototype

Source: *Bangladesh Digital Health Platform — National Digital Health & Rural Healthcare Master Framework v1.0* (IP3 Solutions, 09.12.2026), Part R §68–70.
Target fidelity: **L4 — functional prototype with persistent synthetic data**. L4 must never be presented as L8 (production).

MOCK / DRAFT — requires human approval before implementation.

## A. The 15-step journey (§68)

One synthetic patient (**DEMO-001, আমেনা খাতুন — নমুনা**) flows Patient App → Operator → Doctor → Pharmacy → Laboratory → Hospital → Government.

| # | Capability | Where it is triggered |
|---|---|---|
| 1 | Patient registration + simulated NID verification | Patient app → onboarding (OTP → consent → NID `DEMO-NID-7001`) |
| 2 | Health ID & Health Passport activation | Patient app → onboarding → Passport + passkey |
| 3 | Bangla voice-assisted symptom collection | Patient app → ডাক্তার দেখাব → 🎤 (real ASR if the browser has it, else a labelled simulated transcript) → confirm |
| 4 | Self-triage or operator-assisted routing | Triage result screen; Operator → assisted intake; Nurse → review |
| 5 | Doctor selection, booking & token | Patient app → doctor search filters → slot hold → confirm → token |
| 6 | Simulated video consultation | Doctor portal → Start video; Patient app → Join; quality fallback |
| 7 | OCR extraction & source verification | Doctor portal → AI Data Extraction (Zone A) |
| 8 | Separate CDSS advisory & doctor decision | Doctor portal → CDSS panel (Zone B) accept / dismiss / override |
| 9 | Digitally signed prescription | Doctor portal → Prescription → Sign & finalize (PIN reauth) |
| 10 | Pharmacy reservation & dispensing | Pharmacy portal → ack → reserve → verify signature → dispense |
| 11 | Laboratory order & result publication | Lab portal → ack → collect → result → validate → release |
| 12 | Referral code & receiving facility workflow | Hospital → referral inbox → accept → check-in by code → outcome |
| 13 | Offline record creation & delta sync | Top bar Online/Offline toggle; Sync center |
| 14 | Government integration acknowledgement (simulated) | Integration console → deliveries → SIMULATED ACK |
| 15 | Follow-up, outcome & government analytics | Doctor → follow-up → trigger due → patient responds; Government dashboard |

The Demo guide auto-detects each step from the event ledger and can fast-forward the scripted journey.

## B. The 18 demonstration scenarios (§70)

| ID | Scenario | Trigger / evidence |
|---|---|---|
| DEMO-01 | Village patient self-books a doctor | Patient app booking (channel `app`) |
| DEMO-02 | Elderly patient uses voice guidance | Voice guidance toggle / voice symptom input |
| DEMO-03 | Operator assists a non-technical patient | Operator assisted registration / intake / booking |
| DEMO-04 | USSD / IVR booking from a feature phone | Feature phone view (channel `ussd` / `ivr`) |
| DEMO-05 | Save data while offline | Offline toggle → outbox entries |
| DEMO-06 | Delta sync when connectivity returns | Sync center → acknowledgements, conflicts |
| DEMO-07 | Health Passport in the doctor dashboard | Doctor opens patient → audited `passport.view` |
| DEMO-08 | OCR does not guess wrong or missing data | Missing unit / ambiguous date / illegible dose stay `null` + review |
| DEMO-09 | Doctor decision separate from AI advisory | CDSS card decision with rationale |
| DEMO-10 | Pharmacy order from a digital prescription | `PrescriptionSigned` → pharmacy order |
| DEMO-11 | Reservation, then physical stock deduction | Inventory ledger `reserve` → `dispense` |
| DEMO-12 | Lab report returns to the Health Passport | Lab release → Passport (Lab-validated) |
| DEMO-13 | Digital referral to a government hospital | Referral code → acceptance → check-in → closure |
| DEMO-14 | Vital signs from a Bluetooth device | Simulated BLE pairing → device-tagged observation |
| DEMO-15 | Simulated DGHS / DHIS2 integration | Delivery queue → SIMULATED ACK |
| DEMO-16 | Government API outage and recovery | Adapter outage → retry/backoff → dead-letter → replay |
| DEMO-17 | Duplicate booking & dispensing prevention | Slot collision, idempotent confirm, duplicate dispense suppressed |
| DEMO-18 | Government outcome dashboard | Government dashboard (aggregate only) |

## C. Hard rules ("never")

1. AI service and operator roles are **denied** signing, diagnosis publication, discharge and referral authorisation (ABAC check, audited).
2. Triage, CDSS, interaction and inventory parameters are **demo rules, not clinically validated**; guideline IDs are placeholders; medicines are synthetic (`Demo …`); no real dosing advice.
3. The red-flag path never forces a booking and works offline (deterministic local rules).
4. USSD / IVR / SMS text never carries a diagnosis, prescription detail or full NID.
5. The Government dashboard shows aggregate data only — no patient-level rows.
6. Mock adapters are labelled **SIMULATED**; a mock response is never shown as a real government acknowledgement.
7. OCR never invents a value: missing/illegible fields stay `null` with `reviewRequired`; `inferredClinicalFacts` is always empty.
8. Prescription creation reserves stock; physical stock is deducted only on actual dispensing.
9. A signed prescription is immutable; changes need an amendment (new signed version).
10. Identifiers are synthetic and `DEMO-`-prefixed; the NID is stored only as a keyed token + masked last 4.
11. localStorage in this prototype is **not encrypted** and is never described as encrypted.
12. Role switching is a simulation, not authentication.
13. The prototype makes no network requests (no CDN, no web fonts, no external APIs). Exception, opt-in: the copy served by `server/` with Live backend on calls its own origin's API only (`js/live.js`, never loaded by the on-disk `index.html`).
