// AI agent + MCP + Examinations engine tests (no network: the AI model is simulated). Run: node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore, demoSeed } from '../src/cc-store.js';
import { demoSeedIndia } from '../src/cc-seed-in.js';
import { createCommandCentre } from '../src/cc-core.js';
import { createAgent, splitSteps, openAICompatible, anthropic } from '../src/cc-agent.js';
import { createMcpServer } from '../src/cc-mcp.js';
import { createExams } from '../src/cc-exams.js';
import { readXlsx } from '../src/cc-xlsx.js';

const TODAY = '2026-12-04';
async function make(seed = 'in', userId = 'admin') { const store = createMemoryStore(seed === 'in' ? demoSeedIndia(TODAY) : demoSeed(TODAY)); const cc = createCommandCentre({ store, userId }); await cc.boot(); return { cc, store }; }

test('A01 The question from the screenshot: "i want list of students of grade 8th section B" → the 28 students', async () => {
  const { cc } = await make();
  const r = await cc.ask('i want list of students of grade 8th section B');
  assert.equal(r.kind, 'answer'); assert.equal(r.headline, '28 students'); assert.equal(r.table.rows.length, 28);
  assert.match((await cc.ask('only girls')).summary, /^15 students/);
  for (const q of ['how many students in 8-B', 'students of class VIII-B', '8b students', 'grade 8 b students']) assert.match((await cc.ask(q)).title, /Grade 8 · Section B/, q);
});

test('A02 Ask anything: staff, payments, totals, groups, fees due, routes', async () => {
  const { cc } = await make();
  assert.match((await cc.ask('staff in the science department')).title, /Staff · Department: Science/);
  assert.match((await cc.ask('payments above 10000 this month by UPI')).title, /Mode: UPI · Amount > 10000 · this month/);
  assert.match((await cc.ask('total payments this week')).headline, /^₹/);
  assert.match((await cc.ask('students by grade')).title, /by grade/);
  assert.match((await cc.ask('students with fees due in 8-B')).title, /Grade 8 · Section B · Fees due/);
  assert.match((await cc.ask('students using Route 3')).title, /Route 3/);
});

test('A03 Built-in planner splits a multi-part request into steps; plans still wait for approval', async () => {
  assert.equal(splitSteps('list of students of 8-B, then attendance today and also who owes fees').length, 3);
  const { cc } = await make(); const agent = createAgent({ cc });
  const r = await agent.ask('how many students in 8-B, then approve all ready sheets');
  assert.equal(r.agent, true); assert.equal(r.parts.length, 2); assert.equal(r.parts[1].kind, 'plan'); assert.equal(cc.pending().length, 1);
});

test('A04 AI agent (simulated GLM) uses only the Command Centre tools and never approves', async () => {
  const { cc } = await make(); const calls = [];
  const fakeFetch = async (url, init) => { const body = JSON.parse(init.body); calls.push(body); const n = body.messages.filter(m => m.role === 'tool').length;
    const msg = n === 0 ? { content: '', tool_calls: [{ id: 't1', type: 'function', function: { name: 'ask_school', arguments: JSON.stringify({ request: 'how many girls in 8-B' }) } }, { id: 't2', type: 'function', function: { name: 'ask_school', arguments: JSON.stringify({ request: 'remind parents of 8-B who owe fees' }) } }] }
      : { content: 'Grade 8-B has 15 girls. The fee reminder is ready for your approval.' };
    return { ok: true, json: async () => ({ choices: [{ message: msg }] }) }; };
  const agent = createAgent({ cc, llm: openAICompatible({ apiKey: 'test', fetchImpl: fakeFetch }) });
  const r = await agent.ask('Tell me how many girls are in 8-B and get a fee reminder ready for their parents', {});
  assert.equal(r.agent, true); assert.equal(r.trace.length, 2); assert.match(r.summary, /15 girls/); assert.match(r.summary, /waiting for your approval/);
  assert.equal(calls[0].tools[0].function.name, 'ask_school'); assert.equal(calls[0].model, 'glm-5.3');
  assert.ok(r.parts.some(p => p.kind === 'plan')); assert.equal((await cc.store.list('messages')).length, 0, 'nothing sent without approval');
});

