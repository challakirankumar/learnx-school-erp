// Edition 9 · PostgreSQL persistence for the Command Centre runtime.
// Writes go through after every API request (dispatch awaits flush before replying), so an answer the person sees has
// been stored. On start the engine is rebuilt from the database: runs continue where they were, proof chains verify,
// approvals in the inbox are still there, and the stand-in module data is restored.
//   cc_run (+ state_json)   one row per run: queryable columns + the exact runtime state
//   cc_preview_version      every preview version with its sha256, source and diff
//   cc_approval             every approval (plan, preview, OTP, approver)
//   cc_proof                the hash chain, append-only (database trigger refuses UPDATE / DELETE)
//   cc_module_state         reference kit only: stand-in module data and engine extras (notifications, idempotency)
//   cc_document             Edition 10: the Document Vault (spec_json; PDF/Excel/CSV are rendered from it)
//   cc_setting              Edition 10: approval settings (step-up method, dual control)
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'db', 'migrations');
export const TENANTS = { default: '00000000-0000-4000-8000-00000000b0a1' };

export async function migrate(pool, dir = MIGRATIONS) {
  await pool.simple('CREATE TABLE IF NOT EXISTS cc_schema_migration (name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
  const done = new Map((await pool.query('SELECT name, sha256 FROM cc_schema_migration')).rows.map(r => [r.name, r.sha256]));
  const applied = [];
  for (const f of readdirSync(dir).filter(x => x.endsWith('.sql')).sort()) {
    const sql = readFileSync(join(dir, f), 'utf8'); const h = createHash('sha256').update(sql).digest('hex');
    if (done.has(f)) { if (done.get(f) !== h) throw new Error(`Migration ${f} was changed after it was applied. Add a new migration instead.`); continue; }
    await pool.simple(`BEGIN;\n${sql}\nINSERT INTO cc_schema_migration (name, sha256) VALUES ('${f}', '${h}');\nCOMMIT;`);
    applied.push(f);
  }
  return applied;
}

const uuidOf = s => { const h = createHash('sha256').update(String(s)).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };

export function createPgStore({ pool, tenantId = TENANTS.default, registryVersion = '9.0' }) {
  const seen = new Map();      // runId → { previews, approvals, proofs } already written
  const dirty = new Set(); let docHash = {};
  let chain = Promise.resolve(); const errors = [];
  const store = {
    kind: 'postgres', pool, tenantId, errors,
    markDirty(runId) { dirty.add(runId); },
    /** Write every dirty run, then the module documents that changed. Serialised so writes keep their order. */
    flush(engine) {
      chain = chain.then(async () => {
        const ids = [...dirty]; dirty.clear();
        for (const id of ids) { const run = engine.ledger.runs.get(id); if (run) await saveRun(engine, run); }
        for (const d of engine.vault?.takeUnsaved() ?? []) await pool.query(`INSERT INTO cc_document (id, tenant_id, doc_no, kind, title, number, status, run_id, command, user_id, campus_ids, origin, sha256, superseded_by, spec_json, created_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::text[],$12,$13,$14,$15,$16) ON CONFLICT (id) DO UPDATE SET superseded_by = EXCLUDED.superseded_by,
            spec_json = CASE WHEN cc_document.status = 'FINAL' THEN cc_document.spec_json ELSE EXCLUDED.spec_json END`,
          [d.id, tenantId, d.doc_no, d.kind, d.title, d.number, d.status, d.run_id, d.command, d.user_id ? uuidOf(d.user_id) : null, `{${(d.campus_ids ?? []).join(',')}}`, d.origin, d.sha256, d.superseded ?? null, d.spec, d.created_at]);
        const pol = engine.snapshot().engine.policy; const ph = JSON.stringify(pol);
        if (docHash.__policy !== ph) { await pool.query(`INSERT INTO cc_setting (tenant_id, key, value_json) VALUES ($1, 'approvals', $2) ON CONFLICT (tenant_id, key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_at = now()`, [tenantId, pol]); docHash.__policy = ph; }
        for (const [module, doc] of Object.entries(engine.snapshot())) {
          const json = JSON.stringify(doc); const h = createHash('sha256').update(json).digest('hex'); if (docHash[module] === h) continue;
          await pool.query(`INSERT INTO cc_module_state (tenant_id, module, state_json, version) VALUES ($1, $2, $3, 1)
            ON CONFLICT (tenant_id, module) DO UPDATE SET state_json = EXCLUDED.state_json, version = cc_module_state.version + 1, updated_at = now()`, [tenantId, module, json]);
          docHash[module] = h;
        }
      }).catch(e => { errors.push(e); throw e; });
      return chain;
    },
    async load() {
      const runs = (await pool.query('SELECT id, state_json FROM cc_run WHERE tenant_id = $1 AND state_json IS NOT NULL ORDER BY created_at', [tenantId])).rows;
      const proofs = (await pool.query('SELECT p.run_id, p.seq, p.event_type, p.payload_json, p.prev_hash, p.hash, p.at FROM cc_proof p JOIN cc_run r ON r.id = p.run_id WHERE r.tenant_id = $1 ORDER BY p.run_id, p.seq', [tenantId])).rows;
      const docs = Object.fromEntries((await pool.query('SELECT module, state_json FROM cc_module_state WHERE tenant_id = $1', [tenantId])).rows.map(r => [r.module, r.state_json]));
      for (const r of runs) seen.set(r.id, { previews: r.state_json.previews.length, approvals: r.state_json.approvals.length, proofs: proofs.filter(p => p.run_id === r.id).length });
      for (const [m, d] of Object.entries(docs)) docHash[m] = createHash('sha256').update(JSON.stringify(d)).digest('hex');
      return { runs: runs.map(r => r.state_json), proofs, docs };
    },
    async loadDocuments() {
      const rows = (await pool.query('SELECT id, doc_no, kind, title, number, status, run_id, command, user_id, campus_ids, origin, sha256, superseded_by, spec_json, created_at FROM cc_document WHERE tenant_id = $1 ORDER BY created_at, doc_no', [tenantId])).rows;
      const users = Object.fromEntries((await import('./fixtures.js')).USERS ? Object.values((await import('./fixtures.js')).USERS).map(u => [uuidOf(u.id), u.id]) : []);
      return rows.map(r => ({ id: r.id, doc_no: r.doc_no, kind: r.kind, title: r.title, number: r.number, status: r.status, run_id: r.run_id, run_no: r.spec_json?.provenance?.run_no ?? null, command: r.command, user_id: users[r.user_id] ?? r.user_id,
        campus_ids: String(r.campus_ids ?? '').replace(/[{}]/g, '').split(',').filter(Boolean), origin: r.origin, sha256: r.sha256, superseded: r.superseded_by ?? undefined, spec: r.spec_json, created_at: r.created_at }));
    },
    async counts() { const q = async t => (await pool.query(`SELECT count(*)::int n FROM ${t}`)).rows[0].n; return { runs: await q('cc_run'), previews: await q('cc_preview_version'), approvals: await q('cc_approval'), proof_events: await q('cc_proof'), documents: await q('cc_document') }; },
  };

  async function saveRun(engine, run) {
    const s = seen.get(run.id) ?? { previews: 0, approvals: 0, proofs: 0 };
    const user = engine.userById(run.userId);
    const state = JSON.parse(JSON.stringify({ ...run, _proof: undefined }));
    await pool.tx(async c => {
      await c.query(`INSERT INTO cc_run (id, tenant_id, run_no, user_id, active_role, module, intent, action_class, status, scope_json, approval_json, error_code, nothing_written, verified, registry_version, prompt_version, state_json, function_name, channel, created_at, updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19, to_timestamp($20 / 1000.0), to_timestamp($21 / 1000.0))
        ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, approval_json = EXCLUDED.approval_json, error_code = EXCLUDED.error_code, nothing_written = EXCLUDED.nothing_written,
          verified = EXCLUDED.verified, state_json = EXCLUDED.state_json, updated_at = EXCLUDED.updated_at`,
        [run.id, tenantId, run.runNo, uuidOf(run.userId), user?.roles?.[0] ?? 'UNKNOWN', run.module, run.utterance?.slice(0, 500) || run.fn, run.actionClass, run.status, run.scope ?? {}, run.approval ?? null,
          run.history.findLast?.(h => h.code)?.code ?? null, run.history.findLast?.(h => h.nothingWritten != null)?.nothingWritten ?? null, run.result?.verified ?? null, registryVersion, run.intake?.understood_by?.prompt ?? null, state, run.fn, run.channel ?? null, run.createdAt, run.updatedAt]);
      for (const p of run.previews.slice(s.previews))
        await c.query(`INSERT INTO cc_preview_version (run_id, version, model_json, checks_json, sha256, patch_json, change_summary, source, expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8, to_timestamp($9 / 1000.0))`,
          [run.id, p.version, p.model, p.checks, p.sha256, p.diff ?? null, p.diff ? p.diff.map(d => `${d.field}: ${JSON.stringify(d.from)} → ${JSON.stringify(d.to)}`).join('; ') : null, ['SYSTEM', 'TEXT', 'VOICE', 'CLICK', 'APPROVER', 'REFRESH'].includes(p.source) ? p.source : 'SYSTEM', p.expiresAt]);
      for (const a of run.approvals.slice(s.approvals))
        await c.query(`INSERT INTO cc_approval (run_id, gate, user_id, decision, preview_sha256, reason, reauth_method, at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [run.id, a.gate === 'OTP' ? 'OTP_SELF' : ['PLAN', 'PREVIEW', 'APPROVER', 'STANDING'].includes(a.gate) ? a.gate : 'PREVIEW', uuidOf(a.user), a.decision === 'REJECT' ? 'REJECTED' : 'APPROVED', a.sha256 ?? null, a.reason ?? a.comment ?? null, a.gate === 'OTP' ? 'OTP' : a.via ?? null, a.at]);
      const chain = engine.ledger.proofs.get(run.id) ?? [];
      for (const ev of chain.slice(s.proofs))
        await c.query('INSERT INTO cc_proof (run_id, seq, event_type, payload_json, prev_hash, hash, at) VALUES ($1,$2,$3,$4,$5,$6,$7)', [run.id, ev.seq, ev.type, ev.payload ?? {}, ev.prev_hash, ev.hash, ev.at]);
      seen.set(run.id, { previews: run.previews.length, approvals: run.approvals.length, proofs: chain.length });
    });
  }
  return store;
}
