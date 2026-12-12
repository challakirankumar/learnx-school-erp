// LearnX API — RBAC permission helpers for Modules A/B/C
import { q, q1, run } from "./db.js";

export const ROLES = {
  SUPER_ADMIN: "Super Admin",
  PRINCIPAL: "Principal",
  HOD: "Head of Department",
  REGISTRAR: "Registrar",
  TEACHER: "Teacher",
  ACCOUNTANT: "Accounts Officer",
  PARENT: "Parent / Guardian",
};

/** Full academic visibility (all grades/sections/subjects) */
export function isAcademicAdmin(user) {
  return user && (user.role === "SUPER_ADMIN" || user.role === "PRINCIPAL");
}

/** Can manage transcript lifecycle (create, approve as registrar, issue) */
export function canManageTranscripts(user) {
  return user && (user.role === "SUPER_ADMIN" || user.role === "PRINCIPAL" || user.role === "REGISTRAR");
}

/** Department id for HOD users (via linked teacher) */
export function hodDepartmentId(user) {
  if (!user || user.role !== "HOD" || !user.teacher_id) return null;
  const t = q1("SELECT department_id FROM teachers WHERE id=?", user.teacher_id);
  return t ? t.department_id : null;
}

/** Subject ids belonging to an HOD's department */
export function hodSubjectIds(user) {
  const dept = hodDepartmentId(user);
  if (!dept) return [];
  return q("SELECT id FROM subjects WHERE department_id=?").map((r) => r.id);
}

/** Section-subject pairs the teacher actually teaches (from class_subjects) */
export function teacherScope(user) {
  if (!user || !user.teacher_id) return [];
  return q(
    `SELECT cs.section_id, cs.subject_id FROM class_subjects cs WHERE cs.teacher_id=?`,
    user.teacher_id
  );
}

/** Can the user view coverage of this section+subject? */
export function canViewCoverage(user, sectionId, subjectId) {
  if (isAcademicAdmin(user)) return true;
  if (user.role === "HOD") return hodSubjectIds(user).includes(subjectId);
  if (user.role === "TEACHER")
    return teacherScope(user).some((s) => s.section_id === sectionId && s.subject_id === subjectId);
  return false;
}

/** Students the user may view (for progress/transcripts): returns SQL predicate + params */
export function studentScopeSql(user) {
  if (isAcademicAdmin(user) || user.role === "REGISTRAR") return { where: "1=1", params: [] };
  if (user.role === "HOD") {
    // students in sections that study any subject of the HOD's department
    const subjects = hodSubjectIds(user);
    if (!subjects.length) return { where: "1=0", params: [] };
    return {
      where: `st.section_id IN (SELECT DISTINCT cs.section_id FROM class_subjects cs WHERE cs.subject_id IN (${subjects.map(() => "?").join(",")}))`,
      params: subjects,
    };
  }
  if (user.role === "TEACHER") {
    // own students: sections they teach a subject in, or where they are class teacher
    return {
      where: `st.section_id IN (SELECT cs.section_id FROM class_subjects cs WHERE cs.teacher_id=?
                 UNION SELECT s.id FROM sections s WHERE s.class_teacher_id=?)`,
      params: [user.teacher_id, user.teacher_id],
    };
  }
  if (user.role === "PARENT") {
    return { where: "st.id=?", params: [user.student_id || -1] };
  }
  return { where: "1=0", params: [] };
}

/** Approval chain roles for transcripts (configurable via settings) */
export function approvalChain() {
  const r = q1("SELECT value FROM settings WHERE key='approval_chain'");
  return (r && r.value ? r.value : "Class Teacher,Registrar,Principal").split(",").map((s) => s.trim());
}

export function auditLog(user, action, module, details) {
  run("INSERT INTO activity_log(user_name,action,module,details,created_at) VALUES(?,?,?,?,datetime('now','localtime'))",
    user ? user.name : "System", action, module, details);
}
