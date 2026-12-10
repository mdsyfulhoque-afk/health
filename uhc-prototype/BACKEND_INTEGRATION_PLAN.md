# Backend integration plan — from L4 prototype to a real, backend-connected app

Scope: `uhc-prototype` only (the Upazila Health Complex / 7-portal system). Not CareReady, not a new national "orchestration layer" service. This is the engineering plan for turning the existing client-only L4 demo into an L5-ish prototype with a real server, a real database and real (if initially mocked) integration seams — the next honest step, not a leap to production.

## 1. Review of the submitted research

The pasted report is a reasonable strategy document and is unusually careful about its own limits: it repeatedly flags scores as "provisional expert-assessment," figures as "illustrative," and deployment cohorts as "not a verified census." That discipline is worth keeping. Three things stood out:

| Finding | Assessment |
|---|---|
| Recommends an "orchestration layer that extends existing systems" (§7) rather than a parallel database | **Correct, and already how `uhc-prototype` is built.** `domain.js`'s FSMs, ABAC (`D.can`), and the offline envelope/conflict design were written as if a real server already existed. That is the biggest accelerant here — this plan is a server around existing logic, not a rewrite. |
| Treats DHIS2 / SHR / UHID / Bangladesh Core FHIR as integration targets to build against now | **Not achievable today.** No government sandbox credentials or authorization exist in this session or, as far as I know, for the user. The plan below builds a clean adapter seam and mocks behind it — the honest version of §7's architecture — so a real credential is a config change later, not a rewrite. |
| Staged-automation priority matrix (§9): registration/queue, referrals, clinical documentation, pharmacy inventory rank highest | **Already built.** `uhc-prototype` implements all four top-ranked workflows plus lab and hospital referral. The open question isn't "what to build first," it's "how do we make what already exists durable and multi-user," which is what this document answers. |

What I'm explicitly **not** carrying over: the economic model (§11) and DiD evaluation framework (§13) are downstream of having real multi-facility data — premature until a backend and a pilot exist. The acceptance-gate checklist (§12.2) is good and I reuse it in §10 below, scoped to what's actually testable without live government access.

## 2. Why the existing client de-risks this

The render/unit tests already assert the business rules a backend must also enforce: FEFO allocation, reorder points, the referral/pharmacy/lab FSMs, the conflict matrix, the hash-chained audit log, idempotent booking. Porting `domain.js` server-side is close to mechanical — it's dependency-free, already `require()`-able from Node (the test suite proves this), and has no DOM or `window` coupling. The views (`views-*.js`) stay pure functions of state and don't need to change at all; only `store.js`'s persistence (`localStorage` → API) and `ui.js`'s action dispatch (local mutation → network call) change.

## 3. Target architecture

```
Browser (views-*.js unchanged, ui.js talks to API instead of localStorage)
   │  optimistic local apply + outbox (same envelope design as today)
   ▼
API server (Node) ── re-runs the SAME domain.js checks, authoritatively
   │
   ├─ Postgres  (canonical state — see §5)
   ├─ Audit log (append-only table, DB-enforced, not just hash-chained in JS)
   └─ Integration gateway (one adapter module per external system)
            ├─ DHIS2 adapter   → mock today, real DHIS2 API later
            ├─ SHR adapter     → mock today, real FHIR endpoint later
            ├─ UHID adapter    → mock today, real lookup later
            └─ FHIR export     → D.fhir.bundle(), already written
```

The client keeps doing local-first UI updates and queuing — that part of the design doesn't change, because it was already built assuming a server would eventually exist on the other end of `sync()`.

## 4. Technology choices

| Layer | Choice | Why |
|---|---|---|
| API runtime | Node.js, plain JS (not TypeScript) + Fastify | Zero conversion cost: `domain.js`/`store.js` already run under Node (the test suite does this today). Adding types is a later, optional hardening step, not a blocker. |
| Database | PostgreSQL 15+ | Relational integrity for FK-heavy data (patients→encounters→prescriptions→pharmacy orders); JSONB columns for the few genuinely document-shaped fields (FHIR bundle cache, extraction field arrays). |
| Migrations | `node-pg-migrate` (plain SQL migrations) over an ORM | The schema is already fully specified by the existing in-memory shapes (§5) — an ORM's main value (schema-from-code) isn't needed; plain SQL keeps the DB inspectable by non-Node tooling later (DHIS2/BI reporting). |
| Realtime | HTTP poll (reuse the existing 1s `tick()` pattern) for v1; SSE/WebSocket later | Matches current UX exactly; defer the complexity of a push channel until multi-user contention (e.g., shared queues) actually needs it. |
| Client persistence | Keep `localStorage` for the outbox in v1 | Current data volumes are small; move to IndexedDB only if/when offline queues need to hold large payloads (e.g., document images) or survive long offline periods. |
| Auth | Phone+OTP (patients) via a real SMS gateway; username/password + server RBAC (staff) | OTP logic already exists in `domain.js` (rate limiting, expiry) — port it server-side where a modified client can't bypass it. Needs an actual SMS aggregator contract (Banglalink/Robi/GP or an aggregator) — out of this plan's control, flagged as an external dependency. |
| FHIR | Keep `D.fhir.bundle()` as an export adapter; no FHIR server yet | Standing up HAPI FHIR now is premature engineering with no sandbox to validate against. Revisit once Bangladesh Core FHIR sandbox access exists. |
| Deployment | Docker Compose (api + postgres + mock-adapters) | One `docker compose up` for any developer; one env var per adapter to flip mock→real later. |

