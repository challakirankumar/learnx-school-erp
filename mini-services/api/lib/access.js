// Server-side access policy — the API enforces the same role rules as the screens (src/lib/school/roles.ts),
// so a request made outside the app gets the same answer as a click inside it.
//
//  • School Admin, Super Admin and Principal: everything.
//  • Students, parents and visitors: only the endpoints their own pages use (an allow-list). Everything
//    else — other students' records, staff tools, finance, settings — answers 403.
//  • Auditor: read-only everywhere they can see.
//  • Other staff: a change (POST/PUT/PATCH/DELETE) to a module needs that module in their role's profile,
//    e.g. Accounts cannot change marks and a Teacher cannot change fee settings.
// Individual routes still apply their own finer checks (a teacher only for the classes they teach, etc.).
import { userFromRequest } from "./db.js";

const ALL = ["dashboard", "admissions", "academics", "lms", "students", "staff", "finance", "operations", "communication", "ai", "reports", "administration", "settings"];
const MODULES = {
  "Super Admin": ALL, "School Admin": ALL, Principal: ALL,
  "Vice Principal": ALL.filter((m) => m !== "settings"),
  "Academic Coordinator": ["dashboard", "academics", "lms", "students", "staff", "communication", "ai", "reports"],
  HOD: ["dashboard", "academics", "lms", "students", "staff", "communication", "ai", "reports"],
  Teacher: ["dashboard", "academics", "lms", "students", "communication", "ai"],
  Registrar: ["dashboard", "admissions", "students", "academics", "communication", "reports"],
  Accounts: ["dashboard", "finance", "students", "communication", "reports"],
  Auditor: ["dashboard", "finance", "reports", "administration"],
  "HR Manager": ["dashboard", "staff", "communication", "reports"],
  "Transport Manager": ["dashboard", "operations", "students", "communication"],
  Counsellor: ["dashboard", "ai", "communication", "students"],
};
const FULL = new Set(["Super Admin", "School Admin", "Principal"]);
const FAMILY = new Set(["Student", "Parent", "Visitor"]);
export const canModule = (role, m) => FULL.has(role) || (MODULES[role] || ["dashboard"]).includes(m);

/* endpoints a student / parent / visitor may call: [method regex, path regex] */
const FAMILY_ALLOW = [
  [/.*/, /^\/api\/auth\//], [/^GET$/, /^\/api\/(boot|health)\b/], [/^GET$/, /^\/api\/home\b/],
  [/.*/, /^\/api\/my\//],                                  // student portal (self-scoped)
  [/.*/, /^\/api\/cs\//],                                  // AI Smart Counsellor (self-scoped)
  [/.*/, /^\/api\/lms\/my\b/], [/.*/, /^\/api\/lms\/assess\/\d+(\/(attempt|upload|file\/\d+))?$/],
  [/^GET$/, /^\/api\/lms\/(live-classes|classrooms|assessments)\b/],   // scoped to their own class inside the route
  [/.*/, /^\/api\/hw\b/],                                  // homework: read own class, hand in (route checks role)
  [/.*/, /^\/api\/live\//],                                // live classroom: join, chat, Q&A, polls, quizzes
  [/^GET$/, /^\/api\/academics\/resources\b/],
  [/^GET$/, /^\/api\/comms\/events\b/],
  [/.*/, /^\/api\/notifications\b/],
  [/^GET$/, /^\/api\/settings\/regional\b/], [/.*/, /^\/api\/settings\/account\b/],
  [/.*/, /^\/api\/(v1\/)?public\//], [/^GET$/, /^\/api\/bnr\/security\/timeout\b/],
  [/.*/, /^\/api\/zeno\//],                                // ZENO assistant (answers within the user's own access)
  [/^GET$/, /^\/api\/transcripts\/verify\b/],
];
/* the module a change belongs to, by path */
const WRITE_MODULE = [
  [/^\/api\/(admin|governance)\b/, ["administration", "settings"]],
  [/^\/api\/settings\/(?!account\b)/, ["settings"]],
  [/^\/api\/(admissions|admission-desk|enrol)/, ["admissions"]],
  [/^\/api\/(marks|lessonplans|coverage|results|exams|timetable|ps|studio|curriculum|syllabus)\b/, ["academics"]],
  [/^\/api\/academics\b/, ["academics"]],
  [/^\/api\/attendance\b/, ["academics", "staff", "students"]],
  [/^\/api\/(lms|hw|live)\b/, ["lms"]],
  [/^\/api\/(finance|fee|fees|accounting|fin|bnr\/finance)\b/, ["finance"]],
  [/^\/api\/(payroll|salary)\b/, ["finance", "staff"]],
  [/^\/api\/ox\/(canteen|store)\b/, ["operations", "finance"]],
  [/^\/api\/(operations|ops|ox|transport)\b/, ["operations"]],
  [/^\/api\/houses\b/, ["students"]],
  [/^\/api\/comms\b/, ["communication"]],
];
const READONLY_WRITE_OK = [/^\/api\/auth\//, /^\/api\/zeno\//, /^\/api\/notifications\b/, /^\/api\/settings\/account\b/, /^\/api\/v1\/cc\//, /^\/api\/(v1\/)?search\b/];
const WRITE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function accessPolicy(req, res, next) {
  if (!req.path.startsWith("/api/")) return next();
  const user = safeUser(req);
  if (!user || FULL.has(user.role)) return next();       // signed-out requests: each route decides (most need sign-in)
  const deny = (why) => res.status(403).json({ ok: false, error: why, status: 403 });
  if (FAMILY.has(user.role)) {
    if (FAMILY_ALLOW.some(([m, p]) => m.test(req.method) && p.test(req.path))) return next();
    return deny(user.role === "Visitor" ? "Visitors can use the assistant only." : "This is not part of your account — students and parents see their own information only.");
  }
  if (!WRITE.has(req.method)) return next();
  if (user.role === "Auditor") {
    if (READONLY_WRITE_OK.some((p) => p.test(req.path))) return next();
    return deny("The Auditor role is read-only.");
  }
  const rule = WRITE_MODULE.find(([p]) => p.test(req.path));
  if (rule && !rule[1].some((m) => canModule(user.role, m))) return deny(`Your role (${user.role}) can't make changes in this module.`);
  next();
}
function safeUser(req) { try { return userFromRequest(req); } catch { return null; } }
