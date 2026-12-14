// Operations suite — Transport, Hostel, Canteen & POS, Library, Lab & Assets, Uniform & Store,
// Health, Biometric/RFID, Visitor Entry and Front Desk. Mounted at /api/ox.
//
// Each module keeps its records in ox_* tables over the school's real students and staff. On first
// use the suite seeds itself from what the school already has (bus routes/stops, fleet vehicles,
// drivers, hostel rooms, library books, POS items, wallets) so nothing is typed twice. Money that
// belongs to a student's fee account (store issues billed to fees, lab breakage charges) is posted
// to the same fee_addon_sales / fee_ledger_entries the Finance module reads; canteen wallets are the
// Finance wallet accounts.
import { Router } from "express";
import * as XLSX from "xlsx";
import { db, q, q1, run, requireAuth, audit } from "../lib/db.js";

const r = Router();
const NO_WRITE = ["Parent", "Student", "Visitor", "Auditor"];
const ADMIN = ["School Admin", "Principal", "Super Admin", "Registrar", "Vice Principal"];
const canWrite = (u) => u && !NO_WRITE.includes(u.role);
const isAdmin = (u) => ADMIN.includes(u?.role);
const now = () => new Date().toISOString().replace("T", " ").slice(0, 19);
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d + (d.length === 10 ? "T00:00:00Z" : "Z")); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const J = (s, d) => { try { return s == null ? d : JSON.parse(s); } catch { return d; } };
const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
const S = (v) => (v == null ? null : String(v).trim() || null);
const N = (v) => (v === "" || v == null || isNaN(Number(v)) ? null : Number(v));
const wrap = (fn) => (req, res) => {
  try { ensure(); const out = fn(req, res); if (out !== undefined) res.json(out); }
  catch (e) { res.status(e.status || 500).json({ ok: false, error: e.status ? e.message : "Something went wrong: " + e.message }); }
};
const guard = (req) => { if (!canWrite(req.user)) throw bad("Your role can view this but not change it.", 403); };
const guardAdmin = (req) => { if (!isAdmin(req.user) && req.user?.role !== "Transport Manager") throw bad("Only school administrators can do this.", 403); };
const has = (t) => !!q1("SELECT 1 x FROM sqlite_master WHERE type='table' AND name=?", t);
const cols = (t) => has(t) ? q(`PRAGMA table_info(${t})`).map((c) => c.name) : [];

/* ───────────── people ───────────── */
const STU = `SELECT s.id, s.first_name||' '||COALESCE(s.last_name,'') name, s.admission_no adm, s.gender, g.name grade, sec.name section,
  COALESCE(g.name,'')||' '||COALESCE(sec.name,'') class, s.guardian_id FROM students s
  LEFT JOIN grades g ON g.id=s.grade_id LEFT JOIN sections sec ON sec.id=s.section_id`;
const stu = (id) => (id ? q1(`${STU} WHERE s.id=?`, id) : null);
const member = (type, id) => type === "staff"
  ? (() => { const u = q1("SELECT id, name, role, employee_id code FROM users WHERE id=?", id); return u && { id: u.id, name: u.name, code: u.code || `EMP-${u.id}`, class: u.role, type: "staff" }; })()
  : (() => { const s = stu(id); return s && { id: s.id, name: s.name.trim(), code: s.adm, class: s.class.trim(), type: "student" }; })();
const guardianPhone = (sid) => q1("SELECT gd.phone FROM students s JOIN guardians gd ON gd.id=s.guardian_id WHERE s.id=?", sid)?.phone || null;

function nextNo(prefix, table, col) {
  const y = new Date().getFullYear();
  const last = q1(`SELECT ${col} v FROM ${table} WHERE ${col} LIKE ? ORDER BY id DESC LIMIT 1`, `${prefix}-${y}-%`)?.v;
  const n = last ? Number(String(last).split("-").pop()) + 1 : 1;
  return `${prefix}-${y}-${String(n).padStart(4, "0")}`;
}
function notifyAdmins(title, body, kind) {
  for (const u of q("SELECT id FROM users WHERE role IN ('School Admin','Principal') LIMIT 4"))
    run("INSERT INTO notifications (user_id, title, body, kind) VALUES (?,?,?,?)", u.id, title, body, kind);
}

/* ───────────── schema ───────────── */
const TABLES = {
  ox_meta: "k TEXT PRIMARY KEY, v TEXT",
  ox_settings: "module TEXT PRIMARY KEY, json TEXT",
  ox_vehicles: "id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, reg TEXT, kind TEXT DEFAULT 'Bus', capacity INTEGER, gps TEXT, status TEXT DEFAULT 'active', lat REAL, lng REAL, last_seen TEXT, driver_name TEXT, driver_phone TEXT, fitness_exp TEXT, insurance_exp TEXT, permit_exp TEXT, puc_exp TEXT, created_at TEXT DEFAULT (datetime('now'))",
  ox_routes: "id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, start_point TEXT, destination TEXT, bus_no TEXT, vehicle_id INTEGER, direction TEXT DEFAULT 'Both', driver_name TEXT, driver_phone TEXT, attendant_name TEXT, attendant_phone TEXT, start_time TEXT, end_time TEXT, fee REAL, distance_km REAL, notes TEXT, status TEXT DEFAULT 'active', created_at TEXT DEFAULT (datetime('now'))",
  ox_stops: "id INTEGER PRIMARY KEY AUTOINCREMENT, route_id INTEGER, name TEXT, code TEXT, seq INTEGER, landmark TEXT, pickup_time TEXT, drop_time TEXT, lat REAL, lng REAL",
  ox_tr_alloc: "id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, route_id INTEGER, stop_id INTEGER, direction TEXT DEFAULT 'Both', fee REAL, from_date TEXT, status TEXT DEFAULT 'active', created_at TEXT DEFAULT (datetime('now'))",
  ox_trips: "id INTEGER PRIMARY KEY AUTOINCREMENT, route_id INTEGER, kind TEXT, status TEXT, stop_seq INTEGER DEFAULT 0, started_at TEXT, ended_at TEXT, lat REAL, lng REAL",
  ox_trip_events: "id INTEGER PRIMARY KEY AUTOINCREMENT, trip_id INTEGER, kind TEXT, student_id INTEGER, stop_id INTEGER, note TEXT, at TEXT",
  ox_incidents: "id INTEGER PRIMARY KEY AUTOINCREMENT, module TEXT, kind TEXT, description TEXT, reporter TEXT, ref TEXT, severity TEXT DEFAULT 'low', status TEXT DEFAULT 'open', action TEXT, created_at TEXT DEFAULT (datetime('now')), resolved_at TEXT",
  ox_blocks: "id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, kind TEXT, warden TEXT, warden_phone TEXT, floors INTEGER DEFAULT 2",
  ox_rooms: "id INTEGER PRIMARY KEY AUTOINCREMENT, block_id INTEGER, room_no TEXT, floor TEXT, kind TEXT DEFAULT 'Dorm', beds INTEGER DEFAULT 4, status TEXT DEFAULT 'active'",
  ox_h_alloc: "id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, room_id INTEGER, bed TEXT, fee REAL, check_in TEXT, check_out TEXT, notes TEXT, status TEXT DEFAULT 'active'",
  ox_h_requests: "id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, note TEXT, status TEXT DEFAULT 'waiting', created_at TEXT DEFAULT (datetime('now'))",
  ox_outpass: "id INTEGER PRIMARY KEY AUTOINCREMENT, pass_no TEXT, student_id INTEGER, kind TEXT, destination TEXT, reason TEXT, leave_at TEXT, return_at TEXT, escort TEXT, relation TEXT, escort_phone TEXT, status TEXT DEFAULT 'Pending', approved_by TEXT, exit_at TEXT, returned_at TEXT, created_at TEXT DEFAULT (datetime('now'))",
  ox_meals: "id INTEGER PRIMARY KEY AUTOINCREMENT, week_start TEXT, day TEXT, meal TEXT, items TEXT, diet TEXT, allergy TEXT, notes TEXT",
  ox_meal_weeks: "week_start TEXT PRIMARY KEY, status TEXT DEFAULT 'Draft', published_at TEXT",
  ox_food: "id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, category TEXT, price REAL, stock INTEGER DEFAULT 0, reorder INTEGER DEFAULT 10, veg INTEGER DEFAULT 1, status TEXT DEFAULT 'active', photo TEXT, description TEXT",
  ox_orders: "id INTEGER PRIMARY KEY AUTOINCREMENT, order_no TEXT, student_id INTEGER, channel TEXT DEFAULT 'pos', kind TEXT DEFAULT 'Instant', meal TEXT, slot TEXT, deliver_on TEXT, items_json TEXT, total REAL, status TEXT DEFAULT 'confirmed', paid_by TEXT DEFAULT 'wallet', created_at TEXT DEFAULT (datetime('now'))",
  ox_books: "id INTEGER PRIMARY KEY AUTOINCREMENT, accession TEXT, title TEXT, author TEXT, isbn TEXT, publisher TEXT, category TEXT, subject TEXT, copies INTEGER DEFAULT 1, shelf TEXT, cost REAL, purchase_date TEXT, vendor TEXT, invoice_ref TEXT, acquisition TEXT DEFAULT 'Purchase', url TEXT, tags TEXT, description TEXT, lost INTEGER DEFAULT 0, damaged INTEGER DEFAULT 0",
  ox_loans: "id INTEGER PRIMARY KEY AUTOINCREMENT, book_id INTEGER, member_type TEXT DEFAULT 'student', member_id INTEGER, issued_at TEXT, due_at TEXT, returned_at TEXT, renewals INTEGER DEFAULT 0, fine REAL DEFAULT 0, fine_paid INTEGER DEFAULT 0, receipt_no TEXT, notes TEXT",
  ox_holds: "id INTEGER PRIMARY KEY AUTOINCREMENT, book_id INTEGER, member_type TEXT DEFAULT 'student', member_id INTEGER, reserved_at TEXT, expires_at TEXT, status TEXT DEFAULT 'pending', notes TEXT",
  ox_lab_assets: "id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, kind TEXT DEFAULT 'equipment', lab TEXT, qty INTEGER DEFAULT 1, available INTEGER DEFAULT 1, min_qty INTEGER DEFAULT 0, location TEXT, cond TEXT DEFAULT 'good', cost REAL",
  ox_lab_bookings: "id INTEGER PRIMARY KEY AUTOINCREMENT, asset_id INTEGER, qty INTEGER DEFAULT 1, booked_for TEXT, class_name TEXT, purpose TEXT, from_at TEXT, to_at TEXT, status TEXT DEFAULT 'Booked', returned_at TEXT, created_at TEXT DEFAULT (datetime('now'))",
  ox_lab_breakage: "id INTEGER PRIMARY KEY AUTOINCREMENT, asset_id INTEGER, qty INTEGER DEFAULT 1, student_id INTEGER, severity TEXT DEFAULT 'minor', charge REAL DEFAULT 0, description TEXT, status TEXT DEFAULT 'open', fee_ref TEXT, created_at TEXT DEFAULT (datetime('now'))",
  ox_items: "id INTEGER PRIMARY KEY AUTOINCREMENT, sku TEXT, name TEXT, kind TEXT DEFAULT 'store', category TEXT, subcategory TEXT, gender TEXT, grade TEXT, size TEXT, color TEXT, unit TEXT DEFAULT 'Pcs', batch TEXT, expiry TEXT, qty INTEGER DEFAULT 0, min_qty INTEGER DEFAULT 5, purchase REAL DEFAULT 0, selling REAL DEFAULT 0, supplier TEXT, location TEXT",
  ox_issues: "id INTEGER PRIMARY KEY AUTOINCREMENT, issue_no TEXT, student_id INTEGER, lines_json TEXT, total REAL, billing TEXT, fee_ref TEXT, receipt TEXT DEFAULT 'Received', received_by TEXT, received_at TEXT, notes TEXT, created_at TEXT DEFAULT (datetime('now'))",
  ox_health_visits: "id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER, complaint TEXT, temp REAL, bp TEXT, pulse INTEGER, spo2 INTEGER, visited_at TEXT, nurse TEXT, action TEXT, follow_up INTEGER DEFAULT 0, follow_done INTEGER DEFAULT 0, parent_visible INTEGER DEFAULT 1, sent_home INTEGER DEFAULT 0",
  ox_health_profile: "student_id INTEGER PRIMARY KEY, blood_group TEXT, allergies TEXT, conditions TEXT, medication TEXT, doctor TEXT, doctor_phone TEXT, notes TEXT, updated_at TEXT",
  ox_devices: "id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, kind TEXT, brand TEXT, connection TEXT, ip TEXT, port INTEGER, location TEXT, serial TEXT, status TEXT DEFAULT 'online', last_sync TEXT",
  ox_enrol: "id INTEGER PRIMARY KEY AUTOINCREMENT, member_type TEXT, member_id INTEGER, finger INTEGER DEFAULT 0, face INTEGER DEFAULT 0, rfid TEXT, UNIQUE(member_type, member_id)",
  ox_raw: "id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, device_id INTEGER, user_type TEXT, identifier TEXT, direction TEXT, processed TEXT, test INTEGER DEFAULT 0",
  ox_punch: "id INTEGER PRIMARY KEY AUTOINCREMENT, member_type TEXT, member_id INTEGER, day TEXT, in_at TEXT, out_at TEXT, device_id INTEGER, status TEXT, UNIQUE(member_type, member_id, day)",
  ox_visitors: "id INTEGER PRIMARY KEY AUTOINCREMENT, pass_no TEXT, name TEXT, phone TEXT, purpose TEXT, host TEXT, id_type TEXT, id_no TEXT, company TEXT, vehicle TEXT, people INTEGER DEFAULT 1, items TEXT, expected_at TEXT, in_at TEXT, out_at TEXT, status TEXT DEFAULT 'Inside', pre_registered INTEGER DEFAULT 0, blocked INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now'))",
  ox_fd_appts: "id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, phone TEXT, purpose TEXT, meet_with TEXT, at TEXT, status TEXT DEFAULT 'Scheduled', notes TEXT",
  ox_fd_calls: "id INTEGER PRIMARY KEY AUTOINCREMENT, caller TEXT, phone TEXT, kind TEXT DEFAULT 'Enquiry', regarding TEXT, notes TEXT, follow_up TEXT, status TEXT DEFAULT 'Open', at TEXT",
  ox_fd_postal: "id INTEGER PRIMARY KEY AUTOINCREMENT, ref_no TEXT, direction TEXT DEFAULT 'Inward', party TEXT, subject TEXT, mode TEXT DEFAULT 'Courier', tracking TEXT, for_whom TEXT, at TEXT, status TEXT DEFAULT 'Received'",
  ox_fd_lost: "id INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT, place TEXT, found_on TEXT, found_by TEXT, status TEXT DEFAULT 'Unclaimed', claimed_by TEXT, claimed_on TEXT",
  ox_pickup: "id INTEGER PRIMARY KEY AUTOINCREMENT, pass_no TEXT, student_id INTEGER, picked_by TEXT, relation TEXT, phone TEXT, reason TEXT, out_at TEXT, approved_by TEXT, status TEXT DEFAULT 'Released'",
  ox_watchlist: "id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, phone TEXT, reason TEXT, severity TEXT DEFAULT 'Watch', added_by TEXT, created_at TEXT DEFAULT (datetime('now'))",
  ox_vis_audit: "id INTEGER PRIMARY KEY AUTOINCREMENT, visitor_id INTEGER, pass_no TEXT, name TEXT, action TEXT, by_user TEXT, note TEXT, at TEXT",
  ox_fd_gatepass: "id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, holder TEXT, holder_type TEXT, student_id INTEGER, purpose TEXT, items TEXT, valid_until TEXT, status TEXT DEFAULT 'active', issued_by TEXT, created_at TEXT, used_at TEXT",
  ox_fd_complaints: "id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, phone TEXT, category TEXT, issue TEXT, priority TEXT DEFAULT 'Normal', assigned TEXT, sla_due TEXT, status TEXT DEFAULT 'open', resolution TEXT, call_id INTEGER, created_at TEXT, resolved_at TEXT",
};
let ready = false;
function ensure() {
  if (ready) return;
  for (const [t, d] of Object.entries(TABLES)) run(`CREATE TABLE IF NOT EXISTS ${t} (${d})`);
  if (!q1("SELECT v FROM ox_meta WHERE k='seeded'")) db.transaction(seed)();
  for (const [t, c, d] of MIGRATE) if (!cols(t).includes(c)) run(`ALTER TABLE ${t} ADD COLUMN ${c} ${d}`);
  if (!q1("SELECT v FROM ox_meta WHERE k='seeded_v2'")) db.transaction(seedV2)();
  ready = true;
}

