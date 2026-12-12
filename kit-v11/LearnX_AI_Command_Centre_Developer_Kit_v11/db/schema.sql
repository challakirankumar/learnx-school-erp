-- LearnX AI Command Centre — PostgreSQL schema (Edition 5.0)
-- Adds Command Centre tables only. Business data stays in the existing module tables, written through module services.
-- Conventions: UUID keys, timestamptz in UTC (render in school timezone), money in integer paise, tenant_id on every row.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ───────────── Conversations ─────────────
CREATE TABLE cc_conversation (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL,
  campus_ids     uuid[] NOT NULL DEFAULT '{}',            -- header scope at start; "All HQ" = all allowed campuses, never a fake id
  user_id        uuid, visitor_id uuid,
  active_role    text NOT NULL,                           -- role used for this conversation (multi-role users choose)
  channel        text NOT NULL CHECK (channel IN ('WEB','MOBILE','VOICE','WHATSAPP_LINK','PUBLIC')),
  language       text NOT NULL DEFAULT 'en',
  context_json   jsonb NOT NULL DEFAULT '{}',             -- module, class, filters, last result set ids, page context
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (user_id IS NOT NULL OR visitor_id IS NOT NULL));

CREATE TABLE cc_message (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES cc_conversation(id),
  role text NOT NULL CHECK (role IN ('USER','ASSISTANT','SYSTEM')),
  modality text NOT NULL CHECK (modality IN ('TEXT','VOICE','FILE','CLICK')),
  content text, transcript text, attachment_ids uuid[] DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now());

-- ───────────── Runs (one per request) ─────────────
CREATE TABLE cc_run (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL,
  run_no          text NOT NULL,                          -- CC-2026-000123 (display only; APIs use id)
  conversation_id uuid REFERENCES cc_conversation(id),
  user_id         uuid, visitor_id uuid, automation_id uuid,
  active_role     text NOT NULL,
  module          text NOT NULL,
  intent          text NOT NULL,
  action_class    text NOT NULL CHECK (action_class IN ('READ','DRAFT','EXECUTE','APPROVE')),
  autonomy        text NOT NULL DEFAULT 'L2' CHECK (autonomy IN ('L0','L1','L2','L3','L4')),
  status          text NOT NULL CHECK (status IN ('RECEIVED','INTERPRETED','NEEDS_INFO','PLAN_PROPOSED','PREPARING','PREVIEW_READY',
                    'AWAITING_APPROVER','EXECUTING','SUCCEEDED','PARTIAL','FAILED','CANCELLED','EXPIRED','UNDONE')),
  scope_json      jsonb NOT NULL,                         -- {campusIds:[...], campusId?, aggregate}
  plan_json       jsonb, plan_hash text,
  approval_json   jsonb,                                  -- gates required, approver resolved, SLA
  error_code      text, error_request_id text, nothing_written boolean,
  verified        boolean,
  registry_version text NOT NULL, prompt_version text, model_version text,
  simulation      boolean NOT NULL DEFAULT false,
  cost_tokens     integer, cost_amount numeric(12,4),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, run_no));
CREATE INDEX cc_run_stuck ON cc_run (status, updated_at) WHERE status IN ('RECEIVED','PREPARING','EXECUTING');

CREATE TABLE cc_run_state (                               -- full state history, used by the trace panel
  id bigserial PRIMARY KEY, run_id uuid NOT NULL REFERENCES cc_run(id),
  from_status text, to_status text NOT NULL, info_json jsonb, at timestamptz NOT NULL DEFAULT now());

CREATE TABLE cc_plan_step (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), run_id uuid NOT NULL REFERENCES cc_run(id),
  seq int NOT NULL, function_name text NOT NULL, function_version text NOT NULL,
  args_json jsonb NOT NULL,                               -- typed args after entity resolution (ids + labels)
  args_hash text NOT NULL, depends_on int[] DEFAULT '{}',
  status text NOT NULL DEFAULT 'PENDING', record_refs jsonb DEFAULT '[]', compensation_status text,
  UNIQUE (run_id, seq));

-- ───────────── Preview Studio ─────────────
CREATE TABLE cc_preview_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), run_id uuid NOT NULL REFERENCES cc_run(id), step_seq int NOT NULL DEFAULT 1,
  version int NOT NULL, model_json jsonb NOT NULL, checks_json jsonb NOT NULL,
  rendered_uri text, sha256 text NOT NULL,
  patch_json jsonb, change_summary text,
  source text NOT NULL CHECK (source IN ('SYSTEM','TEXT','VOICE','CLICK','APPROVER','REFRESH')),
  author_id uuid, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
  UNIQUE (run_id, step_seq, version));