test('A05 Anthropic adapter converts tool calls both ways', async () => {
  let sent; const fakeFetch = async (url, init) => { sent = JSON.parse(init.body); return { ok: true, json: async () => ({ content: [{ type: 'tool_use', id: 'x1', name: 'ask_school', input: { request: 'attendance today' } }] }) }; };
  const llm = anthropic({ apiKey: 'k', fetchImpl: fakeFetch });
  const out = await llm([{ role: 'system', content: 'S' }, { role: 'user', content: 'hi' }, { role: 'assistant', content: '', tool_calls: [{ id: 'a', type: 'function', function: { name: 'ask_school', arguments: '{"request":"x"}' } }] }, { role: 'tool', tool_call_id: 'a', content: '{}' }], [{ name: 'ask_school', description: 'd', parameters: { type: 'object' } }]);
  assert.equal(sent.system, 'S'); assert.equal(sent.messages[2].content[0].type, 'tool_result'); assert.equal(out.tool_calls[0].arguments.request, 'attendance today');
});

test('A06 MCP: initialize, tools, resources, prompts; a write is a plan until approve_plan; proof recorded', async () => {
  const { cc, store } = await make(); const m = createMcpServer({ cc }); let id = 0; const call = async (method, params) => (await m.handle({ jsonrpc: '2.0', id: ++id, method, params })).result;
  assert.equal((await call('initialize', { protocolVersion: '2025-06-18', capabilities: {} })).serverInfo.name, 'learnx-command-centre');
  assert.ok((await call('tools/list')).tools.find(t => t.name === 'approve_plan').annotations.destructiveHint);
  const a = JSON.parse((await call('tools/call', { name: 'ask', arguments: { request: 'approve all ready sheets' } })).content[0].text); assert.equal(a.kind, 'plan'); assert.ok(a.plan_id);
  const d = JSON.parse((await call('tools/call', { name: 'approve_plan', arguments: { plan_id: a.plan_id } })).content[0].text); assert.equal(d.verified, true);
  assert.equal((await store.list('audit')).length, 1);
  const res = JSON.parse((await call('resources/read', { uri: 'learnx://class/8-B/students' })).contents[0].text); assert.equal(res.headline, '28 students');
  assert.match((await call('prompts/get', { name: 'close-term', arguments: { class: '8-B' } })).messages[0].content.text, /close term for 8-B/);
});

test('A07 Examinations: unified grid, ABS/EX, limits, live totals; teacher locks; approval rules', async () => {
  const { store } = await make(); const T = await store.get('users', 'mathsteacher'); const ex = await createExams({ store, user: T, today: TODAY }).init();
  const id = '2026-27|2|8-B|mathematics'; const v = await ex.view(id); assert.equal(v.rows.length, 28); assert.deepEqual(v.scheme.components.map(c => c.max), [10, 5, 5, 80]);
  const [a, b, c] = v.rows.map(r => r.student.id);
  const r = await ex.save(id, { scores: { [a]: { exam: 66 }, [b]: { exam: 'abs' }, [c]: { exam: 81 } } }); assert.equal(r.changed, 2); assert.match(r.errors[0].text, /above the maximum of 80/);
  const v2 = await ex.view(id); assert.equal(v2.rows[0].total, v2.rows[0].scores.pt + v2.rows[0].scores.nb + v2.rows[0].scores.se + 66); assert.equal(v2.rows[1].scores.exam, 'ABS');
  await assert.rejects(ex.submit(id), /still empty/);
  const all = {}; for (const row of v2.rows) all[row.student.id] = { exam: 50 }; await ex.save(id, { scores: all }); await ex.submit(id);
  await assert.rejects(ex.save(id, { scores: { [a]: { exam: 1 } } }), /locked/);
  await assert.rejects(ex.approve(id), /head or an administrator/);
  const H = await createExams({ store, user: await store.get('users', 'head'), today: TODAY }).init(); await H.approve(id); assert.equal((await H.view(id)).sheet.status, 'approved');
});

