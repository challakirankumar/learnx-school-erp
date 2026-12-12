// LearnX · Examinations workspace (Academics → Examinations). Framework-free.
//   import { mountExams } from './cc-exams-ui.js';
//   await mountExams(el, { store, user, today, school, open: { classId, sheetId, tab }, ask: text => commandCentre.send(text) });
// Tabs: Overview · Score entry · Review · Results & broadsheet · Publish & report cards · Set-up (board templates, marking
// scheme, grading, term information, signatures). Everything goes through cc-exams.js (same rules as the chat and MCP).
import { createExams, STATUS, GRADE_SCALES, TRAIT_SCALE, SCHEMES } from './cc-exams.js';

const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtD = d => d ? new Date(d.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—';
const initials = n => String(n).split(/\s+/).filter(w => /^[A-Z]/.test(w)).map(w => w[0]).slice(0, 2).join('');
const pill = st => `<span class="st st-${st}">${esc(STATUS[st] ?? st)}</span>`;

export const EX_CSS = `
.lxex{--acc:#2F57E4;--acc2:#1E3FB8;--accs:#EAF0FE;--g:#0E9F6E;--g2:#0A7A54;--gs:#E3F6EE;--ink:#0F1A36;--ink2:#46526B;--mut:#7A849A;--line:#E4E8F0;--bg:#F4F6FB;--warn:#B76E00;--ws:#FFF4DE;--bad:#C62828;--bs:#FDECEC;
  font:14px/1.5 Inter,"Segoe UI",system-ui,sans-serif;color:var(--ink);background:var(--bg);min-height:100%;padding:0 0 40px}
.lxex *{box-sizing:border-box}.lxex button,.lxex input,.lxex select,.lxex textarea{font:inherit}.lxex button{cursor:pointer}
.lxex .hero{background:radial-gradient(120% 220% at 0% 0%,#2C47A3 0%,#14245A 55%,#0B1433 100%);color:#fff;padding:20px max(2vw,16px) 0}
.lxex .hero .crumb{font-size:12px;opacity:.75}.lxex .hero h1{margin:4px 0 2px;font-size:26px;letter-spacing:-.02em}.lxex .hero p{margin:0;opacity:.8;font-size:13px}
.lxex .stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin-top:16px;border-top:1px solid rgba(255,255,255,.14)}.lxex .stats div{padding:12px 0}.lxex .stats span{display:block;font-size:11px;letter-spacing:.08em;text-transform:uppercase;opacity:.7}.lxex .stats b{font-size:22px}
.lxex .ctx{margin:-1px max(2vw,16px) 0;position:relative;top:14px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:12px 14px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr)) auto;gap:10px;align-items:end;box-shadow:0 10px 30px -14px rgba(15,26,54,.3)}
.lxex label{display:grid;gap:3px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--mut);font-weight:700;min-width:0}
.lxex select,.lxex input[type=text],.lxex input[type=date],.lxex input[type=number],.lxex textarea{border:1px solid var(--line);border-radius:10px;padding:7px 9px;background:#FBFCFE;color:var(--ink);min-width:0;width:100%;text-transform:none;letter-spacing:0;font-weight:400;font-size:13.5px}
.lxex select:focus,.lxex input:focus,.lxex textarea:focus{outline:2px solid #C9D6FB;border-color:var(--acc);background:#fff}
.lxex .ready{font-size:12px;color:var(--g2);background:var(--gs);border-radius:99px;padding:4px 10px;font-weight:700;white-space:nowrap}
.lxex .tabs{display:flex;gap:4px;margin:30px max(2vw,16px) 0;border-bottom:1px solid var(--line);overflow-x:auto}.lxex .tabs button{border:0;background:none;padding:9px 13px;color:var(--ink2);font-weight:600;border-bottom:2px solid transparent;white-space:nowrap}.lxex .tabs button.on{color:var(--acc2);border-color:var(--acc)}.lxex .tabs button i{font-style:normal;background:var(--accs);color:var(--acc2);border-radius:99px;padding:0 7px;font-size:11px;margin-left:5px}
.lxex .wrap{padding:16px max(2vw,16px);display:grid;gap:14px}
.lxex .panel{background:#fff;border:1px solid var(--line);border-radius:16px;padding:14px 16px;box-shadow:0 1px 2px rgba(15,26,54,.04)}
.lxex .ph{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px}.lxex .ph .ic{width:36px;height:36px;border-radius:11px;background:var(--accs);color:var(--acc2);display:grid;place-items:center;font-weight:800;font-size:12px}.lxex .ph h2{margin:0;font-size:16px}.lxex .ph small{display:block;color:var(--mut);font-size:12px}.lxex .ph .sp{flex:1}
.lxex .eyebrow{font-size:10.5px;letter-spacing:.09em;text-transform:uppercase;font-weight:800;color:var(--mut)}.lxex .eyebrow.g{color:var(--g2)}
.lxex .st{display:inline-block;font-size:11px;font-weight:700;border-radius:99px;padding:2px 9px}.lxex .st-draft{background:#EEF1F6;color:#56607A}.lxex .st-submitted{background:#FFF0E0;color:#B5541C}.lxex .st-approved{background:var(--gs);color:var(--g2)}.lxex .st-returned{background:var(--bs);color:var(--bad)}.lxex .st-published{background:var(--gs);color:var(--g2)}.lxex .st-scheduled{background:#EAF0FE;color:var(--acc2)}.lxex .st-calculated{background:#EAF0FE;color:var(--acc2)}
.lxex .btn{border:1px solid var(--line);background:#fff;border-radius:10px;padding:7px 12px;font-weight:600;color:var(--ink);white-space:nowrap}.lxex .btn:hover{border-color:var(--acc);color:var(--acc2)}.lxex .btn[disabled]{opacity:.45;cursor:not-allowed}
.lxex .btn.p{background:linear-gradient(135deg,#2F57E4,#1A2B66);color:#fff;border-color:transparent}.lxex .btn.g{background:linear-gradient(135deg,#0E9F6E,#0A7A54);color:#fff;border-color:transparent}.lxex .btn.r{color:var(--bad)}.lxex .btn.s{padding:4px 9px;font-size:12.5px}
.lxex .cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.lxex .sc{border:1px solid var(--line);border-radius:14px;padding:12px 13px;background:#fff;display:grid;gap:7px;transition:border-color .12s,transform .12s}.lxex .sc:hover{border-color:#C9D6FB;transform:translateY(-1px)}
.lxex .sc .t{display:flex;gap:8px;align-items:center}.lxex .sc .t b{flex:1}.lxex .av{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;font-size:11px;font-weight:800;background:var(--accs);color:var(--acc2);flex:none}
.lxex .bar{height:6px;border-radius:9px;background:#EEF1F6;overflow:hidden}.lxex .bar i{display:block;height:100%;background:linear-gradient(90deg,#5B8CFF,#0E9F6E);border-radius:9px}
.lxex .muted{color:var(--mut);font-size:12.5px}
.lxex .gridw{overflow:auto;border:1px solid var(--line);border-radius:14px;max-height:68vh;background:#fff}
.lxex table.g{border-collapse:separate;border-spacing:0;width:100%;font-size:13px}.lxex table.g th{position:sticky;top:0;z-index:2;background:#F6F8FC;text-align:left;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--ink2);padding:8px 10px;border-bottom:1px solid var(--line);white-space:nowrap}.lxex table.g th small{display:block;text-transform:none;letter-spacing:0;color:var(--mut);font-weight:500}
.lxex table.g td{padding:7px 10px;border-bottom:1px solid var(--line);vertical-align:top;background:#fff}.lxex table.g td:first-child,.lxex table.g th:first-child{position:sticky;left:0;z-index:1}.lxex table.g th:first-child{z-index:3}
.lxex .stu{display:flex;gap:9px;align-items:center;min-width:190px}.lxex .stu b{display:block;font-size:13px}.lxex .stu small{color:var(--mut);font-size:11.5px}
.lxex .cell{display:grid;gap:3px;min-width:86px}.lxex .cell input{width:86px;text-align:center;font-weight:600}.lxex .cell .lk{display:flex;gap:6px;font-size:11px}.lxex .cell .lk button{border:0;background:none;padding:0;color:var(--mut)}.lxex .cell .lk button:hover{color:var(--acc2);text-decoration:underline}
.lxex .cell.ed input{border-color:#F0B35A;background:#FFFAF0}.lxex .cell.err input{border-color:var(--bad);background:var(--bs)}.lxex .cell .em{font-size:11px;color:var(--bad)}.lxex .cell .tag{font-size:10.5px;color:#B5541C}
.lxex .tot{font-weight:800;font-size:15px;min-width:54px;text-align:center}.lxex .grd{display:inline-block;min-width:34px;text-align:center;border-radius:8px;padding:2px 6px;font-weight:800;background:#EEF1F6}.lxex .grd.pass{background:var(--gs);color:var(--g2)}.lxex .grd.fail{background:var(--bs);color:var(--bad)}
.lxex .cm{display:grid;gap:2px;min-width:200px}.lxex .cm textarea{min-height:34px;resize:vertical;font-size:12.5px}.lxex .cm small{text-align:right;color:var(--mut);font-size:10.5px}
.lxex .savebar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.lxex .saved{font-size:12px;color:var(--g2);background:var(--gs);border-radius:99px;padding:3px 10px}.lxex .unsaved{font-size:12px;color:#B5541C;background:#FFF0E0;border-radius:99px;padding:3px 10px}
.lxex .woa{display:grid;grid-template-columns:200px 1fr auto;gap:10px;align-items:end}
.lxex .chk{display:flex;gap:9px;align-items:flex-start;padding:8px 11px;border-radius:10px;font-size:13px;margin:4px 0}.lxex .chk.error{background:var(--bs);color:#8A1C1C}.lxex .chk.warn{background:var(--ws);color:#7A4A00}.lxex .chk.info{background:#F3F6FD;color:var(--ink2)}.lxex .chk.ok{background:var(--gs);color:var(--g2)}
.lxex .tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px}.lxex .tile{border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:linear-gradient(180deg,#fff,#F7F9FD)}.lxex .tile span{display:block;font-size:11.5px;color:var(--mut)}.lxex .tile b{font-size:20px;letter-spacing:-.01em}
.lxex table.t{border-collapse:collapse;width:100%;font-size:13px}.lxex table.t th,.lxex table.t td{padding:7px 10px;border-bottom:1px solid var(--line);text-align:left}.lxex table.t th{font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--ink2);background:#F6F8FC}
.lxex iframe{width:100%;height:560px;border:1px solid var(--line);border-radius:12px;background:#fff}
.lxex .two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px}
.lxex .frm{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px}
.lxex .scheme{border:1px solid var(--line);border-radius:14px;padding:11px 12px;display:grid;gap:6px}.lxex .scheme.on{border-color:var(--acc);box-shadow:0 0 0 3px #E1E8FB}.lxex .scheme .parts{display:flex;gap:4px;flex-wrap:wrap}.lxex .scheme .parts span{font-size:11.5px;background:#F3F6FD;border-radius:7px;padding:2px 7px}
.lxex .seg{display:flex;height:10px;border-radius:9px;overflow:hidden;gap:2px}.lxex .seg i{display:block;background:#5B8CFF}.lxex .seg i:nth-child(2){background:#36D1A4}.lxex .seg i:nth-child(3){background:#F5C451}.lxex .seg i:nth-child(4){background:#E07A1F}
.lxex .toast{position:sticky;bottom:12px;margin:0 auto;width:max-content;max-width:90%;background:#0F1A36;color:#fff;border-radius:12px;padding:9px 14px;font-size:13px;box-shadow:0 12px 30px -10px rgba(0,0,0,.4);z-index:20}
.lxex .modal{position:fixed;inset:0;background:rgba(10,18,48,.45);display:grid;place-items:center;z-index:100;padding:16px}.lxex .modal .box{background:#fff;border-radius:18px;max-width:440px;width:100%;padding:18px 20px;box-shadow:0 30px 80px -20px rgba(0,0,0,.5)}.lxex .modal h3{margin:4px 0 6px}.lxex .modal .acts{display:flex;justify-content:flex-end;gap:8px;margin-top:14px}
.lxex .hist{font-size:12.5px;display:grid;gap:4px;max-height:260px;overflow:auto}.lxex .hist div{display:flex;gap:8px}.lxex .hist b{min-width:130px}
.lxex .sig{border:1px dashed #C9D0DD;border-radius:12px;background:#FBFCFE;touch-action:none}
.lxex .empty{padding:30px;text-align:center;color:var(--mut)}
@media (max-width:900px){.lxex .ctx{grid-template-columns:repeat(2,minmax(0,1fr))}.lxex .two{grid-template-columns:1fr}.lxex .stats{grid-template-columns:repeat(2,minmax(0,1fr))}.lxex .woa{grid-template-columns:1fr}}
`;

export async function mountExams(root, { store, user, today = null, school = null, open = {}, ask = null } = {}) {
  if (!document.getElementById('lxex-css')) { const st = document.createElement('style'); st.id = 'lxex-css'; st.textContent = EX_CSS; document.head.appendChild(st); }
  const ex = await createExams({ store, user, today }).init();
  const el = document.createElement('div'); el.className = 'lxex'; root.innerHTML = ''; root.appendChild(el);
  const admin = ['super_admin', 'head'].includes(user.role);
  const S = { tab: open.sheetId ? 'entry' : open.tab ?? (user.role === 'teacher' ? 'tasks' : 'overview'), classId: open.classId ?? null, sheetId: open.sheetId ?? null, term: null, session: null, dirty: null, view: null, toast: '', modal: null, holds: null, publishAt: '' };
  const classes = await ex.classes(); S.classId ??= classes[0]?.id ?? null;
  const ctxArg = () => (S.term ? { term: S.term, session: S.session ?? undefined } : {});
  const toast = t => { S.toast = t; draw(); setTimeout(() => { if (S.toast === t) { S.toast = ''; draw(); } }, 3200); };
  const busy = async (fn, ok) => { try { const r = await fn(); if (ok) toast(typeof ok === 'function' ? ok(r) : ok); return r; } catch (e) { toast('⚠ ' + e.message); } finally { await draw(); } };
  const confirmBox = (title, text, yes, fn) => { S.modal = { title, text, yes, fn }; draw(); };

  async function header() {
    const sh = S.classId ? await ex.sheetsFor(S.classId, ctxArg()) : null; const ctx = sh?.ctx ?? await ex.context(); S.session = ctx.session; S.term = ctx.term;
    const T = await ex.termInfo(ctx.session, ctx.term); const o = await ex.overview(ctxArg());
    const sessions = await ex.sessions(); const sheetOpts = sh ? sh.sheets : [];
    const q = admin ? (await ex.reviewQueue(ctxArg())).length : 0; const tasks = user.role === 'teacher' ? (await ex.myTasks(ctxArg())).length : 0;
    return { html: `<div class="hero"><div class="crumb">Academics › Examinations › Marks entry & report cards</div><h1>${user.role === 'teacher' ? 'Teacher result sheets' : 'Examinations'}</h1><p>${esc(ex.school.name)} · ${esc(T.name)} ${esc(ctx.session)} · ${user.role === 'teacher' ? 'Choose a class, open a sheet, enter marks in one focused workspace.' : 'Board template, marking scheme and grading → marks entry → review → results → report cards.'}</p>
      <div class="stats"><div><span>Sheets</span><b>${o.sheets}</b></div><div><span>To complete</span><b>${o.toComplete}</b></div><div><span>Submitted</span><b>${o.submitted}</b></div><div><span>Approved</span><b>${o.approved}</b></div></div></div>
      <div class="ctx"><label>Academic session<select data-c="session">${sessions.map(s => `<option ${s === ctx.session ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
      <label>Term<select data-c="term">${[1, 2, 3].map(t => `<option value="${t}" ${t === ctx.term ? 'selected' : ''}>${t === ctx.term ? esc(T.name) + ' · active' : 'Term ' + t}</option>`).join('')}</select></label>
      <label>Class arm<select data-c="class">${classes.map(c => `<option value="${esc(c.id)}" ${c.id === S.classId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label>Result sheet<select data-c="sheet"><option value="">Choose a sheet</option>${sheetOpts.map(s => `<option value="${esc(s.id)}" ${s.id === S.sheetId ? 'selected' : ''}>${esc(s.subject)} · ${esc(STATUS[s.status])}</option>`).join('')}</select></label><span class="ready">● Ready</span></div>
      <div class="tabs">${[['overview', 'Overview'], ...(user.role === 'teacher' ? [['tasks', `My tasks<i>${tasks}</i>`]] : []), ['entry', 'Score entry'], ...(admin ? [['review', `Review queue<i>${q}</i>`]] : []), ['results', 'Results & broadsheet'], ['publish', 'Publish & report cards'], ['setup', 'Set-up']].map(([k, l]) => `<button data-t="${k}" class="${S.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>`, sh, ctx, T };
  }

  // ── tab bodies ────────────────────────────────────────────────────────────
  async function overview(h) {
    const o = await ex.overview(ctxArg());
    const cur = h.sh;
    return `<div class="panel"><div class="ph"><div class="ic">${esc(initials(cur?.class.name ?? 'C') || 'C')}</div><div><div class="eyebrow">Your class</div><h2>${esc(cur?.class.name ?? '')} · choose a sheet to work on</h2><small>${esc(cur?.scheme.name ?? '')}</small></div><span class="sp"></span>${admin ? `<button class="btn" data-x="go" data-v="results">Results →</button>` : ''}</div>
      <div class="cards">${(cur?.sheets ?? []).map(s => `<div class="sc"><div class="t"><span class="av">${esc(s.kind === 'general' ? 'GS' : initials(s.subject) || s.subject.slice(0, 2).toUpperCase())}</span><b>${esc(s.subject)}</b>${pill(s.status)}</div><div class="bar"><i style="width:${s.progress.pct}%"></i></div><div class="muted">${s.progress.pct}% entered · ${esc(s.teacher)} · revision ${s.revision}</div><div style="display:flex;gap:6px"><button class="btn s" data-x="sheet" data-v="${esc(s.id)}">Open sheet</button>${s.canApprove ? `<button class="btn s g" data-x="approve" data-v="${esc(s.id)}">Approve</button>` : ''}</div></div>`).join('')}</div></div>
      ${admin ? `<div class="panel"><div class="ph"><div><div class="eyebrow">Whole school</div><h2>Every class at a glance</h2></div></div><div class="gridw" style="max-height:none"><table class="t"><thead><tr><th>Class</th><th>Marking scheme</th><th>Approved</th><th>Marks entered</th><th>Results</th><th></th></tr></thead><tbody>${o.classes.map(c => `<tr><td><b>${esc(c.class.name)}</b></td><td class="muted">${esc(c.scheme.split(' · ')[0])}</td><td>${c.approved}/${c.subjects}</td><td style="min-width:140px"><div class="bar"><i style="width:${c.progress}%"></i></div><span class="muted">${c.progress}%</span></td><td>${pill(c.result === 'not calculated' ? 'draft' : c.result).replace('Draft', 'Not calculated')}</td><td><button class="btn s" data-x="class" data-v="${esc(c.class.id)}">Open</button></td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
  }
  async function tasks() {
    const list = await ex.myTasks(ctxArg());
    return `<div class="panel"><div class="ph"><div><div class="eyebrow">Teacher access</div><h2>Your assigned result tasks</h2><small>Open a score sheet, or finish what needs your attention. Least complete first.</small></div></div>
      ${list.length ? `<div class="cards">${list.map(s => `<div class="sc"><div class="t"><span class="av">${esc(initials(s.subject) || s.subject.slice(0, 2).toUpperCase())}</span><b>${esc(s.className)} · ${esc(s.subject)}</b>${pill(s.status)}</div><div class="bar"><i style="width:${s.progress.pct}%"></i></div><div class="muted">${s.progress.done} of ${s.progress.total} entered${s.status === 'returned' && s.note ? ` · returned: “${esc(s.note)}”` : ''}</div><button class="btn s p" data-x="sheet" data-v="${esc(s.id)}">Open score entry →</button></div>`).join('')}</div>` : '<div class="empty">✓ Nothing waiting — every sheet assigned to you is submitted or approved.</div>'}</div>`;
  }
  async function entry() {
    if (!S.sheetId) { const sh = await ex.sheetsFor(S.classId, ctxArg()); S.sheetId = sh.sheets.find(s => s.canEdit)?.id ?? sh.sheets[0]?.id; }
    if (!S.sheetId) return '<div class="panel empty">Choose a class and a sheet.</div>';
    const v = S.view?.sheet.id === S.sheetId && S.dirty ? S.view : await ex.view(S.sheetId); S.view = v; S.dirty ??= { scores: {}, comments: {}, general: {} };
    const sc = v.scheme; const lock = !v.canEdit; const gen = v.sheet.kind === 'general';
    const dirtyN = Object.values(S.dirty.scores).reduce((a, r) => a + Object.keys(r).length, 0) + Object.keys(S.dirty.comments).length + Object.values(S.dirty.general).reduce((a, r) => a + Object.keys(r).length + Object.keys(r.traits ?? {}).length - (r.traits ? 1 : 0), 0);
    const head = `<div class="panel"><div class="ph"><div class="ic">${esc(gen ? 'GS' : initials(v.sheet.subject) || v.sheet.subject.slice(0, 2).toUpperCase())}</div><div><div class="eyebrow g">Current sheet · ${esc(v.term.name)}</div><h2>${esc(v.sheet.subject)} ${pill(v.sheet.status)}</h2><small>${esc(v.class.name)} · ${v.rows.length} students · ${esc(sc.name)} · revision ${v.sheet.revision} · ${esc(v.sheet.teacher)}</small></div><span class="sp"></span>
      ${gen && !lock ? `<button class="btn" data-x="fillatt">Fill attendance from register</button><button class="btn" data-x="suggest">✦ Suggest comments</button>` : ''}<button class="btn" data-x="refresh">↻ Refresh</button><button class="btn" data-x="go" data-v="overview">All sheets</button></div>
      ${v.sheet.status === 'returned' && v.sheet.returned_note ? `<div class="chk warn">↩ Returned for correction: “${esc(v.sheet.returned_note)}”</div>` : ''}${lock ? `<div class="chk info">🔒 ${v.sheet.status === 'submitted' ? 'Submitted — locked while it is reviewed.' : v.sheet.status === 'approved' ? 'Approved and locked.' : 'You can view this sheet; only its assigned teacher or the head can edit it.'}${v.canApprove ? ' You can approve it or return it for correction.' : ''}</div>` : ''}</div>`;
    const excel = `<div class="panel"><div class="ph"><div class="ic">XL</div><div><h2>Excel workflow</h2><small>Download the workbook, complete it offline, import the same file. Blank cells keep what is saved.</small></div><span class="sp"></span><button class="btn" data-x="history">History</button><button class="btn" data-x="xlsx">⬇ Download workbook</button>${lock ? '' : `<label class="btn p" style="display:inline-block;text-transform:none;letter-spacing:0;font-size:14px">⬆ Import workbook<input type="file" accept=".xlsx,.csv" data-x="import" hidden></label>`}</div></div>`;
    const woa = lock ? '' : `<div class="panel"><div class="ph"><div class="ic">✎</div><div><h2>Write once, apply to many</h2><small>Add the same comment to several students, then personalise any student's comment in the table below.</small></div></div>
      <div class="woa"><label>Comment field<select id="woaf">${gen ? `<option value="ct_comment">Class teacher's comment</option>${admin ? '<option value="principal_comment">Principal\'s comment</option>' : ''}` : '<option value="comment">Subject teacher\'s comment</option>'}</select></label><label>Comment<textarea id="woat" maxlength="${v.maxComment}" placeholder="Good performance, keep it up"></textarea></label><div style="display:grid;gap:6px"><label style="flex-direction:row;display:flex;gap:6px;align-items:center;text-transform:none;letter-spacing:0;font-weight:500;font-size:12.5px"><input type="checkbox" id="woar"> Replace existing comments</label><button class="btn p" data-x="woa">Apply to empty comments</button></div></div></div>`;
    const traits = gen ? [...sc.traits.affective.items, ...sc.traits.psychomotor.items] : [];
    const th = gen ? `<th>Student</th>${traits.map(([, l]) => `<th>${esc(l)}<small>trait</small></th>`).join('')}<th>Days present<small>of ${v.term.days_opened ?? '?'} school days</small></th><th>Class teacher's comment<small>up to 500 characters</small></th><th>Principal's comment<small>up to 500 characters</small></th>`
      : `<th>Student</th>${sc.components.map(c => `<th>${esc(c.label)}<small>Maximum ${c.max}</small></th>`).join('')}<th>Total<small>/${sc.cap ?? 100}</small></th><th>Grade</th><th>Subject teacher's comment<small>up to 300 characters</small></th>`;
    const rows = v.rows.map(r => {
      const sid = r.student.id; const d = S.dirty;
      const stu = `<td><div class="stu"><span class="av">${esc(initials(r.student.name))}</span><div><b>${esc(r.student.name)}</b><small>${esc(r.student.admission_no ?? sid)}</small></div></div></td>`;
      if (gen) {
        const g = { ...r, ...(d.general[sid] ?? {}), traits: { ...(r.traits ?? {}), ...(d.general[sid]?.traits ?? {}) } };
        return `<tr data-sid="${esc(sid)}">${stu}${traits.map(([k]) => `<td><div class="cell ${d.general[sid]?.traits?.[k] !== undefined ? 'ed' : ''}"><select data-g="trait" data-k="${k}" ${lock ? 'disabled' : ''}><option value=""></option>${TRAIT_SCALE.map(([n, l]) => `<option value="${n}" ${Number(g.traits[k]) === n ? 'selected' : ''}>${l}</option>`).join('')}</select></div></td>`).join('')}
          <td><div class="cell ${d.general[sid]?.days_present !== undefined ? 'ed' : ''}"><input type="number" min="0" max="${v.term.days_opened ?? 366}" data-g="days_present" value="${esc(g.days_present ?? '')}" ${lock ? 'disabled' : ''}></div></td>
          <td><div class="cm"><textarea data-g="ct_comment" maxlength="500" ${lock ? 'disabled' : ''} placeholder="Add comment">${esc(g.ct_comment ?? '')}</textarea><small>${(g.ct_comment ?? '').length}/500</small></div></td>
          <td><div class="cm"><textarea data-g="principal_comment" maxlength="500" ${lock || !admin ? 'disabled' : ''} placeholder="${admin ? 'Add comment' : 'Principal only'}">${esc(g.principal_comment ?? '')}</textarea><small>${(g.principal_comment ?? '').length}/500</small></div></td></tr>`;
      }
      const vals = { ...r.scores, ...(d.scores[sid] ?? {}) }; const t = live(sc, vals, v.cfg);
      return `<tr data-sid="${esc(sid)}">${stu}${sc.components.map(c => { const ed = d.scores[sid]?.[c.key] !== undefined; const val = vals[c.key]; return `<td><div class="cell ${ed ? 'ed' : ''}"><input inputmode="decimal" data-k="${c.key}" data-max="${c.max}" value="${esc(val ?? '')}" placeholder="Not entered" ${lock ? 'disabled' : ''}>${lock ? '' : `<div class="lk"><button data-x="abs" data-k="${c.key}">Set absent</button><button data-x="ex" data-k="${c.key}">Set exempt</button></div>`}${ed ? '<span class="tag">• Edited</span>' : ''}<span class="em"></span></div></td>`; }).join('')}
        <td class="tot">${t.total ?? '–'}</td><td><span class="grd ${t.pass === true ? 'pass' : t.pass === false ? 'fail' : ''}">${esc(t.grade || '·')}</span></td>
        <td><div class="cm"><textarea data-c="comment" maxlength="300" ${lock ? 'disabled' : ''} placeholder="Add comment">${esc(d.comments[sid] ?? r.comment ?? '')}</textarea><small>${(d.comments[sid] ?? r.comment ?? '').length}/300</small></div></td></tr>`;
    }).join('');
    const rec = `<div class="panel"><div class="ph"><div class="ic">AR</div><div><div class="eyebrow">Assessment record</div><h2>${esc(v.sheet.subject)} ${pill(v.sheet.status)}</h2><small>${v.rows.length} students · ${esc(sc.name)} · type a mark, ABS for absent or EX for exempt · Enter moves down</small></div><span class="sp"></span>
      <div class="savebar">${dirtyN ? `<span class="unsaved">● ${dirtyN} unsaved change${dirtyN > 1 ? 's' : ''}</span>` : '<span class="saved">● All changes saved</span>'}${lock ? '' : `<button class="btn" data-x="discard" ${dirtyN ? '' : 'disabled'}>Discard</button><button class="btn p" data-x="save" ${dirtyN ? '' : 'disabled'}>Save changes</button><button class="btn g" data-x="submit">Submit for review</button>`}${v.canApprove ? `<button class="btn r" data-x="return">Return for correction</button><button class="btn g" data-x="approve" data-v="${esc(v.sheet.id)}">Approve sheet</button>` : ''}</div></div>
      <div class="muted" style="margin:-4px 0 8px">Your edits stay here until you save them. ${v.progress.done} of ${v.progress.total} ${gen ? 'items' : 'marks'} entered (${v.progress.pct}%).</div>
      <div class="gridw"><table class="g"><thead><tr>${th}</tr></thead><tbody>${rows}</tbody></table></div></div>`;
    return head + rec + woa + excel;
  }
  function live(sc, vals, cfg) {
    if (Object.values(vals).includes('EX')) return { total: 'EX', grade: 'EX' };
    const parts = sc.components.map(c => vals[c.key]); const ent = parts.filter(x => x != null && x !== '');
    if (!ent.length) return { total: null, grade: '' };
    const total = Math.round(parts.reduce((s, x) => s + (x === 'ABS' || x == null || x === '' || isNaN(Number(x)) ? 0 : Number(x)), 0) * 100) / 100;
    if (ent.length < parts.length || sc.components.some(c => { const x = vals[c.key]; return x != null && x !== '' && x !== 'ABS' && (isNaN(Number(x)) || Number(x) < 0 || Number(x) > c.max); })) return { total, grade: '' };
    const bands = (cfg.custom_scale ?? GRADE_SCALES[cfg.scale] ?? GRADE_SCALES.WAEC).bands; const b = bands.find(x => total >= x[1]) ?? bands.at(-1);
    return { total, grade: b[0], pass: total >= (sc.pass_mark ?? 50) };
  }
  async function review() {
    const q = await ex.reviewQueue(ctxArg()); const ready = q.filter(x => x.ready && x.canApprove);
    return `<div class="panel"><div class="ph"><div><div class="eyebrow">Review queue</div><h2>End-of-term sheets</h2><small>Open a card to inspect it, then use its workflow action when you are ready.</small></div><span class="sp"></span><span class="muted">${ready.length} ready for review · ${q.length} submitted</span><button class="btn g" data-x="approveall" ${ready.length ? '' : 'disabled'}>✓ Approve all ready (${ready.length})</button></div>
      ${q.length ? `<div class="cards">${q.map(x => `<div class="sc"><div class="t"><span class="av">${esc(initials(x.subject) || 'GS')}</span><b>${esc(x.className)} · ${esc(x.subject)}</b>${pill('submitted')}</div><div class="muted">🔒 Locked · revision ${x.revision} · ${esc(x.teacher)} · ${x.ready ? 'waiting for review' : 'marks missing'}</div><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn s" data-x="sheet" data-v="${esc(x.id)}">Open sheet</button><button class="btn s r" data-x="returnid" data-v="${esc(x.id)}">Return for correction</button>${x.canApprove ? `<button class="btn s g" data-x="approve" data-v="${esc(x.id)}">✓ Approve sheet</button>` : '<span class="muted">you submitted this</span>'}</div></div>`).join('')}</div>` : '<div class="empty">Nothing is waiting for review.</div>'}</div>`;
  }
  async function results() {
    const rd = await ex.readiness(S.classId, ctxArg()); const b = await ex.broadsheet(S.classId, ctxArg()); const res = b.res; const p = await ex.promotions(S.classId, ctxArg());
    const mx = Math.max(100, ...b.insights.subjects.map(s => s.highest ?? 0));
    return `<div class="two"><div class="panel"><div class="ph"><div><div class="eyebrow">Step 1</div><h2>Readiness checks</h2><small>${rd.approved} of ${rd.subjects} subject sheets approved</small></div></div>
      ${rd.items.length ? rd.items.map(i => `<div class="chk ${i.severity}"><b>${i.severity === 'error' ? '✖' : i.severity === 'warn' ? '⚠' : 'i'}</b><span>${esc(i.text)}</span></div>`).join('') : '<div class="chk ok">✓ Every sheet approved and every mark in.</div>'}
      ${admin ? `<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn p" data-x="calc">${b.status === 'not calculated' ? 'Calculate results' : 'Recalculate results'}</button>${rd.items.some(i => i.text.includes('General sheet')) ? '<button class="btn" data-x="go" data-v="entry-general">Open general sheet</button>' : ''}</div>` : ''}</div>
      <div class="panel"><div class="ph"><div><div class="eyebrow">Step 2</div><h2>Class result ${pill(b.status === 'not calculated' ? 'draft' : b.status).replace('Draft', 'Not calculated')}</h2><small>${b.stale && b.status !== 'not calculated' ? '⚠ Marks changed after the last calculation — recalculate.' : esc(res.mode_label)}</small></div></div>
      <div class="tiles"><div class="tile"><span>Class average</span><b>${res.summary.class_average ?? '—'}${res.summary.class_average != null ? '%' : ''}</b></div><div class="tile"><span>Highest</span><b>${res.summary.highest ?? '—'}</b></div><div class="tile"><span>Lowest</span><b>${res.summary.lowest ?? '—'}</b></div><div class="tile"><span>Complete</span><b>${res.summary.complete}/${res.summary.students}</b></div><div class="tile"><span>Passed</span><b>${res.summary.passed}</b></div></div>
      ${b.insights.lines.length ? `<div style="margin-top:10px">${b.insights.lines.map(l => `<div class="chk info">✦ ${esc(l)}</div>`).join('')}</div>` : ''}</div></div>
      <div class="panel"><div class="ph"><div><div class="eyebrow">Subject insights</div><h2>How each subject went</h2></div><span class="sp"></span><button class="btn" data-x="bsxlsx">⬇ Broadsheet (Excel)</button></div>
      <div class="gridw" style="max-height:none"><table class="t"><thead><tr><th>Subject</th><th style="width:40%">Average · range</th><th>Avg</th><th>High</th><th>Low</th><th>Pass rate</th><th>Top</th></tr></thead><tbody>${b.insights.subjects.map(s => `<tr><td><b>${esc(s.subject)}</b></td><td>${s.average != null ? `<div style="position:relative;height:12px;background:#EEF1F6;border-radius:9px"><i style="position:absolute;left:${s.lowest * 100 / mx}%;width:${(s.highest - s.lowest) * 100 / mx}%;top:3px;height:6px;background:#C9D6FB;border-radius:9px"></i><i style="position:absolute;left:calc(${s.average * 100 / mx}% - 5px);top:1px;width:10px;height:10px;border-radius:50%;background:#2F57E4"></i></div>` : '<span class="muted">no marks</span>'}</td><td>${s.average ?? '—'}</td><td>${s.highest ?? '—'}</td><td>${s.lowest ?? '—'}</td><td>${s.pass_rate != null ? s.pass_rate + '%' : '—'}</td><td class="muted">${esc(s.top.join(', '))}</td></tr>`).join('')}</tbody></table></div></div>
      ${p.final ? `<div class="panel"><div class="ph"><div><div class="eyebrow">Final term</div><h2>Promotion decisions</h2><small>Worked out from the pass mark and required subjects. Change any decision before publishing.</small></div></div><div class="gridw"><table class="t"><thead><tr><th>Student</th><th>Average</th><th>Suggested</th><th>Decision</th></tr></thead><tbody>${p.rows.map(r => `<tr><td>${esc(r.student.name)}</td><td>${r.average ?? 'incomplete'}</td><td class="muted">${esc(r.text || '—')}</td><td>${admin ? `<select data-promo="${esc(r.student.id)}">${['PROMOTED', 'TRIAL', 'REPEAT'].map(k => `<option ${r.decision === k ? 'selected' : ''}>${k}</option>`).join('')}</select>` : esc(r.decision ?? '—')}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      <div class="panel"><div class="ph"><div><div class="eyebrow">Broadsheet</div><h2>${esc(res.class.arm)} · every student, every subject</h2></div><span class="sp"></span><button class="btn" data-x="bsopen">Open full screen</button></div><iframe title="Broadsheet" srcdoc="${esc(b.html)}"></iframe></div>`;
  }
  async function publish() {
    const chk = await ex.releaseChecks(S.classId, ctxArg()); const R = chk.result; const owing = S.holds === null ? null : S.holds; const studs = await ex.studentsOf(S.classId);
    const held = new Set(S.holds ?? R?.holds ?? []);
    return `<div class="two"><div class="panel"><div class="ph"><div><div class="eyebrow">Release checks</div><h2>Publish results ${R ? pill(R.status) : pill('draft').replace('Draft', 'Not calculated')}</h2><small>${R?.published_at ? `Published ${fmtD(R.published_at)} by ${esc(R.published_by ?? '')}` : R?.status === 'scheduled' ? `Scheduled for ${fmtD(R.publish_at)}` : 'Parents see nothing until you publish.'}</small></div></div>
      ${chk.items.length ? chk.items.map(i => `<div class="chk ${i.severity}"><b>${i.severity === 'error' ? '✖' : i.severity === 'warn' ? '⚠' : 'i'}</b><span>${esc(i.text)}</span></div>`).join('') : '<div class="chk ok">✓ Every release check passed.</div>'}
      ${admin ? `<div class="frm" style="margin-top:10px"><label>Publish on (optional)<input type="date" id="pubat" value="${esc(S.publishAt)}"></label></div>
      <div style="margin-top:10px"><div class="eyebrow">Hold report cards (${held.size})</div><div class="muted">Held students' results stay hidden from parents until you release them.</div><div style="display:flex;gap:6px;margin:6px 0;flex-wrap:wrap"><button class="btn s" data-x="holdfees">Hold students with fees owing</button><button class="btn s" data-x="holdnone">Clear holds</button></div>
      <div style="max-height:180px;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:6px 10px;display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:2px 10px">${studs.map(s => `<label style="display:flex;gap:6px;align-items:center;text-transform:none;letter-spacing:0;font-weight:500;font-size:12.5px;color:var(--ink2)"><input type="checkbox" data-hold="${esc(s.id)}" ${held.has(s.id) ? 'checked' : ''}>${esc(s.name)}</label>`).join('')}</div></div>
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn g" data-x="publish" ${chk.ok ? '' : 'disabled'}>${S.publishAt ? 'Schedule publishing' : 'Publish to parents'}</button>${R && ['published', 'scheduled'].includes(R.status) ? '<button class="btn r" data-x="unpublish">Withdraw</button>' : ''}</div>` : ''}${void owing ?? ''}</div>
      <div class="panel"><div class="ph"><div><div class="eyebrow">Prepare report cards</div><h2>Print pack or individual cards</h2><small>One print-ready document for the class arm (Print → Save as PDF), or a ZIP with one file per student. Every card carries a verification code.</small></div></div>
      <div class="frm"><label>Student order<select id="corder"><option value="position">By position</option><option value="name">Alphabetical</option><option value="admission">By admission number</option></select></label><label style="text-transform:none;letter-spacing:0;font-weight:500;font-size:13px;display:flex;gap:6px;align-items:center;margin-top:18px"><input type="checkbox" id="cheld"> Include held cards</label></div>
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn p" data-x="cards">Open print pack (PDF)</button><button class="btn" data-x="zip">⬇ ZIP of individual cards</button></div>
      <div class="muted" style="margin-top:10px">${R?.status === 'published' ? 'Published — cards print without the DRAFT mark.' : 'Not published — every card prints with a DRAFT mark.'}</div></div></div>
      <div class="panel" id="cardpv" hidden><iframe title="Report cards"></iframe></div>`;
  }
  async function setup(h) {
    const all = await ex.schemes(); const cur = await ex.schemeFor(S.classId); const T = h.T; const st = ex.settings;
    const region = ex.school.country === 'IN' ? ['IN', 'INTL'] : ['NG', 'INTL']; const list = all.filter(s => region.includes(s.region) || s.id === cur.id || s.board === 'Custom');
    return `<div class="panel"><div class="ph"><div><div class="eyebrow">Board template · marking scheme · grading</div><h2>${esc(h.sh.class.name)} uses “${esc(cur.name)}”</h2><small>Pick a template for this class, its level or the whole school. Parts always add up to 100; grades follow the chosen scale.</small></div></div>
      <div class="cards">${list.map(s => { const sc = GRADE_SCALES[s.scale] ?? s.custom_scale ?? (s.rc ? null : null); return `<div class="scheme ${s.id === cur.id ? 'on' : ''}"><div style="display:flex;gap:6px;align-items:center"><span class="st st-calculated">${esc(s.board)}</span><b style="flex:1;font-size:13.5px">${esc(s.name.split(' · ')[0].replace(/ \(this.*$/, ''))}</b></div>
        <div class="seg">${s.components.map(c => `<i style="width:${c.max}%" title="${esc(c.label)} ${c.max}"></i>`).join('')}</div><div class="parts">${s.components.map(c => `<span>${esc(c.label)} <b>${c.max}</b></span>`).join('')}</div>
        <div class="muted">${esc(sc?.name ?? 'Class set-up grading')} · pass ${s.pass_mark}% · ${esc(s.level_hint ?? '')}</div>
        ${admin ? `<div style="display:flex;gap:6px;flex-wrap:wrap">${s.id === cur.id ? '<span class="muted">✓ In use</span>' : `<button class="btn s" data-x="scheme" data-v="${esc(s.id)}" data-w="class">Use for ${esc(h.sh.class.name)}</button><button class="btn s" data-x="scheme" data-v="${esc(s.id)}" data-w="level">For all ${esc(h.sh.class.level ?? 'level')}</button>`}</div>` : ''}</div>`; }).join('')}</div>
      ${admin ? `<details style="margin-top:12px"><summary class="btn" style="display:inline-block">＋ Build your own marking scheme</summary><div class="frm" style="margin-top:10px" id="custom">${[0, 1, 2, 3].map(i => `<label>Part ${i + 1}<input type="text" data-cp="label" placeholder="${['Assignment', 'Test', 'Exam', '(optional)'][i]}"></label><label>Max<input type="number" data-cp="max" placeholder="${[10, 30, 60, ''][i]}"></label>`).join('')}<label>Grading<select id="cscale">${Object.entries(GRADE_SCALES).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join('')}</select></label><label>Pass mark %<input type="number" id="cpass" value="${ex.school.country === 'IN' ? 33 : 50}"></label></div><button class="btn p" data-x="customsave" style="margin-top:10px">Save and use for ${esc(h.sh.class.name)}</button></details>` : ''}</div>
      <div class="two"><div class="panel"><div class="ph"><div><div class="eyebrow">Academic calendar</div><h2>Term information</h2><small>Dates and notices shared across this term and printed on every card.</small></div><span class="sp"></span>${admin ? '<button class="btn p" data-x="termsave">Save changes</button>' : ''}</div>
      <div class="frm"><label>Term name<input type="text" data-ti="name" value="${esc(T.name ?? '')}" ${admin ? '' : 'disabled'}></label><label>Starts<input type="date" data-ti="start" value="${esc(T.start ?? '')}" ${admin ? '' : 'disabled'}></label><label>Ends<input type="date" data-ti="end" value="${esc(T.end ?? '')}" ${admin ? '' : 'disabled'}></label><label>Closing date (on cards)<input type="date" data-ti="issue_date" value="${esc(T.issue_date ?? '')}" ${admin ? '' : 'disabled'}></label><label>Next term begins<input type="date" data-ti="next_term_begins" value="${esc(T.next_term_begins ?? '')}" ${admin ? '' : 'disabled'}></label><label>Days school opened<input type="number" data-ti="days_opened" value="${esc(T.days_opened ?? '')}" ${admin ? '' : 'disabled'}></label></div>
      <label style="margin-top:10px">Fees notice (<span id="fnc">${(T.fees_notice ?? '').length}</span>/2000)<textarea data-ti="fees_notice" maxlength="2000" rows="3" ${admin ? '' : 'disabled'}>${esc(T.fees_notice ?? '')}</textarea></label></div>
      <div class="panel"><div class="ph"><div><div class="eyebrow">Result settings & signatures</div><h2>Workflow and signatures</h2></div></div>
      ${admin ? `<div class="frm"><label>Student order on sheets<select data-set="order">${[['name', 'Alphabetical'], ['roll', 'Roll number'], ['admission', 'Admission number']].map(([k, l]) => `<option value="${k}" ${st.order === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <label style="display:flex;gap:8px;align-items:center;text-transform:none;letter-spacing:0;font-weight:500;font-size:13px;margin-top:8px"><input type="checkbox" data-set="no_self_approval" ${st.no_self_approval ? 'checked' : ''}> Nobody approves a sheet they submitted (head teacher)</label>
      <label style="display:flex;gap:8px;align-items:center;text-transform:none;letter-spacing:0;font-weight:500;font-size:13px;margin-top:4px"><input type="checkbox" data-set="absent_zero" ${st.absent_zero ? 'checked' : ''}> ABS counts as 0 in totals</label>
      <div class="eyebrow" style="margin-top:12px">Principal's signature</div><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:4px">${st.signatures?.principal ? `<img src="${esc(st.signatures.principal)}" alt="Signature" style="height:46px;border:1px solid var(--line);border-radius:8px;background:#fff;padding:2px 6px">` : '<span class="muted">No signature yet</span>'}</div>
      <canvas class="sig" width="380" height="110" id="sigpad"></canvas><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn s" data-x="sigclear">Clear</button><button class="btn s p" data-x="sigsave">Save drawn signature</button><label class="btn s" style="text-transform:none;letter-spacing:0;font-size:12.5px">Upload image<input type="file" accept="image/*" data-x="sigup" hidden></label></div>` : '<div class="muted">Only the head or an administrator can change these settings.</div>'}</div></div>`;
  }

  // ── draw ──────────────────────────────────────────────────────────────────
  async function draw() {
    const h = await header(); let body = '';
    try { body = S.tab === 'overview' ? await overview(h) : S.tab === 'tasks' ? await tasks() : S.tab === 'entry' ? await entry() : S.tab === 'review' ? await review() : S.tab === 'results' ? await results() : S.tab === 'publish' ? await publish() : await setup(h); }
    catch (e) { body = `<div class="panel chk error">⚠ ${esc(e.message)}</div>`; }
    const y = root.scrollTop; const gw = el.querySelector('.gridw'); const gy = gw?.scrollTop, gx = gw?.scrollLeft;
    el.innerHTML = h.html + `<div class="wrap">${body}</div>${S.toast ? `<div class="toast">${esc(S.toast)}</div>` : ''}${S.modal ? `<div class="modal"><div class="box"><div class="eyebrow">Confirm workflow action</div><h3>${esc(S.modal.title)}</h3><p class="muted">${esc(S.modal.text)}</p>${S.modal.input ? `<textarea id="mnote" rows="3" placeholder="Note for the teacher (what to fix)"></textarea>` : ''}<div class="acts"><button class="btn" data-x="mno">Cancel</button><button class="btn g" data-x="myes">${esc(S.modal.yes)}</button></div></div></div>` : ''}`;
    root.scrollTop = y; const g2 = el.querySelector('.gridw'); if (g2 && gy != null) { g2.scrollTop = gy; g2.scrollLeft = gx; }
    if (S.tab === 'setup') sigPad();
  }
  function sigPad() {
    const c = el.querySelector('#sigpad'); if (!c) return; const x = c.getContext('2d'); x.lineWidth = 2.4; x.lineCap = 'round'; x.strokeStyle = '#1d2c5a'; let on = false;
    const pt = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
    c.onpointerdown = e => { on = true; c.setPointerCapture(e.pointerId); x.beginPath(); x.moveTo(...pt(e)); c.dataset.ink = '1'; }; c.onpointermove = e => { if (on) { x.lineTo(...pt(e)); x.stroke(); } }; c.onpointerup = () => { on = false; };
  }

  // ── events ────────────────────────────────────────────────────────────────
  function markDirtyScore(tr, k, val) {
    const sid = tr.dataset.sid; (S.dirty.scores[sid] ??= {})[k] = val; const v = S.view; const r = v.rows.find(x => x.student.id === sid);
    const vals = { ...r.scores, ...S.dirty.scores[sid] }; const t = live(v.scheme, vals, v.cfg);
    tr.querySelector('.tot').textContent = t.total ?? '–'; const g = tr.querySelector('.grd'); g.textContent = t.grade || '·'; g.className = `grd ${t.pass === true ? 'pass' : t.pass === false ? 'fail' : ''}`;
    const cell = tr.querySelector(`input[data-k="${k}"]`).closest('.cell'); cell.classList.add('ed'); const p = ex.parseCell(val, Number(cell.querySelector('input').dataset.max)); cell.classList.toggle('err', !!p.error); cell.querySelector('.em').textContent = p.error ?? '';
    updateSaveBar();
  }
  function updateSaveBar() {
    const n = Object.values(S.dirty.scores).reduce((a, r) => a + Object.keys(r).length, 0) + Object.keys(S.dirty.comments).length + Object.values(S.dirty.general).reduce((a, r) => a + Object.keys(r).filter(k => k !== 'traits').length + Object.keys(r.traits ?? {}).length, 0);
    const sb = el.querySelector('.savebar'); if (!sb) return; const badge = sb.querySelector('.saved,.unsaved'); badge.className = n ? 'unsaved' : 'saved'; badge.textContent = n ? `● ${n} unsaved change${n > 1 ? 's' : ''}` : '● All changes saved';
    sb.querySelectorAll('[data-x="save"],[data-x="discard"]').forEach(b => { b.disabled = !n; });
  }
  el.addEventListener('input', ev => {
    const t = ev.target; const tr = t.closest('tr[data-sid]');
    if (t.dataset.k && tr && S.view?.sheet.kind === 'subject') return markDirtyScore(tr, t.dataset.k, t.value.trim());
    if (t.dataset.c === 'comment' && tr) { S.dirty.comments[tr.dataset.sid] = t.value; t.nextElementSibling.textContent = `${t.value.length}/300`; return updateSaveBar(); }
    if (t.dataset.g && tr) { const g = (S.dirty.general[tr.dataset.sid] ??= {}); if (t.dataset.g === 'trait') (g.traits ??= {})[t.dataset.k] = t.value; else g[t.dataset.g] = t.value; if (t.tagName === 'TEXTAREA') t.nextElementSibling.textContent = `${t.value.length}/500`; t.closest('.cell')?.classList.add('ed'); return updateSaveBar(); }
    if (t.dataset.ti === 'fees_notice') el.querySelector('#fnc').textContent = t.value.length;
  });
  el.addEventListener('keydown', ev => {
    const t = ev.target; if (!(t.tagName === 'INPUT' && t.dataset.k)) return;
    const tr = t.closest('tr'); const idx = [...tr.querySelectorAll('input[data-k]')].indexOf(t);
    const go = row => { const i = row?.querySelectorAll('input[data-k]')[idx]; if (i) { ev.preventDefault(); i.focus(); i.select(); } };
    if (ev.key === 'Enter' || ev.key === 'ArrowDown') go(tr.nextElementSibling); else if (ev.key === 'ArrowUp') go(tr.previousElementSibling);
  });
  el.addEventListener('change', async ev => {
    const t = ev.target;
    if (t.dataset.c === 'class') { S.classId = t.value; S.sheetId = null; S.view = null; S.dirty = null; S.holds = null; return draw(); }
    if (t.dataset.c === 'term') { S.term = Number(t.value); S.sheetId = null; S.view = null; S.dirty = null; return draw(); }
    if (t.dataset.c === 'session') { S.session = t.value; S.sheetId = null; S.view = null; S.dirty = null; return draw(); }
    if (t.dataset.c === 'sheet') { if (t.value) { S.sheetId = t.value; S.view = null; S.dirty = null; S.tab = 'entry'; } return draw(); }
    if (t.dataset.x === 'import' && t.files[0]) { const f = t.files[0]; const bytes = new Uint8Array(await f.arrayBuffer()); return busy(() => ex.importSheet(S.sheetId, /\.csv$/i.test(f.name) ? new TextDecoder().decode(bytes) : bytes), r => { S.view = null; S.dirty = null; return `Imported ${r.rows} rows: ${r.changed} change${r.changed === 1 ? '' : 's'} saved${r.errors.length ? ` · ${r.errors.length} cell${r.errors.length > 1 ? 's' : ''} skipped (${r.errors[0].text})` : ''}${r.unknown.length ? ` · ${r.unknown.length} unknown student IDs` : ''}.`; }); }
    if (t.dataset.x === 'sigup' && t.files[0]) { const r = new FileReader(); r.onload = () => busy(() => ex.updateSettings({ signatures: { ...(ex.settings.signatures ?? {}), principal: r.result } }), 'Signature saved — it prints on published cards.'); r.readAsDataURL(t.files[0]); return; }
    if (t.dataset.set) return busy(() => ex.updateSettings({ [t.dataset.set]: t.type === 'checkbox' ? t.checked : t.value }), 'Setting saved.');
    if (t.dataset.promo) return busy(() => ex.setPromotion(S.classId, t.dataset.promo, t.value, ctxArg()), 'Promotion decision saved.');
    if (t.dataset.hold) { const h = new Set(S.holds ?? (await ex.releaseChecks(S.classId, ctxArg())).result?.holds ?? []); t.checked ? h.add(t.dataset.hold) : h.delete(t.dataset.hold); S.holds = [...h]; return; }
    if (t.id === 'pubat') { S.publishAt = t.value; return draw(); }
  });
  el.addEventListener('click', async ev => {
    const tb = ev.target.closest('[data-t]'); if (tb) { S.tab = tb.dataset.t; return draw(); }
    const b = ev.target.closest('[data-x]'); if (!b || b.tagName === 'INPUT') return; const x = b.dataset.x; const v = b.dataset.v;
    if (x === 'go') { if (v === 'entry-general') { const sh = await ex.sheetsFor(S.classId, ctxArg()); S.sheetId = sh.sheets.find(s => s.kind === 'general').id; S.view = null; S.dirty = null; S.tab = 'entry'; } else S.tab = v; return draw(); }
    if (x === 'class') { S.classId = v; S.sheetId = null; S.view = null; S.dirty = null; S.tab = 'overview'; return draw(); }
    if (x === 'sheet') { S.sheetId = v; S.classId = v.split('|')[2]; S.view = null; S.dirty = null; S.tab = 'entry'; return draw(); }
    if (x === 'refresh') { S.view = null; S.dirty = null; return draw(); }
    if (x === 'abs' || x === 'ex') { const tr = b.closest('tr'); const inp = tr.querySelector(`input[data-k="${b.dataset.k}"]`); inp.value = x === 'abs' ? 'ABS' : 'EX'; return markDirtyScore(tr, b.dataset.k, inp.value); }
    if (x === 'discard') { S.dirty = null; S.view = null; return draw(); }
    if (x === 'save') return save();
    if (x === 'submit') { if (await hasDirty()) await save(true); return confirmBox(`Submit for review ${S.view.sheet.subject}?`, 'The sheet locks and goes to the review queue. The reviewer can approve it or return it to you with a note.', 'Submit for review', () => busy(() => ex.submit(S.sheetId), 'Submitted — locked and waiting for review.').then(() => { S.view = null; S.dirty = null; })); }
    if (x === 'approve') return busy(() => ex.approve(v), 'Approved and locked.').then(() => { S.view = null; S.dirty = null; draw(); });
    if (x === 'approveall') return confirmBox('Approve every ready sheet?', 'Every submitted sheet with all its marks in is approved and locked. Sheets you submitted yourself are skipped.', 'Approve all ready', () => busy(() => ex.approveAllReady(ctxArg()), r => `${r.length} sheet${r.length === 1 ? '' : 's'} approved.`));
    if (x === 'return' || x === 'returnid') { const id = v ?? S.sheetId; S.modal = { title: 'Return for correction?', text: 'The sheet unlocks for its teacher, marked “Returned”, with your note.', yes: 'Return sheet', input: true, fn: note => busy(() => ex.returnSheet(id, note), 'Returned to the teacher.').then(() => { S.view = null; S.dirty = null; }) }; return draw(); }
    if (x === 'mno') { S.modal = null; return draw(); }
    if (x === 'myes') { const m = S.modal; const note = el.querySelector('#mnote')?.value ?? ''; S.modal = null; await m.fn(note); return draw(); }
    if (x === 'history') { const sh = await ex.view(S.sheetId); const full = await store.get('exam_sheets', S.sheetId); S.modal = { title: `History · ${sh.sheet.subject}`, text: '', yes: 'Close', fn: () => {} }; await draw(); el.querySelector('.modal .muted').outerHTML = `<div class="hist">${(full.history ?? []).slice().reverse().map(h => `<div><b>${esc(new Date(h.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }))}</b><span>${esc(h.by)} · ${esc(h.action)}${h.note ? ` — ${esc(h.note)}` : ''} · rev ${h.revision}</span></div>`).join('') || '<span class="muted">No changes yet.</span>'}</div>`; return; }
    if (x === 'xlsx') return dl(await ex.exportSheet(S.sheetId), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    if (x === 'woa') { const f = el.querySelector('#woaf').value, text = el.querySelector('#woat').value.trim(); if (!text) return toast('Type the comment first.'); if (await hasDirty()) await save(true); return busy(() => ex.applyComment(S.sheetId, f, text, { replace: el.querySelector('#woar').checked }), r => `Applied to ${r.applied} student${r.applied === 1 ? '' : 's'}.`).then(() => { S.view = null; S.dirty = null; draw(); }); }
    if (x === 'fillatt') { if (await hasDirty()) await save(true); return busy(() => ex.fillAttendance(S.sheetId), r => `${r.filled} students filled. ${r.note}`).then(() => { S.view = null; S.dirty = null; draw(); }); }
    if (x === 'suggest') { if (await hasDirty()) await save(true); return busy(() => ex.suggestComments(S.classId, ctxArg()), r => `${r.applied} empty comment${r.applied === 1 ? '' : 's'} filled from each student's result — edit any of them.`).then(() => { S.view = null; S.dirty = null; draw(); }); }
    if (x === 'calc') return busy(() => ex.calculate(S.classId, ctxArg()), r => `Calculated · class average ${r.res.summary.class_average ?? '—'}% · ${r.res.summary.complete}/${r.res.summary.students} complete.`);
    if (x === 'bsxlsx') { const b2 = await ex.broadsheet(S.classId, ctxArg()); return dl(b2.xlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); }
    if (x === 'bsopen') { const b2 = await ex.broadsheet(S.classId, ctxArg()); return openHtml(b2.html); }
    if (x === 'holdfees') { const o = await ex.feesOwing(S.classId); S.holds = o.map(s => s.id); toast(`${o.length} student${o.length === 1 ? '' : 's'} with fees owing will be held.`); return; }
    if (x === 'holdnone') { S.holds = []; return draw(); }
    if (x === 'publish') { const at = S.publishAt || null; const holds = S.holds ?? (await ex.releaseChecks(S.classId, ctxArg())).result?.holds ?? []; return confirmBox(at ? `Schedule results for ${fmtD(at)}?` : 'Publish results to parents?', `${holds.length ? `${holds.length} held card${holds.length > 1 ? 's' : ''} stay hidden. ` : ''}Parents see the result and can download the report card.`, at ? 'Schedule' : 'Publish', () => busy(() => ex.publish(S.classId, { holds, at, ...ctxArg() }), r => r.status === 'scheduled' ? `Scheduled for ${fmtD(r.publish_at)}.` : 'Published to parents.')); }
    if (x === 'unpublish') return busy(() => ex.unpublish(S.classId, ctxArg()), 'Results withdrawn from parents.');
    if (x === 'cards' || x === 'zip') { const order = el.querySelector('#corder').value, includeHeld = el.querySelector('#cheld').checked; const c = await busy(() => ex.prepareCards(S.classId, { order, includeHeld, format: x === 'zip' ? 'zip' : 'pdf', ...ctxArg() })); if (!c) return; if (x === 'zip') return dl(c.zip, 'application/zip'); const pv = el.querySelector('#cardpv'); if (pv) { pv.hidden = false; pv.querySelector('iframe').srcdoc = c.html; pv.scrollIntoView({ behavior: 'smooth' }); } return; }
    if (x === 'scheme') { const cls = h0().class; const target = b.dataset.w === 'level' ? cls.level : S.classId; return busy(() => ex.setScheme(target, v), r => `${r.classes.join(', ')} now use “${r.scheme.name.split(' · ')[0]}”.${r.warning ? ' ' + r.warning : ''}`).then(() => { S.view = null; S.dirty = null; }); }
    if (x === 'customsave') { const labels = [...el.querySelectorAll('[data-cp="label"]')].map(i => i.value.trim()), maxes = [...el.querySelectorAll('[data-cp="max"]')].map(i => Number(i.value)); const comps = labels.map((l, i) => l && maxes[i] ? { key: l.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 12) || `p${i}`, label: l, short: l, max: maxes[i] } : null).filter(Boolean); const base = SCHEMES.find(s => s.region === (ex.school.country === 'IN' ? 'IN' : 'NG')); return busy(() => ex.setScheme(S.classId, null, { custom: { name: comps.map(c => `${c.label} ${c.max}`).join(' · '), components: comps, scale: el.querySelector('#cscale').value, pass_mark: Number(el.querySelector('#cpass').value), trial_mark: Number(el.querySelector('#cpass').value) - 10, final_term: base.final_term, terms: base.terms, traits: base.traits, head: base.head } }), r => `Saved — ${r.classes.join(', ')} now use “${r.scheme.name}”.`); }
    if (x === 'termsave') { const patch = {}; el.querySelectorAll('[data-ti]').forEach(i => { patch[i.dataset.ti] = i.value; }); return busy(() => ex.setTermInfo(patch, S.session, S.term), 'Term information saved — it prints on every card.'); }
    if (x === 'sigclear') { const c = el.querySelector('#sigpad'); c.getContext('2d').clearRect(0, 0, c.width, c.height); delete c.dataset.ink; return; }
    if (x === 'sigsave') { const c = el.querySelector('#sigpad'); if (!c.dataset.ink) return toast('Draw the signature first.'); return busy(() => ex.updateSettings({ signatures: { ...(ex.settings.signatures ?? {}), principal: c.toDataURL('image/png') } }), 'Signature saved — it prints on published cards.'); }
  });
  let H0 = null; const h0 = () => H0; const _draw = draw; draw = async () => { H0 = await ex.sheetsFor(S.classId, ctxArg()).catch(() => null); return _draw(); }; // eslint-disable-line no-func-assign
  async function hasDirty() { const d = S.dirty; return !!d && (Object.keys(d.scores).length || Object.keys(d.comments).length || Object.keys(d.general).length); }
  async function save(quiet = false) {
    const d = S.dirty; const changes = { scores: d.scores, comments: d.comments, general: Object.fromEntries(Object.entries(d.general).map(([sid, g]) => [sid, { ...g, ...(g.traits ? { traits: Object.fromEntries(Object.entries(g.traits).map(([k, v]) => [k, v === '' ? null : Number(v)])) } : {}) }])) };
    try { const r = await ex.save(S.sheetId, changes); S.view = null; S.dirty = null; if (!quiet || r.errors.length) toast(r.errors.length ? `Saved ${r.changed}; ${r.errors.length} not saved — ${r.errors[0].text}` : `Saved ${r.changed} change${r.changed === 1 ? '' : 's'}.`); }
    catch (e) { toast('⚠ ' + e.message); }
    await draw();
  }
  function dl(f, mime) { const url = URL.createObjectURL(new Blob([f.bytes], { type: mime })); const a = document.createElement('a'); a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); toast(`Downloaded ${f.name}`); }
  function openHtml(html) { const url = URL.createObjectURL(new Blob([html], { type: 'text/html' })); window.open(url, '_blank'); }
  void ask;
  await draw();
  return { draw, state: S, exams: ex };
}
