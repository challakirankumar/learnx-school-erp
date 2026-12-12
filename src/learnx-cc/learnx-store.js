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

/* The fees collections (payments, fee_invoices) are asked per pupil by the kit's balanceOf()
 * (list(..., {studentId}) once per student). On this school's real volume that is thousands of
 * round-trips, so both collections are fetched once per page session and filtered in the browser —
 * the kit's contract (list returns that pupil's rows) is unchanged, and insert/remove refresh them. */
const CACHE = new Map();
function cachedCollection(collection) { return ["payments", "fee_invoices"].includes(collection); }

export const learnxStore = {
  async list(collection, filter) {
    if (cachedCollection(collection)) {
      let rows = CACHE.get(collection);
      if (!rows) {
        rows = await j(await req(`/${collection}`));
        CACHE.set(collection, rows);
      }
      return typeof filter === "function" ? rows.filter(filter)
        : filter && typeof filter === "object" ? rows.filter(d => Object.entries(filter).every(([k, v]) => Array.isArray(v) ? v.includes(d[k]) : d[k] === v))
        : rows;
    }
    const q = filter && typeof filter === "object" ? `?filter=${encodeURIComponent(JSON.stringify(filter))}` : "";
    const rows = await j(await req(`/${collection}${q}`));
    // a function filter is applied client-side (the server can only apply object filters)
    return typeof filter === "function" ? rows.filter(filter) : rows;
  },
  async get(collection, id) { return j(await req(`/${collection}/${encodeURIComponent(String(id))}`)); },
  async insert(collection, doc) { if (cachedCollection(collection)) CACHE.delete(collection); return j(await req(`/${collection}`, { method: "POST", body: JSON.stringify(doc) })); },
  async update(collection, id, patch) { if (cachedCollection(collection)) CACHE.delete(collection); return j(await req(`/${collection}/${encodeURIComponent(String(id))}`, { method: "PATCH", body: JSON.stringify(patch) })); },
  async remove(collection, id) { if (cachedCollection(collection)) CACHE.delete(collection); await req(`/${collection}/${encodeURIComponent(String(id))}`, { method: "DELETE" }); },
};

/** The signed-in app user in the kit's role shape (Stage 4). */
export async function learnxMe() {
  const token = typeof window !== "undefined" ? localStorage.getItem("learnx_token") : null;
  const r = await fetch("/api/v1/cc13/me", { headers: token ? { authorization: `Bearer ${token}` } : {} });
  const b = await r.json().catch(() => ({}));
  if (!r.ok || b.ok === false) return null;
  return b.data;
}
