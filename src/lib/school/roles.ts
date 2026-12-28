// Role profiles — which modules and screens each sign-in role works with, and which dashboard it lands on.
// One place decides it: the sidebar, the header's quick actions, universal search, module hubs and the
// route guard all read from here, so a role never sees a module it has no use for.
export type DashKind = "admin" | "teacher" | "finance" | "admissions" | "hr" | "transport" | "auditor" | "family" | "visitor";
export type RoleProfile = {
  label: string; tagline: string; home: DashKind;
  modules: string[];
  /** screens inside an allowed module that this role does not use ("module:view") */
  deny?: string[];
  /** when set, only these screens of the module are open to the role ("module:view"; the hub is always open) */
  only?: Record<string, string[]>;
};

const ALL = ["dashboard", "admissions", "academics", "lms", "students", "staff", "finance", "operations", "communication", "ai", "reports", "administration", "settings"];
const TEACHING_DENY = [
  "academics:academic-management", "academics:exam-clearance", "academics:transcript-generator", "academics:transcript-register",
  "academics:board-export", "academics:cert-80c", "academics:nigeria",
  "students:parents", "students:dashboard", "students:lifecycle",
];

// Students and parents: their own class's LMS, read-only — My Classes, live classes to join, assessments to answer or upload,
// homework to hand in and learning resources. They never create classrooms, live classes or assessments.
// Communication: the school calendar and events only (the staff Communication Center is not theirs).
const FAMILY_ONLY = { lms: ["classrooms", "live", "assessments", "assignments", "resources"], communication: ["events"] };

const PROFILES: Record<string, RoleProfile> = {
  "Super Admin": { label: "Super Admin", tagline: "Every module, every campus.", home: "admin", modules: ALL },
  "School Admin": { label: "School Super Admin", tagline: "Every module, every campus.", home: "admin", modules: ALL },
  Principal: { label: "Principal", tagline: "Approvals first. Operations and boardroom when you need them.", home: "admin", modules: ALL },
  "Vice Principal": { label: "Vice Principal", tagline: "Academics, staff and daily operations.", home: "admin", modules: ALL.filter((m) => m !== "settings") },
  "Academic Coordinator": { label: "Academic Coordinator", tagline: "Classes, examinations and results across the school.", home: "teacher",
    modules: ["dashboard", "academics", "lms", "students", "staff", "communication", "ai", "reports"], deny: ["students:parents", "students:lifecycle"] },
  HOD: { label: "Head of Department", tagline: "Your department's classes, plans, coverage and results.", home: "teacher",
    modules: ["dashboard", "academics", "lms", "students", "staff", "communication", "ai", "reports"], deny: TEACHING_DENY },
  Teacher: { label: "Teacher", tagline: "Your classes, marks, lessons and homework.", home: "teacher",
    modules: ["dashboard", "academics", "lms", "students", "communication", "ai"], deny: TEACHING_DENY },
  Registrar: { label: "Registrar", tagline: "Admissions, enrolment, records and certificates.", home: "admissions",
    modules: ["dashboard", "admissions", "students", "academics", "communication", "reports"],
    only: { academics: ["transcript-generator", "transcript-register", "board-export", "cert-80c", "progress"] } },
  Accounts: { label: "Accounts Officer", tagline: "Fees, collections, payroll and the books.", home: "finance",
    modules: ["dashboard", "finance", "students", "communication", "reports"], deny: ["students:lifecycle"] },
  Auditor: { label: "Auditor", tagline: "Read-only books, registers and audit trails.", home: "auditor",
    modules: ["dashboard", "finance", "reports", "administration"] },
  "HR Manager": { label: "HR Manager", tagline: "Staff, hiring, leave and payroll inputs.", home: "hr",
    modules: ["dashboard", "staff", "communication", "reports"] },
  "Transport Manager": { label: "Transport Manager", tagline: "Routes, buses, drivers and live trips.", home: "transport",
    modules: ["dashboard", "operations", "students", "communication"], deny: ["students:parents", "students:dashboard", "students:lifecycle"] },
  Parent: { label: "Parent", tagline: "Your child's homework, notices and school calendar.", home: "family", modules: ["dashboard", "lms", "communication"], only: FAMILY_ONLY },
  // Students: their own timetable, homework, attendance, results, fees, library, transport, clubs and profile
  // (the student portal, read-only), plus LMS, notices and the AI Smart Counsellor. Open only while enrolled.
  Student: { label: "Student", tagline: "Your classes, homework, attendance, results, fees and AI career counsellor.", home: "family",
    modules: ["dashboard", "mytimetable", "myhomework", "myattendance", "myresults", "lms", "myfees", "mylibrary", "mytransport", "myactivities", "communication", "ai", "myprofile"],
    only: { ...FAMILY_ONLY, ai: ["counsellor"] } },
  // School counsellor: AI Smart Counsellor (Counsellor Studio) is the home; students and notices alongside.
  Counsellor: { label: "Student Counsellor", tagline: "Caseload, wellbeing, career guidance and families.", home: "family", modules: ["dashboard", "ai", "communication"],
    only: { ai: ["counsellor"] } },
  Visitor: { label: "Visitor", tagline: "Explore the school with the AI assistant.", home: "visitor", modules: ["dashboard", "ai"] },
};
const FALLBACK: RoleProfile = { label: "Staff", tagline: "Your school workspace.", home: "visitor", modules: ["dashboard", "communication"] };

export const profileFor = (role?: string | null): RoleProfile => (role && PROFILES[role]) || FALLBACK;
export const canModule = (role: string | undefined | null, module: string) => module === "dashboard" || profileFor(role).modules.includes(module);
export function canView(role: string | undefined | null, module: string, view?: string | null) {
  if (!canModule(role, module)) return false;
  if (!view || view === "hub") return true;
  const p = profileFor(role);
  if (p.deny?.includes(`${module}:${view}`)) return false;
  const only = p.only?.[module];
  return !only || only.includes(view);
}
export const isFullAccess = (role?: string | null) => profileFor(role).modules.length === ALL.length;
