import { NLOC } from "@/lib/school/locale";
// Operations suite — printable documents. Each builder fetches the record from /api/ox/doc and returns a full HTML page.
import QRCode from "qrcode";
import { ox, docHtml, kv, E, inr, inr2, dmy, dmyt } from "./ops-ui";

export const qrData = (text: string, size = 220) => QRCode.toDataURL(text || "-", { width: size, margin: 1, color: { dark: "#0B1020", light: "#FFFFFF" } });

const nowStr = () => new Date().toLocaleString(NLOC(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const sname = (s: any) => (s?.name || "").trim();
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export async function buildDoc(kind: string, id: string | number): Promise<string> {
  const { head, doc: d } = await ox(`/doc/${kind}/${id}`);
  switch (kind) {
    case "outpass": {
      const half = (copy: string) => `
        ${kv([["Student", sname(d.student)], ["Admission no", d.student?.adm], ["Class", d.student?.class], ["Room", d.room ? `${d.room.block} · ${d.room.room_no} · ${d.room.bed}` : "—"]])}
        ${kv([["Type", d.kind], ["Destination", d.destination], ["Leaving", dmyt(d.leave_at)], ["Expected return", dmyt(d.return_at)]])}
        ${kv([["Escort", d.escort], ["Relation", d.relation], ["Escort phone", d.escort_phone], ["Status", d.status]])}
        <div class="box"><b>Reason:</b> ${E(d.reason)}</div>
        <div style="display:flex;justify-content:space-between;align-items:center"><span class="stamp ${d.status === "Rejected" ? "bad" : d.status === "Pending" ? "warn" : "ok"}">${E(d.status.toUpperCase())}</span><span style="font-size:11px;color:#5B677E">${copy}${d.approved_by ? ` · Approved by ${E(d.approved_by)}` : ""}</span></div>
        <div class="sig"><div>Warden</div><div>Parent / escort</div><div>Gate security</div></div>`;
      return docHtml(head, "Hostel gate pass", d.pass_no, dmy(d.created_at), half("Gate copy") + `<div class="cut"><span>CUT HERE · STUDENT COPY</span></div>` + half("Student copy"));
    }
    case "sale": {
      const rows = d.items.map((i: any) => `<tr><td>${E(i.name)}</td><td class="r">${i.qty}</td><td class="r">${inr2(i.price)}</td><td class="r">${inr2(i.qty * i.price)}</td></tr>`).join("");
      return docHtml(head, "Canteen receipt", d.order_no, dmyt(d.created_at),
        kv([["Student", sname(d.student)], ["Admission no", d.student?.adm], ["Class", d.student?.class], ["Paid by", d.paid_by === "wallet" ? "Smart wallet" : "Cash"]]) +
        `<table><tr><th>Item</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr>${rows}<tr class="tot"><td colspan="3">Total</td><td class="r">${inr2(d.total)}</td></tr></table>` +
        (d.paid_by === "wallet" && d.balance != null ? `<div class="box">Wallet balance after this purchase: <b>${inr2(d.balance)}</b></div>` : "") +
        `<div style="text-align:center;margin-top:10px"><span class="stamp ${d.status === "cancelled" ? "bad" : "ok"}">${d.status === "cancelled" ? "CANCELLED · REFUNDED" : "PAID"}</span></div><div class="foot">Thank you · ${E(head.school)} canteen</div>`, { size: "a5" });
    }
    case "issue": {
      const rows = d.lines.map((l: any) => `<tr><td>${E(l.sku || "")}</td><td>${E(l.name)}${l.size ? ` (${E(l.size)})` : ""}</td><td class="r">${l.qty}</td><td class="r">${inr2(l.price)}</td><td class="r">${inr2(l.qty * l.price)}</td></tr>`).join("");
      return docHtml(head, "Uniform & store issue", d.issue_no, dmy(d.created_at),
        kv([["Student", sname(d.student)], ["Admission no", d.student?.adm], ["Class", d.student?.class], ["Billing", d.billing]]) +
        `<table><tr><th>SKU</th><th>Item</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr>${rows}<tr class="tot"><td colspan="4">Total</td><td class="r">${inr2(d.total)}</td></tr></table>` +
        `<div class="box">${d.billing === "Fee invoice" ? `Added to the student's fee account${d.fee_ref ? ` as <b>${E(d.fee_ref)}</b>` : ""} — payable with the next fee instalment.` : d.billing === "Complimentary" ? "Issued free of charge." : "Paid in cash at the store counter."}</div>` +
        kv([["Receipt status", d.receipt], ["Received by", d.received_by], ["Received on", dmy(d.received_at)], ["Notes", d.notes]]) +
        `<div class="sig"><div>Store in-charge</div><div>Received by (parent / student)</div></div>`);
    }
    case "fine":
      return docHtml(head, "Library fine receipt", d.receipt_no || "Unpaid", dmy(new Date().toISOString()),
        kv([["Member", d.member], ["ID", d.member_code], ["Class / role", d.member_class], ["Book", `${d.book?.title} (${d.book?.accession})`]]) +
        kv([["Issued", dmy(d.issued_at)], ["Due", dmy(d.due_at)], ["Returned", dmy(d.returned_at)], ["Days late", d.late_days || "—"]]) +
        `<table><tr><th>Description</th><th class="r">Amount</th></tr><tr><td>Late return fine</td><td class="r">${inr2(d.fine)}</td></tr><tr class="tot"><td>Total ${d.fine_paid ? "received" : "due"}</td><td class="r">${inr2(d.fine)}</td></tr></table>` +
        `<div style="text-align:center"><span class="stamp ${d.fine_paid ? "ok" : "warn"}">${d.fine_paid ? "PAID" : "DUE"}</span></div><div class="sig"><div>Librarian</div><div>Member</div></div>`, { size: "a5" });
    case "loan":
      return docHtml(head, "Library issue slip", `LN-${String(d.id).padStart(5, "0")}`, dmy(d.issued_at),
        kv([["Member", d.member], ["ID", d.member_code], ["Class / role", d.member_class], ["Renewals", `${d.renewals} of ${d.rules?.max_renewals ?? 2}`]]) +
        `<div class="box" style="font-size:13px"><b>${E(d.book?.title)}</b><br><span style="color:#5B677E">${E(d.book?.author)} · Accession ${E(d.book?.accession)} · ${E(d.book?.shelf || "")}</span></div>` +
        `<div style="text-align:center;margin:14px 0"><div class="k">Please return by</div><div class="big">${dmy(d.due_at)}</div></div>` +
        `<div class="foot">Late fine ${inr(d.rules?.fine_per_day ?? 2)} per day · Renew at the desk or in the portal (max ${d.rules?.max_renewals ?? 2})</div>`, { size: "a5" });
    case "visitor": {
      const qr = await qrData(d.token || d.pass_no, 240);
      const when = d.in_at || d.expected_at;
      const until = when ? new Date(new Date(when.replace(" ", "T")).getTime() + (d.valid_hours || 8) * 3600e3).toISOString().replace("T", " ").slice(0, 16) : null;
      return docHtml(head, "Visitor pass", d.pass_no, dmyt(when), `
        <div class="badge-top"><div style="font-size:10px;letter-spacing:.16em;opacity:.7;font-weight:800">${E(head.school.toUpperCase())}</div><div class="big" style="margin-top:4px">VISITOR PASS</div><div style="font-size:12px;opacity:.8">${E(d.pass_no)} · ${E(d.category || "Visitor")}</div></div>
        <div class="badge-body" style="text-align:center">
        ${d.photo ? `<img src="${d.photo}" alt="" style="width:84px;height:84px;border-radius:14px;object-fit:cover;border:2px solid #E2E6EF;margin-bottom:6px">` : ""}
        <div style="font-size:19px;font-weight:800">${E(d.name)}</div><div style="color:#5B677E;font-size:12px">${E(d.category || "")} · Host: ${E(d.host)}</div>
        <img src="${qr}" alt="QR" style="width:150px;height:150px;margin:10px auto 4px;display:block">
        <div style="font-size:10.5px;color:#5B677E;font-family:ui-monospace,monospace">${E(d.token || "")}</div>
        <div style="text-align:left">${kv([["Purpose", d.purpose], ["Phone", d.phone], [d.in_at ? "Checked in" : "Expected", dmyt(when)], ["Valid until", dmyt(until)]])}</div>
        ${d.items ? `<div class="box" style="text-align:left">Carrying: ${E(d.items)}</div>` : ""}
        <div style="font-size:10.5px;color:#5B677E;border-top:1px dashed #CBD5E1;padding-top:8px">${d.status === "Expected" ? "Show this QR at the gate — security will scan it to check you in." : "Wear this pass at all times. Scan the QR at the gate on exit."}</div></div>`, { size: "card", raw: true });
    }
    case "gatepass": {
      const qr = await qrData(d.code, 200);
      return docHtml(head, "Gate pass", d.code, dmyt(d.created_at), `
        <div class="badge-top"><div style="font-size:10px;letter-spacing:.16em;opacity:.7;font-weight:800">${E(head.school.toUpperCase())}</div><div class="big" style="margin-top:4px">GATE PASS</div><div style="font-size:12px;opacity:.8">${E(d.code)}</div></div>
        <div class="badge-body" style="text-align:center"><div style="font-size:19px;font-weight:800">${E(d.holder)}</div><div style="color:#5B677E;font-size:12px">${E(d.holder_type)}${d.student ? ` · ${E(d.student.adm)} · ${E(d.student.class)}` : ""}</div>
        <img src="${qr}" alt="QR" style="width:130px;height:130px;margin:10px auto 4px;display:block">
        <div style="text-align:left">${kv([["Purpose", d.purpose], ["Items", d.items], ["Valid until", dmyt(d.valid_until)], ["Issued by", d.issued_by]])}</div>
        <span class="stamp ${d.status === "active" ? "ok" : "bad"}">${E(String(d.status).toUpperCase())}</span>
        <div class="sig"><div>Front desk</div><div>Gate security</div></div></div>`, { size: "card", raw: true });
    }
    case "complaint":
      return docHtml(head, "Complaint acknowledgement", d.code, dmyt(d.created_at),
        kv([["Complainant", d.name], ["Phone", d.phone], ["Category", d.category], ["Priority", d.priority]]) +
        `<div class="box"><b>Complaint:</b> ${E(d.issue)}</div>` +
        kv([["Assigned to", d.assigned || "Front desk"], ["Respond by (SLA)", dmyt(d.sla_due)], ["Status", d.status], ["Resolved", dmyt(d.resolved_at)]]) +
        (d.resolution ? `<div class="box"><b>Resolution:</b> ${E(d.resolution)}</div>` : "") +
        `<div class="foot">Quote ${E(d.code)} when you follow up · ${E(head.phone || "")} ${E(head.email || "")}</div>`, { size: "a5" });
    case "health":
      return docHtml(head, "Health room visit", `HV-${String(d.id).padStart(5, "0")}`, dmyt(d.visited_at),
        kv([["Student", sname(d.student)], ["Admission no", d.student?.adm], ["Class", d.student?.class], ["Attended by", d.nurse]]) +
        kv([["Temperature", d.temp ? `${d.temp} °F` : "—"], ["Blood pressure", d.bp], ["Pulse", d.pulse ? `${d.pulse} bpm` : "—"], ["SpO₂", d.spo2 ? `${d.spo2}%` : "—"]], true) +
        `<div class="box"><b>Complaint:</b> ${E(d.complaint)}</div><div class="box"><b>Action taken:</b> ${E(d.action || "—")}</div>` +
        (d.profile ? `<div class="box"><b>Known allergies:</b> ${E(d.profile.allergies || "None")} · <b>Conditions:</b> ${E(d.profile.conditions || "None")}</div>` : "") +
        `<div>${d.sent_home ? '<span class="stamp warn">SENT HOME</span>' : '<span class="stamp ok">RETURNED TO CLASS</span>'}${d.follow_up ? ' &nbsp; <span class="stamp warn">FOLLOW-UP</span>' : ""}</div>` +
        `<div class="sig"><div>School nurse</div><div>Parent acknowledgement</div></div>`, { size: "a5" });
    case "pickup":
      return docHtml(head, "Early pickup pass", d.pass_no, dmyt(d.out_at),
        kv([["Student", sname(d.student)], ["Admission no", d.student?.adm], ["Class", d.student?.class], ["Released at", dmyt(d.out_at)]]) +
        kv([["Collected by", d.picked_by], ["Relation", d.relation], ["Phone", d.phone], ["Approved by", d.approved_by]]) +
        `<div class="box"><b>Reason:</b> ${E(d.reason)}</div><div style="text-align:center"><span class="stamp ok">RELEASED</span></div><div class="sig"><div>Front desk</div><div>Collected by</div><div>Gate security</div></div>`, { size: "a5" });
    case "breakage":
      return docHtml(head, "Lab breakage charge", `LB-${String(d.id).padStart(5, "0")}`, dmy(d.created_at),
        kv([["Student", sname(d.student) || "—"], ["Admission no", d.student?.adm], ["Lab", d.lab], ["Item", `${d.asset} (${d.code})`]]) +
        `<table><tr><th>Description</th><th class="r">Qty</th><th class="r">Charge</th></tr><tr><td>${E(d.description || "Breakage")} · ${E(d.severity)}</td><td class="r">${d.qty}</td><td class="r">${inr2(d.charge)}</td></tr><tr class="tot"><td colspan="2">Total</td><td class="r">${inr2(d.charge)}</td></tr></table>` +
        `<div class="box">${d.status === "charged" ? `Billed to the fee account as <b>${E(d.fee_ref)}</b>.` : d.status === "waived" ? "Charge waived by the lab in-charge." : "Pending — not yet billed."}</div><div class="sig"><div>Lab in-charge</div><div>Student</div><div>Parent</div></div>`, { size: "a5" });
    case "route": {
      const stopRows = d.stops.map((s: any) => { const n = d.students.filter((x: any) => x.stop_id === s.id); return `<tr><td>${s.seq}</td><td><b>${E(s.name)}</b>${s.landmark ? `<br><span style="color:#5B677E">${E(s.landmark)}</span>` : ""}</td><td>${E(s.pickup_time || "—")}</td><td>${E(s.drop_time || "—")}</td><td class="r">${n.length}</td></tr>`; }).join("");
      const stuRows = d.students.map((s: any, i: number) => `<tr><td>${i + 1}</td><td>${E(s.name)}</td><td>${E(s.adm)}</td><td>${E(s.class)}</td><td>${E(d.stops.find((x: any) => x.id === s.stop_id)?.name || "—")}</td><td>${E(s.phone || "—")}</td><td style="width:60px"></td></tr>`).join("");
      return docHtml(head, "Route sheet & manifest", d.route.code, nowStr(),
        kv([["Route", d.route.name], ["Bus", `${d.route.v_code || d.route.bus_no || "—"} · ${d.route.v_reg || ""}`], ["Driver", `${d.route.driver_name || "—"} ${d.route.driver_phone ? `· ${d.route.driver_phone}` : ""}`], ["Attendant", `${d.route.attendant_name || "—"} ${d.route.attendant_phone ? `· ${d.route.attendant_phone}` : ""}`]]) +
        kv([["From", d.route.start_point], ["To", d.route.destination], ["Timing", `${d.route.start_time || "—"} – ${d.route.end_time || "—"}`], ["Students", `${d.students.length} / ${d.route.v_cap || "—"} seats`]]) +
        `<h3 style="font-size:13px;margin:14px 0 4px">Stops</h3><table><tr><th>#</th><th>Stop</th><th>Pickup</th><th>Drop</th><th class="r">Students</th></tr>${stopRows}</table>` +
        `<h3 style="font-size:13px;margin:14px 0 4px">Student manifest</h3><table><tr><th>#</th><th>Student</th><th>Adm no</th><th>Class</th><th>Stop</th><th>Parent phone</th><th>Tick</th></tr>${stuRows}</table>` +
        `<div class="sig"><div>Transport manager</div><div>Driver</div><div>Attendant</div></div>`);
    }
    case "menu": {
      const meals = ["Breakfast", "Lunch", "Evening Snack", "Dinner"];
      const cell = (day: string, meal: string) => { const m = d.meals.find((x: any) => x.day === day && x.meal === meal); return m ? `${E(m.items)}${m.diet ? `<br><span style="color:#047857;font-size:9.5px">${E(m.diet)}</span>` : ""}` : "—"; };
      return docHtml(head, "Hostel weekly menu", `Week of ${dmy(d.week)}`, d.status,
        `<table class="menu"><tr><th>Meal</th>${DAYS.map(x => `<th>${x}</th>`).join("")}</tr>${meals.map(m => `<tr><th>${m}</th>${DAYS.map(day => `<td>${cell(day, m)}</td>`).join("")}</tr>`).join("")}</table><div class="foot">Menu may change for festivals · Report allergies to the warden</div>`);
    }
  }
  throw new Error("Unknown document");
}

/** Student transport pass — built from the route detail already in hand. */
export function transportPass(head: any, route: any, s: any, stop: any) {
  return docHtml(head, "Transport pass", `TP-${route.code}-${s.adm}`, "", `
    <div class="badge-top"><div style="font-size:10px;letter-spacing:.16em;opacity:.7;font-weight:800">${E(head.school.toUpperCase())}</div><div class="big" style="margin-top:4px">BUS PASS · ${E(route.code)}</div><div style="font-size:12px;opacity:.8">${E(route.name)}</div></div>
    <div class="badge-body"><div style="font-size:19px;font-weight:800">${E(s.name)}</div><div style="color:#5B677E;font-size:12px">${E(s.adm)} · ${E(s.class)}</div>
    ${kv([["Stop", stop?.name || "—"], ["Pickup", stop?.pickup_time || "—"], ["Drop", stop?.drop_time || "—"], ["Bus", route.v_code || route.bus_no || "—"]])}
    ${kv([["Driver", route.driver_name], ["Driver phone", route.driver_phone]])}
    <div style="font-size:10.5px;color:#5B677E;border-top:1px dashed #CBD5E1;padding-top:8px">Show this pass when boarding. Valid for the current academic year.</div></div>`, { size: "card", raw: true });
}
