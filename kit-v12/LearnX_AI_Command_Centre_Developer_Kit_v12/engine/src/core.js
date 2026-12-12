// Core utilities: errors, canonical hashing, minimal JSON-Schema validation, clock.

export const STATUS = {
  'CC-NOT-CONNECTED': 503, 'CC-NOT-ENABLED': 403, 'CC-RECORD-NOT-FOUND': 404, 'CC-SCOPE-REQUIRED': 422,
  'CC-VALIDATION': 422, 'CC-PERMISSION': 403, 'CC-STALE': 409, 'CC-BAD-STATE': 409, 'CC-EXPIRED': 410,
  'CC-OTP-REQUIRED': 428, 'CC-CONFIRM-REQUIRED': 428, 'CC-SELF-APPROVAL': 403, 'CC-LOCKED-FIELD': 422, 'CC-MODULE-ERROR': 502, 'CC-INTERNAL': 500,
};

export class CCError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code;
    this.status = extra.status ?? STATUS[code] ?? 500;
    this.extra = extra;
  }
}

/** Error envelope returned to every client. nothing_written must be verified, never assumed. */
export function envelope(err, { requestId, run, nothingWritten = null } = {}) {
  const e = err instanceof CCError ? err : new CCError('CC-INTERNAL', 'Something went wrong on our side.');
  return {
    error: {
      code: e.code, message: e.message, detail: e.extra.detail ?? null,
      suggestions: e.extra.suggestions ?? [], options: e.extra.options ?? [],
      who_can: e.extra.whoCan ?? null, nothing_written: nothingWritten,
      request_id: requestId ?? null, run_id: run?.id ?? null, run_no: run?.runNo ?? null,
      next_actions: e.extra.nextActions ?? defaultNext(e.code),
    },
  };
}
function defaultNext(code) {
  return ({ 'CC-RECORD-NOT-FOUND': ['choose_suggestion', 'open_module'], 'CC-SCOPE-REQUIRED': ['choose_option'],
    'CC-STALE': ['review_new_preview'], 'CC-PERMISSION': ['request_access', 'what_can_i_do'],
    'CC-NOT-CONNECTED': ['open_module'], 'CC-MODULE-ERROR': ['retry'], 'CC-INTERNAL': ['retry', 'report_problem'] })[code] ?? [];
}

/** Stable JSON: keys sorted recursively, so equal data always hashes the same. */
export function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return JSON.stringify(v);
}
/** SHA-256 in plain JS (identical output to node:crypto) so the same engine runs in Node and in the browser. */
const K = Uint32Array.from([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
function sha256hex(str) {
  const msg = new TextEncoder().encode(str); const l = msg.length;
  const n = (((l + 9) + 63) >> 6) << 6; const buf = new Uint8Array(n); buf.set(msg); buf[l] = 0x80;
  const dv = new DataView(buf.buffer); dv.setUint32(n - 4, (l * 8) >>> 0); dv.setUint32(n - 8, Math.floor(l / 0x20000000));
  const H = Uint32Array.from([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]); const W = new Uint32Array(64);
  const r = (x, k) => (x >>> k) | (x << (32 - k));
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) { const a = W[i - 15], b = W[i - 2]; W[i] = (W[i - 16] + (r(a, 7) ^ r(a, 18) ^ (a >>> 3)) + W[i - 7] + (r(b, 17) ^ r(b, 19) ^ (b >>> 10))) >>> 0; }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
      const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  return [...H].map(x => x.toString(16).padStart(8, '0')).join('');
}
export const sha256 = s => sha256hex(typeof s === 'string' ? s : canonical(s));
export const uuid = () => globalThis.crypto.randomUUID();

/** Minimal JSON-Schema subset used by the registry (strict: additionalProperties false is enforced). */
export function validate(schema, value, path = '') {
  const errs = [];
  if (Array.isArray(schema.type)) { const ok = schema.type.some(tt => !validate({ ...schema, type: tt }, value, path).length); return ok ? [] : [`${path || 'value'} must be ${schema.type.join(' or ')}`]; }
  const t = schema.type;
  if (schema.enum && !schema.enum.includes(value)) errs.push(`${path || 'value'} must be one of ${schema.enum.join(', ')}`);
  if (t === 'object') {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return [`${path || 'value'} must be an object`];
    for (const r of schema.required ?? []) if (value[r] === undefined || value[r] === null || value[r] === '') errs.push(`${r} is required`);
    for (const [k, v] of Object.entries(value)) {
      const ps = schema.properties?.[k];
      if (!ps) { if (schema.additionalProperties === false) errs.push(`${k} is not allowed`); continue; }
      errs.push(...validate(ps, v, k));
    }
  } else if (t === 'array') {
    if (!Array.isArray(value)) return [`${path} must be a list`];
    if (schema.minItems && value.length < schema.minItems) errs.push(`${path} needs at least ${schema.minItems}`);
    if (schema.maxItems && value.length > schema.maxItems) errs.push(`${path} allows at most ${schema.maxItems}`);
    value.forEach((x, i) => errs.push(...validate(schema.items ?? {}, x, `${path}[${i}]`)));
  } else if (t === 'string') {
    if (typeof value !== 'string') return [`${path} must be text`];
    if (schema.maxLength && value.length > schema.maxLength) errs.push(`${path} is too long`);
    if (schema.minLength && value.length < schema.minLength) errs.push(`${path} is too short`);
    if (schema.format === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) errs.push(`${path} must be a date (YYYY-MM-DD)`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errs.push(`${path} is not in the expected format`);
  } else if (t === 'integer' || t === 'number') {
    if (t === 'integer' ? !Number.isInteger(value) : typeof value !== 'number' || !Number.isFinite(value)) return [`${path} must be a ${t === 'integer' ? 'whole ' : ''}number`];
    if (schema.minimum !== undefined && value < schema.minimum) errs.push(`${path} must be at least ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errs.push(`${path} must be at most ${schema.maximum}`);
  } else if (t === 'boolean') {
    if (typeof value !== 'boolean') return [`${path} must be true or false`];
  }
  return errs;
}

/** Injectable clock so tests and proofs are deterministic. Times stored UTC, rendered in school timezone. */
export function makeClock(startIso, { live = false } = {}) {
  let t = new Date(startIso).getTime(); const t0 = Date.now();
  const cur = () => t + (live ? Date.now() - t0 : 0);   // live: the demo school day moves with real time
  return { now: () => new Date(cur()), iso: () => new Date(cur()).toISOString(), advance: ms => { t += ms; } };
}
export function schoolTime(date, tz = 'Asia/Kolkata') {
  return new Intl.DateTimeFormat('en-IN', { timeZone: tz, day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' }).format(date);
}
