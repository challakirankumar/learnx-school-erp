// LearnX AI Command Centre · MCP server (Model Context Protocol). Zero dependencies, Node 18+.
// Lets any MCP host — Claude, ChatGPT/Codex, Cursor, VS Code, your own agent — read the school's data and do work through
// exactly the same Command Centre: same permissions, same previews, same proof. Writes are two-step: a tool returns a
// PLAN; a person approves it (approve_plan is marked destructive, so hosts ask first, and the server also asks the
// person directly through MCP elicitation when the host supports it).
//
//   import { createMcpServer, serveStdio, serveHttp } from './cc-mcp.js';
//   const mcp = createMcpServer({ cc });                 // cc = createCommandCentre({ store: yourStore, userId })
//   serveStdio(mcp);                                     // local hosts (Claude Desktop, Cursor …)
//   serveHttp(mcp, { port: 8787, token: process.env.LEARNX_MCP_TOKEN });   // remote hosts: POST /mcp (Streamable HTTP)
//
// Demo:  node src/cc-mcp.js --school in --user admin            (stdio)
//        node src/cc-mcp.js --school ng --http 8787 --token x   (HTTP)
import { compact } from './cc-agent.js';

const PROTOCOL = '2025-06-18';
const text = o => ({ content: [{ type: 'text', text: typeof o === 'string' ? o : JSON.stringify(o, null, 1) }], structuredContent: o && typeof o === 'object' && !Array.isArray(o) ? o : undefined });