## 5. Data model (mechanical translation, not a redesign)

Each in-memory collection documented in the existing state shapes becomes a table. Representative mapping (not exhaustive):

| In-memory (today) | Table (tomorrow) | Notes |
|---|---|---|
| `patients{}` | `patients` | `nidToken`/`nidMasked` only — never the raw NID, same as today; add `pgcrypto` column encryption for `healthId`. |
| `practitioners{}`, `consents[]`, `slots{}`, `appointments{}` | matching tables | Straightforward; `appointments.idemKey` becomes a unique constraint (gives idempotent booking at the DB level, for free). |
| `encounters{}`, `documents{}`, `extractions{}`, `advisories{}` | matching tables, `notes`/`fields` as JSONB | These are append/version-heavy and loosely structured — JSONB is the right fit here specifically. |
| `prescriptions{}`, `pharmacyOrders{}`, `labOrders{}` | matching tables + a `*_history` table each | `history[]` arrays become rows in a child table instead of a JSON array, so they're queryable (e.g., "all dispenses today"). |
| `referrals{}` | `referrals` | `code` gets a unique index; expiry/used-state checked the same way `checkReferralCode` already does, just as a SQL predicate. |
| `inventory[fac][code]`, `movements[]`, `alerts[]`, `requisitions[]` | matching tables | `batches[]` becomes a child table (`inventory_batches`) — FEFO queries (`ORDER BY expiry`) become simpler in SQL than in JS. |
| `audit[]` | `audit_log`, **append-only** | `REVOKE UPDATE, DELETE ON audit_log FROM app_role` — the hash chain becomes a real tamper-evidence guarantee instead of an in-memory simulation. |
| `outbox[]` | *(mostly disappears server-side)* | The server doesn't need an outbox — it needs idempotency: a `processed_operations(operation_id UNIQUE)` table so a resubmitted envelope is recognized as a duplicate, same semantics as today's `acks`. |
| `events[]`, `deliveries[]` | `domain_events`, `deliveries` | Unchanged shape; `deliveries` still gets mock `SIM-ACK-` adapters, now server-driven instead of a `setTimeout` in the browser. |

## 6. API surface (small, deliberately)

- `POST /api/auth/otp/start`, `/otp/verify`, `/login` — real auth, replacing the in-UI demo PIN/OTP.
- `GET /api/bootstrap?role=&actorId=` — scoped initial state (the single biggest behavioral change: **the server decides what a role can see**, not the client holding all of `S.st`).
- `POST /api/sync` — client posts its outbox envelopes; server re-runs RBAC+ABAC+business rules from `domain.js`, applies/rejects per the existing `CONFLICT_MATRIX`, returns per-envelope results plus any new events since the client's cursor. This is `store.js`'s `sync()` moved server-side almost unchanged.
- `GET /api/fhir/Patient/:id` (and similar) — thin FHIR-shaped read views via `D.fhir.bundle()`, useful once there's anything to test an SHR integration against.
- `/internal/adapters/{dhis2,uhid,shr}/*` — service-to-service only, never called by the browser; each backed by a mock implementing the interface a real integration would use.

## 7. Security changes that actually matter (the real gap vs. the demo)

These are the differences that make this a *real* prototype rather than a bigger demo:

