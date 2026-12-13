// LearnX AI Command Centre (Edition 14) — the browser-side learnxStore (Master Build Stage 3).
// The kit's five functions (list / get / insert / update / remove) over LearnX's authenticated
// store endpoints (mini-services/api/routes/cc13.js), which translate them to the app's real
// tables. The kit's commands never touch LearnX data except through this object.
//
// The signed-in user comes from the app's own session (localStorage learnx_token); their role is
// mapped server-side (/api/v1/cc13/me, Stage 4), so the wrapper passes the app user id on boot.

const API = "/api/v1/cc13/store";

async function j(r) {
  const b = await r.json().catch(() => ({}));
  if (!r.ok || b.ok === false) throw new Error(b.error || `HTTP ${r.status}`);
  return b.data;
}

async function req(path, opts = {}) {
  const token = typeof window !== "undefined" ? localStorage.getItem("learnx_token") : null;
  return fetch(`${API}${path}`, {
    ...opts,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...(opts.headers ?? {}) },
  });
}

/* One request answers many asks: a single command (the Examinations overview, say) reads the same
 * class or pupil list dozens of times in a second. Identical reads within 3 s share one response
 * (each caller gets its own copy); any write clears them, so nothing stale is ever shown. */
const MEMO = new Map();
async function read(path) {
  const hit = MEMO.get(path);
  if (hit && Date.now() - hit.at < 3000) return structuredClone(await hit.p);
  const p = req(path).then(j);
  MEMO.set(path, { at: Date.now(), p });
  p.catch(() => MEMO.delete(path));
  return structuredClone(await p);
}
const changed = () => { MEMO.clear(); CACHE.delete("payments"); CACHE.delete("fee_invoices"); };

/* The fees collections (payments, fee_invoices) are asked per pupil by the kit's balanceOf()
 * (list(..., {studentId}) once per student). On this school's real volume that is thousands of
 * round-trips, so both collections are fetched once per page session and filtered in the browser —
 * the kit's contract (list returns that pupil's rows) is unchanged, and insert/remove refresh them. */
const CACHE = new Map();
function cachedCollection(collection) { return ["payments", "fee_invoices"].includes(collection); }

export const learnxStore = {
  async list(collection, filter) {
    if (cachedCollection(collection)) {
      // refreshed every 30 s, so fees collected elsewhere in the app show up here too
      let hit = CACHE.get(collection);
      if (!hit || Date.now() - hit.at > 30_000) {
        hit = { at: Date.now(), rows: await read(`/${collection}`) };
        CACHE.set(collection, hit);
      }
      const rows = hit.rows;
      return typeof filter === "function" ? rows.filter(filter)
        : filter && typeof filter === "object" ? rows.filter(d => Object.entries(filter).every(([k, v]) => Array.isArray(v) ? v.includes(d[k]) : d[k] === v))
        : rows;
    }
    const q = filter && typeof filter === "object" ? `?filter=${encodeURIComponent(JSON.stringify(filter))}` : "";
    const rows = await read(`/${collection}${q}`);
    // a function filter is applied client-side (the server can only apply object filters)
    return typeof filter === "function" ? rows.filter(filter) : rows;
  },
  async get(collection, id) { return read(`/${collection}/${encodeURIComponent(String(id))}`); },
  async insert(collection, doc) { changed(); return j(await req(`/${collection}`, { method: "POST", body: JSON.stringify(doc) })); },
  async update(collection, id, patch) { changed(); return j(await req(`/${collection}/${encodeURIComponent(String(id))}`, { method: "PATCH", body: JSON.stringify(patch) })); },
  async remove(collection, id) { changed(); await req(`/${collection}/${encodeURIComponent(String(id))}`, { method: "DELETE" }); },
};

/** The signed-in app user in the kit's role shape (Stage 4). */
export async function learnxMe() {
  const token = typeof window !== "undefined" ? localStorage.getItem("learnx_token") : null;
  const r = await fetch("/api/v1/cc13/me", { headers: token ? { authorization: `Bearer ${token}` } : {} });
  const b = await r.json().catch(() => ({}));
  if (!r.ok || b.ok === false) return null;
  return b.data;
}
