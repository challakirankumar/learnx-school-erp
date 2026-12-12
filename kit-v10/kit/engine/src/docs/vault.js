// Edition 10 · Document Vault. Every document the Command Centre produces is filed here with a number, its spec,
// who asked, which run, and a fingerprint — so "show my documents", "download the receipt again" and "send it to the
// parent" all work later, after a restart too (PostgreSQL table cc_document, see db/migrations/003_documents.sql).
// Download links are signed (HMAC-SHA256, expiring), so a link opened in a new tab, a phone or an email works without
// the API session — and cannot be guessed or altered. Pure JavaScript (no Node APIs) so it also runs in the browser demo.
import { renderSpec, FORMATS } from './render.js';
import { sha256, CCError } from '../core.js';

// ── SHA-256 / HMAC over bytes (small, synchronous, portable) ────────────────────────────────────────────────────
const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
function sha256bytes(msg) {
  const l = msg.length; const n = ((l + 9 + 63) >> 6) << 6; const b = new Uint8Array(n); b.set(msg); b[l] = 0x80;
  const bits = l * 8; for (let i = 0; i < 8; i++) b[n - 1 - i] = Math.floor(bits / 2 ** (8 * i)) & 255;
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]); const w = new Uint32Array(64);
  const r = (x, k) => (x >>> k) | (x << (32 - k));
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = (b[o + i * 4] << 24) | (b[o + i * 4 + 1] << 16) | (b[o + i * 4 + 2] << 8) | b[o + i * 4 + 3];
    for (let i = 16; i < 64; i++) { const s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3); const s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0; }
    let [a, bb, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) { const t1 = (hh + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0; const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) >>> 0; hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0; }
    h[0] += a; h[1] += bb; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  const out = new Uint8Array(32); h.forEach((v, i) => { out[i * 4] = v >>> 24; out[i * 4 + 1] = v >>> 16; out[i * 4 + 2] = v >>> 8; out[i * 4 + 3] = v; }); return out;
}
const te = new TextEncoder();
export function hmacHex(key, msg) {
  let k = te.encode(key); if (k.length > 64) k = sha256bytes(k); const kp = new Uint8Array(64); kp.set(k);
  const ip = kp.map(x => x ^ 0x36), op = kp.map(x => x ^ 0x5c); const m = te.encode(msg);
  const inner = new Uint8Array(64 + m.length); inner.set(ip); inner.set(m, 64);
  const outer = new Uint8Array(96); outer.set(op); outer.set(sha256bytes(inner), 64);
  return [...sha256bytes(outer)].map(x => x.toString(16).padStart(2, '0')).join('');
}
const safeEq = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

const KIND_PREFIX = { receipt: 'RCP', voucher: 'VCH', letter: 'LTR', certificate: 'CRT', report: 'RPT', list: 'LST', record: 'DOC' };

/**
 * createVault({ clock, secret, linkTtlMs, basePath })
 *  file(spec, { run, user, origin }) → document (re-filing the same run + version returns the same document)
 *  get(id) · list(user, { q, kind, limit }) · render(id, format) · link(id, format) → signed URL · open(id, format, { t, exp })
 */
