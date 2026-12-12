"""Shared RBAC helpers for the Python analytics service (mirrors Express permissions)."""


def is_academic_admin(user):
    return user and user.get("role") in ("SUPER_ADMIN", "PRINCIPAL")


def can_manage_transcripts(user):
    return user and user.get("role") in ("SUPER_ADMIN", "PRINCIPAL", "REGISTRAR")


def hod_department_id(conn, user):
    if not user or user.get("role") != "HOD" or not user.get("teacher_id"):
        return None
    r = conn.execute("SELECT department_id FROM teachers WHERE id=?", (user["teacher_id"],)).fetchone()
    return r["department_id"] if r else None


def hod_subject_ids(conn, user):
    dept = hod_department_id(conn, user)
    if not dept:
        return []
    return [r["id"] for r in conn.execute("SELECT id FROM subjects WHERE department_id=?", (dept,))]


def teacher_scope(conn, user):
    if not user or not user.get("teacher_id"):
        return []
    return [dict(r) for r in conn.execute(
        "SELECT section_id, subject_id FROM class_subjects WHERE teacher_id=?", (user["teacher_id"],))]


def student_scope_where(conn, user):
    """SQL predicate (and params) limiting the students this user may access."""
    if is_academic_admin(user) or (user and user.get("role") == "REGISTRAR"):
        return "1=1", []
    if user and user.get("role") == "HOD":
        subs = hod_subject_ids(conn, user)
        if not subs:
            return "1=0", []
        ph = ",".join("?" * len(subs))
        return f"st.section_id IN (SELECT DISTINCT cs.section_id FROM class_subjects cs WHERE cs.subject_id IN ({ph}))", subs
    if user and user.get("role") == "TEACHER":
        return ("st.section_id IN (SELECT cs.section_id FROM class_subjects cs WHERE cs.teacher_id=? "
                "UNION SELECT s.id FROM sections s WHERE s.class_teacher_id=?)",
                [user.get("teacher_id"), user.get("teacher_id")])
    if user and user.get("role") == "PARENT":
        return "st.id=?", [user.get("student_id") or -1]
    return "1=0", []


def audit(conn, user, action, module, details):
    conn.execute(
        "INSERT INTO activity_log(user_name,action,module,details,created_at) VALUES(?,?,?,?,datetime('now','localtime'))",
        (user.get("name", "System") if user else "System", action, module, details))
    conn.commit()