-- ───────────── Approvals ─────────────
CREATE TABLE cc_approval (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), run_id uuid NOT NULL REFERENCES cc_run(id),
  gate text NOT NULL CHECK (gate IN ('PLAN','PREVIEW','OTP_SELF','APPROVER','STANDING')),
  user_id uuid NOT NULL, acting_for uuid,                 -- delegation ("acting as")
  decision text NOT NULL CHECK (decision IN ('APPROVED','REJECTED','EDITED','CHANGES_REQUESTED','DELEGATED')),
  preview_sha256 text, edits_json jsonb, reason text, reauth_method text, ip inet, device text,
  at timestamptz NOT NULL DEFAULT now());

CREATE TABLE cc_delegation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL,
  from_user uuid NOT NULL, to_user uuid NOT NULL, roles text[] NOT NULL,
  valid_from date NOT NULL, valid_to date NOT NULL, created_by uuid NOT NULL, reason text,
  CHECK (from_user <> to_user), CHECK (valid_to >= valid_from));

CREATE TABLE cc_policy (                                  -- per-school overrides
  tenant_id uuid PRIMARY KEY,
  read_requires_plan boolean NOT NULL DEFAULT false,
  bulk_message_threshold int NOT NULL DEFAULT 50,
  dual_control text[] NOT NULL DEFAULT '{}',              -- functions where even Super Admin needs a second approver
  undo_window_seconds int NOT NULL DEFAULT 120,
  enabled_modules text[] NOT NULL DEFAULT '{finance}',
  updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now());

-- ───────────── Execution, idempotency, proof, provenance ─────────────
CREATE TABLE cc_execution (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), run_id uuid NOT NULL REFERENCES cc_run(id), step_seq int NOT NULL,
  idempotency_key text NOT NULL UNIQUE, request_hash text NOT NULL,
  response_json jsonb, http_status int, duration_ms int, at timestamptz NOT NULL DEFAULT now());

CREATE TABLE cc_proof (
  id bigserial PRIMARY KEY, run_id uuid NOT NULL REFERENCES cc_run(id),
  seq int NOT NULL, event_type text NOT NULL, payload_json jsonb NOT NULL,
  prev_hash text NOT NULL, hash text NOT NULL, at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, seq));
CREATE FUNCTION cc_proof_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'cc_proof is append-only'; END $$;
CREATE TRIGGER cc_proof_no_update BEFORE UPDATE OR DELETE ON cc_proof FOR EACH ROW EXECUTE FUNCTION cc_proof_immutable();

CREATE TABLE cc_proof_anchor (                            -- daily anchor of all chain heads into the existing Audit Log
  tenant_id uuid NOT NULL, day date NOT NULL, merkle_root text NOT NULL, runs int NOT NULL,
  audit_event_id uuid, PRIMARY KEY (tenant_id, day));

CREATE TABLE record_provenance (
  entity_type text NOT NULL, entity_id text NOT NULL, cc_run_id uuid NOT NULL REFERENCES cc_run(id),
  action text NOT NULL CHECK (action IN ('CREATED','UPDATED','SENT','REVERSED','PRINTED','EXPORTED')),
  label text NOT NULL DEFAULT 'Generated by LearnX AI Command Centre',
  at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (entity_type, entity_id, cc_run_id, action));
CREATE INDEX record_provenance_run ON record_provenance (cc_run_id);

CREATE TABLE cc_trace_event (                             -- live "how this is being done" panel
  id bigserial PRIMARY KEY, run_id uuid NOT NULL REFERENCES cc_run(id),
  stage text NOT NULL, status text NOT NULL CHECK (status IN ('RUNNING','DONE','WAITING','FAILED','SKIPPED')),
  detail_json jsonb, started_at timestamptz NOT NULL DEFAULT now(), ended_at timestamptz);

-- ───────────── Registry, connectors, health ─────────────
CREATE TABLE cc_registry_function (
  name text NOT NULL, version text NOT NULL, definition_json jsonb NOT NULL,
  module text NOT NULL, action_class text NOT NULL, connector text NOT NULL, tier text NOT NULL DEFAULT 'AI',
  enabled boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (name, version));

CREATE TABLE cc_connector_health (
  connector text NOT NULL, tenant_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('GREEN','AMBER','RED','UNKNOWN')),
  latency_ms int, error text, tested_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (connector, tenant_id));

