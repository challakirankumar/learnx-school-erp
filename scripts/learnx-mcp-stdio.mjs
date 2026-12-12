#!/usr/bin/env node
// LearnX AI Command Centre — MCP server over stdio (Edition 7, §M2).
// Production shape: the LearnX engine stays in the API; this bridge speaks newline-delimited
// JSON-RPC on stdin/stdout (logs on stderr) and forwards every message to the Streamable HTTP
// endpoint. Handshake-era elicitation arrives as an SSE event on the same response stream:
// the bridge surfaces it on stdout as a server→client request, POSTs the client's answer
// back (matched by id), and relays the final result event when the server sends it.
//
//   LEARNX_API=http://localhost:3001        (default) the LearnX API base
//   LEARNX_TOKEN=<LearnX bearer token>      staff user — the token decides who you are
//   LEARNX_AUDIENCE=visitor                 use the public endpoint /api/v1/mcp/public (no token)
//
// Claude Desktop / any MCP client:
//   { "mcpServers": { "learnx": { "command": "node", "args": ["scripts/learnx-mcp-stdio.mjs"],
//       "env": { "LEARNX_API": "https://erp.school.example", "LEARNX_TOKEN": "…" } } } }
import { createInterface } from "node:readline";

const API = process.env.LEARNX_API ?? "http://localhost:3001";
const AUDIENCE = process.env.LEARNX_AUDIENCE ?? (process.env.LEARNX_TOKEN ? "staff" : "visitor");
const PATH = AUDIENCE === "visitor" ? "/api/v1/mcp/public" : "/api/v1/mcp";
const log = (m) => process.stderr.write(`[learnx-mcp] ${m}\n`);

let nextId = 0;
const idMap = new Map(); // bridge id (what the client sees) → server id (what the API expects)
let sessionId = null;    // Mcp-Session-Id from the handshake era (initialize → every later call)
const write = (m) => process.stdout.write(JSON.stringify(m) + "\n");

async function post(body) {
  const headers = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    ...(AUDIENCE === "visitor" ? {} : { authorization: `Bearer ${process.env.LEARNX_TOKEN}` }),
    ...(sessionId && body.method !== "initialize" ? { "Mcp-Session-Id": sessionId } : {}),
  };
  const r = await fetch(API + PATH, { method: "POST", headers, body: JSON.stringify(body) });
  const sid = r.headers.get("mcp-session-id");
  if (sid) sessionId = sid; // initialize (re)news the session; later calls reuse it
  const ct = String(r.headers.get("content-type") ?? "");
  if (ct.includes("text/event-stream")) return relayStream(r); // elicitation, then the result
  if (r.status === 202) return null; // notification / client answer accepted
  if (!r.ok) {
    // surface transport errors as JSON-RPC errors so the client never hangs
    const text = await r.text().catch(() => "");
    let message = `LearnX API HTTP ${r.status}`;
    try { message = JSON.parse(text)?.error?.message ?? message; } catch { }
    return { jsonrpc: "2.0", id: body.id ?? null, error: { code: -32001, message } };
  }
  return r.json();
}

/** Consume an SSE response: server→client requests go to stdout; the final result is returned. */
async function relayStream(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const line = block.split("\n").find((l) => l.startsWith("data: "));
      if (!line) continue;
      const msg = JSON.parse(line.slice(6));
      if (msg.method) {
        // the server asks the person through this client — surface it (with a bridge id we can
        // map back to the server's id when the answer returns) and keep reading for the result
        const bridgeId = `learnx-${++nextId}`;
        idMap.set(bridgeId, msg.id);
        write({ jsonrpc: "2.0", id: bridgeId, method: msg.method, params: msg.params ?? {} });
      } else {
        result = msg;
        write(msg);
      }
    }
  }
  return result;
}

async function handleLine(msg) {
  // the client's answer to a server→client request: rewrite the id back to the server's own
  if (!msg.method && msg.id !== undefined && idMap.has(String(msg.id))) {
    const serverId = idMap.get(String(msg.id));
    idMap.delete(String(msg.id));
    return handleLine({ ...msg, id: serverId });
  }
  try {
    const out = await post(msg);
    // a plain JSON reply is written once; SSE replies were already relayed event by event
    if (out && out.jsonrpc) write(out);
  } catch (e) {
    log(`transport error: ${e.message}`);
    if (msg?.id !== undefined && msg?.id !== null) write({ jsonrpc: "2.0", id: msg.id, error: { code: -32603, message: `LearnX API unreachable: ${e.message}` } });
  }
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); }
  handleLine(msg); // client answers to our server→client requests are POSTed back the same way
});
rl.on("close", () => log("stdin closed"));

log(`stdio bridge ready · ${API}${PATH} · ${AUDIENCE}`);