export function createMcpServer({ cc, name = 'learnx-command-centre', version = '14.0.0' }) {
  let clientCaps = {}; let requestClient = null;   // set by the transport: (method, params) → Promise<result>
  const tools = [
    { name: 'ask', title: 'Ask or instruct the school ERP', description: 'Run one plain-language request through the LearnX Command Centre for the signed-in user. Reads (lists, counts, totals, results, attendance, fees, examinations) return data. Changes (collect a fee, mark attendance, message parents, enter marks, approve sheets, calculate/publish results, close term) return a PLAN with checks and effects — nothing is saved until approve_plan. One job per call. Examples: "list of students of grade 8 section B", "who owes fees in JSS 1-A", "8-B maths sheet", "8-B maths exam: Aarav Deshmukh 62", "calculate results for 8-B", "close term for 8-B".',
      inputSchema: { type: 'object', properties: { request: { type: 'string' } }, required: ['request'] }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false } },
    { name: 'approve_plan', title: 'Approve a plan (saves changes)', description: 'Run a plan returned by ask, after the person has seen its preview. Saves, verifies and records proof (run number + sha-256). Only call when the person has explicitly approved this plan.',
      inputSchema: { type: 'object', properties: { plan_id: { type: 'string' } }, required: ['plan_id'] }, annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: false } },
    { name: 'cancel_plan', title: 'Cancel a plan', description: 'Drop a plan without saving anything.', inputSchema: { type: 'object', properties: { plan_id: { type: 'string' } }, required: ['plan_id'] }, annotations: { readOnlyHint: false, destructiveHint: false } },
    { name: 'undo_run', title: 'Undo a run', description: 'Reverse a run (where the command allows it) within 30 minutes, by run number, e.g. CC-2026-000012.', inputSchema: { type: 'object', properties: { run_no: { type: 'string' } }, required: ['run_no'] }, annotations: { destructiveHint: true } },
    { name: 'pending_plans', title: 'Plans waiting for approval', description: 'List plans created in this session that have not been approved or cancelled.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
    { name: 'list_capabilities', title: 'What can I do here?', description: 'The commands available to the signed-in user, with an example for each.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
    { name: 'get_file', title: 'Download a file a reply offered', description: 'Excel workbooks (score sheets, broadsheets) and ZIPs of report cards that a reply lists under files. Returns base64.', inputSchema: { type: 'object', properties: { make: { type: 'object', description: 'The make object from reply.files[]' } }, required: ['make'] }, annotations: { readOnlyHint: true } },
  ];
  const prompts = [
    { name: 'close-term', title: 'Close the term for a class', description: 'Check, approve ready sheets, calculate, publish and prepare report cards — with one approval.', arguments: [{ name: 'class', description: 'e.g. 8-B or JSS 1-A', required: true }] },
    { name: 'fee-follow-up', title: 'Fee follow-up', description: 'Who owes fees, how much, and a polite reminder to their parents (as a plan).', arguments: [{ name: 'class', description: 'Optional class', required: false }] },
    { name: 'daily-close', title: 'Close the day', description: 'Day book, attendance and absentee messages.', arguments: [] },
    { name: 'class-report', title: 'Class report', description: 'Students, attendance, fees due and results for one class.', arguments: [{ name: 'class', required: true }] },
  ];
  const promptText = (n, a = {}) => ({ 'close-term': `Use the LearnX tools to close the term for ${a.class}. First ask "review queue" and "${a.class} sheets" to see what is missing. If marks are missing, tell me which and stop. Otherwise ask "close term for ${a.class}", show me the plan, and wait for my approval before approve_plan.`,
    'fee-follow-up': `Ask "who owes fees${a.class ? ' in ' + a.class : ''}", summarise the total and the top 10, then ask "remind${a.class ? ' ' + a.class : ''} parents who owe fees" and show me the plan. Do not approve it until I say so.`,
    'daily-close': 'Ask "close the day", show me the plan, and wait for my approval.',
    'class-report': `For ${a.class}: ask "list of students of ${a.class}", "attendance ${a.class} this month", "students with fees due in ${a.class}", and "broadsheet ${a.class}". Summarise in five bullet points with the key figures.` }[n]);

  async function resources() {
    const base = [{ uri: 'learnx://school', name: 'School profile', mimeType: 'application/json' }, { uri: 'learnx://classes', name: 'Classes', mimeType: 'application/json' }, { uri: 'learnx://audit', name: 'Proof log (what the Command Centre did)', mimeType: 'application/json' }, { uri: 'learnx://capabilities', name: 'Capabilities for this user', mimeType: 'application/json' }];
    return base;
  }
  async function readResource(uri) {
    const s = cc.store; let v;
    if (uri === 'learnx://school') v = cc.school;
    else if (uri === 'learnx://classes') v = (await s.list('classes')).map(c => ({ id: c.id, name: c.name, grade: c.grade, section: c.section, class_teacher: c.class_teacher, subjects: c.subjects?.map(x => x.name) }));
    else if (uri === 'learnx://audit') v = ['super_admin', 'head'].includes(cc.user.role) ? (await s.list('audit')).slice(-100) : { error: 'Only the head or an administrator can read the proof log.' };
    else if (uri === 'learnx://capabilities') v = cc.commandsFor();
    else { const m = uri.match(/^learnx:\/\/class\/([^/]+)\/(students|broadsheet)$/); if (!m) throw rpcError(-32002, `Resource not found: ${uri}`); const r = await cc.ask(m[2] === 'students' ? `list of students of ${decodeURIComponent(m[1])}` : `broadsheet ${decodeURIComponent(m[1])}`); v = compact(r, 200); }
    return { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(v, null, 1) }] };
  }
  async function callTool(name, a = {}) {
    if (name === 'ask') { const r = await cc.ask(String(a.request ?? '')); const o = compact(r); if (r.kind === 'plan') { o.plan_id = r.planId; o.run_no = r.run_no; o.next = r.canApprove ? 'Show this plan to the person. Call approve_plan only after they approve it.' : 'This plan cannot be approved until the problems in checks.errors are fixed.'; } if (r.files?.length) o.files = r.files; if (r.docs?.length) o.documents = r.docs.map(d => d.title); return text(o); }
    if (name === 'approve_plan') {
      const p = cc.pending().find(x => x.id === a.plan_id); if (!p) return { ...text(`No pending plan ${a.plan_id}.`), isError: true };
      if (clientCaps.elicitation && requestClient) {
        const ans = await requestClient('elicitation/create', { message: `Approve “${p.plan.title}”?\n${(p.plan.effects ?? []).join('\n')}\nRun ${p.run_no}. Nothing is saved unless you approve.`, requestedSchema: { type: 'object', properties: { approve: { type: 'boolean', title: 'Approve and run' } }, required: ['approve'] } }).catch(() => null);
        if (!ans || ans.action !== 'accept' || !ans.content?.approve) { await cc.cancel(a.plan_id); return text({ status: 'cancelled', reason: 'The person did not approve.' }); }
      }
      const d = await cc.approve(a.plan_id); return { ...text({ kind: d.kind, summary: d.summary, verified: d.verified, proof: d.proof, records: d.records, documents: d.docs?.map(x => x.title) }), isError: d.kind === 'error' };
    }
    if (name === 'cancel_plan') return text((await cc.cancel(a.plan_id)).summary);
    if (name === 'undo_run') { const d = await cc.undo(a.run_no); return { ...text(d.summary), isError: d.kind === 'error' }; }
    if (name === 'pending_plans') return text(cc.pending().map(p => ({ plan_id: p.id, title: p.plan.title, run_no: p.run_no, said: p.said })));
    if (name === 'list_capabilities') return text(cc.commandsFor().map(c => ({ title: c.title, example: c.example, kind: c.kind, area: c.area })));
    if (name === 'get_file') { const f = await cc.file(a.make); return { content: [{ type: 'resource', resource: { uri: `learnx://file/${encodeURIComponent(f.name)}`, mimeType: f.mime, blob: Buffer.from(f.bytes).toString('base64') } }] }; }
    throw rpcError(-32602, `Unknown tool ${name}`);
  }

  /** Handle one JSON-RPC message; returns a response object, or null for notifications. */
  async function handle(msg) {
    const { id, method, params = {} } = msg; if (method === undefined) return null;
    const ok = result => (id === undefined ? null : { jsonrpc: '2.0', id, result });
    try {
      switch (method) {
        case 'initialize': clientCaps = params.capabilities ?? {}; return ok({ protocolVersion: [PROTOCOL, '2025-03-26', '2024-11-05'].includes(params.protocolVersion) ? params.protocolVersion : PROTOCOL, capabilities: { tools: { listChanged: false }, resources: { listChanged: false }, prompts: { listChanged: false }, logging: {} }, serverInfo: { name, title: 'LearnX AI Command Centre', version }, instructions: `School ERP for ${cc.school.name}, signed in as ${cc.user.name} (${cc.roleLabel()}). Use ask for anything; changes return plans that need the person's approval before approve_plan.` });
        case 'notifications/initialized': case 'notifications/cancelled': return null;
        case 'ping': return ok({});
        case 'logging/setLevel': return ok({});
        case 'tools/list': return ok({ tools });
        case 'tools/call': return ok(await callTool(params.name, params.arguments));
        case 'resources/list': return ok({ resources: await resources() });
        case 'resources/templates/list': return ok({ resourceTemplates: [{ uriTemplate: 'learnx://class/{class}/students', name: 'Students of a class', mimeType: 'application/json' }, { uriTemplate: 'learnx://class/{class}/broadsheet', name: 'Broadsheet of a class', mimeType: 'application/json' }] });
        case 'resources/read': return ok(await readResource(params.uri));
        case 'prompts/list': return ok({ prompts });
        case 'prompts/get': { const p = prompts.find(x => x.name === params.name); if (!p) throw rpcError(-32602, 'Unknown prompt'); return ok({ description: p.description, messages: [{ role: 'user', content: { type: 'text', text: promptText(p.name, params.arguments ?? {}) } }] }); }
        default: throw rpcError(-32601, `Method not found: ${method}`);
      }
    } catch (e) { return id === undefined ? null : { jsonrpc: '2.0', id, error: { code: e.code ?? -32603, message: e.message } }; }
  }
  return { handle, tools, prompts, setRequester(fn) { requestClient = fn; }, get clientCaps() { return clientCaps; } };
}
function rpcError(code, message) { const e = new Error(message); e.code = code; return e; }

