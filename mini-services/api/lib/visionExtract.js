// AI paper-form extraction — real VLM (GLM vision) via z-ai-web-dev-sdk.
// Returns { modelVersion, fields, confidence, warnings } or throws on failure.
// Safe fallback is handled by the caller (job → Failed with a clear message).
import { readFileSync } from "fs";

let _zaiPromise = null;
async function getClient() {
  if (!_zaiPromise) {
    _zaiPromise = import("z-ai-web-dev-sdk").then(m => m.default.create());
  }
  return _zaiPromise;
}

const PROMPT = `You are reading a school admission form (photo or scan). Extract these fields:
student_name, dob (format YYYY-MM-DD), gender (Male/Female/Other), grade (as written, e.g. "Grade 3"),
guardian_name, phone, email, address.
Reply with STRICT JSON only, no markdown fences:
{"fields":{...},"confidence":{"student_name":0-100,...},"warnings":[...]}
Rules: use null for any field that is not clearly readable; never guess or invent values;
add a warning for every field you could not read. Confidence must reflect legibility (blurry/handwritten = lower).`;

export async function runVisionExtraction(job) {
  const buf = readFileSync(job.storage_path);
  const b64 = buf.toString("base64");
  const dataUrl = `data:${job.mime};base64,${b64}`;
  const zai = await getClient();
  const resp = await zai.chat.completions.createVision({
    messages: [{
      role: "user",
      content: [
        { type: "text", text: PROMPT },
        { type: "image_url", image_url: { url: dataUrl } },
      ],
    }],
    thinking: { type: "disabled" },
  });
  let out = String(resp.choices?.[0]?.message?.content || "").trim();
  // strip markdown fences if the model added them
  out = out.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const first = out.indexOf("{"), last = out.lastIndexOf("}");
  if (first === -1 || last === -1) throw new Error("Model returned no JSON payload");
  const parsed = JSON.parse(out.slice(first, last + 1));
  const fields = parsed.fields || {};
  const confidence = parsed.confidence || {};
  const warnings = Array.isArray(parsed.warnings) ? parsed.warnings : [];
  for (const k of Object.keys(fields)) if (!(k in confidence)) confidence[k] = fields[k] ? 85 : 0;
  return { modelVersion: "GLM-V (z-ai vision)", fields, confidence, warnings };
}
