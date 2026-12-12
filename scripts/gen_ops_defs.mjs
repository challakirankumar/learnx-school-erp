#!/usr/bin/env bun
// Generates the 31 Edition 9 (§S2, M29) operational command definitions into cc-kit/registry/.
// Each definition follows the kit's strict schema: snake_case name, module, action_class,
// connector, permission, scope, strict input_schema, preview {editable, locked, material},
// verify, undo and examples. Run once: bun scripts/gen_ops_defs.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "mini-services", "api", "cc-kit", "registry");
mkdirSync(OUT, { recursive: true });

const P = (props, required = []) => ({ type: "object", required, additionalProperties: false, properties: props });
const S = (type, extra = {}) => ({ type, ...extra });
const studentRef = S("string", { description: "student name or admission number" });

const DEFS = [
  // ── Attendance ──
  ["get_absentees", "attendance", "READ", "ops.attendance", "aggregate", "Who is absent today (or on a date), by class, with parent contact and consent channel.", P({ date: S("string"), class_ref: S("string") }), [], "absentees"],
  ["get_low_attendance", "attendance", "READ", "ops.attendance", "aggregate", "Students whose attendance is below a threshold percentage.", P({ below_percent: S("number"), class_ref: S("string") }), [], "attendance_stats"],
  ["get_staff_attendance_missing", "attendance", "READ", "ops.attendance", "aggregate", "Staff whose attendance has not been marked for today.", P({ date: S("string") }), [], "staff_attendance"],
  ["notify_absent_parents", "attendance", "EXECUTE", "ops.attendance", "aggregate", "Message the parents of absent students: WhatsApp where consented, SMS otherwise. Nothing is sent before approval; 50+ recipients need an approver.", P({ date: S("string"), message: S("string", { maxLength: 300 }) }, ["message"]), ["message"], "dispatch"],
  // ── Admissions ──
  ["get_seat_availability", "admissions", "READ", "ops.admissions", "aggregate", "Seats open by class and campus (section capacity − students).", P({ class_ref: S("string") }), [], "seats"],
  ["get_new_admissions", "admissions", "READ", "ops.admissions", "aggregate", "Recent admissions and enquiries with their stage.", P({ days: S("integer"), stage: S("string") }), [], "admissions_list"],
  ["convert_enquiry", "admissions", "EXECUTE", "ops.admissions", "record", "Move an enquiry to a full application in the Admission CRM.", P({ enquiry_ref: S("string") }, ["enquiry_ref"]), ["enquiry_ref"], "converted"],
  ["register_student", "students", "EXECUTE", "ops.admissions", "record", "Admit a new student: section chosen by size and seats, admission number assigned, documents listed; undo withdraws.", P({ student_name: S("string"), class_ref: S("string"), guardian_phone: S("string"), dob: S("string"), guardian_name: S("string"), gender: S("string") }, ["student_name", "class_ref", "guardian_phone"]), ["student_name", "class_ref", "guardian_phone"], "student_exists"],
  // ── Exams ──
  ["schedule_exam", "exams", "EXECUTE", "ops.exams", "aggregate", "Schedule an exam paper. Holidays, Sundays, past dates and a same-day paper for the class are refused with the reason.", P({ exam_name: S("string"), class_ref: S("string"), subject_ref: S("string"), date: S("string"), start_time: S("string"), duration_minutes: S("integer"), room: S("string") }, ["exam_name", "class_ref", "subject_ref", "date"]), ["exam_name", "class_ref", "subject_ref", "date"], "exam_scheduled"],
  ["generate_hall_tickets", "exams", "EXECUTE", "ops.exams", "aggregate", "Print hall tickets for an exam (two per A4 page); missing photos and fee dues are flagged in the preview.", P({ exam_ref: S("string") }, ["exam_ref"]), ["exam_ref"], "hall_tickets"],
  ["result_analysis", "exams", "READ", "ops.exams", "aggregate", "Subject-level result analysis: pass rate, weakest subject, marks distribution.", P({ exam_ref: S("string"), class_ref: S("string") }), [], "results"],
  ["list_reexam_candidates", "exams", "READ", "ops.exams", "aggregate", "Students below the pass mark who must retake a paper.", P({ exam_ref: S("string"), subject_ref: S("string") }), [], "reexam"],
  ["generate_seating_plan", "exams", "EXECUTE", "ops.exams", "aggregate", "Seat students into rooms for an exam with invigilators and door lists.", P({ exam_ref: S("string"), rooms: S("array", { items: S("string") }), invigilators: S("array", { items: S("string") }) }, ["exam_ref"]), ["exam_ref"], "seating"],
  ["publish_results", "exams", "APPROVE", "ops.exams", "aggregate", "Release exam results to students and parents (Principal).", P({ exam_ref: S("string") }, ["exam_ref"]), ["exam_ref"], "published"],
  // ── HR & leave ──
  ["get_leave_balance", "hr", "READ", "ops.hr", "record", "A staff member's leave balance by type.", P({ staff_ref: S("string") }, ["staff_ref"]), [], "leave_balance"],
  ["apply_leave_on_behalf", "hr", "EXECUTE", "ops.hr", "record", "File a leave request for a staff member: balance checked, overlaps refused, periods needing cover listed.", P({ staff_ref: S("string"), leave_type: S("string"), from: S("string"), to: S("string"), reason: S("string") }, ["staff_ref", "leave_type", "from", "to"]), ["staff_ref", "leave_type", "from", "to"], "leave_request"],
  ["approve_leave", "hr", "APPROVE", "ops.hr", "record", "Approve or reject a leave request (Principal). A short balance is approved partially and the rest stays pending.", P({ request_ref: S("string"), decision: S("string", { enum: ["approve", "reject"] }), note: S("string") }, ["request_ref", "decision"]), ["request_ref", "decision"], "leave_decision"],
  ["arrange_substitution", "hr", "EXECUTE", "ops.hr", "record", "Cover an absent teacher's periods from the timetable: one free teacher per period, load spread.", P({ staff_ref: S("string"), date: S("string"), periods: S("array", { items: S("string") }) }, ["staff_ref", "date"]), ["staff_ref", "date"], "substitutions"],
  ["get_timetable", "timetable", "READ", "ops.timetable", "record", "A class's or teacher's timetable.", P({ class_ref: S("string"), staff_ref: S("string") }), [], "timetable"],
  ["get_free_teachers", "timetable", "READ", "ops.timetable", "aggregate", "Teachers free in a period on a day.", P({ day: S("string"), period: S("string") }), [], "free_teachers"],
  // ── Transport ──
  ["get_vehicle_compliance", "transport", "READ", "ops.transport", "aggregate", "Vehicle documents and compliance status by route.", P({}), [], "compliance"],
  ["assign_transport", "transport", "EXECUTE", "ops.transport", "record", "Assign a student to a route and stop (seats and campus checked).", P({ student_ref: studentRef, route_ref: S("string"), stop: S("string") }, ["student_ref", "route_ref"]), ["student_ref", "route_ref"], "assignment"],
  ["notify_route_delay", "transport", "EXECUTE", "ops.transport", "record", "Tell the parents on a route about a delay (consent-aware, nothing sent before approval).", P({ route_ref: S("string"), minutes: S("integer"), reason: S("string") }, ["route_ref", "minutes"]), ["route_ref", "minutes"], "dispatch"],
  // ── Library ──
  ["issue_book", "library", "EXECUTE", "ops.library", "record", "Issue a library book to a student (copies available and overdue limit checked).", P({ student_ref: studentRef, book_ref: S("string") }, ["student_ref", "book_ref"]), ["student_ref", "book_ref"], "loan"],
  ["list_overdue_books", "library", "READ", "ops.library", "aggregate", "Overdue loans with days late and the fine.", P({}), [], "overdue"],
  // ── Fees ──
  ["get_receipt", "finance", "READ", "ops.finance", "record", "Look up a fee receipt by number or student.", P({ receipt_ref: S("string"), student_ref: studentRef }), [], "receipt"],
  ["create_payment_link", "finance", "EXECUTE", "ops.finance", "record", "Create a payment link for a student's outstanding fees and send it to the parent (consent-aware).", P({ student_ref: studentRef, amount: S("number") }, ["student_ref"]), ["student_ref"], "payment_link"],
  ["request_fee_concession", "finance", "APPROVE", "ops.finance", "record", "Request a fee concession for a student (policy caps; above the cap is refused, within the cap goes to the Principal).", P({ student_ref: studentRef, percent: S("number"), reason: S("string") }, ["student_ref", "percent", "reason"]), ["student_ref", "percent", "reason"], "concession"],
  // ── Students & records ──
  ["get_student_360", "students", "READ", "ops.students", "record", "One student across every module: class, attendance, fees, transport, results. The medical note is shown only to the Principal or Super Admin.", P({ student_ref: studentRef }, ["student_ref"]), [], "student_360"],
  ["transfer_section", "students", "APPROVE", "ops.students", "record", "Move a student to another section (same class or campus, capacity checked) — Principal.", P({ student_ref: studentRef, to_section: S("string") }, ["student_ref", "to_section"]), ["student_ref", "to_section"], "transfer"],
  ["issue_certificate", "students", "EXECUTE", "ops.students", "record", "Issue a numbered, printable certificate (transfer, bonafide, leaving…) for a student.", P({ student_ref: studentRef, certificate_type: S("string"), reason: S("string") }, ["student_ref", "certificate_type"]), ["student_ref", "certificate_type"], "certificate"],
];

