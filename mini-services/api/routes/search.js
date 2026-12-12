// Search routes — global ⌘K search
import { Router } from "express";
import { q } from "../lib/db.js";

const r = Router();

r.get("/", (req, res) => {
  const term = (req.query.q || "").trim();
  if (term.length < 2) return res.json({ students: [], staff: [], sections: [], modules: [] });
  const like = `%${term}%`;

  const students = q(`SELECT st.id, st.full_name, st.admission_no, st.roll_no, g.name AS grade, s.name AS section, st.photo_color
    FROM students st JOIN sections s ON s.id=st.section_id JOIN grades g ON g.id=s.grade_id
    WHERE st.full_name LIKE ? OR st.admission_no LIKE ? LIMIT 8`, like, like);

  const staff = q(`SELECT t.id, t.full_name, t.designation, d.name AS department
    FROM teachers t JOIN departments d ON d.id=t.department_id
    WHERE t.full_name LIKE ? OR t.email LIKE ? OR t.specialty LIKE ? LIMIT 6`, like, like, like);

  const sections = q(`SELECT s.id, s.name AS section, g.name AS grade FROM sections s JOIN grades g ON g.id=s.grade_id
    WHERE (g.name || '-' || s.name) LIKE ? LIMIT 6`, like);

  const modules = [
    { key: "dashboard", label: "Dashboard" }, { key: "admissions", label: "Admissions" },
    { key: "academics", label: "Academics" }, { key: "lms", label: "LMS" },
    { key: "students", label: "Students" }, { key: "staff", label: "Staff" },
    { key: "finance", label: "Finance" }, { key: "operations", label: "Operations" },
    { key: "attendance", label: "Attendance" }, { key: "marks", label: "Exams & Mark Entry" },
    { key: "communication", label: "Communication" }, { key: "ai", label: "AI Center" },
    { key: "reports", label: "Reports" }, { key: "admin", label: "Administration" },
    { key: "settings", label: "Settings" },
  ].filter((m) => m.label.toLowerCase().includes(term.toLowerCase())).slice(0, 6);

  res.json({ students, staff, sections, modules });
});

export default r;
