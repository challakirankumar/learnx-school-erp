// One verifier for the shared audit_events hash chain.
// Two writers append to the chain with different canonical forms:
//   finance v2:  sha256(prev + JSON{actor, role, action, entity, entity_id, detail, reason, at}), first prev = "GENESIS"
//   accounting / suite modules: sha256(`${prev}|${actor}|${action}|${entity}|${entityId}|${detail}`), first prev = null
// A row is valid when it links to the previous row's hash and its hash matches either form.
import { createHash } from "crypto";
import { all } from "./db.js";

const sha = (s) => createHash("sha256").update(s).digest("hex");

export function verifyAuditChain() {
  const rows = all("SELECT * FROM audit_events ORDER BY id");
  let prevHash = null;
  const broken = [];
  for (const row of rows) {
    const linkOk = row.prev_hash === prevHash || (prevHash === null && (row.prev_hash === "GENESIS" || row.prev_hash == null));
    let detail = null;
    try { detail = row.detail ? JSON.parse(row.detail) : null; } catch { detail = row.detail; }
    const v2 = sha((row.prev_hash ?? "GENESIS") + JSON.stringify({ actor: row.actor, role: row.role, action: row.action, entity: row.entity, entity_id: row.entity_id, detail, reason: row.reason, at: row.created_at }));
    const pipe = sha(`${row.prev_hash}|${row.actor}|${row.action}|${row.entity}|${row.entity_id}|${row.detail || ""}`);
    if (!linkOk) broken.push({ id: row.id, issue: "prev_hash mismatch" });
    else if (row.hash !== v2 && row.hash !== pipe) broken.push({ id: row.id, issue: "hash mismatch" });
    prevHash = row.hash;
  }
  return { events: rows.length, verified: broken.length === 0, broken: broken.slice(0, 50), head_hash: prevHash };
}
