// Edition 12 (§E6, Prompt M46): one Super Admin, several schools.
// Campuses belong to a school. In the kit the demo schools are BNR (two campuses, Bengaluru) and
// Bright Heritage, Ibadan (one campus, Nigeria); the product's tenant is Silver Oak High School
// (campuses 1 = HQ and 2 = North) and the Report Card Studio's demo school is Bright Heritage,
// which gets campus 3. The product's School Admin is the Super Admin (every campus); every other
// role reaches only the campuses of its own school, so "All" never mixes two schools' money.
import { all, get, run } from "./db.js";

export const SCHOOLS = {
  bnr: { id: "bnr", name: "Silver Oak High School", country: "IN" },
  ngb: { id: "ngb", name: "Bright Heritage Nursery & Primary School", country: "NG" },
};
export const SUPER_ROLE = "School Admin"; // the product's Super Admin ("all modules, all commands, all campuses")
const NGB_CAMPUS = { id: 3, code: "NGB", name: "Bright Heritage, Ibadan", address: "Off Ring Road, Challenge, Ibadan, Oyo State", school: "ngb" };

let ready = false;
/** Idempotent: the school column on campuses and users, the Bright Heritage campus, and the
 *  home school of the Nigerian demo accounts (created by the Report Card Studio seed). */
export function ensureSchools() {
  if (ready) return;
  const cols = all("PRAGMA table_info(campuses)").map((c) => c.name);
  if (!cols.includes("school")) run("ALTER TABLE campuses ADD COLUMN school TEXT DEFAULT 'bnr'");
  run("UPDATE campuses SET school='bnr' WHERE school IS NULL OR school=''");
  if (!get("SELECT 1 FROM campuses WHERE id=?", [NGB_CAMPUS.id])) {
    run("INSERT INTO campuses (id, code, name, address, school) VALUES (?,?,?,?,?)", [NGB_CAMPUS.id, NGB_CAMPUS.code, NGB_CAMPUS.name, NGB_CAMPUS.address, NGB_CAMPUS.school]);
  }
  const ucols = all("PRAGMA table_info(users)").map((c) => c.name);
  if (!ucols.includes("school")) run("ALTER TABLE users ADD COLUMN school TEXT DEFAULT 'bnr'");
  run("UPDATE users SET school='ngb' WHERE email LIKE '%@brightheritage.example' AND school IS NOT 'ngb'");
  ready = true;
}

/** The Studio has one school (rc_school, Bright Heritage): every class arm belongs to its campus.
 *  Called by the Edition 12 module once the rc_* tables exist. Returns how many rows moved. */
export function attachStudioToSchool() {
  try { return run("UPDATE rc_class SET campus_id=? WHERE campus_id IS NULL OR campus_id<>?", [NGB_CAMPUS.id, NGB_CAMPUS.id]).changes; } catch { return 0; }
}

export const isSuperAdmin = (user) => !!user && user.role === SUPER_ROLE;
/** The school a user calls home: the Super Admin's is the tenant's (the first campus's school). */
export const schoolOfUser = (user) => (!isSuperAdmin(user) && user?.school) || "bnr";
const ids = (rows) => rows.map((c) => Number(c.id)).filter(Number.isFinite);
/** Every campus the user may reach (the Super Admin: all schools). */
export function allowedCampuses(user) {
  const where = isSuperAdmin(user) ? "" : "WHERE school=?";
  return all(`SELECT id, code, name, school FROM campuses ${where} ORDER BY id`, isSuperAdmin(user) ? [] : [schoolOfUser(user)]);
}
/** The campuses of the user's home school — what "All" means for money, messages and writes. */
export function homeCampuses(user) {
  return all("SELECT id, code, name, school FROM campuses WHERE school=? ORDER BY id", [schoolOfUser(user)]);
}
export const allowedCampusIds = (user) => ids(allowedCampuses(user));
export const homeCampusIds = (user) => ids(homeCampuses(user));
export const campusRow = (id) => get("SELECT id, code, name, school FROM campuses WHERE id=?", [id]) ?? null;
/** The short label the Canvas and the answers use (HQ · North Campus), the campus name otherwise. */
export const campusLabel = (id, short = {}) => short[id] ?? campusRow(id)?.name ?? `Campus ${id}`;