-- ───────────── Attachments, outputs ─────────────
CREATE TABLE cc_attachment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), run_id uuid REFERENCES cc_run(id), tenant_id uuid NOT NULL,
  storage_uri text NOT NULL, mime text NOT NULL, size_bytes int NOT NULL, sha256 text NOT NULL,
  scan_status text NOT NULL DEFAULT 'PENDING' CHECK (scan_status IN ('PENDING','CLEAN','INFECTED','FAILED')),
  ocr_text_uri text, extracted_json jsonb, confidence_json jsonb, created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE cc_output (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), run_id uuid NOT NULL REFERENCES cc_run(id),
  format text NOT NULL CHECK (format IN ('PDF','XLSX','DOCX','CSV','PNG','PRINT')),
  template_id text, print_profile jsonb, storage_uri text, sha256 text, rows int, totals_json jsonb,
  draft boolean NOT NULL, created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now());

-- ───────────── Automations, macros, copilots ─────────────
CREATE TABLE cc_automation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, name text NOT NULL,
  owner_id uuid NOT NULL, natural_language text NOT NULL,                   -- "Every weekday at 10 am remind Class 8 dues"
  trigger_json jsonb NOT NULL,                                              -- {type: schedule|event|threshold, ...}
  conditions_json jsonb NOT NULL DEFAULT '[]', action_json jsonb NOT NULL,  -- {fn, args_template}
  caps_json jsonb NOT NULL,                                                 -- {maxRecipients, maxAmountPaise, maxRunsPerDay}
  standing_approval_by uuid NOT NULL, standing_valid_until date NOT NULL,
  enabled boolean NOT NULL DEFAULT false, last_fired_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE cc_macro (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL,
  owner_id uuid, role text, title text NOT NULL, command_text text NOT NULL, default_args_json jsonb DEFAULT '{}');

CREATE TABLE cc_copilot_pref (
  user_id uuid PRIMARY KEY, copilot text NOT NULL, briefing_time time, briefing_channels text[] DEFAULT '{IN_APP}',
  pinned_tiles jsonb DEFAULT '[]', language text DEFAULT 'en', voice_enabled boolean DEFAULT false);

-- ───────────── Knowledge grounding (school policies, handbook) ─────────────
CREATE TABLE cc_knowledge_doc (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, title text NOT NULL,
  source_uri text NOT NULL, version text NOT NULL, audience text[] NOT NULL DEFAULT '{STAFF}', approved_by uuid NOT NULL,
  approved_at timestamptz NOT NULL);
-- chunks + embeddings live in the Universal Search index (search_document) with visibility + acl_permission.

-- ───────────── Metrics & feedback ─────────────
CREATE TABLE cc_feedback (run_id uuid PRIMARY KEY REFERENCES cc_run(id), rating smallint CHECK (rating BETWEEN 1 AND 5), comment text, at timestamptz DEFAULT now());
CREATE TABLE cc_metric_event (id bigserial PRIMARY KEY, run_id uuid REFERENCES cc_run(id), name text NOT NULL, value numeric NOT NULL, at timestamptz NOT NULL DEFAULT now());
CREATE TABLE cc_manual_baseline (function_name text PRIMARY KEY, screens int NOT NULL, clicks int NOT NULL, seconds int NOT NULL, measured_at date NOT NULL);

-- Row-level security: every cc_* table is filtered by tenant_id = current_setting('app.tenant_id')::uuid.
ALTER TABLE cc_run ENABLE ROW LEVEL SECURITY;
CREATE POLICY cc_run_tenant ON cc_run USING (tenant_id = current_setting('app.tenant_id')::uuid);

-- ═════════════ Edition 8 · Report Card Studio (Results module; three-term schools, e.g. Nigeria) ═════════════
-- These belong to the LearnX Results/Exams module. If LearnX already has equivalents, map to them; keep the behaviour.
CREATE TABLE rc_session (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, campus_id uuid NOT NULL,
  name text NOT NULL,                                   -- '2025/2026'
  UNIQUE (tenant_id, campus_id, name));
CREATE TABLE rc_term (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES rc_session(id),
  term smallint NOT NULL CHECK (term BETWEEN 1 AND 3), starts date, ends date, days_opened int CHECK (days_opened >= 0),
  next_term_begins date, issue_date date, UNIQUE (session_id, term));
CREATE TABLE rc_level (id text PRIMARY KEY, name text NOT NULL, ord smallint NOT NULL);   -- CRECHE, NURSERY, KG, PRIMARY, JSS, SSS
-- A class arm (KG 1-Gold, JSS 1-A) points at the existing LearnX class/section; rc_class_link adds what report cards need.
CREATE TABLE rc_class_link (class_id uuid PRIMARY KEY, tenant_id uuid NOT NULL, level_id text NOT NULL REFERENCES rc_level(id),
  arm_label text NOT NULL, class_teacher_id uuid, next_class_label text);
