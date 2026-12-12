// Admission stage-change alerts — structured, detailed notifications to the
// applicant's parent/guardian (and in-app bell notifications for school staff).
// Used by BOTH stage-transition endpoints:
//   POST /api/adm/:id/transition           (Admissions 360 pipeline — extras.js)
//   POST /api/admissions/applications/:id/stage  (core admissions — admissions.js)
import { q1, run, getSetting } from "./db.js";

export const STAGE_SEQ = ["Enquiry", "Application", "Document", "Interview", "Offer", "Fee", "Enrolment"];

// What the completed stage means + what happens next + what the parent should do.
const STAGE_INFO = {
  Application: {
    means: "Your child's application has been received and formally registered with the school",
    next: "Our admissions team will verify the submitted documents over the next 2-3 working days. Please keep all original documents ready for verification.",
  },
  Document: {
    means: "All submitted documents have been verified and found in order",
    next: "The admissions office will call you on your registered mobile number to schedule a personal interaction / interview with your child. Please ensure your child is well-rested and available on the scheduled date.",
  },
  Interview: {
    means: "Your child has completed the interaction / interview round successfully",
    next: "You will receive an official Offer Letter with the admission decision, fee structure and acceptance deadline. Please review it carefully.",
  },
  Offer: {
    means: "An admission offer has been extended and the seat is now reserved for your child",
    next: "Please pay the admission / first-term fee before the deadline mentioned in the Offer Letter to confirm the seat. Payment can be made at the school office or through the online payment link.",
  },
  Fee: {
    means: "The admission fee has been received and your child's seat is confirmed",
    next: "The school will complete the enrolment formalities. You will receive the uniform list, book kit, class section allocation and the academic calendar shortly.",
  },
  Enrolment: {
    means: "Enrolment is complete — your child is now officially a student of Silver Oak High School",
    next: "No further action is needed. Welcome to the Silver Oak family! The class teacher will contact you before the session begins with all joining details.",
  },
  Rejected: {
    means: "After careful review, we are unable to proceed with this application at this stage",
    next: "You may contact the admissions office for feedback and explore re-application in the next intake window.",
  },
};

function fmtDate(d) {
  try { return new Date(d ?? Date.now()).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }); }
  catch { return String(d ?? ""); }
}

/**
 * Build the structured guardian message for a stage change.
 * Layout: greeting → application identity → action taken → what it means →
 * next action → contact → signature. Aligned, plain-text, detailed.
 */
export function buildGuardianMessage(a, fromStage, toStage, actor, when) {
  const info = STAGE_INFO[toStage] || { means: `The application moved to the "${toStage}" stage`, next: "The admissions office will guide you on the next steps." };
  const school = getSetting("school_name") || "Silver Oak High School";
  const phone = getSetting("school_phone") || "+91 1800 202 4444";
  const email = getSetting("school_email") || "admissions@silveroak.edu.in";
  const lines = [
    `Dear ${a.guardian_name || "Parent / Guardian"},`,
    ``,
    `APPLICATION STATUS UPDATE`,
    `Application No : ${a.application_no || "—"}`,
    `Applicant      : ${a.student_name || "—"}`,
    `Date           : ${fmtDate(when)}`,
    ``,
    `ACTION COMPLETED`,
    `The application of your child has been advanced from the "${fromStage}" stage to the "${toStage}" stage by ${actor || "the Admissions Office"}.`,
    `What this means: ${info.means}.`,
    ``,
    `NEXT STEP`,
    info.next,
  ];
  if (toStage === "Enrolment") {
    lines.push(``, `A warm welcome to the ${school} family — we look forward to a wonderful journey together!`);
  }
  lines.push(
    ``,
    `For any questions, please contact the Admissions Office:`,
    `Phone: ${phone}  |  Email: ${email}`,
    ``,
    `Warm regards,`,
    `Admissions Team, ${school}`
  );
  return lines.join("\n");
}

/**
 * Send the stage-change alert:
 *  1. Persist the full structured message in guardian_alerts (audit log).
 *  2. Record SMS + Email deliveries in comm_delivery_logs.
 *  3. Push in-app bell notifications for the Parent portal user, the Registrar
 *     and School Admins, deep-linking to the admissions pipeline.
 * Returns the alert row (message included) so the API response can echo it.
 */
export function sendStageChangeAlert(a, fromStage, toStage, actor) {
  const when = new Date();
  const title = toStage === "Enrolment"
    ? `Enrolled — ${a.student_name} (${a.application_no})`
    : toStage === "Rejected"
      ? `Application update — ${a.student_name} (${a.application_no})`
      : `Application moved to ${toStage} — ${a.student_name} (${a.application_no})`;
  const message = buildGuardianMessage(a, fromStage, toStage, actor, when);
  const channels = [];
  if (a.guardian_phone) channels.push("SMS");
  if (a.guardian_email) channels.push("Email");

  let alertId = null;
  try {
    const info = run(
      `INSERT INTO guardian_alerts (admission_id, application_no, student_name, guardian_name, guardian_phone, guardian_email, from_stage, to_stage, channel, title, message, status, actor, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,'Sent',?,datetime('now','localtime'))`,
      a.id, a.application_no, a.student_name, a.guardian_name, a.guardian_phone, a.guardian_email,
      fromStage, toStage, channels.join("+") || "In-app", title, message, actor || "System"
    );
    alertId = Number(info.lastInsertRowid);
  } catch { /* guardian_alerts boot table should exist */ }

  // Delivery log entries (visible in Communication → delivery logs)
  for (const ch of channels) {
    try {
      run(`INSERT INTO comm_delivery_logs (campaign_id, recipient, channel, status, sent_at) VALUES (NULL, ?, ?, 'Sent', datetime('now','localtime'))`,
        ch === "SMS" ? a.guardian_phone : a.guardian_email, ch === "SMS" ? "SMS" : "Email");
    } catch { }
  }

  // In-app bell notifications: parent portal user + registrar + school admins.
  const payload = JSON.stringify({ module: "admissions", view: "pipeline", params: { id: a.id } });
  const recipients = q1(`SELECT GROUP_CONCAT(id) ids FROM users WHERE role='Parent' OR role IN ('Registrar','School Admin','Principal')`);
  const ids = (recipients?.ids || "").split(",").filter(Boolean).map(Number).filter(x => !Number.isNaN(x));
  for (const uid of ids) {
    try {
      const shortBody = `"${fromStage}" → "${toStage}" — guardian ${a.guardian_name || ""} notified via ${channels.join(" + ") || "in-app"}. Next: ${(STAGE_INFO[toStage]?.next || "admissions office will contact you").split(".")[0]}.`;
      run(`INSERT INTO notifications (user_id, title, body, kind, read, created_at, payload_json) VALUES (?,?,?,?,0,datetime('now','localtime'),?)`,
        uid, title, shortBody, "admissions", payload);
    } catch { }
  }

  return { id: alertId, title, message, channels };
}
