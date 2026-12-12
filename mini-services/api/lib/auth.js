// LearnX API — authentication (token sessions in DB)
import crypto from "node:crypto";
import { q1, run } from "./db.js";

export function hashPassword(password, salt) {
  salt = salt || crypto.randomBytes(8).toString("hex");
  const h = crypto.createHash("sha256").update(salt + password).digest("hex");
  return `${salt}:${h}`;
}

export function verifyPassword(password, stored) {
  try {
    const [salt, h] = stored.split(":");
    return crypto.createHash("sha256").update(salt + password).digest("hex") === h;
  } catch {
    return false;
  }
}

export function createSession(userId) {
  const token = crypto.randomUUID() + crypto.randomUUID().slice(0, 8);
  run("INSERT INTO sessions(token,user_id,created_at,expires_at) VALUES(?,?,datetime('now','localtime'),datetime('now','+7 days'))", token, userId);
  return token;
}

export function destroySession(token) {
  run("DELETE FROM sessions WHERE token=?", token);
}

export function userForToken(token) {
  if (!token) return null;
  const row = q1(
    `SELECT u.id, u.name, u.email, u.role, u.teacher_id, u.avatar_color, s.expires_at
     FROM sessions s JOIN users u ON u.id=s.user_id
     WHERE s.token=? AND s.expires_at > datetime('now','localtime')`, token);
  return row || null;
}

/** Express middleware: require valid bearer token */
export function requireAuth(req, res, next) {
  const header = req.headers["authorization"] || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  const user = userForToken(token);
  if (!user) return res.status(401).json({ error: "Not authenticated" });
  req.user = user;
  req.token = token;
  next();
}