-- The set-up a class uses. Versioned: a new row on every change; published batches keep the version they used.
CREATE TABLE rc_config (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, class_id uuid NOT NULL,
  version int NOT NULL, name text NOT NULL, preset text,
  components jsonb NOT NULL,         -- [{key:'ca1',label:'1st CA',max:20}, …]  1–6 items, max 1–100
  total_max smallint NOT NULL DEFAULT 100, scale text NOT NULL,                 -- WAEC | PRIMARY_AF | EARLY_YEARS | custom id
  term_modes jsonb NOT NULL,         -- {"1":"TERM_ONLY","2":"TERM_WITH_PREVIOUS","3":"CUMULATIVE_AVERAGE"}
  weights jsonb,                     -- {"1":30,"2":30,"3":40} when a term is WEIGHTED
  show jsonb NOT NULL,               -- position, subject_position, class_stats, domains, photo, attendance, age …
  promotion jsonb NOT NULL,          -- {enabled, pass_mark, trial_mark, required:[{subject,min}]}
  decimals smallint NOT NULL DEFAULT 2, theme text,
  created_by uuid NOT NULL, created_run uuid REFERENCES cc_run(id), created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (class_id, version));
CREATE TABLE rc_grading_scale (id text NOT NULL, tenant_id uuid NOT NULL, name text NOT NULL,
  bands jsonb NOT NULL,              -- [["A1",75,"Excellent"],["B2",70,"Very Good"],…] (lower bound inclusive)
  PRIMARY KEY (tenant_id, id));
-- One row per pupil × subject × term. Component values: number, 'ABS' (absent → 0) or 'EX' (exempt → subject left out).
CREATE TABLE rc_score (tenant_id uuid NOT NULL, session_id uuid NOT NULL REFERENCES rc_session(id), term smallint NOT NULL,
  student_id uuid NOT NULL, subject_id uuid NOT NULL, values jsonb NOT NULL DEFAULT '{}',
  updated_by uuid NOT NULL, updated_run uuid REFERENCES cc_run(id), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, term, student_id, subject_id));
CREATE TABLE rc_score_history (id bigserial PRIMARY KEY, session_id uuid NOT NULL, term smallint NOT NULL, student_id uuid NOT NULL,
  subject_id uuid NOT NULL, before jsonb, after jsonb NOT NULL, run_id uuid REFERENCES cc_run(id), at timestamptz NOT NULL DEFAULT now());
CREATE TABLE rc_domain_rating (session_id uuid NOT NULL, term smallint NOT NULL, student_id uuid NOT NULL,
  affective jsonb NOT NULL DEFAULT '{}', psychomotor jsonb NOT NULL DEFAULT '{}',   -- {"honesty":4,…} 1–5
  PRIMARY KEY (session_id, term, student_id));
CREATE TABLE rc_remark (session_id uuid NOT NULL, term smallint NOT NULL, student_id uuid NOT NULL,
  class_teacher text, head_teacher text, PRIMARY KEY (session_id, term, student_id));
-- Generated report cards: a frozen snapshot (results + config) so a reprint is identical even after scores change.
CREATE TABLE rc_batch (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, batch_no text NOT NULL UNIQUE,  -- RC/2025-26/T3/KG1GOLD/001
  class_id uuid NOT NULL, session_id uuid NOT NULL, term smallint NOT NULL, mode text NOT NULL,
  config_id uuid NOT NULL REFERENCES rc_config(id), snapshot jsonb NOT NULL, snapshot_sha256 text NOT NULL,
  status text NOT NULL CHECK (status IN ('GENERATED','PUBLISHED','WITHDRAWN')),
  generated_by uuid NOT NULL, generated_run uuid REFERENCES cc_run(id), generated_at timestamptz NOT NULL DEFAULT now(),
  published_by uuid, published_run uuid REFERENCES cc_run(id), published_at timestamptz);
CREATE TABLE rc_card (batch_id uuid NOT NULL REFERENCES rc_batch(id), student_id uuid NOT NULL,
  verification_code text NOT NULL UNIQUE,  -- 12 hex chars, XXXX-XXXX-XXXX, derived from the card's figures + batch
  pdf_uri text, PRIMARY KEY (batch_id, student_id));
ALTER TABLE rc_score ENABLE ROW LEVEL SECURITY;
CREATE POLICY rc_score_tenant ON rc_score USING (tenant_id = current_setting('app.tenant_id')::uuid);
ALTER TABLE rc_batch ENABLE ROW LEVEL SECURITY;
CREATE POLICY rc_batch_tenant ON rc_batch USING (tenant_id = current_setting('app.tenant_id')::uuid);
