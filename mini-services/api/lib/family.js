// Who a parent or student account belongs to. A parent is matched to guardians by email, or — for demo
// and imported accounts — by the guardian's name (then every guardian record sharing that email).
// A student account's email prefix is its admission number.
import { q } from "./db.js";

export function guardianIdsOf(user) {
  const byEmail = q("SELECT id FROM guardians WHERE lower(email)=lower(?)", user?.email || "").map((g) => g.id);
  if (byEmail.length) return byEmail;
  const baseName = String(user?.name || "").replace(/\s*\(Parent\)\s*$/i, "").trim();
  if (!baseName) return [];
  const emails = q("SELECT DISTINCT lower(email) e FROM guardians WHERE lower(full_name)=lower(?) AND email IS NOT NULL", baseName).map((x) => x.e);
  return emails.length ? q(`SELECT id FROM guardians WHERE lower(email) IN (${emails.map(() => "?").join(",")})`, ...emails).map((g) => g.id) : [];
}

/** Active learners linked to a Parent or Student account. */
export function familyStudentIds(user) {
  if (user?.role === "Student") {
    const adm = String(user.email || "").split("@")[0].toUpperCase();
    return q("SELECT id FROM students WHERE UPPER(admission_no)=? AND status='Active'", adm).map((x) => x.id);
  }
  if (user?.role !== "Parent") return [];
  const g = guardianIdsOf(user);
  return g.length ? q(`SELECT id FROM students WHERE guardian_id IN (${g.map(() => "?").join(",")}) AND status='Active' ORDER BY id`, ...g).map((x) => x.id) : [];
}
