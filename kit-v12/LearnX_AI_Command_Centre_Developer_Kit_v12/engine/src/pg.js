// Zero-dependency PostgreSQL client (wire protocol v3) for the reference engine.
// Supports: TCP or Unix socket, trust / cleartext / MD5 / SCRAM-SHA-256 authentication, the simple query protocol
// (migrations) and the extended protocol with $1…$n parameters (every application query), a small connection pool,
// transactions, and type parsing for the types the kit uses (int, numeric, bool, json/jsonb, timestamptz, arrays as text).
// In LearnX production use the platform's database layer; this exists so the kit runs with nothing but Node.js.
import net from 'node:net';
import crypto from 'node:crypto';

export function parseUrl(url) {
  const u = new URL(url);
  const q = Object.fromEntries(u.searchParams);
  return { host: q.host ?? (decodeURIComponent(u.hostname) || 'localhost'), port: Number(u.port || q.port || 5432), user: decodeURIComponent(u.username || 'postgres'), password: decodeURIComponent(u.password || ''), database: decodeURIComponent(u.pathname.slice(1) || 'postgres') };
}

const tz = v => new Date(v.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')).toISOString();
const OID = { 16: v => v === 't', 20: v => { const n = Number(v); return Number.isSafeInteger(n) ? n : v; }, 21: Number, 23: Number, 26: Number, 700: Number, 701: Number, 1700: Number,
  114: JSON.parse, 3802: JSON.parse, 1184: tz, 1114: v => v, 1082: v => v };
const parse = (oid, v) => v === null ? null : (OID[oid] ? OID[oid](v) : v);

class Conn {
  constructor(cfg) { this.cfg = cfg; this.buf = Buffer.alloc(0); this.waiters = []; this.params = {}; }
  connect() {
    return new Promise((resolve, reject) => {
      const path = this.cfg.host.startsWith('/') ? `${this.cfg.host}/.s.PGSQL.${this.cfg.port}` : null;
      this.sock = path ? net.connect(path) : net.connect(this.cfg.port, this.cfg.host);
      this.sock.on('error', e => { this.dead = e; reject(e); this.waiters.splice(0).forEach(w => w.reject(e)); });
      this.sock.on('close', () => { this.dead ??= new Error('connection closed'); this.waiters.splice(0).forEach(w => w.reject(this.dead)); });
      this.sock.on('data', d => { this.buf = Buffer.concat([this.buf, d]); this.pump(); });
      this.sock.once('connect', async () => {
        const kv = Buffer.from(`user\0${this.cfg.user}\0database\0${this.cfg.database}\0client_encoding\0UTF8\0\0`);
        const head = Buffer.alloc(8); head.writeInt32BE(8 + kv.length); head.writeInt32BE(196608, 4);
        this.sock.write(Buffer.concat([head, kv]));
        try { await this.auth(); resolve(this); } catch (e) { reject(e); }
      });
    });
  }
  // Message framing: each backend message is [type:1][len:4][payload]. Waiters consume messages in order.
  pump() {
    while (this.buf.length >= 5) {
      const len = this.buf.readInt32BE(1); if (this.buf.length < len + 1) break;
      const msg = { type: String.fromCharCode(this.buf[0]), body: this.buf.subarray(5, len + 1) }; this.buf = this.buf.subarray(len + 1);
      if (msg.type === 'S') { const [k, v] = msg.body.toString().split('\0'); this.params[k] = v; continue; }
      if (msg.type === 'N' || msg.type === 'A') continue;   // notices, notifications
      const w = this.waiters[0]; if (!w) { (this.early ??= []).push(msg); continue; }
      w.on(msg);
    }
  }
  next(filter) { return new Promise((resolve, reject) => { const w = { reject, on: m => { if (filter && !filter(m)) return; this.waiters.shift(); resolve(m); } }; this.waiters.push(w); const e = this.early?.shift(); if (e) w.on(e); }); }
  send(type, payload) { const b = Buffer.alloc(5); b.write(type, 0); b.writeInt32BE(payload.length + 4, 1); this.sock.write(Buffer.concat([b, payload])); }
  async auth() {
    for (;;) {
      const m = await this.next();
      if (m.type === 'E') throw pgError(m.body);
      if (m.type === 'Z') return;
      if (m.type === 'K') continue;
      if (m.type !== 'R') continue;
      const kind = m.body.readInt32BE(0);
      if (kind === 0) continue;
      if (kind === 3) { this.send('p', Buffer.from(this.cfg.password + '\0')); continue; }
      if (kind === 5) { const salt = m.body.subarray(4, 8); const inner = crypto.createHash('md5').update(this.cfg.password + this.cfg.user).digest('hex'); const outer = crypto.createHash('md5').update(Buffer.concat([Buffer.from(inner), salt])).digest('hex'); this.send('p', Buffer.from('md5' + outer + '\0')); continue; }
      if (kind === 10) { await this.scram(); continue; }
      throw new Error(`Unsupported PostgreSQL auth method ${kind}`);
    }
  }
  async scram() {
    const nonce = crypto.randomBytes(18).toString('base64'); const first = `n=*,r=${nonce}`;
    const mech = Buffer.from('SCRAM-SHA-256\0'); const init = Buffer.from('n,,' + first); const len = Buffer.alloc(4); len.writeInt32BE(init.length);
    this.send('p', Buffer.concat([mech, len, init]));
    const c = await this.next(); if (c.type === 'E') throw pgError(c.body);
    const server = c.body.subarray(4).toString(); const a = Object.fromEntries(server.split(',').map(x => [x[0], x.slice(2)]));
    if (!a.r.startsWith(nonce)) throw new Error('SCRAM nonce mismatch');
    const salted = crypto.pbkdf2Sync(this.cfg.password.normalize('NFKC'), Buffer.from(a.s, 'base64'), Number(a.i), 32, 'sha256');
    const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest(); const ck = hmac(salted, 'Client Key'); const sk = crypto.createHash('sha256').update(ck).digest();
    const without = `c=biws,r=${a.r}`; const authMsg = `${first},${server},${without}`; const sig = hmac(sk, authMsg);
    const proof = Buffer.from(ck.map((b, i) => b ^ sig[i])).toString('base64');
    this.send('p', Buffer.from(`${without},p=${proof}`));
    const f = await this.next(); if (f.type === 'E') throw pgError(f.body);
    const ss = hmac(hmac(salted, 'Server Key'), authMsg).toString('base64'); const got = f.body.subarray(4).toString().slice(2);
    if (got !== ss) throw new Error('SCRAM server signature mismatch');
  }
  /** Simple protocol: may contain several statements (migrations). */
  async simple(sql) {
    this.send('Q', Buffer.from(sql + '\0')); let err = null;
    for (;;) { const m = await this.next(); if (m.type === 'E') err = pgError(m.body); if (m.type === 'Z') { if (err) throw err; return; } }
  }
  /** Extended protocol with text parameters. */
  async query(sql, params = []) {
    const enc = s => Buffer.from(s + '\0');
    const parseMsg = Buffer.concat([enc(''), enc(sql), Buffer.from([0, 0])]);
    const vals = params.map(v => v === null || v === undefined ? null : Buffer.from(typeof v === 'object' && !(v instanceof Date) ? JSON.stringify(v) : v instanceof Date ? v.toISOString() : String(v)));
    const parts = [enc(''), enc(''), u16(0), u16(vals.length)]; for (const v of vals) { if (v === null) parts.push(i32(-1)); else parts.push(i32(v.length), v); } parts.push(u16(0));
    this.send('P', parseMsg); this.send('B', Buffer.concat(parts)); this.send('D', Buffer.concat([Buffer.from('P'), enc('')])); this.send('E', Buffer.concat([enc(''), i32(0)])); this.send('S', Buffer.alloc(0));
    let fields = []; const rows = []; let err = null; let count = 0;
    for (;;) {
      const m = await this.next();
      if (m.type === 'E') err = pgError(m.body);
      else if (m.type === 'T') { const n = m.body.readInt16BE(0); let o = 2; fields = []; for (let i = 0; i < n; i++) { const z = m.body.indexOf(0, o); const name = m.body.subarray(o, z).toString(); o = z + 1; const oid = m.body.readInt32BE(o + 6); fields.push({ name, oid }); o += 18; } }
      else if (m.type === 'D') { const n = m.body.readInt16BE(0); let o = 2; const row = {}; for (let i = 0; i < n; i++) { const l = m.body.readInt32BE(o); o += 4; const v = l < 0 ? null : m.body.subarray(o, o + l).toString(); if (l > 0) o += l; row[fields[i].name] = parse(fields[i].oid, v); } rows.push(row); }
      else if (m.type === 'C') { count = Number(m.body.toString().split(' ').at(-1).replace('\0', '')) || 0; }
      else if (m.type === 'Z') { if (err) throw err; return { rows, rowCount: count }; }
    }
  }
  close() { try { this.send('X', Buffer.alloc(0)); this.sock.end(); } catch { /* ignore */ } }
}
const u16 = n => { const b = Buffer.alloc(2); b.writeInt16BE(n); return b; };
const i32 = n => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
function pgError(body) { const f = {}; let o = 0; while (o < body.length && body[o] !== 0) { const k = String.fromCharCode(body[o]); const z = body.indexOf(0, o + 1); f[k] = body.subarray(o + 1, z).toString(); o = z + 1; } const e = new Error(f.M ?? 'PostgreSQL error'); e.code = f.C; e.detail = f.D; e.severity = f.S; return e; }

/** A small pool with a FIFO queue. pool.query(sql, params) · pool.tx(async client => …) · pool.simple(sql) · pool.end() */
export function createPool(url, { max = 5 } = {}) {
  const cfg = typeof url === 'string' ? parseUrl(url) : url; const idle = []; const queue = []; let open = 0; let closed = false;
  async function acquire() {
    if (closed) throw new Error('pool closed');
    const c = idle.pop(); if (c && !c.dead) return c;
    if (open < max) { open++; try { return await new Conn(cfg).connect(); } catch (e) { open--; throw e; } }
    return new Promise((res, rej) => queue.push({ res, rej }));
  }
  function release(c) { if (c.dead) { open--; return; } const w = queue.shift(); if (w) w.res(c); else idle.push(c); }
  const pool = {
    cfg,
    async query(sql, params) { const c = await acquire(); try { return await c.query(sql, params); } finally { release(c); } },
    async simple(sql) { const c = await acquire(); try { return await c.simple(sql); } finally { release(c); } },
    async tx(fn) { const c = await acquire(); try { await c.simple('BEGIN'); const r = await fn({ query: (s, p) => c.query(s, p) }); await c.simple('COMMIT'); return r; } catch (e) { try { await c.simple('ROLLBACK'); } catch { /* connection lost */ } throw e; } finally { release(c); } },
    async end() { closed = true; for (const c of idle.splice(0)) c.close(); queue.splice(0).forEach(w => w.rej(new Error('pool closed'))); },
  };
  return pool;
}
