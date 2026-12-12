// "AI agents (MCP)" view: shows how an AI agent connects, which tools it gets for this user, and lets you drive the
// real MCP server exactly as an agent would — with the human approval prompts (elicitation) shown on this page.
// Transport: the stateless 2026-07-28 envelope over HTTP (/mcp, /mcp/public) when served by the kit, or the same
// MCP server core loaded into this page (live demo).
const MOD = '2026-07-28';
const NICE = { voucher_no: 'Voucher', old_amount_paise: 'Current amount', amount_paise: 'Amount', reason: 'Reason', party_ref: 'Paid to', account_ref: 'Account', head_ref: 'Head', mode: 'Mode', date: 'Date', narration: 'Narration', child_name: 'Child', grade_ref: 'Class', parent_name: 'Parent', phone: 'Mobile', visit_date: 'Visit', seats_open: 'Seats open', recipients: 'Recipients', channel: 'Channel', event: 'Event', event_date: 'Date' };
const meta = () => ({ 'io.modelcontextprotocol/protocolVersion': MOD, 'io.modelcontextprotocol/clientCapabilities': { elicitation: { form: {}, url: {} } }, 'io.modelcontextprotocol/clientInfo': { name: 'LearnX Canvas · agent console', version: '7.0' } });

export function createAgentConsole({ e, render, toast, api, getMode, getLocalApp, getUser }) {
  const A = { tools: null, steps: [], conv: null, elicit: null, approval: null, busy: false, mcpKey: null, server: null, showRaw: {}, draft: '' };
  let id = 0;
  async function server() {
    const key = getUser();
    if (getMode() === 'local' && (A.mcpKey !== key || !A.server)) {
      const { createMcpServer } = await import('./mcp/src/mcp-server.js');
      A.server = createMcpServer({ app: getLocalApp(), userKey: key, audience: key === 'visitor' ? 'visitor' : 'staff', approvalBaseUrl: location.origin });
      A.mcpKey = key;
    }
    return A.server;
  }
  async function rpc(method, params = {}) {
    const msg = { jsonrpc: '2.0', id: ++id, method, params: { ...params, _meta: meta() } };
    let out;
    if (getMode() === 'http') {
      const u = getUser(); const path = u === 'visitor' ? '/mcp/public' : '/mcp';
      const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': MOD, ...(u === 'visitor' ? {} : { authorization: `Bearer demo-${u}` }) }, body: JSON.stringify(msg) });
      out = await r.json();
    } else out = await (await server()).handle(msg, {});
    return { request: msg, response: out };
  }
  async function loadTools() { A.tools = null; render(); const { response } = await rpc('tools/list'); A.tools = response.result?.tools ?? []; render(); }
  function reset() { A.tools = null; A.steps = []; A.conv = null; A.elicit = null; A.approval = null; A.server = null; A.mcpKey = null; }

  async function call(name, args, extra = {}) {
    A.busy = true; render();
    try {
      const x = await rpc('tools/call', { name, arguments: args, ...extra });
      const r = x.response.result ?? {}; const err = x.response.error;
      const step = { name, args, x, result: r, err };
      A.steps.push(step);
      if (r.resultType === 'input_required') { const q = r.inputRequests.approval; A.elicit = { step, name, args, requestState: r.requestState, params: q.params }; if (q.params.mode === 'url') await openApproval(q.params.url); }
      const s = r.structuredContent; if (s?.conversation_id) A.conv = s.conversation_id;
    } catch (ex) { toast(ex.message); }
    finally { A.busy = false; render(); requestAnimationFrame(() => { const el = document.querySelector('.ag-log'); if (el) el.scrollTop = el.scrollHeight; }); }
  }
  async function openApproval(url) { const t = new URL(url, location.origin).searchParams.get('t'); A.approval = { t, page: await api('GET', `/approvals/${t}`), otp: '', error: null }; }
  async function finishElicit(action, content) {
    const el = A.elicit; A.elicit = null; A.approval = null;
    await call(el.name, el.args, { inputResponses: { approval: { action, ...(content ? { content } : {}) } }, requestState: el.requestState });
  }
  async function decideInLearnX(decision) {
    const ap = A.approval;
    try { await api('POST', `/approvals/${ap.t}/decide`, { decision, otp: document.getElementById('ag-otp')?.value ?? '', reason: 'Approved in LearnX', comment: 'Approved in LearnX' }); await finishElicit(decision === 'APPROVE' ? 'accept' : 'decline'); }
    catch (ex) { ap.error = ex.env?.message ?? ex.message; render(); }
  }

  const statusChip = s => `<span class="status ${({ answered: 'SUCCEEDED', completed: 'SUCCEEDED', preview_ready: 'PREVIEW_READY', needs_input: 'PLAN_PROPOSED', awaiting_human_approval: 'AWAITING_APPROVER', awaiting_approver: 'AWAITING_APPROVER', declined: 'CANCELLED', cancelled: 'CANCELLED', refused: 'FAILED', not_allowed: 'FAILED', error: 'FAILED' })[s] ?? ''}">${e(String(s ?? 'input_required').toUpperCase())}</span>`;
  function nextActions(st) {
    const s = st.result.structuredContent; if (!s) return '';
    if (s.status === 'needs_input') return `<div class="opts">${(s.options ?? []).map(o => `<button class="opt" data-act="ag-answer" data-f="${e(s.field)}" data-v="${e(o.value)}">${e(o.label)}</button>`).join('')}</div>${!(s.options ?? []).length ? `<form class="row" data-form="ag-answer" data-f="${e(s.field)}"><input class="opt" style="flex:1;border-radius:8px" name="v" placeholder="The user's answer" aria-label="Answer"><button class="btn s p">learnx_answer</button></form>` : ''}`;
    if (s.status === 'preview_ready') return `<form class="row" data-form="ag-change" data-run="${e(s.run_id)}"><input class="opt" style="flex:1;border-radius:8px" name="v" placeholder="Change, e.g. narration diesel for route 3" aria-label="Change"><button class="btn s">learnx_change_preview</button></form>
      <div class="row"><button class="btn s p" data-act="ag-submit" data-run="${e(s.run_id)}">learnx_submit_for_approval</button><button class="btn s" data-act="ag-wo" data-run="${e(s.run_id)}">learnx_work_order</button><button class="btn s d" data-act="ag-cancel" data-run="${e(s.run_id)}">learnx_cancel</button></div>`;
    if (['completed', 'awaiting_approver', 'answered', 'awaiting_human_approval'].includes(s.status) && s.run_id) return `<div class="row">${s.status === 'awaiting_human_approval' ? `<button class="btn s" data-act="ag-run" data-run="${e(s.run_id)}">learnx_run</button>` : ''}<button class="btn s" data-act="ag-wo" data-run="${e(s.run_id)}">learnx_work_order</button></div>`;
    return '';
  }
  function view(origin) {
    const u = getUser(); const visitor = u === 'visitor'; const http = getMode() === 'http';
    const endpoint = `${origin}${visitor ? '/mcp/public' : '/mcp'}`;
    const cfg = JSON.stringify({ mcpServers: { learnx: visitor ? { url: endpoint } : { command: 'node', args: ['kit/mcp/bin/learnx-mcp.js'], env: { LEARNX_USER: u, LEARNX_APPROVAL_PORT: '8787' } } } }, null, 2);
    const remote = JSON.stringify({ mcpServers: { learnx: { url: endpoint, ...(visitor ? {} : { headers: { Authorization: `Bearer demo-${u}` } }) } } }, null, 2);
    const last = A.steps.at(-1);
    return `<div class="page ag"><h1>AI agents (MCP)</h1><p class="lede">Any AI assistant that speaks the Model Context Protocol (Claude, a GLM agent, your own bot) can do LearnX work through the Command Centre, with the same rules as the Canvas. The agent captures, asks, prepares and previews. <b>Only the person approves</b>, in their AI client or on the LearnX approval page with their OTP.</p>
    <div class="ag-grid">
      <div class="stack">
        <div class="card"><div class="eyebrow">Connect</div>
          <table class="kvt"><tr><th>Server</th><td>learnx-command-centre 12.0 · core tools (do, answer, change preview, submit for approval, print, catalogue, work order, run, cancel, undo, inbox, review) + one typed tool per command · resources · prompts</td></tr><tr><th>Protocol</th><td>2026-07-28 (stateless) · 2025-11-25, 2025-06-18, 2025-03-26 (handshake)</td></tr>
          <tr><th>Transports</th><td>stdio · Streamable HTTP <span class="mono">${e(endpoint)}</span></td></tr><tr><th>Signed in as</th><td>${visitor ? 'Website visitor (public endpoint, phone OTP before saving)' : `${e(u)} · Bearer token demo-${e(u)} (production: LearnX sign-in)`}</td></tr></table>
          <div class="eyebrow" style="margin-top:10px">Claude Desktop / any MCP client (local)</div><pre class="code" id="cfg1">${e(cfg)}</pre>
          <div class="eyebrow">Remote (Streamable HTTP)</div><pre class="code" id="cfg2">${e(remote)}</pre>
          <div class="row"><button class="btn s" data-act="ag-copy" data-id="cfg1">Copy local config</button><button class="btn s" data-act="ag-copy" data-id="cfg2">Copy remote config</button></div>
          ${!http ? '<div class="hint">This demo runs the MCP server inside the page. Run the kit (npm start) to connect a real AI client to these endpoints.</div>' : ''}</div>
        <div class="card"><div class="row" style="margin:0;justify-content:space-between"><div class="eyebrow">Tools this agent gets (${A.tools ? A.tools.length : '…'})</div><button class="btn s" data-act="ag-tools">Refresh</button></div>
          ${!A.tools ? '<div class="empty">Loading…</div>' : `<div class="tw" style="margin-top:8px"><table><thead><tr><th>Tool</th><th>Kind</th><th>What it does</th></tr></thead><tbody>${A.tools.map(t => `<tr><td class="mono">${e(t.name)}</td><td>${t.annotations?.readOnlyHint ? '<span class="cls READ">READ</span>' : '<span class="cls EXECUTE">CHANGES</span>'}</td><td>${e(t.description.split('. ')[0])}.</td></tr>`).join('')}</tbody></table></div>
          <div class="hint">There is no approve tool. Tools follow ${visitor ? 'the visitor profile' : 'this user\'s role'}; unconnected commands are hidden.</div>`}</div>
      </div>
      <div class="card ag-try"><div class="eyebrow">Try it as an agent · tools/call over MCP</div>
        <form class="box" data-form="ag-do" style="margin-top:8px"><textarea id="ag-req" rows="1" placeholder="${visitor ? 'e.g. I want admission for my son Aarav in class 3, I am Neha Sharma, 9876543210' : 'e.g. Add diesel expense 2500 today paid to the school driver by UPI from SBI'}" aria-label="Request for the agent">${e(A.draft)}</textarea><button class="ib send" aria-label="Send" ${A.busy ? 'disabled' : ''}>➤</button></form>
        <div class="chips" style="margin-top:8px">${(visitor ? ['What are the fees for class 5?', 'Is there a seat in grade 1?', 'I want admission for my daughter Isha in class 1, I am Ravi Kumar, my number is 9811122233'] : /^ng/.test(u) ? ['Show the school structure', 'Which report card formats can we use for second term?', 'Create Primary 4-A with class teacher Mrs. Ngozi Eze and pupils Ada Obi, Musa Bello', 'Generate third term cumulative report cards for KG 1'] : ['How much did we collect yesterday?', 'Add diesel expense 2500 today', 'Change V-57 amount to 2550 reason pump bill', 'Pending fees class 8', 'Show the school structure']).map(x => `<button class="chip" data-act="ag-say" data-t="${e(x)}">${e(x)}</button>`).join('')}</div>
        <div class="ag-log">${A.steps.map((st, i) => `<div class="ag-step"><div class="ag-call">→ <b>${e(st.name)}</b> <span class="mono">${e(JSON.stringify(st.args).slice(0, 110))}</span></div>
          ${st.err ? `<div class="msg bad">${e(st.err.message)}</div>` : st.result.resultType === 'input_required' ? `<div class="msg warn"><div class="w">InputRequiredResult · elicitation/create · ${e(st.result.inputRequests.approval.params.mode)}</div>The server asks the <b>person</b> to approve. The agent cannot answer this itself.</div>`
          : `<div class="msg ${st.result.isError ? 'bad' : ''}"><div class="w">${statusChip(st.result.structuredContent?.status)} ${st.result.structuredContent?.run_no ? e(st.result.structuredContent.run_no) : ''}</div><div class="ag-text">${e(st.result.content?.[0]?.text ?? '')}</div>${st === last ? nextActions(st) : ''}</div>`}
          <button class="btn s" style="justify-self:start" data-act="ag-raw" data-i="${i}">${A.showRaw[i] ? 'Hide' : 'Show'} JSON-RPC</button>${A.showRaw[i] ? `<pre class="code">${e(JSON.stringify(st.x.request, null, 1))}\n\n${e(JSON.stringify(st.x.response, null, 1).slice(0, 6000))}</pre>` : ''}</div>`).join('') || '<div class="empty">Send a request. Each step shows the tool the agent called and what LearnX returned.</div>'}${A.busy ? '<div class="typing">Working…</div>' : ''}</div>
      </div>
    </div>
    ${A.elicit ? elicitModal() : ''}</div>`;
  }
  function elicitModal() {
    const p = A.elicit.params;
    if (p.mode === 'url' && A.approval) {
      const d = A.approval.page.run; const m = d.preview?.model ?? {};
      return `<div class="modal"><div class="in" role="dialog" aria-label="LearnX approval"><div class="hd"><b>LearnX approval page</b><span class="hint" style="margin:0">opened by URL elicitation · the OTP is entered here, never in the AI chat</span></div>
        <div style="padding:16px;overflow:auto"><div class="hint" style="margin:0">${e(p.message)}</div><h3 style="margin:8px 0 4px;font:800 18px var(--f-head)">${e(m.title ?? d.description)}</h3><div class="mono">${e(d.run_no)} · ${e(A.approval.page.kind === 'approver' ? d.by + ' asks for your approval' : A.approval.page.user.name)}</div>
        <div class="known" style="margin-top:8px">${Object.entries(m).filter(([k]) => !['type', 'title', 'body', 'campus_id', 'enquiry_no', 'doc_no'].includes(k) && typeof m[k] !== 'object').slice(0, 10).map(([k, v]) => `<span class="kv">${e(NICE[k] ?? k.replace(/_/g, ' '))}: <b>${e(k.endsWith('_paise') ? '₹' + (v / 100).toLocaleString('en-IN') : v)}</b></span>`).join('')}</div>
        ${(d.preview?.checks?.effects ?? []).map(x => `<div class="ck"><span class="i">→</span>${e(x)}</div>`).join('')}
        <div class="approve otp" style="margin-top:12px"><h4>Enter your OTP</h4><div class="in"><input id="ag-otp" class="otpin" inputmode="numeric" maxlength="6" placeholder="OTP" aria-label="OTP"></div>
        <div class="hint" style="margin:0">Demo OTPs: School Admin 482910 · Principal 111222 · Accountant 246810 · Visitor 777777</div>${A.approval.error ? `<div class="msg bad">${e(A.approval.error)}</div>` : ''}
        <div class="row" style="margin:0"><button class="btn o" data-act="ag-learnx" data-d="APPROVE">${A.approval.page.kind === 'approver' ? 'Approve' : 'Approve and run'}</button><button class="btn d" data-act="ag-learnx" data-d="DECLINE">Decline</button></div></div></div></div></div>`;
    }
    return `<div class="modal"><div class="in" role="dialog" aria-label="Approval in your AI client"><div class="hd"><b>Your AI client asks you</b><span class="hint" style="margin:0">form elicitation · answered by the person, not the model</span></div>
      <div style="padding:16px"><pre class="code" style="white-space:pre-wrap">${e(p.message)}</pre><label class="row"><input type="checkbox" id="ag-ok"> <b>${e(p.requestedSchema?.properties?.approve?.title ?? 'Approve')}</b></label>
      <div class="row"><button class="btn p" data-act="ag-form" data-d="accept">Submit</button><button class="btn d" data-act="ag-form" data-d="decline">Decline</button></div></div></div></div>`;
  }
  async function workOrder(run) {
    const x = await rpc('tools/call', { name: 'learnx_work_order', arguments: { run_id: run } });
    const res = x.response.result?.content?.find(c => c.type === 'resource')?.resource;
    return res ? { title: x.response.result.structuredContent.filename, body: res.text } : null;
  }
  const handlers = {
    'ag-tools': () => loadTools(),
    'ag-say': t => call('learnx_do', { request: t.dataset.t, ...(A.conv ? { conversation_id: A.conv } : {}) }),
    'ag-answer': t => call('learnx_answer', { conversation_id: A.conv, field: t.dataset.f, value: t.dataset.v }),
    'ag-submit': t => call('learnx_submit_for_approval', { run_id: t.dataset.run }),
    'ag-cancel': t => call('learnx_cancel', { run_id: t.dataset.run }),
    'ag-run': t => call('learnx_run', { run_id: t.dataset.run }),
    'ag-raw': t => { A.showRaw[t.dataset.i] = !A.showRaw[t.dataset.i]; render(); },
    'ag-form': t => finishElicit(t.dataset.d === 'accept' && document.getElementById('ag-ok')?.checked ? 'accept' : 'decline', t.dataset.d === 'accept' && document.getElementById('ag-ok')?.checked ? { approve: true } : undefined),
    'ag-learnx': t => decideInLearnX(t.dataset.d),
    'ag-copy': async t => { try { await navigator.clipboard.writeText(document.getElementById(t.dataset.id).textContent); toast('Copied'); } catch { toast('Select the text and copy it'); } },
  };
  const forms = {
    'ag-do': f => { const v = f.querySelector('textarea').value.trim(); A.draft = ''; if (v) call('learnx_do', { request: v, ...(A.conv ? { conversation_id: A.conv } : {}) }); },
    'ag-answer': f => { const v = f.v.value.trim(); if (v) call('learnx_answer', { conversation_id: A.conv, field: f.dataset.f, value: v }); },
    'ag-change': f => { const v = f.v.value.trim(); if (v) call('learnx_change_preview', { run_id: f.dataset.run, change: v }); },
  };
  return { A, view, loadTools, reset, handlers, forms, workOrder };
}
