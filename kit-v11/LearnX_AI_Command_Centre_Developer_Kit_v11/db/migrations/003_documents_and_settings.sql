-- Edition 10 · Document Vault and approval settings.
-- Every answer and every completed piece of work is filed as a structured document (the "document spec"). PDF, Excel,
-- CSV and the print view are rendered from spec_json on request, so a document re-downloaded next year is identical.
-- Download links are HMAC-signed by the application (no table needed); each export/share is in cc_proof.
CREATE TABLE cc_document (
  id            text PRIMARY KEY,                          -- doc-00042-ab12cd
  tenant_id     uuid NOT NULL,
  doc_no        text NOT NULL,                             -- LX/RCP/00042 (vault number)
  kind          text NOT NULL CHECK (kind IN ('report', 'receipt', 'voucher', 'letter', 'certificate', 'list', 'record')),
  title         text NOT NULL,
  number        text,                                      -- the business number printed on it: RCP/2026-27/000126, V/2026-27/000059 …
  status        text NOT NULL CHECK (status IN ('DRAFT', 'FINAL', 'VOID')),
  run_id        uuid REFERENCES cc_run(id),
  command       text,
  user_id       uuid,
  campus_ids    text[] NOT NULL DEFAULT '{}',
  origin        text NOT NULL,                             -- answer · completed-work · export · on-demand · void
  sha256        text NOT NULL,                             -- fingerprint of the document content
  superseded_by text REFERENCES cc_document(id),           -- a draft replaced by the approved document
  spec_json     jsonb NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, doc_no)
);
CREATE INDEX cc_document_run ON cc_document (run_id);
CREATE INDEX cc_document_search ON cc_document (tenant_id, kind, created_at DESC);
CREATE INDEX cc_document_number ON cc_document (tenant_id, number) WHERE number IS NOT NULL;

-- A FINAL document is immutable: only superseded_by may change on a draft, and nothing is ever deleted.
CREATE FUNCTION cc_document_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'cc_document rows are never deleted'; END IF;
  IF OLD.status = 'FINAL' AND (NEW.spec_json IS DISTINCT FROM OLD.spec_json OR NEW.status IS DISTINCT FROM OLD.status) THEN
    RAISE EXCEPTION 'a FINAL document cannot be changed; void it through its run (undo) instead';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER cc_document_guard BEFORE UPDATE OR DELETE ON cc_document FOR EACH ROW EXECUTE FUNCTION cc_document_guard();

-- Approval settings chosen by the Super Admin (Settings → Approvals): CONFIRM · AUTHENTICATOR · SMS_OTP.
CREATE TABLE cc_setting (
  tenant_id  uuid NOT NULL,
  key        text NOT NULL,
  value_json jsonb NOT NULL,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, key)
);
