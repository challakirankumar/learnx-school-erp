-- Edition 9 · runtime persistence and sign-in.
-- cc_run gains the exact runtime state (state_json) so a restarted server continues every run where it was;
-- the normalized columns and cc_preview_version / cc_approval / cc_proof stay the queryable audit record.
ALTER TABLE cc_run ADD COLUMN IF NOT EXISTS state_json jsonb;
ALTER TABLE cc_run ADD COLUMN IF NOT EXISTS function_name text;
ALTER TABLE cc_run ADD COLUMN IF NOT EXISTS channel text;
CREATE INDEX IF NOT EXISTS cc_run_tenant_status ON cc_run (tenant_id, status, updated_at DESC);

-- Sign-in. Roles and campuses come from the LearnX user directory; these tables hold only credentials and sessions.
CREATE TABLE cc_user_account (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, login text NOT NULL, directory_id text NOT NULL,
  display_name text NOT NULL, password_hash text, mfa_required boolean NOT NULL DEFAULT true,
  totp_secret_enc text,                                      -- AES-256-GCM with the server key; NULL until the user enrols
  totp_last_step bigint,                                     -- replay protection: a code is accepted once
  failed_attempts int NOT NULL DEFAULT 0, locked_until timestamptz, last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (tenant_id, login), UNIQUE (tenant_id, directory_id));
CREATE TABLE cc_session (
  id_hash text PRIMARY KEY,                                  -- sha256 of the cookie value; the value itself is never stored
  user_id uuid NOT NULL REFERENCES cc_user_account(id), created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL, last_seen_at timestamptz NOT NULL DEFAULT now(), ip text, user_agent text, revoked_at timestamptz);
CREATE TABLE cc_login_challenge (                         -- between "password OK" and "authenticator code OK" (5 minutes, 5 tries)
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES cc_user_account(id), purpose text NOT NULL CHECK (purpose IN ('LOGIN','ENROL')),
  pending_secret_enc text, attempts int NOT NULL DEFAULT 0, expires_at timestamptz NOT NULL, consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE cc_login_event (id bigserial PRIMARY KEY, tenant_id uuid NOT NULL, login text NOT NULL, ok boolean NOT NULL, reason text, ip text, at timestamptz NOT NULL DEFAULT now());

-- OAuth 2.1 for MCP clients (authorization code + PKCE S256; dynamic client registration).
CREATE TABLE cc_oauth_client (client_id text PRIMARY KEY, client_name text NOT NULL, redirect_uris text[] NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE cc_oauth_code (
  code_hash text PRIMARY KEY, client_id text NOT NULL REFERENCES cc_oauth_client(client_id), user_id uuid NOT NULL REFERENCES cc_user_account(id),
  redirect_uri text NOT NULL, code_challenge text NOT NULL, scope text NOT NULL, resource text NOT NULL,
  expires_at timestamptz NOT NULL, consumed_at timestamptz);
CREATE TABLE cc_oauth_token (
  token_hash text PRIMARY KEY, kind text NOT NULL CHECK (kind IN ('access','refresh')), client_id text NOT NULL REFERENCES cc_oauth_client(client_id),
  user_id uuid NOT NULL REFERENCES cc_user_account(id), scope text NOT NULL, resource text NOT NULL,
  expires_at timestamptz NOT NULL, revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());

-- Reference kit only: the stand-in module services keep their data here so it survives a restart.
-- In LearnX the modules are the existing services with their own tables.
CREATE TABLE cc_module_state (tenant_id uuid NOT NULL, module text NOT NULL, state_json jsonb NOT NULL, version int NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (tenant_id, module));
