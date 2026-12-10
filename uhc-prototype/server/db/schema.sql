-- Phase 1 schema: registration -> booking only (see ../../BACKEND_INTEGRATION_PLAN.md, sections 5 and 9).
-- Idempotent: safe to run on every boot.

CREATE TABLE IF NOT EXISTS facilities (
  id text PRIMARY KEY,
  code text NOT NULL,
  name_bn text NOT NULL,
  name_en text NOT NULL,
  tier text NOT NULL,
  kind text NOT NULL
);

CREATE TABLE IF NOT EXISTS practitioners (
  id text PRIMARY KEY,
  name_bn text NOT NULL,
  name_en text NOT NULL,
  specialty text NOT NULL,
  gender text NOT NULL,
  years int NOT NULL,
  facility_id text NOT NULL REFERENCES facilities(id),
  modes jsonb NOT NULL,
  fee int NOT NULL DEFAULT 0,
  roster text NOT NULL DEFAULT 'on_duty'
);

CREATE TABLE IF NOT EXISTS nid_registry (
  nid text PRIMARY KEY,
  dob date NOT NULL,
  name_bn text NOT NULL
);

CREATE TABLE IF NOT EXISTS patients (
  id text PRIMARY KEY,
  name_bn text NOT NULL,
  name_en text,
  sex text NOT NULL DEFAULT 'U',
  dob date,
  phone text NOT NULL UNIQUE,
  health_id text,
  id_status text NOT NULL DEFAULT 'unverified',
  nid_token text,
  nid_masked text,
  passport_active boolean NOT NULL DEFAULT false,
  otp_verified boolean NOT NULL DEFAULT false,
  version int NOT NULL DEFAULT 1,
  channel text NOT NULL DEFAULT 'app',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- OTP rate limiting reads this table directly (count rows from the last 10 minutes); no separate counter needed.
CREATE TABLE IF NOT EXISTS otp_codes (
  id bigserial PRIMARY KEY,
  patient_id text NOT NULL REFERENCES patients(id),
  code_hash text NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS otp_codes_patient_idx ON otp_codes(patient_id, consumed_at);

CREATE TABLE IF NOT EXISTS sessions (
  token text PRIMARY KEY,
  patient_id text NOT NULL REFERENCES patients(id),
  method text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS consents (
  id text PRIMARY KEY,
  patient_id text NOT NULL REFERENCES patients(id),
  version text NOT NULL,
  scopes jsonb NOT NULL,
  status text NOT NULL DEFAULT 'active',
  receipt_hash text NOT NULL,
  method text NOT NULL,
  attested_by text,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS consents_patient_idx ON consents(patient_id, status);

CREATE TABLE IF NOT EXISTS nid_log (
  id text PRIMARY KEY,
  patient_id text NOT NULL REFERENCES patients(id),
  status text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS slots (
  id text PRIMARY KEY,
  pr_id text NOT NULL REFERENCES practitioners(id),
  facility_id text NOT NULL REFERENCES facilities(id),
  start timestamptz NOT NULL,
  mode text NOT NULL,
  status text NOT NULL DEFAULT 'free',
  hold_key text,
  hold_by text,
  hold_until timestamptz,
  appt_id text
);
CREATE INDEX IF NOT EXISTS slots_pr_start_idx ON slots(pr_id, start);

CREATE TABLE IF NOT EXISTS appointments (
  id text PRIMARY KEY,
  patient_id text NOT NULL REFERENCES patients(id),
  pr_id text NOT NULL REFERENCES practitioners(id),
  facility_id text NOT NULL REFERENCES facilities(id),
  slot_id text NOT NULL REFERENCES slots(id),
  start timestamptz NOT NULL,
  mode text NOT NULL,
  status text NOT NULL DEFAULT 'confirmed',
  channel text NOT NULL DEFAULT 'app',
  idem_key text NOT NULL UNIQUE,
  token text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS token_seq (
  key text PRIMARY KEY,
  seq int NOT NULL DEFAULT 0
);

-- Append-only audit log: a BEFORE trigger refuses UPDATE/DELETE regardless of the connecting role,
-- so this holds even with a single superuser dev connection (no separate restricted DB role needed yet).
CREATE TABLE IF NOT EXISTS audit_log (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  role text NOT NULL,
  actor text NOT NULL,
  action text NOT NULL,
  entity text NOT NULL,
  outcome text NOT NULL,
  reason text,
  prev_hash text NOT NULL,
  hash text NOT NULL
);

CREATE OR REPLACE FUNCTION audit_log_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only: % is not permitted', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_log_no_update ON audit_log;
CREATE TRIGGER audit_log_no_update BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();

-- TRUNCATE bypasses FOR EACH ROW triggers entirely in Postgres, so it needs its own FOR EACH STATEMENT trigger
-- to actually be blocked - without this, "append-only" would have a hole.
DROP TRIGGER IF EXISTS audit_log_no_truncate ON audit_log;
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_append_only();
