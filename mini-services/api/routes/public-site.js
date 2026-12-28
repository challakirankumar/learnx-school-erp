// Public school website helpers (no sign-in): parent self-registration.
// A parent can create their own LearnX account only when the details match the school's
// records: the child's admission number, the child's date of birth and the guardian email
// the school already holds. Anything else is refused with a plain explanation.
import { Router } from "express";
import { get, run, ok, fail } from "../lib/db.js";
import { scryptHash } from "../lib/identity.js";

const r = Router();
const tries = new Map(); // ip → timestamps (simple rate limit)

r.post("/api/public/parent-register", (req, res) => {
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "?").split(",")[0].trim();
  const nowMs = Date.now();
  const list = (tries.get(ip) || []).filter((t) => nowMs - t < 15 * 60 * 1000);
  if (list.length >= 8) return res.status(429).json(fail("Too many attempts from your network — please try again in 15 minutes.", 429));
  list.push(nowMs); tries.set(ip, list);

  const b = req.body || {};
  const name = String(b.name || "").trim();
  const email = String(b.email || "").trim().toLowerCase();
  const phone = String(b.phone || "").trim();
  const adm = String(b.admission_no || "").trim().toUpperCase();
  const dob = String(b.dob || "").trim();
  const password = String(b.password || "");
  if (!name || !email || !adm || !dob || !password) return res.status(400).json(fail("Please fill in every field."));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json(fail("Please enter a valid email address."));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return res.status(400).json(fail("Please pick your child's date of birth."));
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) return res.status(400).json(fail("Choose a password of at least 8 characters with letters and numbers."));

  const st = get(`SELECT s.id, s.status, s.dob, g.email AS g_email FROM students s LEFT JOIN guardians g ON g.id=s.guardian_id WHERE UPPER(s.admission_no)=?`, [adm]);
  const mismatch = "We could not match these details with the school's records. Check the admission number, date of birth and the email you gave the school, or contact the school office.";
  if (!st || String(st.dob || "").slice(0, 10) !== dob || String(st.g_email || "").toLowerCase() !== email) return res.status(400).json(fail(mismatch));
  if (st.status !== "Active") return res.status(403).json(fail("This student is no longer enrolled, so a new LearnX account cannot be created. Please contact the school office.", 403));
  if (get("SELECT id FROM users WHERE lower(email)=?", [email])) return res.status(409).json(fail("An account with this email already exists — please sign in, or use Forgot password.", 409));

  run("INSERT INTO users (name,email,password_hash,role,phone,status) VALUES (?,?,?,?,?, 'Active')", [name, email, scryptHash(password), "Parent", phone || null]);
  res.json(ok({ message: "Your parent account is ready. Sign in with your email and the password you chose." }));
});

export default r;