1. **Server-side RBAC/ABAC enforcement.** Today `D.can()` runs in the browser — a modified client could forge any role. The backend must re-check every single action; the browser's check becomes UX-only (fast feedback), never the authority.
2. **No secrets shipped to the client.** The demo PIN, the visible "simulated SMS inbox," etc. go away; OTPs are generated/verified server-side only.
3. **Audit log is DB-enforced append-only**, not just hash-chained in application memory (§5).
4. **PII encrypted at rest** (Health ID, NID token), not just masked in the UI.
5. **Rate limiting / lockout on OTP and login** enforced server-side (the logic already exists in `domain.js` — it just needs to run somewhere a client can't skip it).

## 8. Integration-gateway / adapter pattern

One adapter interface per external system (e.g., `lookupUhid(nid)`, `pushDhis2Report(payload)`, `fetchShrRecord(healthId)`). Every adapter ships two implementations behind the same interface: a `mock` (deterministic, synthetic, used in dev/tests) and a `live` (unimplemented stub with a clear `NOT_CONFIGURED` error until real credentials exist). Swapping environments is a config flag, not a code change — this is the one part of the research's §7 architecture that's worth building literally, scoped honestly to "seam exists, real endpoint doesn't yet."

## 9a. Phase 1 status: registration → booking is wired, as an opt-in live mode beside the unchanged offline demo

**Update — the client is now wired (Phase 1b).** The open question at the end of this section was decided as "keep both": the on-disk `index.html` stays zero-network (`connect-src 'none'`, enforced by `tests/run-tests.js`), and `server/app.js` serves an allowlisted copy whose CSP says `connect-src 'self'` and which loads `js/live.js`. With **Live backend** on, `live.js` sends the patient app's register/OTP/consent (incl. withdraw/allow)/NID/passport/hold/book handlers to this API and mirrors `GET /api/bootstrap` into local state through the store's own constructors (`newPatient`, `giveConsentCore`, `activateCore`), so the doctor workspace sees live bookings. `ui.js` awaits async handlers and blocks clicks while a call is in flight. A returning verified phone now gets a login OTP instead of a 409. Gates: `tests/live-tests.js` (9 tests) drives the real handlers against the real server; also checked click-by-click in a browser. A 4-lens adversarial review (28 agents) confirmed 19 findings (several duplicates). Fixed: consent withdraw/allow undone by the next pull, live bookings cancellable locally (now refused in the store action, in live and demo mode alike), slot ownership overwritten, duplicate identity record, repeated token numbers, unhold freeing a server-held slot, dropped change events while busy, stuck onboarding after a 401 or a mid-wizard toggle, a missing Host check (DNS rebinding), and no per-account OTP-guess cap. **Not fixed:** the per-account cap (and the existing 3-codes-per-10-minutes limit) lets someone who knows a phone lock it out of login (needs device binding/CAPTCHA); the token screen says "sent by SMS" but the live server sends none; the feature phone and operator console still act on DEMO-001 locally in live mode, and the next pull overwrites any consent/NID change they make. Turning live mode on replaces DEMO-001's local passport/consent with the server's record; turning it off does not restore them. Still not done: `/api/sync`, cancel/provisional-ID routes, server-side SMS, events. The paragraphs below describe Phase 1a as it was before this wiring.

This is a status note, written after an adversarial review caught both bugs and overclaims in an earlier draft of this section. Read it as "here is exactly what exists," not "Phase 1 is done."

**Built, in `server/`:** Express 5 + Postgres, the schema from section 5 scoped to registration through booking (patients, otp_codes, sessions, consents, nid_registry, nid_log, slots, appointments, token_seq, audit_log), and the registration → OTP → consent → NID → passport → doctors/slots → hold → book flow over real HTTP. `domain.js` is required unmodified; `sha256`/`uid`/`hashOf`/`chainEntry`/`verifyChain`/`rnd` are reused directly. **Not reused: `D.can` and `D.move`.** Section 4's RBAC/ABAC claim does not hold yet — what's actually enforced is *session ownership* (every route derives `patientId` from the session row, never the request body), with each route's own rules written by hand rather than routed through `domain.js`'s permission table. That's correct for a single-role (patient) API, but it is not the role/attribute system section 4 describes, and it needs to change once a second role (staff) is added.

**Also not done, despite section 4/9 saying so:** no `/api/sync` endpoint, no client wiring (`views-patient.js` still runs entirely offline against `localStorage`, unchanged — "side by side" in section 9 meant one *existing* client flow migrated behind the same tests, not a disconnected parallel API), no events/notifications, Fastify (built with Express instead — see the correction below), `node-pg-migrate` (schema applies via a boot-time `schema.sql`, not versioned migrations).

**Bugs an adversarial pass found that normal testing missed** (all fixed; see commit-level detail in the code):
1. **The audit chain could fork under concurrent writers, permanently.** `audit()` read the last hash and inserted in two steps; two simultaneous requests could read the same `prev_hash` and both insert against it. Because the table is append-only by design, a fork like that cannot be repaired after the fact. Fixed with `pg_advisory_xact_lock` around the read-then-insert, serializing audit writes; a 10-concurrent-registration test now guards this.
2. **`pg` parses a `date` column into a JS `Date` at local midnight**, and `.toISOString()` on it can shift the calendar day under a non-UTC server timezone — silently broke NID matching. Fixed by casting `date::text` in SQL instead of round-tripping through a JS `Date`.
3. **Mounting two routers at the same `/api` prefix** meant one router's blanket `router.use(requireSession)` intercepted requests meant for the other router's public routes before Express ever checked for a matching path. Fixed by applying `requireSession` per-route instead of router-wide.
4. **Session tokens were generated with `D.uid`** (40 bits of entropy — fine for a non-secret entity id, not for a bearer credential). Fixed with `crypto.randomBytes(32)`.
5. **Express 4 does not forward a rejected async handler's promise to the error middleware**, and Node terminates the process on an unhandled rejection — one unexpected DB error could have taken the whole server down. Fixed by moving to Express 5, which forwards these automatically.
6. **Both Postgres and the API listened on all interfaces** (`0.0.0.0`), not just localhost, contradicting the README. Fixed: `docker-compose.yml` now binds `127.0.0.1:55433:5432`, and `index.js` binds `app.listen(port, '127.0.0.1')`.

**Known gaps, not fixed (scope cut, not oversight):** a request that fails validation or hits a conflict (slot collision, failed hold, a 401) does not write an audit row — `store.js`'s `act()` audits denials and conflicts too, and this API should eventually match that. Slot generation uses the server process's local timezone; if the server ever runs in UTC, clinic hours will shift. `tests/api-tests.js` truncates the same tables the manual dev server/smoke page use — running the tests wipes any patient you created by hand (documented in the README, not engineered around with a second database).

**Open question this status raises, not answered here:** wiring the actual client (`views-patient.js`) to this API — the thing section 9's Phase 1 originally promised — conflicts with two things already in `index.html`: the page's own CSP (`connect-src 'none'`), and `store.js`'s `act()` being fully synchronous. Relaxing the CSP for one flow, and reworking `act()`'s callers to handle an async round trip, is a real trade-off for the whole page, not something to decide unilaterally inside a backend task. See the closing question in the chat reply.

## 9. Phased delivery

| Phase | Work | Gate before moving on |
|---|---|---|
| 1 | Postgres schema (§5) + API skeleton; port `domain.js` unmodified into the server; implement `/api/bootstrap` + `/api/sync`; migrate **one** flow (registration → booking) end-to-end, side by side with the rest still on localStorage | Existing registration/booking render tests pass against the API instead of in-memory state |
| 2 | Migrate the remaining flows one at a time (triage → consultation → pharmacy → lab → referral → inventory), each gated by its own existing test file | All 31 unit + 8 render-test assertions re-expressed as API integration tests, all passing |
| 3 | Real auth (OTP via an actual SMS gateway, server RBAC/ABAC), encrypted PII, append-only audit | Security changes in §7 all in place; a modified/malicious client cannot escalate role or see another patient's record |
| 4 | Integration-gateway adapters built to the Bangladesh Core FHIR IG + DHIS2 API docs, running against mocks | Adapter contract tests pass against the mock; swapping to a real sandbox needs zero application-code changes |
| 5 | Security review, backup/restore drill, the research's own acceptance-gate checklist (§12.2), scoped to what's testable without live government access | Gates reviewed with the user before any real pilot conversation |

## 10. Explicitly out of scope for now

- A full HAPI FHIR server, or any attempt to call real DHIS2/SHR/UHID endpoints — no credentials or authorization exist.
- Building the national "Local Health Automation and Orchestration Layer" as its own multi-agency service — that's a separate, much larger undertaking than giving one prototype a real backend.
- Re-running the research's priority-scoring exercise — `uhc-prototype` already covers its top-ranked workflows; the gap is infrastructure, not feature selection.
- The economic model and DiD evaluation design (§11/§13 of the research) — these need real pilot data to be meaningful.

## 11. Open decisions for you

1. **SMS gateway for real OTP** — do you have (or want me to assume) a specific aggregator, or should Phase 3 start with a pluggable interface and a console-log stub until one is chosen?
2. **Hosting target** — local/on-prem (as BHFS data suggests many UHCs have unreliable connectivity, favoring on-prem + sync) vs. a managed cloud environment for the pilot. This affects the Docker Compose setup in §4.
3. When you're ready, I can start Phase 1 (schema + API skeleton + the first migrated flow) as the next piece of work.
