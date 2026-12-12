// Communication routes — announcements + notifications (bell)
import { Router } from "express";
import { q, q1, run, logActivity } from "../lib/db.js";

export const announcementsRouter = Router();

announcementsRouter.get("/", (req, res) => {
  const { audience } = req.query;
  let where = " WHERE a.status='ACTIVE'";
  const params = [];
  if (audience && audience !== "ALL") { where += " AND (a.audience=? OR a.audience='ALL')"; params.push(audience); }
  const rows = q(`SELECT a.*, u.name AS posted_by_name FROM announcements a
    LEFT JOIN users u ON u.id=a.posted_by${where} ORDER BY a.posted_at DESC LIMIT 50`, ...params);
  res.json({ announcements: rows });
});

announcementsRouter.post("/", (req, res) => {
  const { title, body, audience, priority } = req.body || {};
  if (!title || !body) return res.status(400).json({ error: "title and body required" });
  const now = new Date().toISOString().slice(0, 19).replace("T", " ");
  const info = run("INSERT INTO announcements (title, body, audience, priority, posted_by, posted_at, status) VALUES(?,?,?,?,?,?, 'ACTIVE')",
    title, body, audience || "ALL", priority || "NORMAL", req.user.id, now);
  run("INSERT INTO notifications (user_role,title,body,type,ref_module,ref_id,is_read,created_at) VALUES(?,?,?,?,?,?,0,?)",
    audience === "ALL" ? "ALL" : audience, `Announcement: ${title}`, body.slice(0, 120), "COMMUNICATION", "announcement", Number(info.lastInsertRowid), now);
  logActivity(req.user.name, "posted announcement", "COMMUNICATION", `${title} (${audience || "ALL"})`);
  res.json({ id: Number(info.lastInsertRowid) });
});

announcementsRouter.delete("/:id", (req, res) => {
  const a = q1("SELECT * FROM announcements WHERE id=?", req.params.id);
  if (!a) return res.status(404).json({ error: "Announcement not found" });
  run("UPDATE announcements SET status='ARCHIVED' WHERE id=?", req.params.id);
  logActivity(req.user.name, "archived announcement", "COMMUNICATION", a.title);
  res.json({ ok: true });
});

export const notificationsRouter = Router();

function roleAudience(user) {
  if (user.role === "TEACHER") return ["ALL", "TEACHERS"];
  if (user.role === "PRINCIPAL") return ["ALL", "TEACHERS"];
  return ["ALL"];
}

notificationsRouter.get("/", (req, res) => {
  const aud = roleAudience(req.user);
  const placeholders = aud.map(() => "?").join(",");
  const rows = q(`SELECT * FROM notifications WHERE user_role IN (${placeholders}) ORDER BY created_at DESC, id DESC LIMIT 30`, ...aud);
  const unread = q1(`SELECT COUNT(*) AS n FROM notifications WHERE user_role IN (${placeholders}) AND is_read=0`, ...aud).n;
  res.json({ notifications: rows, unread });
});

notificationsRouter.post("/read", (req, res) => {
  const aud = roleAudience(req.user);
  const placeholders = aud.map(() => "?").join(",");
  run(`UPDATE notifications SET is_read=1 WHERE user_role IN (${placeholders})`, ...aud);
  res.json({ ok: true });
});

notificationsRouter.post("/read/:id", (req, res) => {
  run("UPDATE notifications SET is_read=1 WHERE id=?", req.params.id);
  res.json({ ok: true });
});

export default announcementsRouter;