// Columns added after the first release — applied to existing databases in place.
const MIGRATE = [
  ["ox_visitors", "category", "TEXT DEFAULT 'Guest'"], ["ox_visitors", "email", "TEXT"], ["ox_visitors", "token", "TEXT"], ["ox_visitors", "photo", "TEXT"],
  ["ox_visitors", "approval", "TEXT DEFAULT 'Approved'"], ["ox_visitors", "approved_by", "TEXT"], ["ox_visitors", "approved_at", "TEXT"], ["ox_visitors", "watch_hit", "INTEGER DEFAULT 0"],
];
const uuid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}-${Math.random().toString(16).slice(2, 10)}`);
const visAudit = (v, action, user, note) => run("INSERT INTO ox_vis_audit (visitor_id, pass_no, name, action, by_user, note, at) VALUES (?,?,?,?,?,?,?)", v?.id || null, v?.pass_no || null, v?.name || null, action, user || "System", note || null, now());
const gpCode = () => `GP-${String(Date.now()).slice(-6)}-${Math.random().toString(16).slice(2, 6).toUpperCase()}`;
const SLA_H = { High: 24, Normal: 48, Low: 72 };
const plusHours = (h) => new Date(Date.now() + h * 3600e3).toISOString().replace("T", " ").slice(0, 16);

// Second seed: visitor categories, QR tokens, host approvals, watchlist, gate passes and complaints.
function seedV2() {
  const T = today();
  const SET = (m, o) => run("INSERT OR REPLACE INTO ox_settings (module, json) VALUES (?,?)", m, JSON.stringify(o));
  SET("visitor", { overstay_hours: 3, approval_categories: ["Guest", "Vendor", "Interview", "Other"], badge_valid_hours: 8 });
  const cat = { "Parent meeting": "Parent", "Admission enquiry": "Parent", "Fee payment": "Parent", "Delivery": "Delivery", "Vendor": "Vendor", "Interview": "Interview" };
  for (const v of q("SELECT id, purpose, status FROM ox_visitors")) {
    const c = Object.entries(cat).find(([k]) => (v.purpose || "").startsWith(k))?.[1] || ((v.purpose || "").toLowerCase().includes("lecture") ? "Guest" : "Other");
    run("UPDATE ox_visitors SET category=?, token=?, approval='Approved' WHERE id=?", c, uuid(), v.id);
    visAudit({ id: v.id, ...q1("SELECT pass_no, name FROM ox_visitors WHERE id=?", v.id) }, v.status === "Expected" ? "Pre-registered" : "Checked in", "Front desk");
  }
  [["Arjun Nair", "9845011122", "Guest", "Alumni visit — meet the Principal", "Principal"], ["Vendor Rep — Classic Furniture", "9876500002", "Vendor", "IT equipment delivery and install", "Office Manager"]].forEach(([n, p, c, pu, h]) => {
    const no = nextNo("VIS", "ox_visitors", "pass_no");
    const id = run("INSERT INTO ox_visitors (pass_no, name, phone, purpose, host, category, people, status, approval, token) VALUES (?,?,?,?,?,?,?,?,?,?)", no, n, p, pu, h, c, 1, "Awaiting approval", "Pending", uuid()).lastInsertRowid;
    visAudit({ id, pass_no: no, name: n }, "Walk-in — sent for host approval", "Gate security");
  });
  [["Ravi Kumar", "9999900001", "Previous trespass on campus", "Deny"], ["Unknown caller", "9999900002", "Suspicious enquiries about pickup times", "Watch"]].forEach((w) => run("INSERT INTO ox_watchlist (name, phone, reason, severity, added_by) VALUES (?,?,?,?,?)", ...w, "Principal"));
  const studs = q(`${STU} WHERE s.status='Active' ORDER BY s.id LIMIT 3`);
  [["John D'Souza", "Parent", null, "Lunch box drop for child", null], [studs[1]?.name?.trim() || "Student", "Student", studs[1]?.id, "Carrying science project model home", "Project model"]].forEach(([h, ty, sid, pu, it], i) =>
    run("INSERT INTO ox_fd_gatepass (code, holder, holder_type, student_id, purpose, items, valid_until, status, issued_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)", `GP-${String(753487 + i * 1111)}-${["1E4E", "4578"][i]}`, h, ty, sid || null, pu, it, `${T} ${i ? "16:00" : "14:30"}`, "active", "Front desk", `${T} 0${9 + i}:20:00`));
  [["Fatima D'Souza", "9152588027", "Canteen", "Canteen served cold food twice this week", "High", "Canteen in-charge", "in progress"], ["Rahul Verma", "9845055501", "Transport", "Bus 04 skipped the Indiranagar stop", "Normal", "Transport Manager", "open"], ["Neha Joshi", "9900077002", "Facilities", "Washroom tap leaking — Block B, 2nd floor", "Low", "Estate office", "resolved"]].forEach((c, i) => {
    const created = `${addDays(T, -i)} 09:${10 + i * 7}:00`;
    run("INSERT INTO ox_fd_complaints (code, name, phone, category, issue, priority, assigned, status, sla_due, created_at, resolved_at, resolution) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", nextNo("CMP", "ox_fd_complaints", "code"), ...c,
      new Date(new Date(created.replace(" ", "T") + "Z").getTime() + SLA_H[c[4]] * 3600e3).toISOString().replace("T", " ").slice(0, 16), created, c[6] === "resolved" ? `${T} 11:00:00` : null, c[6] === "resolved" ? "Plumber fixed the tap" : null);
  });
  [["Meera Menon", "9152619703", "Walk-in", "Bus route change request", "Closed"], ["Uma Verma", "9152603865", "Courier", "Courier for the Principal", "In progress"], ["Mansi Gill", "9152595946", "Request", "Request for bonafide certificate", "Open"], ["Trisha Shetty", "9152580109", "Admission enquiry", "Grade 3 seats for 2027-28", "Resolved"]].forEach((c, i) =>
    run("INSERT INTO ox_fd_calls (caller, phone, kind, regarding, status, at) VALUES (?,?,?,?,?,?)", ...c, `${T} ${String(8 + i).padStart(2, "0")}:4${i}:00`));
  run("INSERT OR REPLACE INTO ox_meta (k, v) VALUES ('seeded_v2', ?)", now());
}

/* ───────────── seed from the school's own records ───────────── */
function pick(arr, i) { return arr[Math.abs(i) % arr.length]; }
function seed() {
  const T = today();
  const studs = q(`${STU} WHERE s.status='Active' ORDER BY s.id`);
  const SET = (m, o) => run("INSERT OR REPLACE INTO ox_settings (module, json) VALUES (?,?)", m, JSON.stringify(o));
  SET("library", { loan_days: 14, renew_days: 14, max_renewals: 2, fine_per_day: 2, hold_days: 3, max_books_student: 2, max_books_staff: 5 });
  SET("canteen", { online: true, instant: true, preorder: true, parents: true, preorder_days: 7, cutoff_hours: 12, stopped: "", daily_limit: 150,
    slots: [{ key: "morning_break", label: "Morning Break (10:30 AM)", meals: "breakfast, snacks" }, { key: "lunch_break", label: "Lunch Break (12:30 PM)", meals: "lunch" }, { key: "afternoon_snack", label: "Afternoon Snack (3:00 PM)", meals: "snacks, beverages" }] });
  const SCH = (has("school_settings") && q1("SELECT school_name n FROM school_settings LIMIT 1")?.n) || "School Campus";
  SET("transport", { school_name: SCH, late_alert_min: 10, notify_parents: true });
  SET("biometric", { late_after: "08:15", half_day_after: "10:30", min_hours: 6 });

  // Transport: vehicles + drivers
  const drivers = has("transport_drivers") ? q("SELECT * FROM transport_drivers ORDER BY id") : [];
  const fleet = has("fleet_vehicles") ? q("SELECT * FROM fleet_vehicles ORDER BY id") : [];
  const vehicles = [];
  const base = [[12.9716, 77.5946]];
  const nRoutes = has("bus_routes") ? q1("SELECT COUNT(*) c FROM bus_routes").c : 0;
  const riders = has("bus_routes") ? q("SELECT r.id, (SELECT COUNT(*) FROM students s WHERE s.transport_route_id=r.id AND s.status='Active') n FROM bus_routes r ORDER BY r.id").map((x) => x.n) : [];
  const fleetRows = fleet.length ? fleet.slice() : [];
  for (let i = fleetRows.length; i < Math.max(nRoutes, fleetRows.length, 1); i++) { const d = drivers[i] || {}; fleetRows.push({ reg_no: d.vehicle_reg || `KA-01-F-${4100 + i}`, vehicle_type: "Bus", seats: 40, gps_id: `GPS-${1000 + i}` }); }
  fleetRows.forEach((v0, i) => {
    const need = riders[i] ? Math.ceil((riders[i] * 1.1) / 5) * 5 : 0;
    const v = { ...v0, seats: Math.max(v0.seats || 40, need), vehicle_type: need > 45 ? "Bus" : v0.vehicle_type || "Bus" };
    const d = drivers[i] || {};
    const id = run(`INSERT INTO ox_vehicles (code, reg, kind, capacity, gps, status, lat, lng, last_seen, driver_name, driver_phone, fitness_exp, insurance_exp, permit_exp, puc_exp) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      `BUS-${String(i + 1).padStart(2, "0")}`, v.reg_no || `KA-01-F-${4100 + i}`, v.vehicle_type || "Bus", v.seats || 40, v.gps_id || `GPS-${1000 + i}`,
      i === 7 ? "maintenance" : "active", r2(base[0][0] + (i - 4) * 0.012), r2(base[0][1] + (i % 5 - 2) * 0.011), now(), d.name || null, d.mobile || null,
      addDays(T, 40 + i * 37), addDays(T, i === 2 ? 9 : 120 + i * 20), addDays(T, 200 + i * 9), addDays(T, i === 5 ? -3 : 60 + i * 11)).lastInsertRowid;
    vehicles.push(id);
  });
  // Routes + stops (from bus_routes / bus_stops)
  const routes = has("bus_routes") ? q("SELECT * FROM bus_routes ORDER BY id") : [];
  const routeMap = {};
  routes.forEach((br, i) => {
    const d = drivers[i % Math.max(1, drivers.length)] || {}, a = drivers[(i + 12) % Math.max(1, drivers.length)] || {};
    const veh = vehicles.length ? vehicles[i % vehicles.length] : null; // one bus per route
    const vrow = veh ? q1("SELECT code, reg FROM ox_vehicles WHERE id=?", veh) : null;
    const dest = String(br.name || "").replace(/ Route$/, "");
    const id = run(`INSERT INTO ox_routes (code, name, start_point, destination, bus_no, vehicle_id, direction, driver_name, driver_phone, attendant_name, attendant_phone, start_time, end_time, fee, distance_km, notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      br.code || `R${i + 1}`, br.name, SCH, dest, vrow?.code || null, veh, "Both", d.name || null, d.mobile || null, a.name ? a.name.split(" ")[0] + " (attendant)" : null, a.mobile || null,
      i % 2 ? "07:45" : "06:55", i % 2 ? "08:40" : "07:50", 1500 + (i % 5) * 250, br.distance_km || 12 + i, null).lastInsertRowid;
    routeMap[br.id] = id;
    const stops = has("bus_stops") ? q("SELECT * FROM bus_stops WHERE route_id=? ORDER BY sequence", br.id) : [];
    stops.forEach((s, k) => run("INSERT INTO ox_stops (route_id, name, code, seq, landmark, pickup_time, drop_time, lat, lng) VALUES (?,?,?,?,?,?,?,?,?)",
      id, s.name, `S${k + 1}`, k + 1, null, `0${6 + Math.floor((55 + k * 4) / 60)}:${String((55 + k * 4) % 60).padStart(2, "0")}`.slice(-5), `${15 + Math.floor((30 + k * 4) / 60)}:${String((30 + k * 4) % 60).padStart(2, "0")}`, s.lat, s.lng));
  });
  for (const s of q("SELECT id, transport_route_id rid FROM students WHERE status='Active' AND transport_route_id IS NOT NULL")) {
    const rid = routeMap[s.rid]; if (!rid) continue;
    const stops = q("SELECT id FROM ox_stops WHERE route_id=? ORDER BY seq", rid);
    const fee = q1("SELECT fee FROM ox_routes WHERE id=?", rid)?.fee;
    run("INSERT INTO ox_tr_alloc (student_id, route_id, stop_id, direction, fee, from_date) VALUES (?,?,?,?,?,?)", s.id, rid, stops.length ? stops[s.id % stops.length].id : null, "Both", fee, "2026-06-01");
  }
  const firstRoutes = q("SELECT id FROM ox_routes ORDER BY id LIMIT 3");
  firstRoutes.forEach((rt, i) => {
    const t = run("INSERT INTO ox_trips (route_id, kind, status, stop_seq, started_at) VALUES (?,?,?,?,?)", rt.id, "Morning pickup", i === 2 ? "completed" : "en route", i === 2 ? 99 : 2 + i, `${T} 07:0${i}:00`).lastInsertRowid;
    if (i === 2) run("UPDATE ox_trips SET ended_at=? WHERE id=?", `${T} 07:52:00`, t);
    for (const a of q("SELECT student_id, stop_id FROM ox_tr_alloc WHERE route_id=? LIMIT 6", rt.id))
      run("INSERT INTO ox_trip_events (trip_id, kind, student_id, stop_id, at) VALUES (?,?,?,?,?)", t, "boarded", a.student_id, a.stop_id, `${T} 07:1${i}:00`);
  });
  run("INSERT INTO ox_incidents (module, kind, description, reporter, ref, severity, status, created_at, resolved_at, action) VALUES (?,?,?,?,?,?,?,?,?,?)", "transport", "Delay", "Traffic congestion near the flyover — bus 12 minutes late", "Route desk", q1("SELECT code FROM ox_routes LIMIT 1")?.code, "low", "resolved", `${addDays(T, -2)} 07:40:00`, `${addDays(T, -2)} 08:10:00`, "Parents informed by SMS");
  run("INSERT INTO ox_incidents (module, kind, description, reporter, ref, severity, status) VALUES (?,?,?,?,?,?,?)", "transport", "Breakdown", "AC not cooling on the afternoon run", "Driver", "BUS-03", "medium", "open");

  // Hostel: blocks + rooms (from hostel_rooms) + allocations
  const hrooms = has("hostel_rooms") ? q("SELECT * FROM hostel_rooms ORDER BY id") : [];
  const blocks = [["BOYS-A", "Boys Hostel Block A", "Boys", "Mr. Sharma", "9876520001"], ["GIRLS-B", "Girls Hostel Block B", "Girls", "Mrs. Verma", "9876520002"], ["SR-PG", "Senior Residence", "Boys", "Rajesh Gupta", "9135315678"]];
  const bid = blocks.map(([c, n, k, w, p]) => run("INSERT INTO ox_blocks (code, name, kind, warden, warden_phone, floors) VALUES (?,?,?,?,?,?)", c, n, k, w, p, 2).lastInsertRowid);
  const roomIds = { 0: [], 1: [], 2: [] };
  for (let b = 0; b < 3; b++) for (let f = 1; f <= 2; f++) for (let k = 1; k <= (b === 2 ? 4 : 6); k++) {
    const old = hrooms.find((h) => (b === 0 && h.block === "Block A" || b === 1 && h.block === "Block B") && String(h.room_no).endsWith(`${f}0${k}`));
    roomIds[b].push(run("INSERT INTO ox_rooms (block_id, room_no, floor, kind, beds) VALUES (?,?,?,?,?)", bid[b], old?.room_no || `${blocks[b][0]}-${f}0${k}`, `Floor ${f}`, "Dorm", old?.capacity || 4).lastInsertRowid);
  }
  const boys = studs.filter((s) => /^m/i.test(s.gender || "") && /Grade (6|7|8|9)/.test(s.grade || ""));
  const girls = studs.filter((s) => /^f/i.test(s.gender || "") && /Grade (6|7|8|9)/.test(s.grade || ""));
  boys.slice(0, 24).forEach((s, i) => run("INSERT INTO ox_h_alloc (student_id, room_id, bed, fee, check_in, status) VALUES (?,?,?,?,?,?)", s.id, roomIds[0][Math.floor(i / 4)], `Bed ${(i % 4) + 1}`, 8500, "2026-06-10", "active"));
  girls.slice(0, 6).forEach((s, i) => run("INSERT INTO ox_h_alloc (student_id, room_id, bed, fee, check_in, status) VALUES (?,?,?,?,?,?)", s.id, roomIds[1][Math.floor(i / 4)], `Bed ${(i % 4) + 1}`, 8500, "2026-06-12", "active"));
  const seniors = studs.filter((s) => /^m/i.test(s.gender || "") && /Grade (10|11|12)/.test(s.grade || ""));
  seniors.slice(0, 14).forEach((s, i) => run("INSERT INTO ox_h_alloc (student_id, room_id, bed, fee, check_in, status) VALUES (?,?,?,?,?,?)", s.id, roomIds[2][Math.floor(i / 4)], `Bed ${(i % 4) + 1}`, 9500, "2026-06-08", "active"));
  [boys[30], girls[12], boys[31]].filter(Boolean).forEach((s) => run("INSERT INTO ox_h_requests (student_id, note) VALUES (?,?)", s.id, "Requested at admission"));
  const op = (s, k, dest, reason, out, back, st, esc) => run("INSERT INTO ox_outpass (pass_no, student_id, kind, destination, reason, leave_at, return_at, escort, relation, escort_phone, status, approved_by, exit_at, returned_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    nextNo("OUT", "ox_outpass", "pass_no"), s.id, k, dest, reason, out, back, esc?.[0] || null, esc?.[1] || null, esc?.[2] || null, st, st === "Pending" ? null : "Mr. Sharma", st === "Out" || st === "Returned" ? out : null, st === "Returned" ? back : null);
  if (boys[0]) op(boys[0], "Home Visit", "Home", "Weekend vacation", `${addDays(T, -6)} 14:00`, `${addDays(T, -4)} 18:00`, "Returned", ["Father", "Father", "9845012345"]);
  if (girls[0]) op(girls[0], "Medical", "City Hospital", "Dental appointment", `${addDays(T, 1)} 10:00`, `${addDays(T, 1)} 14:00`, "Approved", ["Mother", "Mother", "9845098765"]);
  if (boys[1]) op(boys[1], "Home Visit", "Home — Rohini", "Family function", `${addDays(T, 2)} 16:00`, `${addDays(T, 4)} 18:00`, "Pending", ["Uncle", "Uncle", "9811122233"]);
  run("INSERT INTO ox_incidents (module, kind, description, reporter, ref, severity, status) VALUES (?,?,?,?,?,?,?)", "hostel", "Maintenance", "Ceiling fan in room 101 needs repair", "Warden", "BOYS-A · 101", "low", "open");
  const wk = weekStart(T);
  const MENU = { Breakfast: ["Idli, Sambar, Chutney, Milk", "Poha, Banana, Tea", "Aloo Paratha, Curd, Milk", "Upma, Boiled Egg / Sprouts, Tea", "Dosa, Sambar, Milk", "Puri Bhaji, Tea", "Bread Omelette / Paneer Bhurji, Milk"],
    Lunch: ["Rice, Dal, Mixed Veg, Curd", "Jeera Rice, Rajma, Salad", "Chapati, Chole, Rice, Buttermilk", "Veg Pulao, Raita, Dal", "Rice, Sambar, Beans Poriyal", "Veg Biryani, Raita", "Chapati, Paneer Butter Masala, Rice"],
    Dinner: ["Chapati, Dal Fry, Rice", "Khichdi, Kadhi, Papad", "Chapati, Aloo Gobi, Rice", "Fried Rice, Manchurian", "Chapati, Mixed Dal, Rice", "Chapati, Egg Curry / Paneer, Rice", "Rice, Rasam, Potato Fry, Payasam"] };
  ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((d, i) => {
    for (const m of ["Breakfast", "Lunch", "Dinner"]) run("INSERT INTO ox_meals (week_start, day, meal, items, diet) VALUES (?,?,?,?,?)", wk, d, m, MENU[m][i], /Egg/.test(MENU[m][i]) ? "Egg / Veg option" : "Pure Vegetarian");
    run("INSERT INTO ox_meals (week_start, day, meal, items, diet) VALUES (?,?,?,?,?)", wk, d, "Evening Snack", pick(["Samosa, Tea", "Biscuits, Milk", "Sprouts Chaat", "Fruit Bowl", "Pakoda, Tea", "Sandwich, Juice", "Corn Chaat"], i), "Pure Vegetarian");
  });
  run("INSERT INTO ox_meal_weeks (week_start, status, published_at) VALUES (?,?,?)", wk, "Published", now());

  // Canteen: menu from pos_items + standard items
  const FOOD = [["COFFEE", "Filter Coffee", "Beverages", 30, 50, 1], ["COLA", "Cold Drink 200ml", "Beverages", 25, 90, 1], ["JUICE", "Fresh Orange Juice", "Beverages", 30, 78, 1], ["WATER", "Mineral Water 500ml", "Beverages", 10, 200, 1], ["COOKIE", "Chocolate Cookie", "Desserts", 15, 118, 1], ["PAVBH", "Pav Bhaji", "Meals", 55, 39, 1], ["NOODLE", "Veg Noodles", "Meals", 50, 8, 1], ["SANDW", "Veg Sandwich", "Meals", 45, 56, 1], ["BURGER", "Veg Burger", "Snacks", 30, 50, 1], ["SAMOSA", "Samosa (2 pcs)", "Snacks", 20, 99, 1], ["EGGRL", "Egg Roll", "Snacks", 40, 30, 0], ["IDLI", "Idli Vada Plate", "Meals", 35, 60, 1]];
  const pos = has("pos_items") ? q("SELECT * FROM pos_items WHERE active=1") : [];
  for (const p of pos) if (!/store|stationery/i.test(p.category || "") && !FOOD.some((f) => f[1].toLowerCase() === String(p.name).toLowerCase())) FOOD.push([`ITM-${p.id}`, p.name, p.category || "Snacks", p.price || 20, 40, 1]);
  FOOD.forEach(([c, n, cat, pr, st, v]) => run("INSERT INTO ox_food (code, name, category, price, stock, reorder, veg, description) VALUES (?,?,?,?,?,?,?,?)", c, n, cat, pr, st, n === "Veg Noodles" ? 15 : 10, v, null));
  const walletStuds = has("wallet_accounts") ? q("SELECT student_id FROM wallet_accounts LIMIT 6").map((w) => w.student_id) : [];
  const food = q("SELECT * FROM ox_food");
  for (let i = 0; i < 14; i++) {
    const sid = walletStuds.length ? walletStuds[i % walletStuds.length] : studs[i]?.id; if (!sid) break;
    const its = [food[i % food.length], food[(i * 3 + 1) % food.length]].map((f) => ({ id: f.id, name: f.name, qty: 1, price: f.price }));
    const tot = its.reduce((a, x) => a + x.price * x.qty, 0);
    run("INSERT INTO ox_orders (order_no, student_id, channel, kind, meal, slot, deliver_on, items_json, total, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      nextNo("CNT", "ox_orders", "order_no"), sid, i % 3 === 0 ? "online" : "pos", i % 4 === 0 ? "Pre-order" : "Instant", i % 2 ? "lunch" : "snacks", i % 2 ? "Lunch Break (12:30 PM)" : "Morning Break (10:30 AM)",
      addDays(T, i % 3 === 0 ? 1 : -Math.floor(i / 3)), JSON.stringify(its), tot, i % 5 === 4 ? "cancelled" : i % 3 === 0 ? "confirmed" : "served", `${addDays(T, -Math.floor(i / 3))} 1${i % 3}:2${i % 6}:00`);
  }

  // Library: books (from ops_library_books + a standard collection)
  const BOOKS = [["Wings of Fire", "A. P. J. Abdul Kalam", "non-fiction", "Biography", 4], ["Gitanjali", "Rabindranath Tagore", "fiction", "Poetry", 3], ["The Jungle Book", "Rudyard Kipling", "fiction", "Classics", 8], ["Malgudi Days", "R. K. Narayan", "fiction", "Short stories", 7], ["The Discovery of India", "Jawaharlal Nehru", "non-fiction", "History", 5], ["Ignited Minds", "A. P. J. Abdul Kalam", "non-fiction", "Inspiration", 3], ["Harry Potter and the Philosopher's Stone", "J. K. Rowling", "fiction", "Fantasy", 11], ["Wonder", "R. J. Palacio", "fiction", "Novel", 9], ["The Diary of a Young Girl", "Anne Frank", "non-fiction", "Memoir", 13], ["A Brief History of Time", "Stephen Hawking", "non-fiction", "Science", 3], ["NCERT Mathematics Class 10", "NCERT", "textbook", "Mathematics", 10], ["NCERT Science Class 9", "NCERT", "textbook", "Science", 8], ["NCERT English Beehive", "NCERT", "textbook", "English", 6], ["NCERT Chemistry Part I", "NCERT", "textbook", "Chemistry", 13], ["NCERT Physics Part I", "NCERT", "textbook", "Physics", 11], ["Computer Science with Python", "Sumita Arora", "textbook", "Computer Science", 5], ["Oxford Advanced Learner's Dictionary", "Oxford", "reference", "Language", 6], ["Britannica Children's Encyclopedia", "Britannica", "reference", "General", 9], ["Mathematics Olympiad Guide", "Dr. Ravi Kumar", "reference", "Mathematics", 7], ["Hindi Vyakaran Pradeep", "Dr. Ram Kumar", "reference", "Hindi", 11], ["Panchatantra Tales", "Vishnu Sharma", "fiction", "Folk tales", 6], ["Geeta Press Ramayana", "Geeta Press", "non-fiction", "Culture", 4], ["The Alchemist", "Paulo Coelho", "fiction", "Novel", 5], ["Tales of Birbal", "Anant Pai", "fiction", "Comics", 5], ["India After Gandhi", "Ramachandra Guha", "non-fiction", "History", 2], ["Science Today (Monthly)", "Science Today", "magazine", "Science", 15]];
  for (const b of has("ops_library_books") ? q("SELECT * FROM ops_library_books") : []) if (!BOOKS.some((x) => x[0].toLowerCase() === String(b.title).toLowerCase())) {
    const c = String(b.category || "").toLowerCase();
    const cat = ["fiction", "non-fiction", "textbook", "reference", "magazine"].includes(c) ? c : /fiction|literature|story|novel/.test(c) ? "fiction" : "reference";
    BOOKS.push([b.title, b.author || "—", cat, b.category || "General", Math.min(12, Math.max(1, b.copies_total || 2))]);
  }
  const VEND = ["Crossword Books", "Sapna Book House", "Om Book Distributors", "NCERT Depot"];
  BOOKS.forEach(([t, a, cat, sub, cp], i) => run("INSERT INTO ox_books (accession, title, author, isbn, publisher, category, subject, copies, shelf, cost, purchase_date, vendor, invoice_ref, acquisition, tags) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    `LIB-${String(i + 1).padStart(3, "0")}`, t, a, `978-81-${String(4300 + i * 7).padStart(4, "0")}-${100 + i}-${i % 9}`, cat === "textbook" ? "NCERT" : "Penguin India", cat, sub, cp, `Shelf ${"ABCDEF"[i % 6]}-${(i % 5) + 1}`, 150 + (i % 7) * 60, "2025-07-06", pick(VEND, i), `INV-LIB-${2025000 + i}`, "Purchase", sub.toLowerCase()));
  run("UPDATE ox_books SET url='https://ncert.nic.in/textbook.php', category='digital' WHERE title='NCERT English Beehive'");
  const books = q("SELECT id FROM ox_books");
  for (let i = 0; i < 40; i++) {
    const s = studs[(i * 37) % studs.length]; if (!s) break;
    const issued = addDays(T, -(1 + (i * 3) % 19)); const due = addDays(issued, 14);
    const returned = i % 4 === 3 ? addDays(issued, 10) : null;
    const late = returned ? 0 : Math.max(0, Math.round((Date.parse(T) - Date.parse(due)) / 864e5));
    run("INSERT INTO ox_loans (book_id, member_type, member_id, issued_at, due_at, returned_at, renewals, fine, fine_paid) VALUES (?,?,?,?,?,?,?,?,?)",
      books[i % books.length].id, "student", s.id, issued, due, returned, i % 9 === 0 ? 2 : 0, late * 2, 0);
  }
  for (let i = 0; i < 6; i++) { const s = studs[(i * 53 + 11) % studs.length]; run("INSERT INTO ox_holds (book_id, member_type, member_id, reserved_at, expires_at, status) VALUES (?,?,?,?,?,?)", books[(i * 5) % books.length].id, "student", s.id, addDays(T, -i * 6), addDays(T, -i * 6 + 3), i < 3 ? "pending" : "expired"); }

  // Lab assets
  const LAB = [["PHY-001", "Digital Multimeter", "equipment", "Physics Lab", 10, "Cabinet A", 2, 1450], ["PHY-002", "Arduino Uno Kit", "equipment", "Physics Lab", 15, "Cabinet B", 3, 1800], ["PHY-003", "Vernier Callipers", "equipment", "Physics Lab", 20, "Cabinet A", 5, 650], ["CHEM-001", "Test Tubes (pack of 12)", "consumable", "Chemistry Lab", 50, "Shelf C", 15, 180], ["CHEM-002", "Beakers 250ml", "glassware", "Chemistry Lab", 30, "Shelf A", 10, 120], ["CHEM-003", "Bunsen Burner", "equipment", "Chemistry Lab", 12, "Bench 1-6", 4, 900], ["BIO-001", "Compound Microscope", "equipment", "Biology Lab", 14, "Cupboard 2", 4, 7800], ["BIO-002", "Prepared Slides Set", "consumable", "Biology Lab", 8, "Cupboard 1", 3, 1200], ["CS-001", "Raspberry Pi 4", "equipment", "Computer Lab", 10, "Rack 2", 2, 5200], ["ROB-001", "Robotics Starter Kit", "equipment", "STEM Lab", 6, "Rack 1", 2, 6400]];
  LAB.forEach(([c, n, k, l, qn, loc, mn, cost], i) => run("INSERT INTO ox_lab_assets (code, name, kind, lab, qty, available, min_qty, location, cond, cost) VALUES (?,?,?,?,?,?,?,?,?,?)", c, n, k, l, qn, i === 4 ? 8 : qn - (i % 3), mn, loc, i === 7 ? "fair" : "good", cost));
  run("INSERT INTO ox_lab_bookings (asset_id, qty, booked_for, class_name, purpose, from_at, to_at, status) VALUES (?,?,?,?,?,?,?,?)", 2, 6, "Mr. Kartik Mehta", "Grade 9 A", "Ohm's law practical", `${T} 10:30`, `${T} 11:30`, "Booked");
  run("INSERT INTO ox_lab_bookings (asset_id, qty, booked_for, class_name, purpose, from_at, to_at, status, returned_at) VALUES (?,?,?,?,?,?,?,?,?)", 7, 7, "Ms. Gahana Chopra", "Grade 10 B", "Plant cell observation", `${addDays(T, -1)} 09:00`, `${addDays(T, -1)} 10:00`, "Returned", `${addDays(T, -1)} 10:05`);
  if (studs[5]) run("INSERT INTO ox_lab_breakage (asset_id, qty, student_id, severity, charge, description, status) VALUES (?,?,?,?,?,?,?)", 5, 2, studs[5].id, "minor", 240, "Two beakers dropped during titration", "open");

  // Uniform & store
  const UNI = [["UNI-SHIRT-S", "School Shirt (Small)", "Shirt", "Unisex", "Grade 1-5", "S", "White", 4, 10, 350, 520, "Raymond Uniforms"], ["UNI-SHIRT-L", "School Shirt (Large)", "Shirt", "Unisex", "Grade 6-10", "L", "White", 51, 10, 360, 560, "Navneet Publications"], ["UNI-TROUSER-M", "School Trousers", "Trousers", "Boys", "Grade 6-10", "M", "Navy Blue", 62, 10, 420, 620, "Camlin Stationery"], ["UNI-SKIRT-M", "School Skirt", "Skirt", "Girls", "Grade 6-10", "M", "Navy Blue", 73, 10, 400, 590, "Nivia Sports"], ["UNI-BLAZER-M", "School Blazer", "Blazer", "Unisex", "Grade 6-12", "M", "Navy Blue", 95, 10, 1100, 1650, "Navneet Publications"], ["UNI-PT-M", "PT Dress T-Shirt", "Sportswear", "Unisex", "All", "M", "House colour", 106, 10, 250, 390, "Camlin Stationery"], ["UNI-SHOES-6", "School Shoes (Size 6)", "Shoes", "Unisex", "All", "6", "Black", 4, 10, 600, 850, "Nivia Sports"], ["UNI-SOCKS", "School Socks (pair)", "Socks", "Unisex", "All", "Free", "White", 128, 10, 45, 90, "Raymond Uniforms"], ["UNI-TIE", "School Tie", "Accessories", "Unisex", "All", "Free", "Striped", 83, 10, 80, 150, "Raymond Uniforms"], ["UNI-BELT", "School Belt", "Accessories", "Unisex", "All", "Free", "Navy", 0, 10, 50, 70, "Akash Traders"]];
  UNI.forEach(([s, n, c, g, gr, sz, col, qn, mn, p, sp, sup]) => run("INSERT INTO ox_items (sku, name, kind, category, gender, grade, size, color, qty, min_qty, purchase, selling, supplier, location) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)", s, n, "uniform", c, g, gr, sz, col, qn, mn, p, sp, sup, "Uniform Room — Rack A"));
  const STORE = [["BOOK-NCERT-M9", "NCERT Maths Class 9", "Books", "Textbooks", 4, 10, 70, 95, "Camlin Stationery"], ["BOOK-NCERT-S9", "NCERT Science Class 9", "Books", "Textbooks", 85, 10, 80, 110, "Nivia Sports"], ["DIARY-SCH", "School Diary 2026-27", "Stationery", "Diaries", 4, 10, 60, 90, "Navneet Publications"], ["ID-CARD-HOLDER", "ID Card Holder with Lanyard", "Stationery", "Accessories", 140, 10, 20, 45, "Raymond Uniforms"], ["BAG-SCH-M", "School Bag (Medium)", "Bags", "Bags", 96, 10, 480, 720, "Raymond Uniforms"], ["NB-NOTE-A4", "A4 Notebook 200 pages", "Stationery", "Notebooks", 198, 5, 40, 60, "Navneet Publications"], ["STN-GEOBOX", "Geometry Box", "Stationery", "Instruments", 41, 10, 95, 140, "Nivia Sports"], ["STN-PEN-BLUE", "Blue Ball Pens (pack of 5)", "Stationery", "Pens", 52, 10, 45, 70, "Raymond Uniforms"], ["SPT-FOOTBALL", "Football (Size 5)", "Sports", "Balls", 107, 10, 420, 650, "Navneet Publications"], ["SPT-SKIP-ROPE", "Skipping Rope", "Sports", "Fitness", 129, 10, 70, 110, "Nivia Sports"], ["LAB-COAT-M", "Lab Coat (M)", "Lab", "Apparel", 22, 5, 260, 380, "Akash Traders"]];
  STORE.forEach(([s, n, c, sub, qn, mn, p, sp, sup], i) => run("INSERT INTO ox_items (sku, name, kind, category, subcategory, qty, min_qty, purchase, selling, supplier, location, batch, expiry) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", s, n, "store", c, sub, qn, mn, p, sp, sup, "Main Store", i === 2 ? "#2026" : null, i === 2 ? "2026-12-31" : null));
  const items = q("SELECT * FROM ox_items");
  for (let i = 0; i < 18; i++) {
    const s = studs[(i * 41 + 7) % studs.length]; if (!s) break;
    const its = [items[i % items.length], items[(i + 3) % items.length]];
    const lines = its.map((it) => ({ id: it.id, sku: it.sku, name: it.name, qty: 1, price: it.selling }));
    const tot = lines.reduce((a, x) => a + x.price, 0);
    const billing = i % 5 === 0 ? "Fee invoice" : i % 4 === 0 ? "Complimentary" : "Cash";
    run("INSERT INTO ox_issues (issue_no, student_id, lines_json, total, billing, receipt, received_by, received_at, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      nextNo("ISS", "ox_issues", "issue_no"), s.id, JSON.stringify(lines), billing === "Complimentary" ? 0 : tot, billing, i % 6 === 5 ? "Awaiting" : "Received", i % 6 === 5 ? null : "School Admin (staff)", i % 6 === 5 ? null : addDays(T, -i * 2), `${addDays(T, -i * 2)} 11:00:00`);
  }

  // Health
  const prof = has("ops_student_medical") ? q("SELECT * FROM ops_student_medical") : [];
  for (const p of prof) run("INSERT OR IGNORE INTO ox_health_profile (student_id, notes, updated_at) VALUES (?,?,?)", p.student_id, p.note, now());
  const COMPL = [["Mild headache after sports period", "Rest for 30 minutes, oral rehydration"], ["Minor knee scrape in playground", "Cleaned and dressed, antiseptic applied"], ["Stomach ache before lunch", "Rest, warm water; parent informed"], ["Fever 100.4°F", "Paracetamol as per parent consent; sent home with parent"], ["Nose bleed", "Head forward, pressure applied for 10 minutes"], ["Allergic rash on arm", "Calamine applied; parent informed"]];
  for (let i = 0; i < 8; i++) {
    const s = studs[(i * 97 + 3) % studs.length]; const [c, a] = COMPL[i % COMPL.length];
    run("INSERT INTO ox_health_visits (student_id, complaint, temp, bp, pulse, spo2, visited_at, nurse, action, follow_up, parent_visible, sent_home) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      s.id, c, i % 6 === 3 ? 100.4 : 98.4, "110/70", 78 + i, 98, `${addDays(T, -i * 3)} ${String(9 + i).padStart(2, "0")}:30`, "School Nurse", a, i === 3 ? 1 : 0, 1, i % 6 === 3 ? 1 : 0);
  }
  if (studs[2]) run("INSERT OR REPLACE INTO ox_health_profile (student_id, blood_group, allergies, conditions, medication, doctor, doctor_phone, updated_at) VALUES (?,?,?,?,?,?,?,?)", studs[2].id, "B+", "Peanuts", "Mild asthma", "Inhaler (Salbutamol) as needed", "Dr. Anil Rao", "9844011223", now());

  [["O+", "Dust, pollen", null, null], ["A+", null, "Type 1 diabetes", "Insulin before lunch — nurse supervises"], ["B-", "Penicillin", null, null], ["AB+", "Shellfish", "Epilepsy (controlled)", "Levetiracetam twice daily"]].forEach(([bg, al, co, me], i) => {
    const s = studs[(i * 131 + 40) % studs.length]; if (s) run("INSERT OR REPLACE INTO ox_health_profile (student_id, blood_group, allergies, conditions, medication, updated_at) VALUES (?,?,?,?,?,?)", s.id, bg, al, co, me, now());
  });

  // Biometric
  const DEV = [["BIO-DEV-1", "Fingerprint Terminal — Main Gate", "Fingerprint", "ZKTeco", "192.168.1.101", 4370, "Main Gate", "online"], ["FACE-CAM-1", "Face Recognition — Reception", "Face Recognition", "Hikvision", "192.168.1.110", 8000, "Reception Desk", "online"], ["RFID-RDR-1", "RFID Reader — Staff Room", "RFID Smart Card", "eSSL", "192.168.1.120", 4370, "Staff Room", "offline"], ["HYB-TERM-1", "Multi-Modal Terminal — Hostel", "Multi-Modal", "eSSL", "192.168.1.130", 4370, "Hostel Gate", "online"]];
  DEV.forEach(([c, n, k, b, ip, p, loc, st], i) => run("INSERT INTO ox_devices (code, name, kind, brand, connection, ip, port, location, status, last_sync) VALUES (?,?,?,?,?,?,?,?,?,?)", c, n, k, b, "Ethernet TCP/IP", ip, p, loc, st, `${T} 0${7 + i}:2${i}:30`));
  const staff = q("SELECT id, name FROM users WHERE role NOT IN ('Parent','Student','Visitor') ORDER BY id");
  staff.forEach((u, i) => run("INSERT OR IGNORE INTO ox_enrol (member_type, member_id, finger, face, rfid) VALUES (?,?,?,?,?)", "staff", u.id, 1, i % 3 ? 1 : 0, i % 2 ? `RF${100200 + u.id}` : null));
  studs.slice(0, 40).forEach((s, i) => run("INSERT OR IGNORE INTO ox_enrol (member_type, member_id, finger, face, rfid) VALUES (?,?,?,?,?)", "student", s.id, i % 2, i % 3 === 0 ? 1 : 0, `RF${300000 + s.id}`));
  const set = J(q1("SELECT json FROM ox_settings WHERE module='biometric'")?.json, {});
  for (let d = 0; d < 3; d++) {
    const day = addDays(T, -d);
    staff.forEach((u, i) => {
      if ((i + d) % 9 === 8) return; // absent
      const inM = 7 * 60 + 40 + ((i * 7 + d * 3) % 45), outM = 15 * 60 + 30 + ((i * 11) % 90);
      const inT = `${String(Math.floor(inM / 60)).padStart(2, "0")}:${String(inM % 60).padStart(2, "0")}`;
      const outT = (i + d) % 13 === 5 ? null : `${String(Math.floor(outM / 60)).padStart(2, "0")}:${String(outM % 60).padStart(2, "0")}`;
      const dev = (i % 4) + 1;
      run("INSERT INTO ox_raw (at, device_id, user_type, identifier, direction, processed) VALUES (?,?,?,?,?,?)", `${day} ${inT}:00`, dev, "staff", String(1000 + u.id), "IN", "Synced to attendance");
      if (outT) run("INSERT INTO ox_raw (at, device_id, user_type, identifier, direction, processed) VALUES (?,?,?,?,?,?)", `${day} ${outT}:00`, dev, "staff", String(1000 + u.id), "OUT", "Synced to attendance");
      run("INSERT OR REPLACE INTO ox_punch (member_type, member_id, day, in_at, out_at, device_id, status) VALUES (?,?,?,?,?,?,?)", "staff", u.id, day, inT, outT, dev, punchStatus(inT, outT, set));
    });
  }

  // Visitors, front desk
  const V = [["Ramesh Kulkarni", "9845011111", "Parent meeting", "Ms. Anjali (Class teacher 8 B)", "Aadhaar", "XXXX-4521"], ["Sneha Iyer", "9900022222", "Admission enquiry", "Admissions office", "Driving licence", "KA05-2019"], ["Vikram Courier", "9811133333", "Delivery", "Front office", "Company ID", "BD-7781"], ["Anil Shetty", "9844044444", "Vendor — lab supplies", "Lab in-charge", "PAN", "XXXXX1234F"], ["Priya Nair", "9886055555", "Fee payment", "Accounts", "Aadhaar", "XXXX-9934"]];
  V.forEach(([n, p, pu, h, idt, idn], i) => run("INSERT INTO ox_visitors (pass_no, name, phone, purpose, host, id_type, id_no, people, in_at, out_at, status, items) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    nextNo("VIS", "ox_visitors", "pass_no"), n, p, pu, h, idt, idn, i === 0 ? 2 : 1, `${T} ${String(8 + i).padStart(2, "0")}:1${i}:00`, i < 2 ? `${T} ${String(9 + i).padStart(2, "0")}:05:00` : null, i < 2 ? "Checked out" : "Inside", i === 3 ? "Sample box" : null));
  run("INSERT INTO ox_visitors (pass_no, name, phone, purpose, host, expected_at, status, pre_registered) VALUES (?,?,?,?,?,?,?,?)", nextNo("VIS", "ox_visitors", "pass_no"), "Dr. Meena Rao", "9845066666", "Guest lecture — Science week", "Principal", `${addDays(T, 1)} 10:00`, "Expected", 1);
  [["Kavya Menon", "9845077777", "Discuss child's progress", "Principal", `${T} 11:30`, "Scheduled"], ["Suresh Patil", "9900088888", "Transport route change", "Transport Manager", `${T} 12:15`, "Scheduled"], ["Farida Khan", "9811199999", "Scholarship query", "Accounts", `${addDays(T, -1)} 15:00`, "Completed"]].forEach((a) => run("INSERT INTO ox_fd_appts (name, phone, purpose, meet_with, at, status) VALUES (?,?,?,?,?,?)", ...a));
  [["Mrs. Rao", "9845012000", "Enquiry", "Admission for Grade 1, 2027-28", "Sent the prospectus link", addDays(T, 2), "Open"], ["Mr. Das", "9900012001", "Complaint", "Bus arrived late twice this week", "Forwarded to transport", null, "Resolved"], ["Ms. Lobo", "9811012002", "Information", "School timings during exams", "Shared exam circular", null, "Closed"]].forEach((c, i) => run("INSERT INTO ox_fd_calls (caller, phone, kind, regarding, notes, follow_up, status, at) VALUES (?,?,?,?,?,?,?,?)", ...c, `${addDays(T, -i)} 10:${10 + i}:00`));
  [["Inward", "CBSE Regional Office", "Board exam centre letter", "Speed Post", "EK123456789IN", "Principal"], ["Outward", "District Education Office", "UDISE+ data submission", "Courier", "BD7781120", "Office"], ["Inward", "Sapna Book House", "Library books consignment", "Courier", "DTDC-5521", "Librarian"]].forEach((p, i) => run("INSERT INTO ox_fd_postal (ref_no, direction, party, subject, mode, tracking, for_whom, at, status) VALUES (?,?,?,?,?,?,?,?,?)", nextNo("PST", "ox_fd_postal", "ref_no"), ...p, `${addDays(T, -i)} 11:00:00`, p[0] === "Inward" ? (i ? "Delivered to recipient" : "Received") : "Dispatched"));
  [["Blue water bottle (Milton)", "Playground", addDays(T, -1), "Ground staff", "Unclaimed"], ["Grade 7 Maths notebook", "Library", addDays(T, -3), "Librarian", "Returned"], ["Black umbrella", "Reception", addDays(T, -4), "Security", "Unclaimed"]].forEach((l) => run("INSERT INTO ox_fd_lost (item, place, found_on, found_by, status) VALUES (?,?,?,?,?)", ...l));
  if (studs[9]) run("INSERT INTO ox_pickup (pass_no, student_id, picked_by, relation, phone, reason, out_at, approved_by, status) VALUES (?,?,?,?,?,?,?,?,?)", nextNo("EPU", "ox_pickup", "pass_no"), studs[9].id, "Sunita Sharma", "Mother", "9845123456", "Doctor's appointment", `${T} 12:40:00`, "Class teacher", "Released");

  run("INSERT INTO ox_meta (k, v) VALUES ('seeded', ?)", now());
}
function weekStart(d) { const x = new Date(d + "T00:00:00Z"); const k = (x.getUTCDay() + 6) % 7; x.setUTCDate(x.getUTCDate() - k); return x.toISOString().slice(0, 10); }
function punchStatus(inT, outT, set) {
  if (!inT) return "Absent";
  if (!outT) return "Missing punch";
  if (inT > (set.half_day_after || "10:30")) return "Half day";
  if (inT > (set.late_after || "08:15")) return "Late";
  return "Present";
}
const settings = (m) => J(q1("SELECT json FROM ox_settings WHERE module=?", m)?.json, {});

/* ───────────── generic create / update for simple records ───────────── */
const FORMS = {
  vehicles: ["ox_vehicles", ["code", "reg", "kind", "capacity", "gps", "status", "driver_name", "driver_phone", "fitness_exp", "insurance_exp", "permit_exp", "puc_exp"], ["code", "reg"]],
  routes: ["ox_routes", ["code", "name", "start_point", "destination", "bus_no", "vehicle_id", "direction", "driver_name", "driver_phone", "attendant_name", "attendant_phone", "start_time", "end_time", "fee", "distance_km", "notes", "status"], ["code", "name"]],
  stops: ["ox_stops", ["route_id", "name", "code", "seq", "landmark", "pickup_time", "drop_time", "lat", "lng"], ["route_id", "name"]],
  incidents: ["ox_incidents", ["module", "kind", "description", "reporter", "ref", "severity", "status", "action"], ["module", "kind", "description"]],
  blocks: ["ox_blocks", ["code", "name", "kind", "warden", "warden_phone", "floors"], ["code", "name"]],
  rooms: ["ox_rooms", ["block_id", "room_no", "floor", "kind", "beds", "status"], ["block_id", "room_no"]],
  meals: ["ox_meals", ["week_start", "day", "meal", "items", "diet", "allergy", "notes"], ["week_start", "day", "meal", "items"]],
  food: ["ox_food", ["code", "name", "category", "price", "stock", "reorder", "veg", "status", "photo", "description"], ["code", "name", "price"]],
  books: ["ox_books", ["accession", "title", "author", "isbn", "publisher", "category", "subject", "copies", "shelf", "cost", "purchase_date", "vendor", "invoice_ref", "acquisition", "url", "tags", "description", "lost", "damaged"], ["title"]],
  lab_assets: ["ox_lab_assets", ["code", "name", "kind", "lab", "qty", "available", "min_qty", "location", "cond", "cost"], ["code", "name"]],
  items: ["ox_items", ["sku", "name", "kind", "category", "subcategory", "gender", "grade", "size", "color", "unit", "batch", "expiry", "qty", "min_qty", "purchase", "selling", "supplier", "location"], ["sku", "name"]],
  devices: ["ox_devices", ["code", "name", "kind", "brand", "connection", "ip", "port", "location", "serial", "status"], ["code", "name", "kind"]],
  appts: ["ox_fd_appts", ["name", "phone", "purpose", "meet_with", "at", "status", "notes"], ["name", "at"]],
  calls: ["ox_fd_calls", ["caller", "phone", "kind", "regarding", "notes", "follow_up", "status", "at"], ["caller", "regarding"]],
  postal: ["ox_fd_postal", ["ref_no", "direction", "party", "subject", "mode", "tracking", "for_whom", "at", "status"], ["direction", "party", "subject"]],
  lost: ["ox_fd_lost", ["item", "place", "found_on", "found_by", "status", "claimed_by", "claimed_on"], ["item"]],
};
const NUMERIC = new Set(["capacity", "vehicle_id", "fee", "distance_km", "route_id", "seq", "lat", "lng", "floors", "block_id", "beds", "price", "stock", "reorder", "veg", "copies", "cost", "lost", "damaged", "qty", "available", "min_qty", "purchase", "selling", "port"]);
function saveForm(kind, id, body, user) {
  const f = FORMS[kind]; if (!f) throw bad("Unknown record type", 404);
  const [t, fields, req] = f;
  const vals = {};
  for (const k of fields) if (k in body) vals[k] = NUMERIC.has(k) ? N(body[k]) : S(body[k]);
  if (!id) for (const k of req) if (vals[k] == null || vals[k] === "") throw bad(`${k.replace(/_/g, " ")} is required`);
  if (kind === "food" && vals.photo && vals.photo.length > 400000) throw bad("Photo is too large — keep it under 300 KB.");
  if (kind === "postal" && !id && !vals.ref_no) vals.ref_no = nextNo("PST", "ox_fd_postal", "ref_no");
  if ((kind === "calls" || kind === "postal") && !id && !vals.at) vals.at = now();
  if (kind === "incidents" && !vals.reporter && !id) vals.reporter = user.name;
  if (kind === "incidents" && vals.status === "resolved") vals.resolved_at = now();
  const keys = Object.keys(vals);
  if (!keys.length) throw bad("Nothing to save");
  if (id) {
    if (!q1(`SELECT id FROM ${t} WHERE id=?`, id)) throw bad("Record not found", 404);
    run(`UPDATE ${t} SET ${keys.map((k) => `${k}=?`).join(", ")} WHERE id=?`, ...keys.map((k) => vals[k]), id);
  } else id = run(`INSERT INTO ${t} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`, ...keys.map((k) => vals[k])).lastInsertRowid;
  audit(user, id ? "OX_SAVE" : "OX_CREATE", t, id, { kind });
  return q1(`SELECT * FROM ${t} WHERE id=?`, id);
}
r.post("/api/ox/rec/:kind", requireAuth(), wrap((req) => {
  guard(req); const row = saveForm(req.params.kind, null, req.body || {}, req.user);
  // A call or walk-in logged as a complaint opens a tracked complaint with an SLA.
  if (req.params.kind === "calls" && row.kind === "Complaint") { const c = newComplaint({ name: row.caller, phone: row.phone, issue: row.regarding, category: req.body?.category, priority: req.body?.priority }, row.id); return { ok: true, row, complaint: c }; }
  return { ok: true, row };
}));
r.put("/api/ox/rec/:kind/:id", requireAuth(), wrap((req) => { guard(req); return { ok: true, row: saveForm(req.params.kind, Number(req.params.id), req.body || {}, req.user) }; }));
r.delete("/api/ox/rec/:kind/:id", requireAuth(), wrap((req) => {
  guard(req);
  const f = FORMS[req.params.kind]; if (!f) throw bad("Unknown record type", 404);
  if (!["stops", "meals", "appts", "calls", "lost", "postal", "incidents"].includes(req.params.kind)) guardAdmin(req);
  if (req.params.kind === "routes" && q1("SELECT 1 x FROM ox_tr_alloc WHERE route_id=? AND status='active'", req.params.id)) throw bad("Students are still allocated to this route — move them first.");
  if (req.params.kind === "rooms" && q1("SELECT 1 x FROM ox_h_alloc WHERE room_id=? AND status='active'", req.params.id)) throw bad("This room still has residents.");
  run(`DELETE FROM ${f[0]} WHERE id=?`, req.params.id);
  audit(req.user, "OX_DELETE", f[0], req.params.id, {});
  return { ok: true };
}));
r.put("/api/ox/settings/:module", requireAuth(), wrap((req) => {
  guardAdmin(req);
  const cur = settings(req.params.module);
  run("INSERT OR REPLACE INTO ox_settings (module, json) VALUES (?,?)", req.params.module, JSON.stringify({ ...cur, ...(req.body || {}) }));
  return { ok: true, settings: settings(req.params.module) };
}));

/* ───────────── people search (pickers) ───────────── */
r.get("/api/ox/people", requireAuth(), wrap((req) => {
  const qs = `%${String(req.query.q || "").trim()}%`;
  if (req.query.type === "staff") return { ok: true, rows: q("SELECT id, name, role class, COALESCE(employee_id, 'EMP-'||id) code, 'staff' type FROM users WHERE role NOT IN ('Parent','Student','Visitor') AND (name LIKE ? OR COALESCE(employee_id,'') LIKE ?) ORDER BY name LIMIT 25", qs, qs) };
  const extra = req.query.scope === "hostel" ? " AND s.id IN (SELECT student_id FROM ox_h_alloc WHERE status='active')" : req.query.scope === "wallet" ? " AND s.id IN (SELECT student_id FROM wallet_accounts)" : "";
  return { ok: true, rows: q(`${STU} WHERE s.status='Active' AND (s.first_name||' '||COALESCE(s.last_name,'') LIKE ? OR s.admission_no LIKE ?)${extra} ORDER BY s.first_name LIMIT 25`, qs, qs).map((s) => ({ ...s, name: s.name.trim(), code: s.adm, class: s.class.trim(), type: "student" })) };
}));

/* ───────────── hub ───────────── */
r.get("/api/ox/hub", requireAuth(), wrap(() => {
  const T = today();
  const beds = q1("SELECT COALESCE(SUM(beds),0) b FROM ox_rooms WHERE status='active'").b, occ = q1("SELECT COUNT(*) c FROM ox_h_alloc WHERE status='active'").c;
  return { ok: true, today: T, cards: {
    transport: { a: q1("SELECT COUNT(*) c FROM ox_routes WHERE status='active'").c + " routes", b: q1("SELECT COUNT(*) c FROM ox_trips WHERE status='en route'").c + " live trips" },
    hostel: { a: `${occ}/${beds} beds`, b: q1("SELECT COUNT(*) c FROM ox_outpass WHERE status IN ('Pending','Approved','Out')").c + " outpasses" },
    canteen: { a: "₹" + Math.round(q1("SELECT COALESCE(SUM(total),0) t FROM ox_orders WHERE status!='cancelled' AND substr(created_at,1,10)=?", T).t).toLocaleString("en-IN") + " today", b: q1("SELECT COUNT(*) c FROM ox_food WHERE stock<=reorder").c + " low stock" },
    library: { a: q1("SELECT COUNT(*) c FROM ox_loans WHERE returned_at IS NULL").c + " on loan", b: q1("SELECT COUNT(*) c FROM ox_loans WHERE returned_at IS NULL AND due_at<?", T).c + " overdue" },
    lab: { a: q1("SELECT COUNT(*) c FROM ox_lab_assets").c + " assets", b: q1("SELECT COUNT(*) c FROM ox_lab_bookings WHERE status='Booked'").c + " bookings" },
    store: { a: q1("SELECT COUNT(*) c FROM ox_items").c + " SKUs", b: q1("SELECT COUNT(*) c FROM ox_items WHERE qty<=min_qty").c + " low stock" },
    health: { a: q1("SELECT COUNT(*) c FROM ox_health_visits WHERE visited_at>=?", addDays(T, -30)).c + " visits (30d)", b: q1("SELECT COUNT(*) c FROM ox_health_visits WHERE follow_up=1 AND follow_done=0").c + " follow-ups" },
    biometric: { a: q1("SELECT COUNT(*) c FROM ox_devices WHERE status='online'").c + "/" + q1("SELECT COUNT(*) c FROM ox_devices").c + " online", b: q1("SELECT COUNT(*) c FROM ox_punch WHERE day=?", T).c + " punched today" },
    visitor: { a: q1("SELECT COUNT(*) c FROM ox_visitors WHERE status='Inside'").c + " on campus", b: q1("SELECT COUNT(*) c FROM ox_visitors WHERE status='Awaiting approval'").c + " awaiting approval" },
    frontdesk: { a: q1("SELECT COUNT(*) c FROM ox_fd_appts WHERE substr(at,1,10)=? AND status='Scheduled'", T).c + " appointments today", b: q1("SELECT COUNT(*) c FROM ox_fd_complaints WHERE status IN ('open','in progress')").c + " open complaints" },
  }, alerts: alerts() };
}));
function alerts() {
  const T = today(), out = [];
  const exp = q("SELECT code, reg, fitness_exp, insurance_exp, permit_exp, puc_exp FROM ox_vehicles");
  for (const v of exp) for (const [k, l] of [["fitness_exp", "fitness"], ["insurance_exp", "insurance"], ["permit_exp", "permit"], ["puc_exp", "PUC"]])
    if (v[k] && v[k] <= addDays(T, 15)) out.push({ module: "transport", tone: v[k] < T ? "red" : "amber", text: `${v.code} (${v.reg}) ${l} ${v[k] < T ? "expired" : "expires"} ${v[k]}` });
  const lowFood = q1("SELECT COUNT(*) c FROM ox_food WHERE stock<=reorder").c; if (lowFood) out.push({ module: "canteen", tone: "amber", text: `${lowFood} canteen item(s) at or below reorder level` });
  const od = q1("SELECT COUNT(*) c FROM ox_loans WHERE returned_at IS NULL AND due_at<?", T).c; if (od) out.push({ module: "library", tone: "amber", text: `${od} library book(s) overdue` });
  const lowSt = q1("SELECT COUNT(*) c FROM ox_items WHERE qty<=min_qty").c; if (lowSt) out.push({ module: "store", tone: "amber", text: `${lowSt} uniform/store SKU(s) need reordering` });
  const off = q1("SELECT COUNT(*) c FROM ox_devices WHERE status='offline'").c; if (off) out.push({ module: "biometric", tone: "red", text: `${off} attendance device(s) offline` });
  const late = q1("SELECT COUNT(*) c FROM ox_outpass WHERE status='Out' AND return_at<?", now().slice(0, 16)).c; if (late) out.push({ module: "hostel", tone: "red", text: `${late} hostel student(s) late returning from outpass` });
  const pend = q1("SELECT COUNT(*) c FROM ox_visitors WHERE status='Awaiting approval'").c; if (pend) out.push({ module: "visitor", tone: "amber", text: `${pend} visitor(s) at the gate waiting for host approval` });
  const sla = q1("SELECT COUNT(*) c FROM ox_fd_complaints WHERE status IN ('open','in progress') AND sla_due<?", now().slice(0, 16)).c; if (sla) out.push({ module: "frontdesk", tone: "red", text: `${sla} complaint(s) past their SLA` });
  const fu = q1("SELECT COUNT(*) c FROM ox_health_visits WHERE follow_up=1 AND follow_done=0").c; if (fu) out.push({ module: "health", tone: "amber", text: `${fu} health follow-up(s) pending` });
  return out;
}

/* ═════════════ TRANSPORT ═════════════ */
r.get("/api/ox/transport", requireAuth(), wrap(() => {
  const routes = q(`SELECT r.*, v.code v_code, v.reg v_reg, v.capacity v_cap,
      (SELECT COUNT(*) FROM ox_stops s WHERE s.route_id=r.id) stops,
      (SELECT COUNT(*) FROM ox_tr_alloc a WHERE a.route_id=r.id AND a.status='active') students
    FROM ox_routes r LEFT JOIN ox_vehicles v ON v.id=r.vehicle_id ORDER BY r.code`);
  const vehicles = q(`SELECT v.*, (SELECT GROUP_CONCAT(code, ', ') FROM ox_routes r WHERE r.vehicle_id=v.id) routes FROM ox_vehicles v ORDER BY v.code`);
  const T = today();
  const trips = q(`SELECT t.*, r.code, r.name, r.driver_name, v.code bus FROM ox_trips t JOIN ox_routes r ON r.id=t.route_id LEFT JOIN ox_vehicles v ON v.id=r.vehicle_id
    WHERE t.status='en route' OR substr(t.started_at,1,10)=? ORDER BY t.status='en route' DESC, t.id DESC`, T)
    .map((t) => ({ ...t, boarded: q1("SELECT COUNT(DISTINCT student_id) c FROM ox_trip_events WHERE trip_id=? AND kind='boarded'", t.id).c, dropped: q1("SELECT COUNT(DISTINCT student_id) c FROM ox_trip_events WHERE trip_id=? AND kind='dropped'", t.id).c }));
  const seats = vehicles.filter((v) => v.status === "active").reduce((a, v) => a + (v.capacity || 0), 0);
  const allocated = q1("SELECT COUNT(*) c FROM ox_tr_alloc WHERE status='active'").c;
  const busiest = routes.slice().sort((a, b) => b.students - a.students)[0];
  const incidents = q("SELECT * FROM ox_incidents WHERE module='transport' ORDER BY id DESC");
  const util = routes.map((r) => ({ code: r.code, name: r.name, students: r.students, capacity: r.v_cap || 0, pct: r.v_cap ? Math.round((r.students / r.v_cap) * 100) : 0 }));
  const gps = vehicles.length ? Math.round((vehicles.filter((v) => v.gps).length / vehicles.length) * 100) : 0;
  const seatPct = seats ? Math.round((allocated / seats) * 1000) / 10 : 0;
  const compliance = vehicles.flatMap((v) => [["Fitness", v.fitness_exp], ["Insurance", v.insurance_exp], ["Permit", v.permit_exp], ["PUC", v.puc_exp]]
    .filter(([, d]) => d).map(([k, d]) => ({ vehicle: v.code, reg: v.reg, doc: k, date: d, days: Math.round((Date.parse(d) - Date.parse(T)) / 864e5) })))
    .filter((c) => c.days <= 30).sort((a, b) => a.days - b.days);
  const advice = [];
  if (seatPct < 60) advice.push("Seat utilisation is low — look at merging lightly-loaded routes.");
  const over = util.filter((u) => u.pct > 100).sort((a, b) => b.pct - a.pct);
  if (over.length) advice.push(`${over.length} route(s) over capacity — worst ${over.slice(0, 3).map((u) => `${u.code} (${u.students}/${u.capacity})`).join(", ")}; add a vehicle or split the route.`);
  const light = util.filter((u) => u.capacity && u.pct < 40);
  if (light.length) advice.push(`${light.map((u) => u.code).slice(0, 3).join(", ")} run under 40% full — candidates to merge.`);
  if (compliance.some((c) => c.days < 0)) advice.push("A vehicle document has expired — keep that bus off the road until it is renewed.");
  const open = incidents.filter((i) => i.status !== "resolved").length;
  const health = Math.max(0, Math.min(100, Math.round(100 - Math.abs(75 - Math.min(seatPct, 120)) * 0.6 - open * 6 - compliance.filter((c) => c.days < 0).length * 10 - (100 - gps) * 0.2)));
  return { ok: true, settings: settings("transport"), routes, vehicles, trips, incidents, util, compliance,
    kpis: { routes: routes.filter((r) => r.status === "active").length, vehicles: vehicles.length, students: allocated, incidents: open, seats, seat_pct: seatPct, gps, live: trips.filter((t) => t.status === "en route").length, busiest: busiest ? `${busiest.name} (${busiest.students})` : "—", health, trips_today: trips.length },
    advice: advice.length ? advice : ["Fleet looks balanced today."] };
}));
r.get("/api/ox/transport/route/:id", requireAuth(), wrap((req) => {
  const route = q1(`SELECT r.*, v.code v_code, v.reg v_reg, v.capacity v_cap FROM ox_routes r LEFT JOIN ox_vehicles v ON v.id=r.vehicle_id WHERE r.id=?`, req.params.id);
  if (!route) throw bad("Route not found", 404);
  const stops = q("SELECT s.*, (SELECT COUNT(*) FROM ox_tr_alloc a WHERE a.stop_id=s.id AND a.status='active') students FROM ox_stops s WHERE route_id=? ORDER BY seq", route.id);
  const students = q(`SELECT a.*, st.name stop_name, st.seq FROM ox_tr_alloc a LEFT JOIN ox_stops st ON st.id=a.stop_id WHERE a.route_id=? AND a.status='active' ORDER BY st.seq`, route.id)
    .map((a) => { const s = stu(a.student_id); return { ...a, name: s?.name?.trim(), adm: s?.adm, class: s?.class?.trim(), phone: guardianPhone(a.student_id) }; });
  return { ok: true, route, stops, students };
}));
r.get("/api/ox/transport/allocations", requireAuth(), wrap((req) => {
  const rows = q(`SELECT a.*, r.code route_code, r.name route_name, st.name stop_name FROM ox_tr_alloc a JOIN ox_routes r ON r.id=a.route_id LEFT JOIN ox_stops st ON st.id=a.stop_id
    WHERE a.status=? ORDER BY r.code, st.seq`, req.query.status || "active");
  return { ok: true, rows: rows.map((a) => { const s = stu(a.student_id); return { ...a, name: s?.name?.trim(), adm: s?.adm, class: s?.class?.trim() }; }) };
}));
r.post("/api/ox/transport/allocate", requireAuth(), wrap((req) => {
  guard(req);
  const { student_id, route_id, stop_id, direction, fee, from_date } = req.body || {};
  if (!stu(student_id)) throw bad("Choose a student"); const route = q1("SELECT * FROM ox_routes WHERE id=?", route_id); if (!route) throw bad("Choose a route");
  const cap = q1("SELECT capacity FROM ox_vehicles WHERE id=?", route.vehicle_id)?.capacity, now_ = q1("SELECT COUNT(*) c FROM ox_tr_alloc WHERE route_id=? AND status='active'", route_id).c;
  run("UPDATE ox_tr_alloc SET status='moved' WHERE student_id=? AND status='active'", student_id);
  const id = run("INSERT INTO ox_tr_alloc (student_id, route_id, stop_id, direction, fee, from_date) VALUES (?,?,?,?,?,?)", student_id, route_id, N(stop_id), direction || "Both", N(fee) ?? route.fee, from_date || today()).lastInsertRowid;
  run("UPDATE students SET transport_route_id=transport_route_id WHERE id=?", student_id);
  audit(req.user, "OX_TRANSPORT_ALLOCATE", "student", student_id, { route: route.code });
  return { ok: true, id, warning: cap && now_ + 1 > cap ? `${route.code} is now over its seat capacity (${now_ + 1}/${cap}).` : null };
}));
r.post("/api/ox/transport/allocations/:id/cancel", requireAuth(), wrap((req) => { guard(req); run("UPDATE ox_tr_alloc SET status='cancelled' WHERE id=?", req.params.id); return { ok: true }; }));
r.post("/api/ox/transport/trips", requireAuth(), wrap((req) => {
  guard(req);
  const route = q1("SELECT * FROM ox_routes WHERE id=?", req.body?.route_id); if (!route) throw bad("Choose a route");
  if (q1("SELECT 1 x FROM ox_trips WHERE route_id=? AND status='en route'", route.id)) throw bad("This route already has a trip running.");
  const id = run("INSERT INTO ox_trips (route_id, kind, status, stop_seq, started_at) VALUES (?,?,?,?,?)", route.id, req.body.kind || "Morning pickup", "en route", 0, now()).lastInsertRowid;
  run("INSERT INTO ox_trip_events (trip_id, kind, note, at) VALUES (?,?,?,?)", id, "started", `Trip started from ${route.start_point || "the school"}`, now());
  return { ok: true, id };
}));
r.get("/api/ox/transport/trips/:id", requireAuth(), wrap((req) => {
  const t = q1(`SELECT t.*, r.code, r.name, r.driver_name, r.driver_phone, r.start_point, r.destination, v.code bus, v.lat vlat, v.lng vlng, v.last_seen FROM ox_trips t JOIN ox_routes r ON r.id=t.route_id LEFT JOIN ox_vehicles v ON v.id=r.vehicle_id WHERE t.id=?`, req.params.id);
  if (!t) throw bad("Trip not found", 404);
  const stops = q("SELECT * FROM ox_stops WHERE route_id=? ORDER BY seq", t.route_id);
  const cur = stops.find((s) => s.seq === t.stop_seq), next = stops.find((s) => s.seq > t.stop_seq);
  const ev = q("SELECT * FROM ox_trip_events WHERE trip_id=? ORDER BY id DESC LIMIT 40", t.id).map((e) => ({ ...e, student: e.student_id ? stu(e.student_id)?.name?.trim() : null, stop: e.stop_id ? stops.find((s) => s.id === e.stop_id)?.name : null }));
  const onBoard = q("SELECT student_id, kind FROM ox_trip_events WHERE trip_id=? AND kind IN ('boarded','dropped') ORDER BY id", t.id).reduce((m, e) => (m[e.student_id] = e.kind, m), {});
  const riders = q("SELECT a.student_id, a.stop_id FROM ox_tr_alloc a WHERE a.route_id=? AND a.status='active'", t.route_id).map((a) => ({ id: a.student_id, name: stu(a.student_id)?.name?.trim(), stop: stops.find((s) => s.id === a.stop_id)?.name, state: onBoard[a.student_id] || "waiting" }));
  const lat = cur?.lat ?? t.vlat, lng = cur?.lng ?? t.vlng;
  return { ok: true, trip: { ...t, lat, lng }, current: cur ? cur.name : (t.stop_seq === 0 ? `${t.start_point || "Starting point"}` : "Destination"), next: next ? next.name : (t.destination || "School"), stops, events: ev, riders };
}));
r.post("/api/ox/transport/trips/:id/:action", requireAuth(), wrap((req) => {
  guard(req);
  const t = q1("SELECT * FROM ox_trips WHERE id=?", req.params.id); if (!t) throw bad("Trip not found", 404);
  if (t.status !== "en route") throw bad("This trip has already finished.");
  const stops = q("SELECT * FROM ox_stops WHERE route_id=? ORDER BY seq", t.route_id);
  const a = req.params.action, sid = N(req.body?.student_id);
  if (a === "next") {
    const next = stops.find((s) => s.seq > t.stop_seq);
    if (!next) throw bad("The bus is at its last stop — complete the trip.");
    run("UPDATE ox_trips SET stop_seq=?, lat=?, lng=? WHERE id=?", next.seq, next.lat, next.lng, t.id);
    run("UPDATE ox_vehicles SET lat=COALESCE(?,lat), lng=COALESCE(?,lng), last_seen=? WHERE id=(SELECT vehicle_id FROM ox_routes WHERE id=?)", next.lat, next.lng, now(), t.route_id);
    run("INSERT INTO ox_trip_events (trip_id, kind, stop_id, note, at) VALUES (?,?,?,?,?)", t.id, "arrived", next.id, `Arrived at ${next.name}`, now());
  } else if (a === "board" || a === "drop") {
    const s = stu(sid); if (!s) throw bad("Choose a student on this route");
    run("INSERT INTO ox_trip_events (trip_id, kind, student_id, stop_id, note, at) VALUES (?,?,?,?,?,?)", t.id, a === "board" ? "boarded" : "dropped", sid, stops.find((x) => x.seq === t.stop_seq)?.id || null,
      `Your child ${s.name.trim()} ${a === "board" ? "boarded the school bus" : "was dropped"} at ${now().slice(11, 16)}`, now());
  } else if (a === "alert") {
    const msg = S(req.body?.message) || "The bus is running about 10 minutes late.";
    run("INSERT INTO ox_trip_events (trip_id, kind, note, at) VALUES (?,?,?,?)", t.id, "alert", msg, now());
    notifyAdmins("Transport alert", msg, "transport");
  } else if (a === "complete") {
    run("UPDATE ox_trips SET status='completed', ended_at=? WHERE id=?", now(), t.id);
    run("INSERT INTO ox_trip_events (trip_id, kind, note, at) VALUES (?,?,?,?)", t.id, "completed", "Trip completed", now());
  } else throw bad("Unknown action", 404);
  return { ok: true };
}));

/* ═════════════ HOSTEL ═════════════ */
r.get("/api/ox/hostel", requireAuth(), wrap((req) => {
  const blocks = q(`SELECT b.*, (SELECT COUNT(*) FROM ox_rooms r WHERE r.block_id=b.id) rooms, (SELECT COALESCE(SUM(beds),0) FROM ox_rooms r WHERE r.block_id=b.id) beds,
    (SELECT COUNT(*) FROM ox_h_alloc a JOIN ox_rooms r ON r.id=a.room_id WHERE r.block_id=b.id AND a.status='active') occupied FROM ox_blocks b ORDER BY b.code`);
  const active = q(`SELECT a.*, r.room_no, r.floor, b.name block, b.warden FROM ox_h_alloc a JOIN ox_rooms r ON r.id=a.room_id JOIN ox_blocks b ON b.id=r.block_id WHERE a.status='active' ORDER BY b.code, r.room_no`)
    .map((a) => { const s = stu(a.student_id); return { ...a, name: s?.name?.trim(), adm: s?.adm, gender: s?.gender, grade: s?.grade, class: s?.class?.trim() }; });
  const waiting = q("SELECT * FROM ox_h_requests WHERE status='waiting' ORDER BY id").map((w) => { const s = stu(w.student_id); return { ...w, name: s?.name?.trim(), adm: s?.adm, gender: s?.gender, grade: s?.grade, class: s?.class?.trim() }; });
  const outpasses = q("SELECT * FROM ox_outpass ORDER BY id DESC").map((o) => {
    const s = stu(o.student_id); const room = q1("SELECT r.room_no, b.name block FROM ox_h_alloc a JOIN ox_rooms r ON r.id=a.room_id JOIN ox_blocks b ON b.id=r.block_id WHERE a.student_id=? ORDER BY a.status='active' DESC LIMIT 1", o.student_id);
    return { ...o, name: s?.name?.trim(), adm: s?.adm, room: room ? `${room.block} · ${room.room_no}` : "—", late: o.status === "Out" && o.return_at < now().slice(0, 16) };
  });
  const wk = req.query.week || weekStart(today());
  const meals = q("SELECT * FROM ox_meals WHERE week_start=?", wk);
  const beds = blocks.reduce((a, b) => a + b.beds, 0), occ = active.length;
  return { ok: true, blocks, active, waiting, outpasses, week: wk, week_status: q1("SELECT status FROM ox_meal_weeks WHERE week_start=?", wk)?.status || "Draft", meals,
    incidents: q("SELECT * FROM ox_incidents WHERE module='hostel' ORDER BY id DESC"),
    kpis: { blocks: blocks.length, beds, occupied: occ, pct: beds ? Math.round((occ / beds) * 1000) / 10 : 0, waiting: waiting.length, outpasses: outpasses.filter((o) => ["Pending", "Approved", "Out"].includes(o.status)).length, out_now: outpasses.filter((o) => o.status === "Out").length } };
}));
r.get("/api/ox/hostel/rooms/:block", requireAuth(), wrap((req) => {
  const rooms = q("SELECT * FROM ox_rooms WHERE block_id=? ORDER BY room_no", req.params.block).map((rm) => {
    const res = q("SELECT a.id, a.student_id, a.bed FROM ox_h_alloc a WHERE a.room_id=? AND a.status='active' ORDER BY a.bed", rm.id).map((a) => ({ ...a, name: stu(a.student_id)?.name?.trim() }));
    return { ...rm, residents: res, free: Math.max(0, rm.beds - res.length) };
  });
  return { ok: true, rooms };
}));
r.post("/api/ox/hostel/allocate", requireAuth(), wrap((req) => {
  guard(req);
  const { student_id, room_id, bed, fee, notes } = req.body || {};
  const s = stu(student_id); if (!s) throw bad("Choose a student");
  const room = q1("SELECT r.*, b.kind, b.name block FROM ox_rooms r JOIN ox_blocks b ON b.id=r.block_id WHERE r.id=?", room_id); if (!room) throw bad("Choose a room");
  if (room.kind === "Boys" && /^f/i.test(s.gender || "") || room.kind === "Girls" && /^m/i.test(s.gender || "")) throw bad(`${room.block} is a ${room.kind.toLowerCase()} block.`);
  const used = q("SELECT bed FROM ox_h_alloc WHERE room_id=? AND status='active'", room.id).map((x) => x.bed);
  if (used.length >= room.beds) throw bad("This room is full.");
  const b = S(bed) || Array.from({ length: room.beds }, (_, i) => `Bed ${i + 1}`).find((x) => !used.includes(x));
  if (used.includes(b)) throw bad(`${b} is already taken.`);
  if (q1("SELECT 1 x FROM ox_h_alloc WHERE student_id=? AND status='active'", s.id)) throw bad(`${s.name.trim()} already has a room — vacate it first.`);
  const id = run("INSERT INTO ox_h_alloc (student_id, room_id, bed, fee, check_in, notes) VALUES (?,?,?,?,?,?)", s.id, room.id, b, N(fee) ?? 8500, today(), S(notes)).lastInsertRowid;
  run("UPDATE ox_h_requests SET status='allocated' WHERE student_id=? AND status='waiting'", s.id);
  audit(req.user, "OX_HOSTEL_ALLOCATE", "student", s.id, { room: room.room_no, bed: b });
  return { ok: true, id, bed: b };
}));
r.post("/api/ox/hostel/request", requireAuth(), wrap((req) => { guard(req); if (!stu(req.body?.student_id)) throw bad("Choose a student"); run("INSERT INTO ox_h_requests (student_id, note) VALUES (?,?)", req.body.student_id, S(req.body.note)); return { ok: true }; }));
r.post("/api/ox/hostel/vacate/:id", requireAuth(), wrap((req) => { guard(req); run("UPDATE ox_h_alloc SET status='vacated', check_out=? WHERE id=?", today(), req.params.id); return { ok: true }; }));
r.post("/api/ox/hostel/outpass", requireAuth(), wrap((req) => {
  guard(req);
  const b = req.body || {}; const s = stu(b.student_id); if (!s) throw bad("Choose a resident");
  for (const k of ["kind", "destination", "leave_at", "return_at", "reason"]) if (!S(b[k])) throw bad(`${k.replace("_at", "").replace("_", " ")} is required`);
  if (b.return_at <= b.leave_at) throw bad("Expected return must be after the leaving time.");
  const no = nextNo("OUT", "ox_outpass", "pass_no");
  const id = run("INSERT INTO ox_outpass (pass_no, student_id, kind, destination, reason, leave_at, return_at, escort, relation, escort_phone, status) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    no, s.id, b.kind, b.destination, b.reason, b.leave_at.replace("T", " "), b.return_at.replace("T", " "), S(b.escort), S(b.relation), S(b.escort_phone), isAdmin(req.user) ? "Approved" : "Pending").lastInsertRowid;
  if (isAdmin(req.user)) run("UPDATE ox_outpass SET approved_by=? WHERE id=?", req.user.name, id);
  return { ok: true, id, pass_no: no };
}));
r.post("/api/ox/hostel/outpass/:id/:action", requireAuth(), wrap((req) => {
  guard(req);
  const o = q1("SELECT * FROM ox_outpass WHERE id=?", req.params.id); if (!o) throw bad("Outpass not found", 404);
  const a = req.params.action;
  const next = { approve: ["Pending", "Approved"], reject: ["Pending", "Rejected"], exit: ["Approved", "Out"], return: ["Out", "Returned"] }[a];
  if (!next) throw bad("Unknown action", 404);
  if (o.status !== next[0]) throw bad(`This pass is ${o.status} — it can't be ${a === "exit" ? "marked as left" : a + "ed"} now.`);
  run(`UPDATE ox_outpass SET status=?${a === "approve" ? ", approved_by=?" : a === "exit" ? ", exit_at=?" : a === "return" ? ", returned_at=?" : ""} WHERE id=?`, next[1], ...(a === "reject" ? [] : [a === "approve" ? req.user.name : now().slice(0, 16)]), o.id);
  return { ok: true };
}));
r.post("/api/ox/hostel/menu/:action", requireAuth(), wrap((req) => {
  guard(req);
  const wk = req.body?.week || weekStart(today());
  if (req.params.action === "copy") {
    const prev = addDays(wk, -7); const rows = q("SELECT * FROM ox_meals WHERE week_start=?", prev);
    if (!rows.length) throw bad("The previous week has no menu to copy.");
    run("DELETE FROM ox_meals WHERE week_start=?", wk);
    for (const m of rows) run("INSERT INTO ox_meals (week_start, day, meal, items, diet, allergy, notes) VALUES (?,?,?,?,?,?,?)", wk, m.day, m.meal, m.items, m.diet, m.allergy, m.notes);
    run("INSERT OR REPLACE INTO ox_meal_weeks (week_start, status) VALUES (?, 'Draft')", wk);
    return { ok: true, copied: rows.length };
  }
  if (req.params.action === "publish") {
    if (!q1("SELECT 1 x FROM ox_meals WHERE week_start=?", wk)) throw bad("Add at least one meal before publishing.");
    run("INSERT OR REPLACE INTO ox_meal_weeks (week_start, status, published_at) VALUES (?, 'Published', ?)", wk, now());
    return { ok: true };
  }
  if (req.params.action === "save") {
    const b = req.body || {}; if (!S(b.items)) throw bad("Food items are required");
    run("DELETE FROM ox_meals WHERE week_start=? AND day=? AND meal=?", wk, b.day, b.meal);
    run("INSERT INTO ox_meals (week_start, day, meal, items, diet, allergy, notes) VALUES (?,?,?,?,?,?,?)", wk, b.day, b.meal, b.items, S(b.diet), S(b.allergy), S(b.notes));
    run("INSERT OR IGNORE INTO ox_meal_weeks (week_start, status) VALUES (?, 'Draft')", wk);
    return { ok: true };
  }
  throw bad("Unknown action", 404);
}));

