# স্বাস্থ্যসাথী — L4 interactive functional prototype

An **L4 interactive functional prototype with persistent synthetic data** for the Bangladesh digital health platform concept. It is **not production (not L8)** and must never be presented as one.

One synthetic patient (Amena Khatun (sample), DEMO-001) is followed through every channel and portal:
patient app → feature phone (USSD/IVR/SMS) → operator → triage nurse → doctor → pharmacy → laboratory → hospital → sync and integration → government dashboard. A programme view covers the pilot, KPIs, gates and roadmap.

## Run

No build step and no dependencies. Serve the folder locally:

```
python -m http.server 8765 --bind 127.0.0.1 --directory uhc-prototype
```

Then open http://127.0.0.1:8765/ and start with **Demo guide & scenarios**. The guide has the 15-step journey with "Run to here", and the DEMO-01…18 scenarios.

Opening `index.html` directly also works. Data persists in this browser's localStorage. **Reset demo** in the top bar restores the synthetic seed.

## Test

```
node --test tests/run-tests.js
node --test tests/render-tests.js
```

## Live backend mode (opt-in)

Two ways to run the same app — both kept:

| | How | Network |
|---|---|---|
| **Demo (default)** | open `index.html`, or the static server above | none — CSP `connect-src 'none'`, `js/live.js` is never loaded |
| **Live** | `server/` serves the app; turn on **Live backend** in the Patient app's side panel | same origin only — the server rewrites the CSP to `connect-src 'self'` and adds `js/live.js` |

In live mode, registration, OTP, consent (including withdraw/allow), NID, passport activation, slot hold and booking go to the Postgres-backed API; the server's answer is mirrored into the demo state, so the doctor workspace sees the booking. Still local in live mode: provisional ID, cancelling, triage, video, prescriptions, labs, the feature phone. See [BACKEND_INTEGRATION_PLAN.md](BACKEND_INTEGRATION_PLAN.md) section 9a.

```
cd server && npm install
docker compose up -d        # Postgres on 127.0.0.1:55433 only (not the LAN)
npm run demo                # http://127.0.0.1:8766 — OTPs appear in the simulated SMS inbox
npm start                   # same, but OTPs only print to this console as [SIM-SMS]
npm test                    # API + live-client tests against real Postgres
```

`npm run demo` echoes OTPs back to the browser — with it on, knowing the demo phone number is enough to log in. Local demo only. `npm test` truncates the same tables the dev server uses, so it wipes patients you created by hand; "Reset demo" in the browser, then register again (the same phone logs back in). `http://127.0.0.1:8766/smoke/` is a plain-fetch API harness.

Run each file separately: on Node 24, `node --test tests/` does not pick them up.
- `run-tests.js` covers the domain and store rules: NLP, triage, signatures, FEFO and reorder point, sync and conflicts, audit chain, and the full journey.
- `render-tests.js` renders every view in several states and checks the "never" rules: no clinical detail on the feature phone, aggregates only on the government view, the passport gated by an access decision, and names masked in privacy mode.

## Structure

| File | Role |
|---|---|
| `index.html` | Shell, CSP (`connect-src 'none'`), script order |
| `css/styles.css` | Design tokens, layout, charts |
| `js/domain.js` | Pure rules: NLP, triage, FSMs, signatures, inventory, referral codes, OCR contract, CDSS, ABAC, audit chain, forecast, planning |
| `js/store.js` | Synthetic seed, permission-checked and audited actions, offline outbox, delta sync, simulated adapters |
| `js/views-*.js` | Pure views (state → HTML) per portal |
| `js/ui.js` | The only DOM code: event delegation, re-render, tooltips |
| `ACCEPTANCE.md` | Acceptance checklist |

## What is simulated

- Every person, ID, phone number, facility and value is synthetic and `DEMO-` prefixed.
- All 13 integrations are mock adapters. Acknowledgements are `SIM-ACK-…`, never real government acknowledgements.
- The page makes **no network requests** (the on-disk demo). Only the copy `server/` serves can, with Live backend on, and only to its own origin.
- Role switching is a demo switch, not authentication.
- The signature is a simulated HSM, not PKI.
- Browser storage is **not encrypted**.
- Voice input is a simulated transcript. Text-to-speech uses on-device voices only.
- The demo shortcode `*000#` is a placeholder pending approval.
- Chart values on the government and programme views are illustrative only.