/** stdio transport: newline-delimited JSON-RPC on stdin/stdout. Supports server → client requests (elicitation). */
export function serveStdio(server, { input = process.stdin, output = process.stdout } = {}) {
  let buf = ''; let seq = 0; const waiting = new Map();
  const send = o => output.write(JSON.stringify(o) + '\n');
  server.setRequester((method, params) => new Promise((resolve, reject) => { const id = `s${++seq}`; waiting.set(id, { resolve, reject }); send({ jsonrpc: '2.0', id, method, params }); setTimeout(() => { if (waiting.delete(id)) reject(new Error('timeout')); }, 300000); }));
  input.setEncoding('utf8');
  input.on('data', async chunk => { buf += chunk; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue; let m; try { m = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
    if (m.method === undefined && m.id != null && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); continue; }
    server.handle(m).then(r => { if (r) send(r); }); } });
}

/** Streamable HTTP transport (JSON responses): POST /mcp. Protect it with a bearer token and HTTPS in production. */
export async function serveHttp(server, { port = 8787, token = null, path = '/mcp', host = '127.0.0.1' } = {}) {
  const http = await import('node:http');
  const srv = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== path) { res.writeHead(404).end(); return; }
    if (token && req.headers.authorization !== `Bearer ${token}`) { res.writeHead(401, { 'www-authenticate': 'Bearer' }).end(); return; }
    if (req.method === 'GET' || req.method === 'DELETE') { res.writeHead(405, { allow: 'POST' }).end(); return; }
    if (req.method !== 'POST') { res.writeHead(405).end(); return; }
    let body = ''; for await (const c of req) body += c;
    let msg; try { msg = JSON.parse(body); } catch { res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })); return; }
    const batch = Array.isArray(msg) ? msg : [msg]; const out = (await Promise.all(batch.map(m => server.handle(m)))).filter(Boolean);
    if (!out.length) { res.writeHead(202).end(); return; }
    res.writeHead(200, { 'content-type': 'application/json', 'mcp-session-id': req.headers['mcp-session-id'] ?? 'learnx' }).end(JSON.stringify(Array.isArray(msg) ? out : out[0]));
  });
  await new Promise(r => srv.listen(port, host, r)); return srv;
}

// ── run as a demo server ─────────────────────────────────────────────────────────────────────────────────────────
if (typeof process !== 'undefined' && process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const arg = k => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };
  const { createMemoryStore, demoSeed } = await import('./cc-store.js'); const { demoSeedIndia } = await import('./cc-seed-in.js'); const { createCommandCentre } = await import('./cc-core.js');
  const store = createMemoryStore(arg('school') === 'ng' ? demoSeed() : demoSeedIndia());
  const cc = createCommandCentre({ store, userId: arg('user') ?? 'admin' }); await cc.boot(arg('user') ?? 'admin');
  const mcp = createMcpServer({ cc });
  if (arg('http')) { await serveHttp(mcp, { port: Number(arg('http')), token: arg('token') }); process.stderr.write(`LearnX MCP on http://127.0.0.1:${arg('http')}/mcp\n`); }
  else serveStdio(mcp);
}