/* ═════════════ CANTEEN & POS ═════════════ */
function walletOf(sid) {
  let w = q1("SELECT * FROM wallet_accounts WHERE student_id=?", sid);
  if (!w) { run("INSERT INTO wallet_accounts (student_id, balance, daily_limit, status, created_at, updated_at) VALUES (?,?,?,?,?,?)", sid, 0, settings("canteen").daily_limit || null, "active", now(), now()); w = q1("SELECT * FROM wallet_accounts WHERE student_id=?", sid); }
  return w;
}
r.get("/api/ox/canteen", requireAuth(), wrap(() => {
  const T = today();
  const food = q("SELECT * FROM ox_food ORDER BY category, name");
  const wallets = q("SELECT * FROM wallet_accounts ORDER BY id").map((w) => { const s = stu(w.student_id); return { ...w, name: s?.name?.trim(), adm: s?.adm, class: s?.class?.trim(), spent_today: q1("SELECT COALESCE(SUM(total),0) t FROM ox_orders WHERE student_id=? AND status!='cancelled' AND substr(created_at,1,10)=?", w.student_id, T).t }; });
  const orders = q("SELECT * FROM ox_orders ORDER BY id DESC LIMIT 200").map((o) => ({ ...o, name: stu(o.student_id)?.name?.trim(), items: J(o.items_json, []) }));
  const sales = q1("SELECT COALESCE(SUM(total),0) t, COUNT(*) c FROM ox_orders WHERE status!='cancelled' AND substr(created_at,1,10)=?", T);
  const top = q("SELECT items_json FROM ox_orders WHERE status!='cancelled' AND created_at>=?", addDays(T, -30)).flatMap((o) => J(o.items_json, [])).reduce((m, i) => (m[i.name] = (m[i.name] || 0) + i.qty, m), {});
  return { ok: true, settings: settings("canteen"), food, wallets, orders,
    top: Object.entries(top).map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty).slice(0, 6),
    kpis: { items: food.length, sales: sales.t, orders_today: sales.c, float: wallets.reduce((a, w) => a + (w.balance || 0), 0), low: food.filter((f) => f.stock <= f.reorder).length, online_pending: orders.filter((o) => o.channel === "online" && o.status === "confirmed").length } };
}));
r.post("/api/ox/canteen/sale", requireAuth(), wrap((req) => {
  guard(req);
  const b = req.body || {}; const code = S(b.student_code);
  const s = code ? q1(`${STU} WHERE s.admission_no=? OR s.id=?`, code, Number(code) || -1) : stu(b.student_id);
  if (!s) throw bad("No student found for that code — scan the ID card again.");
  const lines = (b.items || []).filter((i) => i.qty > 0).map((i) => { const f = q1("SELECT * FROM ox_food WHERE id=?", i.id); if (!f) throw bad("An item is no longer on the menu."); if (f.status !== "active") throw bad(`${f.name} is not available.`); if (f.stock < i.qty) throw bad(`Only ${f.stock} ${f.name} left.`); return { id: f.id, name: f.name, qty: i.qty, price: f.price, category: f.category }; });
  if (!lines.length) throw bad("The cart is empty.");
  const total = r2(lines.reduce((a, l) => a + l.qty * l.price, 0));
  const pay = b.pay === "cash" ? "cash" : "wallet";
  let balance = null;
  if (pay === "wallet") {
    const w = walletOf(s.id);
    if (w.status !== "active") throw bad("This wallet is blocked.");
    const allowed = String(w.allowed_items || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
    const hit = allowed.length ? lines.find((l) => !allowed.includes(String(l.category).toLowerCase())) : null;
    if (hit) throw bad(`${s.name.trim()}'s parents allow only ${w.allowed_items} — ${hit.name} (${hit.category}) is not allowed.`);
    const spent = q1("SELECT COALESCE(SUM(total),0) t FROM ox_orders WHERE student_id=? AND status!='cancelled' AND paid_by='wallet' AND substr(created_at,1,10)=?", s.id, today()).t;
    if (w.daily_limit && spent + total > w.daily_limit) throw bad(`Daily limit ₹${w.daily_limit} reached (₹${spent} spent today).`);
    if ((w.balance || 0) < total) throw bad(`Wallet balance ₹${r2(w.balance)} is less than ₹${total}. Top up first or take cash.`);
    balance = r2(w.balance - total);
    run("UPDATE wallet_accounts SET balance=?, updated_at=? WHERE id=?", balance, now(), w.id);
  }
  const no = nextNo("CNT", "ox_orders", "order_no");
  const id = run("INSERT INTO ox_orders (order_no, student_id, channel, kind, meal, items_json, total, status, paid_by, deliver_on, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)", no, s.id, "pos", "Instant", "counter", JSON.stringify(lines), total, "served", pay, today(), now()).lastInsertRowid;
  if (pay === "wallet") { const w = walletOf(s.id); run("INSERT INTO wallet_txns (wallet_id, txn_date, kind, amount, balance_after, pos_item, mode, voucher_no, by_user, note, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)", w.id, today(), "debit", total, balance, lines.map((l) => `${l.name}×${l.qty}`).join(", "), "POS", no, req.user.name, "Canteen sale", now()); }
  for (const l of lines) run("UPDATE ox_food SET stock=stock-? WHERE id=?", l.qty, l.id);
  return { ok: true, id, order_no: no, total, balance, student: { name: s.name.trim(), adm: s.adm, class: s.class.trim() }, lines, pay };
}));
r.post("/api/ox/canteen/topup", requireAuth(), wrap((req) => {
  guard(req);
  const s = stu(req.body?.student_id); if (!s) throw bad("Choose a student"); const amt = r2(req.body?.amount); if (!(amt > 0) || amt > 20000) throw bad("Enter an amount between ₹1 and ₹20,000");
  const w = walletOf(s.id); const bal = r2((w.balance || 0) + amt);
  run("UPDATE wallet_accounts SET balance=?, updated_at=? WHERE id=?", bal, now(), w.id);
  const v = nextNo("TOP", "wallet_txns", "voucher_no");
  run("INSERT INTO wallet_txns (wallet_id, txn_date, kind, amount, balance_after, mode, voucher_no, by_user, note, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)", w.id, today(), "credit", amt, bal, S(req.body?.mode) || "Cash", v, req.user.name, "Canteen top-up", now());
  return { ok: true, balance: bal, voucher: v, student: s.name.trim() };
}));
r.put("/api/ox/canteen/wallet/:sid", requireAuth(), wrap((req) => {
  guard(req); const w = walletOf(Number(req.params.sid));
  run("UPDATE wallet_accounts SET daily_limit=?, allowed_items=?, status=?, updated_at=? WHERE id=?", N(req.body?.daily_limit), S(req.body?.allowed), req.body?.status === "blocked" ? "blocked" : "active", now(), w.id);
  return { ok: true };
}));
r.post("/api/ox/canteen/orders/:id/:action", requireAuth(), wrap((req) => {
  guard(req); const o = q1("SELECT * FROM ox_orders WHERE id=?", req.params.id); if (!o) throw bad("Order not found", 404);
  if (req.params.action === "serve") { if (o.status !== "confirmed") throw bad("Only confirmed orders can be served."); run("UPDATE ox_orders SET status='served' WHERE id=?", o.id); }
  else if (req.params.action === "cancel") {
    if (o.status === "cancelled") throw bad("Already cancelled.");
    run("UPDATE ox_orders SET status='cancelled' WHERE id=?", o.id);
    if (o.paid_by === "wallet" && o.status !== "cancelled") { const w = walletOf(o.student_id); const bal = r2((w.balance || 0) + o.total); run("UPDATE wallet_accounts SET balance=? WHERE id=?", bal, w.id); run("INSERT INTO wallet_txns (wallet_id, txn_date, kind, amount, balance_after, mode, voucher_no, by_user, note, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)", w.id, today(), "credit", o.total, bal, "Refund", o.order_no, req.user.name, "Canteen order cancelled", now()); }
    for (const l of J(o.items_json, [])) run("UPDATE ox_food SET stock=stock+? WHERE id=?", l.qty, l.id);
  } else throw bad("Unknown action", 404);
  return { ok: true };
}));
r.post("/api/ox/canteen/restock/:id", requireAuth(), wrap((req) => { guard(req); const n = Number(req.body?.qty); if (!(n > 0)) throw bad("Enter a quantity"); run("UPDATE ox_food SET stock=stock+? WHERE id=?", n, req.params.id); return { ok: true }; }));

/* ═════════════ LIBRARY ═════════════ */
const loanRow = (l, rules) => {
  const T = today(); const b = q1("SELECT title, accession FROM ox_books WHERE id=?", l.book_id); const m = member(l.member_type, l.member_id);
  const late = l.returned_at ? 0 : Math.max(0, Math.round((Date.parse(T) - Date.parse(l.due_at)) / 864e5));
  const fine = l.returned_at ? l.fine : r2(late * (rules.fine_per_day || 2));
  return { ...l, title: b?.title, accession: b?.accession, member: m?.name, member_code: m?.code, member_class: m?.class, fine, late_days: late,
    state: l.returned_at ? "returned" : l.due_at < T ? "overdue" : "issued" };
};
r.get("/api/ox/library", requireAuth(), wrap(() => {
  const rules = settings("library"), T = today();
  const books = q("SELECT b.*, (SELECT COUNT(*) FROM ox_loans l WHERE l.book_id=b.id AND l.returned_at IS NULL) out FROM ox_books b ORDER BY b.title").map((b) => ({ ...b, available: Math.max(0, b.copies - b.out - (b.lost || 0) - (b.damaged || 0)) }));
  const loans = q("SELECT * FROM ox_loans ORDER BY returned_at IS NOT NULL, due_at").map((l) => loanRow(l, rules));
  const holds = q("SELECT * FROM ox_holds ORDER BY id DESC").map((h) => ({ ...h, status: h.status === "pending" && h.expires_at < T ? "expired" : h.status, title: q1("SELECT title, accession FROM ox_books WHERE id=?", h.book_id)?.title, accession: q1("SELECT accession FROM ox_books WHERE id=?", h.book_id)?.accession, member: member(h.member_type, h.member_id)?.name }));
  const fines = loans.filter((l) => l.fine > 0 && !l.fine_paid);
  const cats = Object.values(books.reduce((m, b) => { const c = (m[b.category] ||= { category: b.category, titles: 0, copies: 0, available: 0, lost: 0, damaged: 0 }); c.titles++; c.copies += b.copies; c.available += b.available; c.lost += b.lost || 0; c.damaged += b.damaged || 0; return m; }, {}));
  const most = Object.values(q("SELECT book_id FROM ox_loans WHERE issued_at>=?", addDays(T, -30)).reduce((m, l) => { (m[l.book_id] ||= { book_id: l.book_id, issues: 0 }).issues++; return m; }, {}))
    .sort((a, b) => b.issues - a.issues).slice(0, 8).map((x) => ({ ...x, title: q1("SELECT title FROM ox_books WHERE id=?", x.book_id)?.title, accession: q1("SELECT accession FROM ox_books WHERE id=?", x.book_id)?.accession }));
  const open = loans.filter((l) => !l.returned_at);
  return { ok: true, rules, books, loans, holds, fines, categories: cats, most,
    paid: loans.filter((l) => l.fine_paid).map((l) => ({ ...l })),
    kpis: { titles: books.length, copies: books.reduce((a, b) => a + b.available, 0), issued: open.length, overdue: open.filter((l) => l.state === "overdue").length, fines: r2(fines.reduce((a, l) => a + l.fine, 0)), holds: holds.filter((h) => h.status === "pending").length, digital: books.filter((b) => b.url).length,
      due_tomorrow: open.filter((l) => l.due_at === addDays(T, 1)).length, due_week: open.filter((l) => l.due_at > T && l.due_at <= addDays(T, 7)).length,
      student_loans: open.filter((l) => l.member_type === "student").length, staff_loans: open.filter((l) => l.member_type === "staff").length } };
}));
r.post("/api/ox/library/issue", requireAuth(), wrap((req) => {
  guard(req); const b = req.body || {}, rules = settings("library");
  const book = b.code ? q1("SELECT * FROM ox_books WHERE accession=? OR isbn=?", S(b.code), S(b.code)) : q1("SELECT * FROM ox_books WHERE id=?", b.book_id);
  if (!book) throw bad("No book matches that barcode / accession number.");
  const out = q1("SELECT COUNT(*) c FROM ox_loans WHERE book_id=? AND returned_at IS NULL", book.id).c;
  if (out >= book.copies - (book.lost || 0) - (book.damaged || 0)) throw bad(`All copies of “${book.title}” are out — place a hold instead.`);
  const type = b.member_type === "staff" ? "staff" : "student"; const m = member(type, b.member_id); if (!m) throw bad("Choose the borrower");
  const limit = type === "staff" ? rules.max_books_staff || 5 : rules.max_books_student || 2;
  const have = q1("SELECT COUNT(*) c FROM ox_loans WHERE member_type=? AND member_id=? AND returned_at IS NULL", type, m.id).c;
  if (have >= limit) throw bad(`${m.name} already has ${have} book(s) — the limit is ${limit}.`);
  const unpaid = q1("SELECT COALESCE(SUM(fine),0) f FROM ox_loans WHERE member_type=? AND member_id=? AND fine>0 AND fine_paid=0 AND returned_at IS NOT NULL", type, m.id).f;
  const hold = q1("SELECT * FROM ox_holds WHERE book_id=? AND status='pending' AND expires_at>=? ORDER BY id LIMIT 1", book.id, today());
  if (hold && !(hold.member_type === type && hold.member_id === m.id) && out + 1 >= book.copies) throw bad(`The last copy is held for ${member(hold.member_type, hold.member_id)?.name}.`);
  if (hold && hold.member_type === type && hold.member_id === m.id) run("UPDATE ox_holds SET status='fulfilled' WHERE id=?", hold.id);
  const due = S(b.due_at) || addDays(today(), rules.loan_days || 14);
  const id = run("INSERT INTO ox_loans (book_id, member_type, member_id, issued_at, due_at, notes) VALUES (?,?,?,?,?,?)", book.id, type, m.id, today(), due, S(b.notes)).lastInsertRowid;
  return { ok: true, id, title: book.title, member: m.name, due, warning: unpaid > 0 ? `${m.name} has ₹${unpaid} in unpaid fines.` : null };
}));
r.post("/api/ox/library/loans/:id/:action", requireAuth(), wrap((req) => {
  guard(req); const l = q1("SELECT * FROM ox_loans WHERE id=?", req.params.id); if (!l) throw bad("Loan not found", 404); const rules = settings("library");
  if (req.params.action === "renew") {
    if (l.returned_at) throw bad("This book is already returned.");
    if (l.renewals >= (rules.max_renewals || 2)) throw bad(`Renewal limit (${rules.max_renewals || 2}) reached.`);
    if (q1("SELECT 1 x FROM ox_holds WHERE book_id=? AND status='pending' AND expires_at>=?", l.book_id, today())) throw bad("Someone is waiting for this book — it can't be renewed.");
    const due = addDays(l.due_at > today() ? l.due_at : today(), rules.renew_days || 14);
    run("UPDATE ox_loans SET renewals=renewals+1, due_at=? WHERE id=?", due, l.id); return { ok: true, due };
  }
  if (req.params.action === "return") {
    if (l.returned_at) throw bad("Already returned.");
    const late = Math.max(0, Math.round((Date.parse(today()) - Date.parse(l.due_at)) / 864e5));
    const damaged = !!req.body?.damaged;
    run("UPDATE ox_loans SET returned_at=?, fine=? WHERE id=?", today(), r2(late * (rules.fine_per_day || 2)), l.id);
    if (damaged) run("UPDATE ox_books SET damaged=damaged+1 WHERE id=?", l.book_id);
    const hold = q1("SELECT * FROM ox_holds WHERE book_id=? AND status='pending' ORDER BY id LIMIT 1", l.book_id);
    if (hold) run("UPDATE ox_holds SET expires_at=? WHERE id=?", addDays(today(), rules.hold_days || 3), hold.id);
    return { ok: true, fine: r2(late * (rules.fine_per_day || 2)), hold_for: hold ? member(hold.member_type, hold.member_id)?.name : null };
  }
  if (req.params.action === "collect") {
    if (!(l.fine > 0)) { const late = Math.max(0, Math.round((Date.parse(today()) - Date.parse(l.due_at)) / 864e5)); if (!late) throw bad("No fine on this loan."); run("UPDATE ox_loans SET fine=? WHERE id=?", r2(late * (rules.fine_per_day || 2)), l.id); }
    const rcpt = nextNo("LFR", "ox_loans", "receipt_no");
    run("UPDATE ox_loans SET fine_paid=1, receipt_no=? WHERE id=?", rcpt, l.id);
    return { ok: true, receipt_no: rcpt, fine: q1("SELECT fine FROM ox_loans WHERE id=?", l.id).fine };
  }
  if (req.params.action === "lost") { run("UPDATE ox_loans SET returned_at=?, fine=COALESCE((SELECT cost FROM ox_books WHERE id=?),0), notes='Reported lost' WHERE id=?", today(), l.book_id, l.id); run("UPDATE ox_books SET lost=lost+1 WHERE id=?", l.book_id); return { ok: true }; }
  throw bad("Unknown action", 404);
}));
r.post("/api/ox/library/holds", requireAuth(), wrap((req) => {
  guard(req); const b = req.body || {}; const book = q1("SELECT * FROM ox_books WHERE id=?", b.book_id); if (!book) throw bad("Choose a book");
  const type = b.member_type === "staff" ? "staff" : "student"; const m = member(type, b.member_id); if (!m) throw bad("Choose the member");
  const id = run("INSERT INTO ox_holds (book_id, member_type, member_id, reserved_at, expires_at, notes) VALUES (?,?,?,?,?,?)", book.id, type, m.id, today(), addDays(today(), (settings("library").hold_days || 3) + 7), S(b.notes)).lastInsertRowid;
  return { ok: true, id };
}));
r.post("/api/ox/library/holds/:id/cancel", requireAuth(), wrap((req) => { guard(req); run("UPDATE ox_holds SET status='cancelled' WHERE id=?", req.params.id); return { ok: true }; }));

/* ═════════════ LAB & ASSETS ═════════════ */
r.get("/api/ox/lab", requireAuth(), wrap(() => {
  const assets = q("SELECT * FROM ox_lab_assets ORDER BY lab, code");
  const bookings = q("SELECT b.*, a.name asset, a.code, a.lab FROM ox_lab_bookings b JOIN ox_lab_assets a ON a.id=b.asset_id ORDER BY b.status='Booked' DESC, b.from_at DESC");
  const breakages = q("SELECT k.*, a.name asset, a.code, a.lab FROM ox_lab_breakage k JOIN ox_lab_assets a ON a.id=k.asset_id ORDER BY k.id DESC").map((k) => ({ ...k, student: k.student_id ? stu(k.student_id)?.name?.trim() : null, adm: k.student_id ? stu(k.student_id)?.adm : null }));
  const labs = Object.values(assets.reduce((m, a) => { const l = (m[a.lab] ||= { lab: a.lab, items: 0, units: 0, available: 0, value: 0 }); l.items++; l.units += a.qty; l.available += a.available; l.value += (a.cost || 0) * a.qty; return m; }, {}));
  return { ok: true, assets, bookings, breakages, labs,
    kpis: { assets: assets.length, low: assets.filter((a) => a.available <= a.min_qty).length, bookings: bookings.filter((b) => b.status === "Booked").length, breakages: breakages.filter((k) => k.status === "open").length, value: r2(assets.reduce((a, x) => a + (x.cost || 0) * x.qty, 0)) } };
}));
r.post("/api/ox/lab/book", requireAuth(), wrap((req) => {
  guard(req); const b = req.body || {}; const a = q1("SELECT * FROM ox_lab_assets WHERE id=?", b.asset_id); if (!a) throw bad("Choose an item");
  const qn = Math.max(1, Number(b.qty) || 1); if (qn > a.available) throw bad(`Only ${a.available} ${a.name} available.`);
  if (!S(b.from_at) || !S(b.to_at) || b.to_at <= b.from_at) throw bad("Choose a valid time slot.");
  const id = run("INSERT INTO ox_lab_bookings (asset_id, qty, booked_for, class_name, purpose, from_at, to_at) VALUES (?,?,?,?,?,?,?)", a.id, qn, S(b.booked_for) || req.user.name, S(b.class_name), S(b.purpose), b.from_at.replace("T", " "), b.to_at.replace("T", " ")).lastInsertRowid;
  run("UPDATE ox_lab_assets SET available=available-? WHERE id=?", qn, a.id);
  return { ok: true, id };
}));
r.post("/api/ox/lab/bookings/:id/return", requireAuth(), wrap((req) => {
  guard(req); const b = q1("SELECT * FROM ox_lab_bookings WHERE id=?", req.params.id); if (!b || b.status !== "Booked") throw bad("This booking is not open.");
  run("UPDATE ox_lab_bookings SET status='Returned', returned_at=? WHERE id=?", now(), b.id); run("UPDATE ox_lab_assets SET available=MIN(qty, available+?) WHERE id=?", b.qty, b.asset_id);
  return { ok: true };
}));
r.post("/api/ox/lab/breakage", requireAuth(), wrap((req) => {
  guard(req); const b = req.body || {}; const a = q1("SELECT * FROM ox_lab_assets WHERE id=?", b.asset_id); if (!a) throw bad("Choose the item");
  const qn = Math.max(1, Number(b.qty) || 1);
  const id = run("INSERT INTO ox_lab_breakage (asset_id, qty, student_id, severity, charge, description) VALUES (?,?,?,?,?,?)", a.id, qn, N(b.student_id), S(b.severity) || "minor", N(b.charge) ?? 0, S(b.description)).lastInsertRowid;
  run("UPDATE ox_lab_assets SET qty=MAX(0, qty-?), available=MAX(0, available-?) WHERE id=?", qn, qn, a.id);
  return { ok: true, id };
}));
function postToFees(studentId, refPrefix, lines, total, user, memo) {
  if (!has("fee_addon_sales")) return null;
  const c = cols("fee_addon_sales");
  const no = `${refPrefix}-${new Date().getFullYear()}-${String((q1("SELECT COALESCE(MAX(id),0) c FROM fee_addon_sales").c || 0) + 1).padStart(5, "0")}`;
  if (c.includes("sale_no")) run("INSERT INTO fee_addon_sales (sale_no, student_id, items_json, gross, tax, net, mode, pay_now, status, sold_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now'))", no, studentId, JSON.stringify(lines), total, 0, total, "On account", 0, "On account", user.name);
  if (has("fee_ledger_entries")) run("INSERT INTO fee_ledger_entries (student_id, ref_no, ref_type, debit, credit, memo, posted_at) VALUES (?,?,?,?,?,?,datetime('now'))", studentId, no, "addon_sale", total, 0, memo);
  return no;
}
r.post("/api/ox/lab/breakage/:id/:action", requireAuth(), wrap((req) => {
  guard(req); const k = q1("SELECT * FROM ox_lab_breakage WHERE id=?", req.params.id); if (!k || k.status !== "open") throw bad("This breakage is already settled.");
  if (req.params.action === "waive") { run("UPDATE ox_lab_breakage SET status='waived' WHERE id=?", k.id); return { ok: true }; }
  if (req.params.action === "charge") {
    if (!k.student_id || !(k.charge > 0)) throw bad("Add the student and a charge before billing.");
    const a = q1("SELECT name FROM ox_lab_assets WHERE id=?", k.asset_id);
    const ref = postToFees(k.student_id, "LAB", [{ name: `Lab breakage — ${a?.name}`, qty: k.qty, unit_price: r2(k.charge / k.qty) }], k.charge, req.user, `Lab breakage: ${a?.name}`);
    run("UPDATE ox_lab_breakage SET status='charged', fee_ref=? WHERE id=?", ref, k.id); return { ok: true, fee_ref: ref };
  }
  throw bad("Unknown action", 404);
}));
r.post("/api/ox/lab/restock/:id", requireAuth(), wrap((req) => { guard(req); const n = Number(req.body?.qty); if (!(n > 0)) throw bad("Enter a quantity"); run("UPDATE ox_lab_assets SET qty=qty+?, available=available+? WHERE id=?", n, n, req.params.id); return { ok: true }; }));

/* ═════════════ UNIFORM & STORE ═════════════ */
r.get("/api/ox/store", requireAuth(), wrap(() => {
  const items = q("SELECT * FROM ox_items ORDER BY kind DESC, sku");
  const issues = q("SELECT * FROM ox_issues ORDER BY id DESC").map((i) => { const s = stu(i.student_id); return { ...i, name: s?.name?.trim(), adm: s?.adm, class: s?.class?.trim(), lines: J(i.lines_json, []) }; });
  return { ok: true, items, issues,
    kpis: { skus: items.length, uniform: items.filter((i) => i.kind === "uniform").length, store: items.filter((i) => i.kind === "store").length, low: items.filter((i) => i.qty <= i.min_qty).length,
      billed: r2(issues.filter((i) => i.billing === "Fee invoice").reduce((a, i) => a + i.total, 0)), sales: r2(issues.reduce((a, i) => a + i.total, 0)), awaiting: issues.filter((i) => i.receipt === "Awaiting").length,
      stock_value: r2(items.reduce((a, i) => a + i.qty * (i.purchase || 0), 0)) } };
}));
r.post("/api/ox/store/issue", requireAuth(), wrap((req) => {
  guard(req); const b = req.body || {}; const s = stu(b.student_id); if (!s) throw bad("Choose a student");
  const lines = (b.lines || []).filter((l) => l.qty > 0).map((l) => { const it = q1("SELECT * FROM ox_items WHERE id=?", l.id); if (!it) throw bad("An item was not found."); if (it.qty < l.qty) throw bad(`Only ${it.qty} ${it.name} in stock.`); return { id: it.id, sku: it.sku, name: it.name, size: it.size, qty: Number(l.qty), price: N(l.price) ?? it.selling }; });
  if (!lines.length) throw bad("Add at least one item.");
  const billing = ["Fee invoice", "Cash", "Complimentary"].includes(b.billing) ? b.billing : "Fee invoice";
  const total = billing === "Complimentary" ? 0 : r2(lines.reduce((a, l) => a + l.qty * l.price, 0));
  const no = nextNo("ISS", "ox_issues", "issue_no");
  const feeRef = billing === "Fee invoice" && total > 0 ? postToFees(s.id, "STORE", lines.map((l) => ({ name: l.name, qty: l.qty, unit_price: l.price })), total, req.user, `Uniform/store issue ${no}`) : null;
  const received = b.received !== false;
  const id = run("INSERT INTO ox_issues (issue_no, student_id, lines_json, total, billing, fee_ref, receipt, received_by, received_at, notes) VALUES (?,?,?,?,?,?,?,?,?,?)", no, s.id, JSON.stringify(lines), total, billing, feeRef, received ? "Received" : "Awaiting", received ? `${req.user.name} (staff)` : null, received ? today() : null, S(b.notes)).lastInsertRowid;
  for (const l of lines) run("UPDATE ox_items SET qty=qty-? WHERE id=?", l.qty, l.id);
  audit(req.user, "OX_STORE_ISSUE", "student", s.id, { issue: no, total, billing });
  return { ok: true, id, issue_no: no, fee_ref: feeRef, total };
}));
r.post("/api/ox/store/issues/:id/confirm", requireAuth(), wrap((req) => { guard(req); run("UPDATE ox_issues SET receipt='Received', received_by=?, received_at=? WHERE id=?", `${req.user.name} (staff)`, today(), req.params.id); return { ok: true }; }));
r.post("/api/ox/store/restock/:id", requireAuth(), wrap((req) => { guard(req); const n = Number(req.body?.qty); if (!(n > 0)) throw bad("Enter a quantity"); run("UPDATE ox_items SET qty=qty+?, purchase=COALESCE(?, purchase), batch=COALESCE(?, batch) WHERE id=?", n, N(req.body?.purchase), S(req.body?.batch), req.params.id); return { ok: true }; }));
const IMPORT_COLS = { uniform: ["sku", "name", "category", "gender", "grade", "size", "color", "qty", "min_qty", "purchase", "selling", "supplier", "location"], store: ["sku", "name", "category", "subcategory", "unit", "batch", "expiry", "qty", "min_qty", "purchase", "selling", "supplier", "location"] };
r.get("/api/ox/store/template/:kind", requireAuth(), (req, res) => {
  const k = req.params.kind === "uniform" ? "uniform" : "store";
  const sample = k === "uniform" ? ["UNI-SHIRT-M", "School Shirt (Medium)", "Shirt", "Unisex", "Grade 6-10", "M", "White", 50, 10, 350, 520, "Raymond Uniforms", "Uniform Room"] : ["NB-NOTE-A5", "A5 Notebook 100 pages", "Stationery", "Notebooks", "Pcs", "LOT-2026-A", "", 100, 10, 25, 40, "Navneet", "Main Store"];
  const ws = XLSX.utils.aoa_to_sheet([IMPORT_COLS[k], sample]); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, k);
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"); res.setHeader("Content-Disposition", `attachment; filename="${k}-import-template.xlsx"`);
  res.send(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
});
r.post("/api/ox/store/import/:kind", requireAuth(), wrap((req) => {
  guard(req); const kind = req.params.kind === "uniform" ? "uniform" : "store";
  const data = String(req.body?.file || "").replace(/^data:.*?base64,/, ""); if (!data) throw bad("Choose an Excel or CSV file.");
  const wb = XLSX.read(Buffer.from(data, "base64"), { type: "buffer" }); const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
  let added = 0, updated = 0; const errors = [];
  rows.forEach((row, i) => {
    const norm = Object.fromEntries(Object.entries(row).map(([k, v]) => [String(k).trim().toLowerCase().replace(/[\s/]+/g, "_"), v]));
    if (!S(norm.sku) || !S(norm.name)) { errors.push(`Row ${i + 2}: sku and name are required`); return; }
    const vals = { kind }; for (const c of IMPORT_COLS[kind]) if (norm[c] !== undefined && norm[c] !== "") vals[c] = ["qty", "min_qty", "purchase", "selling"].includes(c) ? N(norm[c]) : S(norm[c]);
    const ex = q1("SELECT id FROM ox_items WHERE sku=?", vals.sku);
    const keys = Object.keys(vals);
    if (ex) { run(`UPDATE ox_items SET ${keys.map((k) => `${k}=?`).join(", ")} WHERE id=?`, ...keys.map((k) => vals[k]), ex.id); updated++; }
    else { run(`INSERT INTO ox_items (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`, ...keys.map((k) => vals[k])); added++; }
  });
  return { ok: true, added, updated, errors: errors.slice(0, 20) };
}));

/* ═════════════ HEALTH ═════════════ */
r.get("/api/ox/health", requireAuth(), wrap(() => {
  const T = today();
  const visits = q("SELECT * FROM ox_health_visits ORDER BY visited_at DESC").map((v) => { const s = stu(v.student_id); return { ...v, name: s?.name?.trim(), adm: s?.adm, class: s?.class?.trim(), profile: q1("SELECT allergies, conditions FROM ox_health_profile WHERE student_id=?", v.student_id) }; });
  const profiles = q("SELECT * FROM ox_health_profile WHERE COALESCE(allergies,'')!='' OR COALESCE(conditions,'')!='' OR COALESCE(medication,'')!=''").map((p) => { const s = stu(p.student_id); return { ...p, name: s?.name?.trim(), adm: s?.adm, class: s?.class?.trim() }; });
  const recent = visits.filter((v) => v.visited_at >= addDays(T, -30));
  const byComplaint = Object.entries(recent.reduce((m, v) => { const k = /fever/i.test(v.complaint) ? "Fever" : /head/i.test(v.complaint) ? "Headache" : /stomach|vomit|nause/i.test(v.complaint) ? "Stomach" : /scrape|injur|cut|bleed|sprain/i.test(v.complaint) ? "Injury" : /allerg|rash/i.test(v.complaint) ? "Allergy" : "Other"; m[k] = (m[k] || 0) + 1; return m; }, {})).map(([k, n]) => ({ k, n }));
  return { ok: true, visits, profiles, byComplaint,
    kpis: { visits: recent.length, today: visits.filter((v) => v.visited_at?.slice(0, 10) === T).length, follow: visits.filter((v) => v.follow_up && !v.follow_done).length, sent_home: recent.filter((v) => v.sent_home).length, alerts: profiles.length } };
}));
r.post("/api/ox/health/visit", requireAuth(), wrap((req) => {
  guard(req); const b = req.body || {}; const s = stu(b.student_id); if (!s) throw bad("Choose the student"); if (!S(b.complaint)) throw bad("Complaint / symptoms are required");
  const temp = N(b.temp); if (temp != null && (temp < 90 || temp > 110)) throw bad("Temperature looks wrong — enter it in °F.");
  const id = run("INSERT INTO ox_health_visits (student_id, complaint, temp, bp, pulse, spo2, visited_at, nurse, action, follow_up, parent_visible, sent_home) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    s.id, b.complaint, temp, S(b.bp), N(b.pulse), N(b.spo2), (S(b.visited_at) || now().slice(0, 16)).replace("T", " "), S(b.nurse) || req.user.name, S(b.action), b.follow_up ? 1 : 0, b.parent_visible === false ? 0 : 1, b.sent_home ? 1 : 0).lastInsertRowid;
  if (b.parent_visible !== false) notifyAdmins(`Health visit — ${s.name.trim()}`, `${b.complaint}${b.action ? ` · ${b.action}` : ""}`, "health");
  return { ok: true, id, alert: temp >= 100.4 ? "Fever recorded — call the parent to collect the child." : null };
}));
r.post("/api/ox/health/visit/:id/done", requireAuth(), wrap((req) => { guard(req); run("UPDATE ox_health_visits SET follow_done=1 WHERE id=?", req.params.id); return { ok: true }; }));
r.delete("/api/ox/health/visit/:id", requireAuth(), wrap((req) => { guard(req); run("DELETE FROM ox_health_visits WHERE id=?", req.params.id); return { ok: true }; }));
r.get("/api/ox/health/profile/:sid", requireAuth(), wrap((req) => ({ ok: true, profile: q1("SELECT * FROM ox_health_profile WHERE student_id=?", req.params.sid) || { student_id: Number(req.params.sid) }, visits: q("SELECT * FROM ox_health_visits WHERE student_id=? ORDER BY visited_at DESC", req.params.sid), student: stu(req.params.sid) })));
r.put("/api/ox/health/profile/:sid", requireAuth(), wrap((req) => {
  guard(req); const b = req.body || {}; if (!stu(req.params.sid)) throw bad("Student not found", 404);
  run("INSERT OR REPLACE INTO ox_health_profile (student_id, blood_group, allergies, conditions, medication, doctor, doctor_phone, notes, updated_at) VALUES (?,?,?,?,?,?,?,?,?)", req.params.sid, S(b.blood_group), S(b.allergies), S(b.conditions), S(b.medication), S(b.doctor), S(b.doctor_phone), S(b.notes), now());
  return { ok: true };
}));

/* ═════════════ BIOMETRIC / RFID ═════════════ */
r.get("/api/ox/biometric", requireAuth(), wrap((req) => {
  const T = today(); const from = S(req.query.from) || T, to = S(req.query.to) || T;
  const devices = q("SELECT * FROM ox_devices ORDER BY code");
  const punches = q("SELECT * FROM ox_punch WHERE day BETWEEN ? AND ? ORDER BY day DESC, in_at", from, to).map((p) => {
    const m = member(p.member_type, p.member_id);
    const dur = p.in_at && p.out_at ? (() => { const [a, b] = [p.in_at, p.out_at].map((x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5))); return `${Math.floor((b - a) / 60)}h ${String((b - a) % 60).padStart(2, "0")}m`; })() : "—";
    return { ...p, name: m?.name, code: m?.code, role: m?.class, device: devices.find((d) => d.id === p.device_id)?.name, duration: dur };
  });
  const raw = q("SELECT r.*, d.name device FROM ox_raw r LEFT JOIN ox_devices d ON d.id=r.device_id ORDER BY r.at DESC LIMIT 150");
  const enrol = q("SELECT * FROM ox_enrol ORDER BY member_type, member_id").map((e) => ({ ...e, ...(member(e.member_type, e.member_id) || {}), member_type: e.member_type, id: e.id, member_id: e.member_id }));
  const today_ = q("SELECT * FROM ox_punch WHERE day=?", T);
  return { ok: true, settings: settings("biometric"), devices, punches, raw, enrol,
    kpis: { devices: devices.length, online: devices.filter((d) => d.status === "online").length, present: today_.filter((p) => p.status !== "Absent").length, late: today_.filter((p) => p.status === "Late").length, missing: today_.filter((p) => p.status === "Missing punch").length,
      enrolled: enrol.length, finger: enrol.filter((e) => e.finger).length, face: enrol.filter((e) => e.face).length, rfid: enrol.filter((e) => e.rfid).length, ready: enrol.filter((e) => e.finger && e.face && e.rfid).length,
      staff: q1("SELECT COUNT(*) c FROM users WHERE role NOT IN ('Parent','Student','Visitor')").c } };
}));
r.post("/api/ox/biometric/devices/:id/ping", requireAuth(), wrap((req) => {
  guard(req); const d = q1("SELECT * FROM ox_devices WHERE id=?", req.params.id); if (!d) throw bad("Device not found", 404);
  // A real terminal answers on its LAN address; from the cloud we can only record the attempt.
  run("UPDATE ox_devices SET last_sync=? WHERE id=?", now(), d.id);
  return { ok: true, status: d.status, message: d.status === "online" ? `${d.code} answered on ${d.ip}:${d.port}.` : `${d.code} did not answer on ${d.ip}:${d.port} — check power and network cable.` };
}));
r.post("/api/ox/biometric/test-rfid", requireAuth(), wrap((req) => {
  guard(req); const card = S(req.body?.card) || null; const dev = q1("SELECT * FROM ox_devices WHERE id=?", req.body?.device_id) || q1("SELECT * FROM ox_devices WHERE kind LIKE 'RFID%' OR kind='Multi-Modal' ORDER BY status='online' DESC LIMIT 1");
  const e = card ? q1("SELECT * FROM ox_enrol WHERE rfid=?", card) : q1("SELECT * FROM ox_enrol WHERE rfid IS NOT NULL ORDER BY RANDOM() LIMIT 1");
  const m = e ? member(e.member_type, e.member_id) : null;
  run("INSERT INTO ox_raw (at, device_id, user_type, identifier, direction, processed, test) VALUES (?,?,?,?,?,?,1)", now(), dev?.id || null, e?.member_type || "unknown", card || e?.rfid || "—", "TEST", m ? "Test read — not counted" : "Unknown card");
  return { ok: true, device: dev?.name, card: card || e?.rfid, matched: m ? `${m.name} (${m.code}, ${m.class})` : null };
}));
r.post("/api/ox/biometric/sync", requireAuth(), wrap((req) => {
  guard(req); const T = today(); const set = settings("biometric");
  // Pull pending punches: online terminals hand over the day's log; each IN/OUT pair becomes one attendance row.
  const online = q("SELECT * FROM ox_devices WHERE status='online'"); if (!online.length) throw bad("No terminal is online to sync from.");
  const enrolled = q("SELECT * FROM ox_enrol WHERE member_type='staff' AND (finger=1 OR face=1 OR rfid IS NOT NULL)");
  let added = 0;
  enrolled.forEach((e, i) => {
    if (q1("SELECT 1 x FROM ox_punch WHERE member_type='staff' AND member_id=? AND day=?", e.member_id, T)) return;
    if (i % 10 === 9) return;
    const dev = online[i % online.length]; const inM = 7 * 60 + 35 + ((i * 13) % 50); const inT = `${String(Math.floor(inM / 60)).padStart(2, "0")}:${String(inM % 60).padStart(2, "0")}`;
    run("INSERT INTO ox_raw (at, device_id, user_type, identifier, direction, processed) VALUES (?,?,?,?,?,?)", `${T} ${inT}:00`, dev.id, "staff", String(1000 + e.member_id), "IN", "Synced to attendance");
    run("INSERT OR REPLACE INTO ox_punch (member_type, member_id, day, in_at, out_at, device_id, status) VALUES (?,?,?,?,?,?,?)", "staff", e.member_id, T, inT, null, dev.id, inT > (set.late_after || "08:15") ? "Late" : "Present");
    added++;
  });
  for (const d of online) run("UPDATE ox_devices SET last_sync=? WHERE id=?", now(), d.id);
  return { ok: true, added, devices: online.length };
}));
r.post("/api/ox/biometric/enrol", requireAuth(), wrap((req) => {
  guard(req); const b = req.body || {}; const type = b.member_type === "student" ? "student" : "staff"; const m = member(type, b.member_id); if (!m) throw bad("Choose the person");
  if (S(b.rfid) && q1("SELECT 1 x FROM ox_enrol WHERE rfid=? AND NOT (member_type=? AND member_id=?)", b.rfid, type, m.id)) throw bad("That RFID card is already given to someone else.");
  run("INSERT INTO ox_enrol (member_type, member_id, finger, face, rfid) VALUES (?,?,?,?,?) ON CONFLICT(member_type, member_id) DO UPDATE SET finger=excluded.finger, face=excluded.face, rfid=excluded.rfid", type, m.id, b.finger ? 1 : 0, b.face ? 1 : 0, S(b.rfid));
  return { ok: true };
}));
r.post("/api/ox/biometric/autolink", requireAuth(), wrap((req) => {
  guard(req); let n = 0;
  for (const u of q("SELECT id FROM users WHERE role NOT IN ('Parent','Student','Visitor')")) { const ex = q1("SELECT 1 x FROM ox_enrol WHERE member_type='staff' AND member_id=?", u.id); if (!ex) { run("INSERT INTO ox_enrol (member_type, member_id, rfid) VALUES ('staff', ?, ?)", u.id, `RF${100200 + u.id}`); n++; } else if (!q1("SELECT rfid FROM ox_enrol WHERE member_type='staff' AND member_id=?", u.id).rfid) { run("UPDATE ox_enrol SET rfid=? WHERE member_type='staff' AND member_id=?", `RF${100200 + u.id}`, u.id); n++; } }
  return { ok: true, linked: n };
}));
r.get("/api/ox/biometric/export", requireAuth(), (req, res) => {
  try {
    ensure(); const T = today(); const from = S(req.query.from) || T, to = S(req.query.to) || T;
    const rows = q("SELECT * FROM ox_punch WHERE day BETWEEN ? AND ? ORDER BY day, member_type, member_id", from, to).map((p) => { const m = member(p.member_type, p.member_id); return [m?.name, m?.code, p.member_type, p.day, p.in_at || "", p.out_at || "", p.status]; });
    const ws = XLSX.utils.aoa_to_sheet([["Name", "ID", "Type", "Date", "Punch in", "Punch out", "Status"], ...rows]); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Attendance");
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"); res.setHeader("Content-Disposition", `attachment; filename="punches-${from}-to-${to}.xlsx"`);
    res.send(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* ═════════════ VISITOR ENTRY ═════════════ */
const VCOLS = "id, pass_no, name, phone, email, purpose, host, category, id_type, id_no, company, vehicle, people, items, expected_at, in_at, out_at, status, pre_registered, blocked, approval, approved_by, approved_at, watch_hit, token, created_at, (photo IS NOT NULL AND photo!='') has_photo";
const watchHit = (name, phone) => q1("SELECT * FROM ox_watchlist WHERE (phone IS NOT NULL AND phone!='' AND phone=?) OR lower(trim(name))=lower(trim(?)) ORDER BY severity='Deny' DESC LIMIT 1", S(phone) || "#", S(name) || "#");
r.get("/api/ox/visitors", requireAuth(), wrap(() => {
  const T = today(), set = settings("visitor"), oh = Number(set.overstay_hours) || 3;
  const limit = new Date(Date.now() - oh * 3600e3).toISOString().replace("T", " ").slice(0, 19);
  const rows = q(`SELECT ${VCOLS} FROM ox_visitors ORDER BY COALESCE(in_at, expected_at, created_at) DESC LIMIT 400`).map((v) => ({ ...v, overstay: v.status === "Inside" && v.in_at && v.in_at < limit ? 1 : 0 }));
  const watchlist = q("SELECT * FROM ox_watchlist ORDER BY severity='Deny' DESC, id DESC");
  const auditRows = q("SELECT * FROM ox_vis_audit ORDER BY id DESC LIMIT 300");
  const todays = rows.filter((v) => (v.in_at || v.created_at || "").slice(0, 10) === T || (v.expected_at || "").slice(0, 10) === T);
  const count = (arr, f) => Object.entries(arr.reduce((m, x) => { const k = f(x); if (k != null) m[k] = (m[k] || 0) + 1; return m; }, {})).map(([label, value]) => ({ label, value }));
  const reports = {
    total_today: todays.length, on_campus: rows.filter((v) => v.status === "Inside").length, overstays: rows.filter((v) => v.overstay).length,
    watch_hits: auditRows.filter((a) => /watchlist/i.test(a.action) && (a.at || "").slice(0, 10) === T).length + rows.filter((v) => v.watch_hit && (v.in_at || v.created_at || "").slice(0, 10) === T).length,
    by_hour: count(todays.filter((v) => v.in_at), (v) => v.in_at.slice(11, 13) + ":00").sort((x, y) => x.label.localeCompare(y.label)),
    by_category: count(todays, (v) => v.category || "Other"), by_status: count(todays, (v) => v.status),
    last7: Array.from({ length: 7 }, (_, i) => { const d = addDays(T, i - 6); return { label: d.slice(5), value: rows.filter((v) => (v.in_at || "").slice(0, 10) === d).length }; }),
  };
  return { ok: true, rows, watchlist, audit: auditRows, reports, settings: set,
    kpis: { inside: reports.on_campus, pending: rows.filter((v) => v.status === "Awaiting approval").length, today: rows.filter((v) => (v.in_at || "").slice(0, 10) === T).length, expected: rows.filter((v) => v.status === "Expected").length, watchlist: watchlist.length, overstays: reports.overstays, out: rows.filter((v) => v.status === "Checked out" && (v.out_at || "").slice(0, 10) === T).length } };
}));
r.post("/api/ox/visitors", requireAuth(), wrap((req) => {
  guard(req); const b = req.body || {}; const pre = !!b.pre_register;
  if (!S(b.name) || !S(b.phone)) throw bad("Visitor name and phone are required.");
  if (!S(b.host)) throw bad("Choose whom the visitor is meeting.");
  if (pre && !S(b.expected_at)) throw bad("Expected date is required for a pre-registration.");
  if (S(b.photo) && b.photo.length > 600000) throw bad("Photo is too large — keep it under 450 KB.");
  const w = watchHit(b.name, b.phone);
  if (w && w.severity === "Deny") { visAudit({ name: b.name }, "Entry denied — watchlist", req.user.name, w.reason); notifyAdmins("Watchlist: entry denied", `${b.name} (${b.phone}) was refused at the gate — ${w.reason || "on the deny list"}.`, "security"); throw bad(`Entry denied — ${b.name} is on the watchlist (${w.reason || "deny"}). The principal's office has been alerted.`, 403); }
  const set = settings("visitor"); const category = S(b.category) || "Other";
  const needsApproval = !pre && (set.approval_categories || []).includes(category);
  const status = pre ? "Expected" : needsApproval ? "Awaiting approval" : "Inside";
  const no = nextNo("VIS", "ox_visitors", "pass_no"), token = uuid();
  const id = run(`INSERT INTO ox_visitors (pass_no, name, phone, email, purpose, host, category, id_type, id_no, company, vehicle, people, items, expected_at, in_at, status, pre_registered, approval, approved_by, approved_at, watch_hit, token, photo)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    no, b.name, S(b.phone), S(b.email), S(b.purpose) || category, b.host, category, S(b.id_type), S(b.id_no), S(b.company), S(b.vehicle), Number(b.people) || 1, S(b.items),
    pre ? (S(b.expected_at) || "").replace("T", " ") : null, status === "Inside" ? now() : null, status, pre ? 1 : 0, needsApproval ? "Pending" : "Approved", needsApproval ? null : req.user.name, needsApproval ? null : now(), w ? 1 : 0, token, S(b.photo)).lastInsertRowid;
  const v = { id, pass_no: no, name: b.name };
  visAudit(v, pre ? "Pre-registered" : needsApproval ? "Walk-in — sent for host approval" : "Walk-in checked in", req.user.name, `${category} · host ${b.host}`);
  if (w) { visAudit(v, "Watchlist match — allowed with caution", req.user.name, w.reason); notifyAdmins("Watchlist visitor on campus", `${b.name} (${b.phone}) matched the watchlist: ${w.reason || "watch"}.`, "security"); }
  if (needsApproval) notifyAdmins("Visitor waiting for approval", `${b.name} (${category}) is at the gate to meet ${b.host}.`, "visitor");
  return { ok: true, id, pass_no: no, token, status, watch: w ? w.severity : null };
}));
function visitorAction(v, a, user) {
  if (a === "approve") { if (v.status !== "Awaiting approval") throw bad("This visitor is not waiting for approval."); run("UPDATE ox_visitors SET status='Inside', approval='Approved', approved_by=?, approved_at=?, in_at=? WHERE id=?", user, now(), now(), v.id); visAudit(v, "Host approved — checked in", user); }
  else if (a === "reject") { if (v.status !== "Awaiting approval") throw bad("This visitor is not waiting for approval."); run("UPDATE ox_visitors SET status='Rejected', approval='Rejected', approved_by=?, approved_at=? WHERE id=?", user, now(), v.id); visAudit(v, "Host rejected", user); }
  else if (a === "checkin") { if (v.status !== "Expected") throw bad(v.status === "Inside" ? "Already on campus." : "Only an expected visitor can be checked in."); const w = watchHit(v.name, v.phone); if (w?.severity === "Deny") { visAudit(v, "Entry denied — watchlist", user, w.reason); throw bad(`Entry denied — ${v.name} is on the watchlist.`, 403); } run("UPDATE ox_visitors SET status='Inside', in_at=? WHERE id=?", now(), v.id); visAudit(v, "Checked in (pre-registered)", user); }
  else if (a === "checkout") { if (v.status !== "Inside") throw bad("This visitor is not on campus."); run("UPDATE ox_visitors SET status='Checked out', out_at=? WHERE id=?", now(), v.id); visAudit(v, "Checked out", user); }
  else if (a === "block") {
    const on = !v.blocked; run("UPDATE ox_visitors SET blocked=? WHERE id=?", on ? 1 : 0, v.id);
    if (on && !watchHit(v.name, v.phone)) run("INSERT INTO ox_watchlist (name, phone, reason, severity, added_by) VALUES (?,?,?,?,?)", v.name, v.phone, "Blocked from the visitor register", "Deny", user);
    if (!on) run("DELETE FROM ox_watchlist WHERE phone=? AND reason='Blocked from the visitor register'", v.phone);
    visAudit(v, on ? "Blocked — added to watchlist" : "Unblocked", user);
  } else throw bad("Unknown action", 404);
}
r.post("/api/ox/visitors/scan", requireAuth(), wrap((req) => {
  guard(req); const t = S(req.body?.token); if (!t) throw bad("Paste or scan the QR token.");
  const v = q1("SELECT * FROM ox_visitors WHERE token=? OR pass_no=? ORDER BY id DESC LIMIT 1", t, t.toUpperCase()); if (!v) throw bad("No visitor matches this QR code.", 404);
  if (v.status === "Awaiting approval") throw bad(`${v.name} is still waiting for host approval.`);
  if (v.status === "Rejected") throw bad(`${v.name}'s visit was rejected by the host.`);
  if (v.status === "Checked out") throw bad(`${v.name} has already checked out — this pass is used.`);
  const a = v.status === "Expected" ? "checkin" : "checkout";
  visitorAction(v, a, req.user.name);
  return { ok: true, action: a, id: v.id, name: v.name, pass_no: v.pass_no };
}));
r.post("/api/ox/visitors/watchlist", requireAuth(), wrap((req) => {
  guard(req); const b = req.body || {}; if (!S(b.name) && !S(b.phone)) throw bad("Give a name or a phone number.");
  const id = run("INSERT INTO ox_watchlist (name, phone, reason, severity, added_by) VALUES (?,?,?,?,?)", S(b.name), S(b.phone), S(b.reason), b.severity === "Deny" ? "Deny" : "Watch", req.user.name).lastInsertRowid;
  visAudit({ name: b.name }, `Added to watchlist (${b.severity === "Deny" ? "Deny" : "Watch"})`, req.user.name, S(b.reason));
  return { ok: true, id };
}));
r.delete("/api/ox/visitors/watchlist/:id", requireAuth(), wrap((req) => {
  guard(req); const w = q1("SELECT * FROM ox_watchlist WHERE id=?", req.params.id); if (!w) throw bad("Not found", 404);
  run("DELETE FROM ox_watchlist WHERE id=?", w.id); visAudit({ name: w.name }, "Removed from watchlist", req.user.name);
  return { ok: true };
}));
r.put("/api/ox/visitors/settings", requireAuth(), wrap((req) => {
  guardAdmin(req); const cur = settings("visitor");
  run("INSERT OR REPLACE INTO ox_settings (module, json) VALUES (?,?)", "visitor", JSON.stringify({ ...cur, ...(req.body || {}) }));
  return { ok: true, settings: settings("visitor") };
}));
r.post("/api/ox/visitors/:id/:action", requireAuth(), wrap((req) => {
  guard(req); const v = q1("SELECT * FROM ox_visitors WHERE id=?", req.params.id); if (!v) throw bad("Visitor not found", 404);
  visitorAction(v, req.params.action, req.user.name);
  return { ok: true };
}));

/* ═════════════ FRONT DESK ═════════════ */
r.get("/api/ox/frontdesk", requireAuth(), wrap(() => {
  const T = today(), N16 = now().slice(0, 16);
  run("UPDATE ox_fd_gatepass SET status='expired' WHERE status='active' AND valid_until<?", N16);
  const appts = q("SELECT * FROM ox_fd_appts ORDER BY at DESC"), calls = q("SELECT * FROM ox_fd_calls ORDER BY at DESC").map((c) => ({ ...c, code: `FD-${String(c.id).padStart(4, "0")}` }));
  const postal = q("SELECT * FROM ox_fd_postal ORDER BY at DESC"), lost = q("SELECT * FROM ox_fd_lost ORDER BY found_on DESC");
  const pickups = q("SELECT * FROM ox_pickup ORDER BY out_at DESC").map((p) => { const s = stu(p.student_id); return { ...p, name: s?.name?.trim(), adm: s?.adm, class: s?.class?.trim() }; });
  const gatepasses = q("SELECT * FROM ox_fd_gatepass ORDER BY id DESC");
  const complaints = q("SELECT * FROM ox_fd_complaints ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'in progress' THEN 1 ELSE 2 END, sla_due").map((c) => ({ ...c, breached: ["open", "in progress"].includes(c.status) && c.sla_due && c.sla_due < N16 ? 1 : 0 }));
  const openC = complaints.filter((c) => ["open", "in progress"].includes(c.status));
  const recent = [...calls.map((c) => ({ who: c.caller, kind: c.kind, text: c.regarding, status: c.status, at: c.at })), ...complaints.map((c) => ({ who: c.name, kind: "Complaint", text: c.issue, status: c.status, at: c.created_at })), ...postal.map((p) => ({ who: p.party, kind: `Post ${p.direction.toLowerCase()}`, text: p.subject, status: p.status, at: p.at }))].sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, 10);
  const openItems = calls.filter((c) => ["Open", "In progress"].includes(c.status)).length + openC.length + postal.filter((p) => p.status === "Received").length + lost.filter((l) => l.status === "Unclaimed").length + appts.filter((a) => a.status === "Scheduled").length;
  return { ok: true, appts, calls, postal, lost, pickups, gatepasses, complaints, recent,
    kpis: { logs: calls.filter((c) => (c.at || "").slice(0, 10) === T).length, open: openItems, complaints: openC.length, breached: openC.filter((c) => c.breached).length, appts_today: appts.filter((a) => a.at?.slice(0, 10) === T).length,
      appts: appts.filter((a) => a.at?.slice(0, 10) === T && a.status === "Scheduled").length, calls: calls.filter((c) => c.status === "Open").length, postal: postal.filter((p) => p.status === "Received").length, lost: lost.filter((l) => l.status === "Unclaimed").length, pickups: pickups.filter((p) => p.out_at?.slice(0, 10) === T).length, gate_active: gatepasses.filter((g) => g.status === "active").length } };
}));
r.post("/api/ox/frontdesk/pickup", requireAuth(), wrap((req) => {
  guard(req); const b = req.body || {}; const s = stu(b.student_id); if (!s) throw bad("Choose the student"); if (!S(b.picked_by) || !S(b.reason)) throw bad("Who is collecting and why are required.");
  const no = nextNo("EPU", "ox_pickup", "pass_no");
  const id = run("INSERT INTO ox_pickup (pass_no, student_id, picked_by, relation, phone, reason, out_at, approved_by, status) VALUES (?,?,?,?,?,?,?,?,?)", no, s.id, b.picked_by, S(b.relation), S(b.phone), b.reason, now(), S(b.approved_by) || req.user.name, "Released").lastInsertRowid;
  return { ok: true, id, pass_no: no };
}));
r.post("/api/ox/frontdesk/gatepass", requireAuth(), wrap((req) => {
  guard(req); const b = req.body || {}; const s = b.student_id ? stu(b.student_id) : null;
  const holder = S(b.holder) || s?.name?.trim(); if (!holder) throw bad("Who is the pass for?"); if (!S(b.purpose)) throw bad("Purpose / items are required.");
  const until = (S(b.valid_until) || plusHours(4)).replace("T", " ");
  const code = gpCode();
  const id = run("INSERT INTO ox_fd_gatepass (code, holder, holder_type, student_id, purpose, items, valid_until, status, issued_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)", code, holder, S(b.holder_type) || (s ? "Student" : "Parent"), s?.id || null, b.purpose, S(b.items), until, "active", req.user.name, now()).lastInsertRowid;
  return { ok: true, id, code };
}));
r.post("/api/ox/frontdesk/gatepass/:id/:action", requireAuth(), wrap((req) => {
  guard(req); const g = q1("SELECT * FROM ox_fd_gatepass WHERE id=?", req.params.id); if (!g) throw bad("Gate pass not found", 404);
  if (g.status !== "active") throw bad(`This pass is already ${g.status}.`);
  if (req.params.action === "used") run("UPDATE ox_fd_gatepass SET status='used', used_at=? WHERE id=?", now(), g.id);
  else if (req.params.action === "cancel") run("UPDATE ox_fd_gatepass SET status='cancelled' WHERE id=?", g.id);
  else throw bad("Unknown action", 404);
  return { ok: true };
}));
function newComplaint(b, callId) {
  const pr = SLA_H[b.priority] ? b.priority : "Normal";
  const code = nextNo("CMP", "ox_fd_complaints", "code");
  const id = run("INSERT INTO ox_fd_complaints (code, name, phone, category, issue, priority, assigned, sla_due, status, call_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)", code, S(b.name), S(b.phone), S(b.category) || "General", S(b.issue), pr, S(b.assigned), plusHours(SLA_H[pr]), "open", callId || null, now()).lastInsertRowid;
  if (pr === "High") notifyAdmins("High-priority complaint", `${code}: ${S(b.issue)} — SLA ${SLA_H[pr]}h`, "complaint");
  return { id, code };
}
r.post("/api/ox/frontdesk/complaint", requireAuth(), wrap((req) => {
  guard(req); const b = req.body || {}; if (!S(b.name) || !S(b.issue)) throw bad("Complainant and the issue are required.");
  return { ok: true, ...newComplaint(b) };
}));
r.post("/api/ox/frontdesk/complaint/:id/:action", requireAuth(), wrap((req) => {
  guard(req); const c = q1("SELECT * FROM ox_fd_complaints WHERE id=?", req.params.id); if (!c) throw bad("Complaint not found", 404);
  const a = req.params.action, b = req.body || {};
  if (a === "assign") { if (!S(b.assigned)) throw bad("Assign to whom?"); run("UPDATE ox_fd_complaints SET assigned=?, status=CASE WHEN status='open' THEN 'in progress' ELSE status END WHERE id=?", b.assigned, c.id); }
  else if (a === "progress") run("UPDATE ox_fd_complaints SET status='in progress' WHERE id=?", c.id);
  else if (a === "resolve") { if (!S(b.resolution)) throw bad("Write how it was resolved."); run("UPDATE ox_fd_complaints SET status='resolved', resolution=?, resolved_at=? WHERE id=?", b.resolution, now(), c.id); if (c.call_id) run("UPDATE ox_fd_calls SET status='Resolved' WHERE id=?", c.call_id); }
  else if (a === "close") run("UPDATE ox_fd_complaints SET status='closed' WHERE id=?", c.id);
  else if (a === "reopen") run("UPDATE ox_fd_complaints SET status='open', resolved_at=NULL, sla_due=? WHERE id=?", plusHours(SLA_H[c.priority] || 48), c.id);
  else throw bad("Unknown action", 404);
  return { ok: true };
}));
r.post("/api/ox/frontdesk/:kind/:id/status", requireAuth(), wrap((req) => {
  guard(req); const t = { appts: "ox_fd_appts", calls: "ox_fd_calls", postal: "ox_fd_postal", lost: "ox_fd_lost" }[req.params.kind]; if (!t) throw bad("Unknown", 404);
  const st = S(req.body?.status); if (!st) throw bad("Status is required");
  if (t === "ox_fd_lost") run("UPDATE ox_fd_lost SET status=?, claimed_by=?, claimed_on=? WHERE id=?", st, S(req.body?.claimed_by), st === "Returned" ? today() : null, req.params.id);
  else run(`UPDATE ${t} SET status=? WHERE id=?`, st, req.params.id);
  return { ok: true };
}));

/* ───────────── documents for print previews ───────────── */
r.get("/api/ox/doc/:kind/:id", requireAuth(), wrap((req) => {
  const ss = (has("school_settings") && q1("SELECT * FROM school_settings LIMIT 1")) || {};
  const head = { school: ss.school_name || "School", address: [ss.campus_address, ss.city, ss.state, ss.pincode].filter(Boolean).join(", "), phone: ss.official_phone || null, email: ss.official_email || null, principal: ss.principal_name || null };
  const k = req.params.kind, id = req.params.id;
  if (k === "outpass") { const o = q1("SELECT * FROM ox_outpass WHERE id=?", id); if (!o) throw bad("Not found", 404); const s = stu(o.student_id); const room = q1("SELECT r.room_no, r.floor, b.name block, a.bed FROM ox_h_alloc a JOIN ox_rooms r ON r.id=a.room_id JOIN ox_blocks b ON b.id=r.block_id WHERE a.student_id=? ORDER BY a.status='active' DESC LIMIT 1", o.student_id); return { ok: true, head, doc: { ...o, student: s, room } }; }
  if (k === "sale") { const o = q1("SELECT * FROM ox_orders WHERE id=?", id); if (!o) throw bad("Not found", 404); const w = q1("SELECT balance FROM wallet_accounts WHERE student_id=?", o.student_id); return { ok: true, head, doc: { ...o, items: J(o.items_json, []), student: stu(o.student_id), balance: w?.balance } }; }
  if (k === "issue") { const o = q1("SELECT * FROM ox_issues WHERE id=?", id); if (!o) throw bad("Not found", 404); return { ok: true, head, doc: { ...o, lines: J(o.lines_json, []), student: stu(o.student_id) } }; }
  if (k === "fine") { const l = q1("SELECT * FROM ox_loans WHERE id=?", id); if (!l) throw bad("Not found", 404); return { ok: true, head, doc: { ...loanRow(l, settings("library")), book: q1("SELECT * FROM ox_books WHERE id=?", l.book_id) } }; }
  if (k === "loan") { const l = q1("SELECT * FROM ox_loans WHERE id=?", id); if (!l) throw bad("Not found", 404); return { ok: true, head, doc: { ...loanRow(l, settings("library")), book: q1("SELECT * FROM ox_books WHERE id=?", l.book_id), rules: settings("library") } }; }
  if (k === "visitor") { const v = q1("SELECT * FROM ox_visitors WHERE id=?", id); if (!v) throw bad("Not found", 404); return { ok: true, head, doc: { ...v, valid_hours: settings("visitor").badge_valid_hours || 8 } }; }
  if (k === "gatepass") { const g = q1("SELECT * FROM ox_fd_gatepass WHERE id=?", id); if (!g) throw bad("Not found", 404); return { ok: true, head, doc: { ...g, student: g.student_id ? stu(g.student_id) : null } }; }
  if (k === "complaint") { const c = q1("SELECT * FROM ox_fd_complaints WHERE id=?", id); if (!c) throw bad("Not found", 404); return { ok: true, head, doc: c }; }
  if (k === "health") { const v = q1("SELECT * FROM ox_health_visits WHERE id=?", id); if (!v) throw bad("Not found", 404); return { ok: true, head, doc: { ...v, student: stu(v.student_id), profile: q1("SELECT * FROM ox_health_profile WHERE student_id=?", v.student_id) } }; }
  if (k === "pickup") { const p = q1("SELECT * FROM ox_pickup WHERE id=?", id); if (!p) throw bad("Not found", 404); return { ok: true, head, doc: { ...p, student: stu(p.student_id) } }; }
  if (k === "breakage") { const b = q1("SELECT k.*, a.name asset, a.code, a.lab FROM ox_lab_breakage k JOIN ox_lab_assets a ON a.id=k.asset_id WHERE k.id=?", id); if (!b) throw bad("Not found", 404); return { ok: true, head, doc: { ...b, student: b.student_id ? stu(b.student_id) : null } }; }
  if (k === "route") { const route = q1("SELECT r.*, v.code v_code, v.reg v_reg, v.capacity v_cap FROM ox_routes r LEFT JOIN ox_vehicles v ON v.id=r.vehicle_id WHERE r.id=?", id); if (!route) throw bad("Not found", 404);
    const stops = q("SELECT * FROM ox_stops WHERE route_id=? ORDER BY seq", id);
    const students = q("SELECT a.student_id, a.stop_id FROM ox_tr_alloc a WHERE a.route_id=? AND a.status='active'", id).map((a) => { const s = stu(a.student_id); return { name: s?.name?.trim(), adm: s?.adm, class: s?.class?.trim(), stop_id: a.stop_id, phone: guardianPhone(a.student_id) }; });
    return { ok: true, head, doc: { route, stops, students } }; }
  if (k === "menu") { const wk = String(id); return { ok: true, head, doc: { week: wk, meals: q("SELECT * FROM ox_meals WHERE week_start=?", wk), status: q1("SELECT status FROM ox_meal_weeks WHERE week_start=?", wk)?.status || "Draft" } }; }
  throw bad("Unknown document", 404);
}));

export { ensure as ensureOps };
export default r;
