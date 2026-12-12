// Auth routes — login / logout / me
import { Router } from "express";
import { q1, run, logActivity } from "../lib/db.js";
import { verifyPassword, hashPassword, createSession, destroySession, requireAuth } from "../lib/auth.js";

const r = Router();

r.post("/login", (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: "Email and password required" });
  const user = q1("SELECT * FROM users WHERE lower(email)=lower(?)", String(email).trim());
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: "Invalid email or password" });
  }
  const token = createSession(user.id);
  logActivity(user.name, "signed in", "SYSTEM", `${user.role} logged in`);
  res.json({
    token,
    user: { id: user.id, name: user.name, email: user.email, role: user.role, teacher_id: user.teacher_id, avatar_color: user.avatar_color },
  });
});

r.post("/logout", requireAuth, (req, res) => {
  destroySession(req.token);
  logActivity(req.user.name, "signed out", "SYSTEM", "Session ended");
  res.json({ ok: true });
});

r.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

r.post("/change-password", requireAuth, (req, res) => {
  const { current_password, new_password } = req.body || {};
  const user = q1("SELECT * FROM users WHERE id=?", req.user.id);
  if (!verifyPassword(current_password || "", user.password_hash)) return res.status(400).json({ error: "Current password is incorrect" });
  if (!new_password || String(new_password).length < 6) return res.status(400).json({ error: "New password must be at least 6 characters" });
  run("UPDATE users SET password_hash=? WHERE id=?", hashPassword(new_password), req.user.id);
  logActivity(req.user.name, "changed password", "SETTINGS", "Password updated");
  res.json({ ok: true });
});

export default r;