const CONN = { "ops.attendance": "attendance.core", "ops.admissions": "admissions.core", "ops.exams": "exams.core", "ops.hr": "hr.core", "ops.timetable": "timetable.core", "ops.transport": "transport.core", "ops.library": "library.core", "ops.finance": "finance.core", "ops.students": "students.core" };
const EXAMPLES = {
  get_absentees: ["who is absent today", "absentees in class 8 yesterday"],
  get_low_attendance: ["students with attendance below 75", "low attendance in class 6"],
  get_staff_attendance_missing: ["which teachers have not marked attendance today"],
  notify_absent_parents: ["inform the parents of today's absentees", "message absent students' parents: please send a note tomorrow"],
  get_seat_availability: ["seat availability for class 3", "how many seats are open in JSS 1"],
  get_new_admissions: ["new admissions this month", "recent enquiries"],
  convert_enquiry: ["convert the enquiry for Aarav to an application"],
  register_student: ["admit new student Meera Nair in class 3, guardian phone 9845012345"],
  schedule_exam: ["schedule the Class 8 Mathematics exam on 12 December at 10 am for 90 minutes in the Hall"],
  generate_hall_tickets: ["print hall tickets for the half-yearly exam"],
  result_analysis: ["analyse the Class 8 Mathematics results", "which subject was weakest in the exam"],
  list_reexam_candidates: ["who has to retake the Mathematics paper"],
  generate_seating_plan: ["make a seating plan for the exam with rooms A and B"],
  publish_results: ["publish the half-yearly results"],
  get_leave_balance: ["leave balance for Zara Shah", "how many casual leaves does Priya have"],
  apply_leave_on_behalf: ["apply casual leave for Zara Shah from 24 to 26 November, reason wedding"],
  approve_leave: ["approve the leave request for Zara Shah"],
  arrange_substitution: ["arrange substitutes for Zara Shah today"],
  get_timetable: ["show the timetable for class 8-A", "Mr Rao's timetable on Monday"],
  get_free_teachers: ["which teachers are free in period 3 on Monday"],
  get_vehicle_compliance: ["vehicle compliance report"],
  assign_transport: ["assign Aarav to route R3, stop Gandhi Circle"],
  notify_route_delay: ["route R4 will be 20 minutes late, inform parents"],
  issue_book: ["issue the book Things Fall Apart to Aarav"],
  list_overdue_books: ["overdue library books"],
  get_receipt: ["receipt for RCT/2026/0042", "show Meera's fee receipts"],
  create_payment_link: ["create a payment link for Aarav's fees"],
  request_fee_concession: ["request a 25% concession for Aarav, reason father unemployed"],
  get_student_360: ["show me Aarav's full record", "student 360 for BH93168"],
  transfer_section: ["move Aarav to section B"],
  issue_certificate: ["issue a bonafide certificate for Aarav"],
};

let n = 0;
for (const [name, module, action_class, permission, scope, description, input_schema, editable, verify] of DEFS) {
  const def = {
    name, version: "1.0", module, action_class, connector: CONN[permission], permission, scope, description, input_schema,
    ...(action_class === "READ" ? {} : {
      preview: { renderer: "ops.generic", editable, locked: input_schema.required.filter((x) => !editable.includes(x)), material: [] },
      approval: {},
      verify,
      undo: { kind: action_class === "APPROVE" ? "reverse" : "module", window: "per module" },
    }),
    examples: EXAMPLES[name] ?? [name],
  };
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify(def, null, 2) + "\n");
  n++;
}
console.log(`${n} ops definitions written to ${OUT}`);
