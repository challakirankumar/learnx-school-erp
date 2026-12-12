// AI Center routes — studio jobs, agent matrix, route optimizer (Python analytics handles compute)
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, int } from "../lib/db.js";
const r = Router();

r.get("/api/ai/studio", requireAuth(), (req, res) => {
  const jobs = all(`SELECT j.*, g.name grade, sub.name subject FROM ai_jobs j
    LEFT JOIN grades g ON g.id=j.grade_id LEFT JOIN subjects sub ON sub.id=j.subject_id ORDER BY j.id DESC`);
  res.json(ok({
    kpis: {
      pptDecks: jobs.filter(j => j.kind === "Lesson PPT" && j.status === "Completed").length,
      questionPapers: jobs.filter(j => j.kind === "Question Paper" && j.status === "Completed").length,
      evaluations: jobs.filter(j => j.kind === "Answer Evaluation" && j.status === "Completed").length,
      inProgress: jobs.filter(j => j.status === "In Progress" || j.status === "Queued").length,
    },
    jobs,
  }));
});

r.post("/api/ai/jobs", requireAuth(["Teacher", "HOD", "School Admin", "Principal"]), (req, res) => {
  const b = req.body || {};
  if (!b.kind || !b.title) return res.status(400).json(fail("Job kind and title/topic are required"));
  const n = get("SELECT COUNT(*) c FROM ai_jobs").c + 1;
  const id = run(`INSERT INTO ai_jobs (job_no,kind,title,grade_id,subject_id,input_json,status,progress,runtime,model_version,started_at,created_by,review_status)
    VALUES (?,?,?,?,?,?, 'Queued',0, 'Python 3.12', 'v1.4.2', datetime('now'), ?, 'Pending')`,
    [`JOB-2026-${String(n).padStart(4, "0")}`, b.kind, b.title, b.grade_id || null, b.subject_id || null,
     JSON.stringify(b.input || {}), req.user.name]).lastInsertRowid;
  audit(req.user, "AI_JOB_CREATE", "ai_job", id, { kind: b.kind, title: b.title });
  // simulate async progression
  setTimeout(() => { try { run("UPDATE ai_jobs SET status='In Progress', progress=35, started_at=datetime('now') WHERE id=?", [id]); } catch {} }, 1500);
  setTimeout(() => { try { run(`UPDATE ai_jobs SET status='Completed', progress=100, finished_at=datetime('now'),
    output_json='{"summary":"Generated draft awaiting review"}', artifact_path=? WHERE id=?`,
    [`/artifacts/${b.kind.toLowerCase().replace(/ /g, "-")}/${id}.zip`, id]); } catch {} }, 4200);
  res.json(ok({ id, job_no: `JOB-2026-${String(n).padStart(4, "0")}`, status: "Queued", note: "Generation runs asynchronously. Output is a draft until reviewed and published by academic staff." }));
});

r.get("/api/ai/agents", requireAuth(), (req, res) => {
  const agents = all("SELECT * FROM ai_agents ORDER BY category, name");
  const latencies = agents.map(a => a.latency_ms);
  res.json(ok({
    kpis: {
      activeAgents: agents.filter(a => a.status === "Active").length,
      runtimes: `${new Set(agents.filter(a => a.runtime.includes("Python")).size ? ["Python"] : []).size + [...new Set(agents.map(a => a.runtime.includes("LLM") ? "LLM" : a.runtime.includes("Vision") ? "Vision" : "Python"))].size} runtime mix (Python/LLM/Vision)`,
      avgLatency: Math.round(latencies.reduce((a, x) => a + x, 0) / (latencies.length || 1)),
      operationalRate: Math.round(agents.reduce((a, x) => a + x.success_rate, 0) / (agents.length || 1) * 10) / 10,
    },
    agents,
    runs: all(`SELECT r.*, a.name agent, a.code FROM ai_agent_runs r JOIN ai_agents a ON a.id=r.agent_id ORDER BY r.started_at DESC LIMIT 100`),
    categories: [...new Set(agents.map(a => a.category))],
  }));
});

r.post("/api/ai/jobs/:id/review", requireAuth(["HOD", "Principal", "School Admin"]), (req, res) => {
  const j = get("SELECT * FROM ai_jobs WHERE id=?", [req.params.id]);
  if (!j) return res.status(404).json(fail("Job not found", 404));
  const decision = req.body?.decision === "publish" ? "Reviewed" : "Rejected";
  run("UPDATE ai_jobs SET review_status=? WHERE id=?", [decision, j.id]);
  audit(req.user, `AI_JOB_${decision.toUpperCase()}`, "ai_job", j.id, {});
  res.json(ok({ review_status: decision }));
});

// Route Optimizer data (compute delegated to Python :8000)
r.get("/api/ai/route-optimizer", requireAuth(), (req, res) => {
  res.json(ok({
    routes: all("SELECT r.*, (SELECT COUNT(*) FROM bus_stops s WHERE s.route_id=r.id) stops FROM bus_routes r ORDER BY r.code"),
    pythonApi: "/api/ai/route-optimizer/run?XTransformPort=8000",
  }));
});

export default r;