test('A08 Examinations: Excel round trip, write-once comments, attendance from register, results, broadsheet, publish, cards', async () => {
  const { store } = await make(); const ex = await createExams({ store, user: await store.get('users', 'admin'), today: TODAY }).init();
  const id = '2026-27|2|8-B|computer-science'; const f = await ex.exportSheet(id); const wb = await readXlsx(f.bytes); assert.equal(wb[0].name, 'Scores'); assert.match(wb[0].rows[0][3], /Periodic Test \(\/10\)/);
  wb[0].rows[1][6] = 77; const csv = wb[0].rows.filter(r => r.length).map(r => r.map(x => x ?? '').join(',')).join('\n'); const imp = await ex.importSheet(id, csv); assert.equal(imp.changed, 1);
  const g = '2026-27|2|8-B|_general'; assert.equal((await ex.applyComment(g, 'ct_comment', 'Good performance, keep it up')).applied, 28);
  assert.ok((await ex.fillAttendance(g)).filled === 28);
  const m = '2026-27|2|8-B|mathematics'; const v = await ex.view(m); const all = {}; for (const r of v.rows) all[r.student.id] = { exam: 60 }; await ex.save(m, { scores: all });
  for (const s of (await ex.sheetsFor('8-B')).sheets) if (['draft', 'returned'].includes(s.status)) await ex.submit(s.id);
  await ex.updateSettings({ no_self_approval: false }); await ex.approveAllReady({ classId: '8-B' });
  const rd = await ex.readiness('8-B'); assert.equal(rd.ready, true, JSON.stringify(rd.items));
  const c = await ex.calculate('8-B'); assert.equal(c.res.summary.complete, 28); assert.ok(c.insights.lines.length >= 2);
  const b = await ex.broadsheet('8-B'); assert.equal(b.stale, false); assert.match(b.html, /Broadsheet/);
  const p = await ex.publish('8-B', { holds: [v.rows[0].student.id] }); assert.equal(p.status, 'published');
  const cards = await ex.prepareCards('8-B', { format: 'zip' }); assert.equal(cards.count, 27); assert.ok(cards.zip.bytes.length > 1000); assert.doesNotMatch(cards.html, /DRAFT · NOT PUBLISHED/);
  const parent = await createExams({ store, user: await store.get('users', 'parent'), today: TODAY }).init(); const kid = (await store.get('users', 'parent')).childIds[0];
  assert.equal((await parent.resultFor(kid)).published, kid !== v.rows[0].student.id);
});

test('A09 Nigeria: the same workspace runs on the Report Card Studio data (JSS 1-A, CA1 20 · CA2 20 · Exam 60)', async () => {
  const { cc, store } = await make('ng'); const ex = await createExams({ store, user: await store.get('users', 'admin'), today: TODAY }).init();
  const sh = await ex.sheetsFor('jss1-a'); assert.deepEqual(sh.scheme.components.map(c => c.max), [20, 20, 60]); assert.equal(sh.ctx.session, '2026/2027');
  const m = sh.sheets.find(s => s.subjectId === 'mth'); const v = await ex.view(m.id); const [s1] = v.rows;
  await ex.save(m.id, { scores: { [s1.student.id]: { exam: 44 } } });
  assert.equal((await store.get('rc_classes', 'jss1-a')).scores['2026/2027'][1][s1.student.id].mth.exam, 44, 'written through to the report-card record');
  assert.match((await cc.ask("Tobi Adeyemi's third term result")).headline, /^73\.87% · B2/);
  assert.match((await cc.ask('use assignment 10 test 30 exam 60 for JSS 1')).title, /Assignment 10 · Test 30 · Exam 60/);
});
