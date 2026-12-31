// Who teaches what — one place for "a teacher sees only the classes and subjects they teach".
// Sources: the allocation table (teacher_subjects), the timetable (timetable_slots) and the class
// teacher field on sections. School leaders (admin, principal, coordinator, HOD, registrar) see all.
import { q, q1 } from "./db.js";

export const LEADERS = ["Super Admin", "School Super Admin", "School Admin", "Principal", "Vice Principal", "Academic Coordinator", "Co-ordinator", "HOD", "Registrar"];
export const isLeader = (u) => LEADERS.includes(u?.role);

/** Distinct {section_id, subject_id} pairs the user teaches. */
export function teachingPairs(userId) {
  return q(`SELECT DISTINCT section_id, subject_id FROM (
      SELECT section_id, subject_id FROM teacher_subjects WHERE teacher_id=?
      UNION SELECT section_id, subject_id FROM timetable_slots WHERE teacher_id=?) WHERE section_id IS NOT NULL AND subject_id IS NOT NULL`, userId, userId);
}
export const classTeacherOf = (userId) => q("SELECT id FROM sections WHERE class_teacher_id=?", userId).map((x) => x.id);
export const isClassTeacher = (u, sectionId) => !!q1("SELECT 1 FROM sections WHERE id=? AND class_teacher_id=?", Number(sectionId), u?.id);

export function teachesPair(u, sectionId, subjectId) {
  if (isLeader(u)) return true;
  return teachingPairs(u.id).some((p) => p.section_id === Number(sectionId) && p.subject_id === Number(subjectId));
}
export function canSeeSection(u, sectionId) {
  if (isLeader(u)) return true;
  if (isClassTeacher(u, sectionId)) return true;
  return teachingPairs(u.id).some((p) => p.section_id === Number(sectionId));
}

/** Full scope for pickers: sections (with the subjects this user teaches in each) and pairs with labels. */
export function scopeOf(u) {
  const leader = isLeader(u);
  const secs = q(`SELECT s.id, s.name, s.grade_id, g.name grade, g.order_no, s.class_teacher_id, u.name class_teacher,
      (SELECT COUNT(*) FROM students st WHERE st.section_id=s.id AND st.status='Active') students
    FROM sections s JOIN grades g ON g.id=s.grade_id LEFT JOIN users u ON u.id=s.class_teacher_id ORDER BY g.order_no, s.name`);
  const subs = new Map(q("SELECT id, name FROM subjects").map((s) => [s.id, s.name]));
  const pairs = leader ? [] : teachingPairs(u.id);
  const mineCT = new Set(leader ? [] : classTeacherOf(u.id));
  const bySec = new Map();
  for (const p of pairs) { const a = bySec.get(p.section_id) || []; a.push(p.subject_id); bySec.set(p.section_id, a); }
  const sections = secs
    .filter((s) => leader || bySec.has(s.id) || mineCT.has(s.id))
    .map((s) => ({
      id: s.id, grade_id: s.grade_id, grade: s.grade, name: s.name, label: `${s.grade} ${s.name}`, order_no: s.order_no,
      students: s.students, class_teacher: s.class_teacher, i_am_class_teacher: s.class_teacher_id === u.id,
      subjects: (bySec.get(s.id) || []).map((id) => ({ id, name: subs.get(id) || "Subject" })).sort((a, b) => a.name.localeCompare(b.name)),
    }));
  const pairList = sections.flatMap((s) => s.subjects.map((sub) => ({ section_id: s.id, subject_id: sub.id, grade_id: s.grade_id, label: `${s.label} · ${sub.name}` })));
  return { leader, sections, pairs: pairList, class_teacher_of: sections.filter((s) => s.i_am_class_teacher).map((s) => s.id) };
}