export function createVault({ clock, secret = 'learnx-demo-vault-key', linkTtlMs = 24 * 3600 * 1000, basePath = '/api/v1/cc' } = {}) {
  const docs = []; const byRun = new Map(); let seq = 0; const unsaved = new Set();
  const vault = {
    docs,
    file(spec, { run = null, user = null, origin = 'run', version = 0 } = {}) {
      const key = run ? `${run.id}:${spec.status}:${version}` : null;
      if (key && byRun.has(key)) { const d = docs.find(x => x.id === byRun.get(key)); if (d) { d.spec = spec; d.sha256 = sha256(spec.sections ?? []); unsaved.add(d.id); return d; } }
      seq = Math.max(seq, docs.length) + 1;
      const d = { id: `doc-${String(seq).padStart(5, '0')}-${(run?.id ?? clock.iso()).replace(/[^a-z0-9]/gi, '').slice(-6).toLowerCase()}`, doc_no: `LX/${KIND_PREFIX[spec.kind] ?? 'DOC'}/${String(seq).padStart(5, '0')}`,
        kind: spec.kind, title: spec.title, number: spec.number ?? null, status: spec.status, run_id: run?.id ?? null, run_no: run?.runNo ?? null, command: run?.fn ?? null,
        user_id: user?.id ?? run?.userId ?? null, campus_ids: run?.scope?.campusIds ?? [], created_at: clock.iso(), origin, sha256: sha256(spec.sections ?? []), spec };
      if (run && spec.status !== 'DRAFT') for (const o of docs) if (o.run_id === run.id && o.status === 'DRAFT' && !o.superseded) { o.superseded = d.id; unsaved.add(o.id); }
      docs.push(d); if (key) byRun.set(key, d.id); unsaved.add(d.id); return d;
    },
    get(id) { const d = docs.find(x => x.id === id || x.doc_no === id); if (!d) throw new CCError('CC-RECORD-NOT-FOUND', 'No such document.'); return d; },
    forRun(runId) { return docs.filter(d => d.run_id === runId).at(-1) ?? null; },
    list(user, { q = '', kind = null, limit = 50, all = false } = {}) {
      const s = String(q).toLowerCase();
      return docs.filter(d => !d.superseded && (all || d.user_id === user.id || d.campus_ids.some(c => user.campusIds.includes(c)) && user.roles.some(r => ['SUPER_ADMIN', 'PRINCIPAL'].includes(r))) && (!kind || d.kind === kind) && (!s || `${d.title} ${d.number ?? ''} ${d.doc_no} ${d.run_no ?? ''}`.toLowerCase().includes(s)))
        .slice(-limit).reverse().map(summary);
    },
    render(id, format) { const d = vault.get(id); return renderSpec({ ...d.spec, filename: d.spec.filename ?? d.doc_no.replace(/\//g, '-') }, format); },
    /** Signed link: works in a new tab / on a phone without the API session; expires; tamper-proof. */
    link(id, format, { ttlMs = linkTtlMs } = {}) {
      const d = vault.get(id); if (!FORMATS[format]) throw new CCError('CC-VALIDATION', `Unknown format ${format}`);
      const exp = clock.now().getTime() + ttlMs; const t = hmacHex(secret, `${d.id}.${format}.${exp}`);
      return `${basePath}/files/${encodeURIComponent(d.id)}/download/${format}?exp=${exp}&t=${t}`;
    },
    open(id, format, { t, exp }) {
      const d = vault.get(id);
      if (!t || !exp || !safeEq(hmacHex(secret, `${d.id}.${format}.${exp}`), String(t))) throw new CCError('CC-PERMISSION', 'This download link is not valid. Ask the Command Centre for a fresh one.');
      if (clock.now().getTime() > Number(exp)) throw new CCError('CC-EXPIRED', 'This download link has expired. Ask the Command Centre for a fresh one.');
      return vault.render(id, format);
    },
    links(id) { return Object.fromEntries(['pdf', 'xlsx', 'csv', 'html'].map(f => [f, vault.link(id, f)])); },
    summary: d => summary(d),
    takeUnsaved() { const ids = [...unsaved]; unsaved.clear(); return ids.map(id => docs.find(d => d.id === id)).filter(Boolean); },
    restore(list) { docs.splice(0, docs.length, ...list); byRun.clear(); for (const d of list) if (d.run_id) byRun.set(`${d.run_id}:${d.status}:${d.version ?? 0}`, d.id); seq = list.length; unsaved.clear(); },
  };
  const summary = d => ({ id: d.id, doc_no: d.doc_no, kind: d.kind, title: d.title, number: d.number, status: d.status, run_id: d.run_id, run_no: d.run_no, command: d.command, created_at: d.created_at,
    rows: (d.spec.sections ?? []).filter(s => s.type === 'table').reduce((s, t) => s + t.rows.length, 0) });
  return vault;
}
