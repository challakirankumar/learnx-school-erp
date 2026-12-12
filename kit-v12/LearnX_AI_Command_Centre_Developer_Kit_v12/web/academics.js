// LearnX · Academics → Nigerian schools (Africa). Edition 12.
// One section for schools that run Nigeria's structure: Early Childhood (Creche, Nursery, KG), Primary 1–6, JSS 1–3, SSS 1–3,
// a three-term session and a report card per term (term-only or cumulative). It reads through the API and never writes
// directly: every change starts the SAME Command Centre command a person could type or speak (plan → preview → approval → proof).

const TN = { 1: 'First Term', 2: 'Second Term', 3: 'Third Term' };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
const fd = d => { if (!d) return '—'; const [y, m, x] = d.split('-').map(Number); return `${x} ${MON[m - 1]} ${y}`; };
const STAGE = {
  'Early Childhood': { short: 'Creche · Nursery · KG', icon: '◔', exam: 'Often Test · Assignment · Exam, descriptive or A1–F9 grading' },
  Primary: { short: 'Primary 1–6', icon: '◑', exam: 'Usually CA + Exam (e.g. 30/70)' },
  'Junior Secondary': { short: 'JSS 1–3', icon: '◕', exam: 'Often 1st CA 20 · 2nd CA 20 · Exam 60, WAEC-style A1–F9' },
  'Senior Secondary': { short: 'SSS 1–3', icon: '●', exam: 'Often CA 40 · Exam 60, A1–F9 as in WASSCE' },
};
const SETTINGS = [
  { n: 1, t: 'Assessment components', d: 'Any 1–6 parts with their own maximum: Test 30 · Assignment 20 · Exam 70, or 1st CA 20 · 2nd CA 20 · Exam 60, or CA 40 · Exam 60, or projects and classwork.', say: 'set up JSS 1 report card with CA1 20, CA2 20 and exam 60, WAEC grading, third term cumulative' },
  { n: 2, t: 'Grading scale', d: 'WAEC / NECO A1–F9, Primary A–F, early-years descriptive — or the school\'s own bands and remarks.', say: 'use our own grading for KG 1: A 70, B 60, C 50, D 45, E 40, F 0' },
  { n: 3, t: 'How each term is calculated', d: 'Per term: this term only · this term with earlier term totals printed · cumulative average of the terms so far · weighted (e.g. 30/30/40). Third Term cumulative is the end-of-session report used for promotion.', say: 'make KG 1 second term cumulative' },
];
const GUIDE = [
  { phase: 'Set up', steps: [
    { k: 'structure', t: 'See the school structure', d: 'Levels, classes and arms, pupils, class teachers, and the three terms of the session with the dates that print on every card.', act: 'ac-tab', arg: 'structure', say: 'show the school structure' },
    { k: 'arm', t: 'Create a class arm with its pupils', d: 'Primary 4-A with a class teacher and three pupils. LearnX adds the level\'s default subjects and report card format; you see it all before approving.', say: 'create Primary 4-A with class teacher Mrs. Ngozi Eze and pupils Ada Obi, Musa Bello, Tunde Ade' },
    { k: 'calendar', t: 'Set the term dates', d: '"Days school opened" and "Next term begins" print on every card, so the term calendar is set once for the whole school.', say: 'second term 2026/2027 begins 4 January 2027 and ends 1 April 2027, 60 days, next term begins 26 April 2027' },
    { k: 'formats', t: 'Choose the report card format', d: 'Compare every format with real figures — the three sample cards are reproduced exactly — and choose term-only or cumulative for each term.', act: 'ac-tab', arg: 'formats', say: 'show me the report card formats' },
    { k: 'configure', t: 'Configure components, grading and terms', d: 'Example: JSS 1-A second term becomes cumulative (First + Second Term). The preview shows exactly which settings change.', say: 'make JSS 1-A second term cumulative' },
  ] },
  { phase: 'Enter', steps: [
    { k: 'scores', t: 'Enter or paste scores', d: 'Score sheet per subject (type, paste from Excel, or say it). Out-of-range and missing scores are flagged before anything is saved.', act: 'ac-studio', arg: 'scores', say: 'enter JSS 1-A mathematics exam scores: Abdullahi Yakubu 44, Blessing Okafor 51, Chiamaka Nnadi 38' },
    { k: 'remarks', t: 'Ratings and remarks', d: 'Affective and psychomotor ratings (1–5) and class / head teacher remarks, with suggested remarks drawn from each pupil\'s own result.', act: 'ac-studio', arg: 'remarks', say: 'rate Tobi Adeyemi honesty 4, punctuality 5' },
  ] },
  { phase: 'Check', steps: [
    { k: 'broadsheet', t: 'Check the broadsheet', d: 'Every pupil, every subject, averages and positions (ties share a position), with anything missing listed.', say: 'show the KG 1-Gold third term broadsheet' },
  ] },
  { phase: 'Generate & share', steps: [
    { k: 'termly', t: 'An individual termly report', d: 'One pupil\'s First Term card — the same layout as sample card 1 — previewed and printed.', say: "show Tobi Adeyemi's first term result" },
    { k: 'session', t: 'The cumulative end-of-session report', d: 'Third Term cumulative cards for the whole class: First and Second Term totals, cumulative average, position and promotion. Checked, previewed, approved, then printed.', say: 'generate third term cumulative report cards for KG 1' },
    { k: 'publish', t: 'Publish to parents and verify', d: 'Parents see the cards in their portal; each printed card carries a code anyone can verify.', say: 'publish KG 1 third term report cards' },
  ] },
];

export const AC_CSS = `
.ac { max-width: 1180px } .ac .eyebrow b { color: var(--green) }
.ac-tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--line); margin: 12px 0 16px; overflow-x: auto }
.ac-tabs button { border: 0; background: none; padding: 9px 14px; border-bottom: 2px solid transparent; color: var(--ink-2); white-space: nowrap; font-weight: 500 }
.ac-tabs button.on { border-bottom-color: var(--green); color: var(--green); font-weight: 700 }
.ac-h2 { font: 700 16px var(--f-head); margin: 18px 0 8px; display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap } .ac-h2 small { font: 400 13px var(--f-body); color: var(--muted) }
.ac-stages { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px }
.ac-stage { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r); padding: 14px; display: grid; gap: 6px; align-content: start; box-shadow: var(--shadow); border-top: 4px solid var(--green) }
.ac-stage h3 { margin: 0; font: 700 15px var(--f-head) } .ac-stage .cl { display: flex; gap: 4px; flex-wrap: wrap }
.ac-stage .cl span { font-size: 12px; padding: 2px 7px; border-radius: 99px; background: var(--surface-2); border: 1px solid var(--line); color: var(--ink-2) } .ac-stage .cl span.on { background: var(--green-soft); border-color: var(--green); color: var(--green); font-weight: 600 }
.ac-stage .m { font-size: 12.5px; color: var(--muted) } .ac-stage .n { font: 700 22px var(--f-head) } .ac-stage .n small { font: 400 12px var(--f-body); color: var(--muted) }
.ac-terms { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0; border: 1px solid var(--line); border-radius: var(--r); overflow: hidden; background: var(--surface) }
.ac-term { padding: 14px; border-right: 1px solid var(--line); display: grid; gap: 6px; align-content: start } .ac-term:last-child { border-right: 0 }
.ac-term h3 { margin: 0; font: 700 15px var(--f-head); display: flex; justify-content: space-between; gap: 6px } .ac-term h3 span { font: 500 12px var(--f-body); color: var(--muted) }
.ac-term .opt2 { font-size: 12.5px; padding: 6px 8px; border-radius: 6px; background: var(--surface-2); border: 1px solid var(--line) } .ac-term .opt2.on { background: var(--green-soft); border-color: var(--green) } .ac-term .opt2 b { display: block; font-size: 12.5px }
@media (max-width: 760px) { .ac-terms { grid-template-columns: 1fr } .ac-term { border-right: 0; border-bottom: 1px solid var(--line) } }
.ac-acts { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px }
.ac-act { text-align: left; border: 1px solid var(--line); border-radius: var(--r); background: var(--surface); padding: 12px; display: grid; gap: 4px; box-shadow: var(--shadow) } .ac-act:hover { border-color: var(--green) }
.ac-act b { font: 700 14px var(--f-head) } .ac-act span { font-size: 12.5px; color: var(--ink-2) } .ac-act i { font-style: normal; color: var(--green); font-weight: 700; font-size: 12px }
.ac-say { display: flex; flex-wrap: wrap; gap: 6px } .ac-say button { border: 1px dashed var(--line-2); background: var(--surface); border-radius: 99px; padding: 5px 11px; font-size: 12.5px; color: var(--ink-2) } .ac-say button:hover { border-color: var(--green); color: var(--green) }
.ac-level { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r); margin-bottom: 10px; overflow: hidden }
.ac-level > h3 { margin: 0; padding: 10px 14px; font: 700 14px var(--f-head); background: var(--surface-2); border-bottom: 1px solid var(--line); display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap } .ac-level > h3 small { font: 400 12.5px var(--f-body); color: var(--muted) }
.ac-crow { display: grid; grid-template-columns: 110px 1fr auto; gap: 10px; align-items: center; padding: 8px 14px; border-bottom: 1px solid var(--line) } .ac-crow:last-child { border-bottom: 0 }
.ac-crow > b { font-weight: 700 } .ac-arms { display: flex; gap: 6px; flex-wrap: wrap }
.ac-arm { border: 1px solid var(--green); background: var(--green-soft); border-radius: 8px; padding: 4px 9px; font-size: 12.5px; text-align: left } .ac-arm b { color: var(--ink) } .ac-arm span { color: var(--ink-2) }
.ac-none { color: var(--muted); font-size: 12.5px }
@media (max-width: 600px) { .ac-crow { grid-template-columns: 1fr; gap: 6px } }
.ac-form { display: grid; gap: 10px; padding: 12px 14px; background: var(--blue-soft); border-top: 1px solid var(--line) }
.ac-form .row2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px }
.ac-form label { display: grid; gap: 4px; font-size: 12.5px; color: var(--ink-2); font-weight: 600 }
.ac-form input, .ac-form select, .ac-form textarea { border: 1px solid var(--line-2); border-radius: 6px; padding: 7px 9px; background: var(--surface); font-weight: 400; color: var(--ink) } .ac-form textarea { min-height: 70px; resize: vertical }
.ac-set { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 10px }
.ac-setc { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r); padding: 14px; display: grid; gap: 6px; align-content: start }
.ac-setc .no { width: 26px; height: 26px; border-radius: 50%; background: var(--green); color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 13px }
.ac-setc b { font: 700 14px var(--f-head) } .ac-setc p { margin: 0; font-size: 13px; color: var(--ink-2) }
.ac-fmts { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 10px }
.ac-fmt { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r); padding: 14px; display: grid; gap: 8px; align-content: start; box-shadow: var(--shadow) }
.ac-fmt.on { border-color: var(--green); box-shadow: 0 0 0 1px var(--green) inset }
.ac-fmt .top2 { display: flex; justify-content: space-between; gap: 8px; align-items: start } .ac-fmt h3 { margin: 0; font: 700 14.5px var(--f-head) }
.ac-tag { font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; padding: 2px 7px; border-radius: 99px; white-space: nowrap } .ac-tag.t { background: var(--blue-soft); color: var(--blue) } .ac-tag.s { background: var(--orange-soft); color: var(--orange) } .ac-tag.u { background: var(--green-soft); color: var(--green) }
.ac-cols { display: flex; flex-wrap: wrap; gap: 3px } .ac-cols span { font-size: 11px; padding: 2px 6px; border-radius: 4px; background: var(--surface-2); border: 1px solid var(--line); color: var(--ink-2) } .ac-cols span.k { background: var(--green-soft); border-color: var(--green); color: var(--green); font-weight: 600 }
.ac-fmt p { margin: 0; font-size: 12.5px; color: var(--ink-2) } .ac-fmt .ex { font-size: 12.5px } .ac-fmt .ex b { font-variant-numeric: tabular-nums }
.ac-fmt .ac-bt { display: flex; gap: 6px; flex-wrap: wrap }
.ac-bands { display: grid; gap: 6px } .ac-band { display: grid; grid-template-columns: 70px 80px 1fr; gap: 6px }
.ac-band input { border: 1px solid var(--line-2); border-radius: 6px; padding: 5px 8px; background: var(--surface); min-width: 0 }
.ac-guide { display: grid; gap: 16px }
.ac-phase h3 { margin: 0 0 8px; font: 700 13px var(--f-body); letter-spacing: .06em; text-transform: uppercase; color: var(--green) }
.ac-step { display: grid; grid-template-columns: 36px 1fr; gap: 12px; background: var(--surface); border: 1px solid var(--line); border-radius: var(--r); padding: 12px 14px; margin-bottom: 8px }
.ac-step.done { border-color: var(--green); background: color-mix(in srgb, var(--green-soft) 50%, var(--surface)) }
.ac-step .no { width: 32px; height: 32px; border-radius: 50%; border: 2px solid var(--green); color: var(--green); display: grid; place-items: center; font-weight: 800 } .ac-step.done .no { background: var(--green); color: #fff }
.ac-step h4 { margin: 2px 0 4px; font: 700 14.5px var(--f-head) } .ac-step p { margin: 0 0 8px; font-size: 13px; color: var(--ink-2) }
.ac-step .ac-bt { display: flex; gap: 8px; flex-wrap: wrap; align-items: center } .ac-step q { font-size: 12.5px; color: var(--muted); quotes: "“" "”" }
.ac-prog { height: 6px; background: var(--surface-2); border-radius: 99px; overflow: hidden; border: 1px solid var(--line) } .ac-prog i { display: block; height: 100%; background: var(--green) }
.ac-cal td, .ac-cal th { white-space: nowrap }
`;

export function createAcademics({ e, api, render, toast, start, send, showFile, openStudio }) {
  const A = { tab: 'overview', st: null, fm: null, classes: null, err: null, form: null, cal: null, applyTo: null, bands: [['A', 70, 'Excellent'], ['B', 60, 'Very Good'], ['C', 50, 'Good'], ['D', 45, 'Fair'], ['E', 40, 'Poor'], ['F', 0, 'Fail']], done: {} };
  const run = async fn => { const r = await api('POST', '/runs', { fn, args: {}, campus: 'ALL', utterance: `Academics · ${fn.replace(/_/g, ' ')}`, channel: 'canvas' }); return r.answer; };

  async function load(tab = A.tab) {
    A.tab = tab; A.err = null; render();
    try {
      A.classes = await api('GET', '/rc/classes');
      if (!A.classes.length) { A.err = 'none'; render(); return; }
      A.applyTo ??= A.classes[0].arm;
      if (!A.st || tab === 'structure' || tab === 'overview' || tab === 'guide') A.st = await run('school_structure');
      if (tab === 'formats' || tab === 'overview') A.fm = await run('report_card_formats');
    } catch (err) { A.err = err.message; }
    render();
  }

  const tabs = () => `<nav class="ac-tabs" role="tablist">${[['overview', 'Overview'], ['structure', 'School structure'], ['formats', 'Report card formats'], ['studio', 'Report Card Studio ↗'], ['guide', 'Show me how · demonstration']].map(([k, l]) => `<button role="tab" aria-selected="${A.tab === k}" class="${A.tab === k ? 'on' : ''}" data-act="${k === 'studio' ? 'ac-studio' : 'ac-tab'}" data-t="${k === 'studio' ? 'setup' : k}">${l}</button>`).join('')}</nav>`;

  function view() {
    const head = `<div class="eyebrow">Academics · <b>Nigerian schools (Africa)</b></div><h1>Results &amp; report cards — Nigeria</h1>
      <p class="lede">For schools running Early Childhood, Primary 1–6, JSS 1–3 and SSS 1–3 with three terms a session. Set up classes and the term calendar, choose how each term's report card is calculated, enter scores, and generate termly or cumulative end-of-session report cards. Every change shows a preview first and is kept with proof — and anything here can also be typed or spoken in the Command Centre.</p>`;
    if (A.err === 'none') return `<div class="page ac">${head}<div class="card"><b>No Nigerian school is linked to this account.</b><p>This section works for schools set up with the Nigerian structure. In the demo, switch “As” to <b>Mrs. Funmilayo Adebayo · head teacher</b> (Bright Heritage, Ibadan) or the School Admin.</p></div></div>`;
    if (A.err) return `<div class="page ac">${head}<div class="card" style="border-color:var(--red)">${e(A.err)}</div></div>`;
    if (!A.st || !A.classes) return `<div class="page ac">${head}${tabs()}<div class="empty">Loading…</div></div>`;
    const body = A.tab === 'structure' ? structure() : A.tab === 'formats' ? formats() : A.tab === 'guide' ? guide() : overview();
    return `<div class="page ac">${head}${tabs()}${body}</div>`;
  }

  // ── Overview ─────────────────────────────────────────────────────────────
  function overview() {
    const L = A.st.structure.levels; const cur = A.st.structure.current; const T = A.st.structure.sessions[cur.session];
    const kg = A.classes.find(c => c.config.term_modes) ?? A.classes[0];
    const stages = L.map(l => { const arms = l.classes.flatMap(c => c.arms); const pupils = arms.reduce((n, a) => n + a.students, 0);
      return `<div class="ac-stage"><h3>${e(l.group)}</h3><div class="m">${e(STAGE[l.group]?.short ?? '')} · ${e(l.note)}</div>
        <div class="cl">${l.classes.map(c => `<span class="${c.arms.length ? 'on' : ''}">${e(c.name)}</span>`).join('')}</div>
        <div class="n">${arms.length} <small>arm${arms.length === 1 ? '' : 's'} in use · ${pupils} pupils</small></div><div class="m">${e(STAGE[l.group]?.exam ?? '')}</div></div>`; }).join('');
    const opt = (t, mode, label, d) => `<div class="opt2 ${kg.config.term_modes[t] === mode ? 'on' : ''}"><b>${label}</b>${d}</div>`;
    const terms = [1, 2, 3].map(t => `<div class="ac-term"><h3>${TN[t]} <span>${fd(T[t].start)} – ${fd(T[t].end)}</span></h3>
      ${t === 1 ? opt(1, 'TERM_ONLY', 'This term only', 'CA + exam for the term') : ''}
      ${t === 2 ? opt(2, 'TERM_ONLY', 'This term only', 'Second Term work alone') + opt(2, 'TERM_WITH_PREVIOUS', 'With First Term total', 'graded on this term') + opt(2, 'CUMULATIVE_AVERAGE', 'Cumulative', 'First + Second averaged') : ''}
      ${t === 3 ? opt(3, 'TERM_ONLY', 'This term only', 'Third Term work alone') + opt(3, 'CUMULATIVE_AVERAGE', 'Cumulative end-of-session', 'all three terms; promotion') + opt(3, 'WEIGHTED', 'Weighted session', 'e.g. 30/30/40') : ''}
      <div class="m" style="font-size:12px;color:var(--muted)">Next term begins ${fd(T[t].next_term_begins)}${T[t].days_opened ? ` · ${T[t].days_opened} days opened` : ''}</div></div>`).join('');
    const acts = [['ac-tab', 'structure', 'Set up classes', 'Levels, arms, pupils, class teachers, term dates'], ['ac-tab', 'formats', 'Choose a format', 'Term-only or cumulative, with real previews'], ['ac-studio', 'scores', 'Enter scores', 'Score sheets, paste from Excel, or say them'],
      ['ac-studio', 'results', 'Check results', 'Broadsheet, positions, anything missing'], ['ac-studio', 'print', 'Generate & print', 'Termly and end-of-session cards, publish'], ['ac-tab', 'guide', 'Show me how', 'A step-by-step demonstration']];
    return `<div class="ac-h2">The school <small>${e(A.st.summary)}</small></div><div class="ac-stages">${stages}</div>
      <div class="ac-h2">One session · three terms · a report card each term <small>Session ${e(cur.session)} · highlighted: how ${e(kg.arm)} is set</small></div><div class="ac-terms">${terms}</div>
      <div class="ac-h2">What do you want to do?</div><div class="ac-acts">${acts.map(([a, t, b, s]) => `<button class="ac-act" data-act="${a}" data-t="${t}"><b>${b}</b><span>${s}</span><i>Open →</i></button>`).join('')}</div>
      <div class="ac-h2">Or just say it <small>Opens the Command Centre with your words; you see a preview before anything is saved</small></div>
      <div class="ac-say">${['show the school structure', 'which report card formats can we use for second term?', 'how is the KG 1 report card calculated?', 'show the JSS 1-A first term broadsheet', "show Tobi Adeyemi's third term result", 'generate third term cumulative report cards for KG 1'].map(x => `<button data-act="ac-say" data-t="${e(x)}">“${e(x)}”</button>`).join('')}</div>`;
  }

  // ── School structure ─────────────────────────────────────────────────────
  function structure() {
    const L = A.st.structure.levels; const S = A.st.structure.sessions;
    const presets = [['', 'Default for the level'], ['ng-sample-tae', 'Test 30 · Assignment 20 · Exam 70'], ['ng-primary-30-70', 'CA1 15 · CA2 15 · Exam 70 (30/70)'], ['ng-jss-40-60', 'CA1 20 · CA2 20 · Exam 60 (40/60)'], ['ng-weighted-session', 'CA 40 · Exam 60, weighted session']];
    const form = name => `<form class="ac-form" data-form="ac-arm" data-c="${e(name)}"><b>New arm for ${e(name)}</b><div class="row2">
      <label>Arm <input name="arm" id="ac-arm-arm" placeholder="A, B, Gold…" value="A" required maxlength="12"></label>
      <label>Class teacher <input name="teacher" id="ac-arm-teacher" placeholder="Mrs. Ngozi Eze"></label>
      <label>Report card format <select name="preset">${presets.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label></div>
      <label>Pupils (one per line, or paste a column from Excel) <textarea name="students" id="ac-arm-students" placeholder="Ada Obi&#10;Musa Bello"></textarea></label>
      <div class="row"><button class="btn p">Preview new arm</button><button type="button" class="btn" data-act="ac-form" data-t="">Cancel</button><span class="hint">Nothing is saved until you approve the preview.</span></div></form>`;
    const levels = L.map(l => `<div class="ac-level"><h3>${e(l.group)} <small>${e(l.note)}</small></h3>${l.classes.map(c => `<div class="ac-crow"><b>${e(c.name)}</b>
      <div class="ac-arms">${c.arms.length ? c.arms.map(a => `<button class="ac-arm" data-act="ac-studio" data-t="setup" data-c="${e(a.id)}"><b>${e(a.arm)}</b> <span>· ${a.students} pupils · ${e(a.teacher)}</span></button>`).join('') : '<span class="ac-none">Not set up yet</span>'}</div>
      <button class="btn s" data-act="ac-form" data-t="${e(c.name)}">+ Add arm</button></div>${A.form === c.name ? form(c.name) : ''}`).join('')}</div>`).join('');
    const calRows = Object.entries(S).flatMap(([s, T]) => [1, 2, 3].map(t => `<tr><td>${e(s)}</td><td><b>${TN[t]}</b></td><td>${fd(T[t].start)}</td><td>${fd(T[t].end)}</td><td class="num">${T[t].days_opened ?? '—'}</td><td>${fd(T[t].next_term_begins)}</td><td><button class="btn s" data-act="ac-cal" data-s="${e(s)}" data-t="${t}">Edit</button></td></tr>${A.cal?.s === s && A.cal?.t === t ? `<tr><td colspan="7" style="padding:0"><form class="ac-form" data-form="ac-cal" data-s="${e(s)}" data-t="${t}"><div class="row2">
        <label>Term begins <input type="date" name="start" value="${T[t].start ?? ''}"></label><label>Term ends <input type="date" name="end" value="${T[t].end ?? ''}"></label>
        <label>Days school opened <input type="number" name="days_opened" min="1" max="150" value="${T[t].days_opened ?? ''}"></label><label>Next term begins <input type="date" name="next_term_begins" value="${T[t].next_term_begins ?? ''}"></label></div>
        <div class="row"><button class="btn p">Preview date change</button><button type="button" class="btn" data-act="ac-cal" data-s="">Cancel</button><span class="hint">Prints on every ${TN[t]} card as “Days school opened” and “Next term begins”.</span></div></form></td></tr>` : ''}`)).join('');
    return `<div class="ac-h2">Levels, classes and arms <small>Click an arm to open it in Report Card Studio; add an arm to start a new class</small></div>${levels}
      <div class="ac-h2">Term calendar <small>Set once for the school; it prints on every card</small></div>
      <div class="tw ac-cal"><table><thead><tr><th>Session</th><th>Term</th><th>Begins</th><th>Ends</th><th>Days opened</th><th>Next term begins</th><th></th></tr></thead><tbody>${calRows}</tbody></table></div>`;
  }

  // ── Report card formats ──────────────────────────────────────────────────
  function formats() {
    if (!A.fm) return '<div class="empty">Loading formats…</div>';
    const KEY = /Total|Cumulative|Weighted|Grade/;
    const opts = A.classes.map(c => `<option ${A.applyTo === c.arm ? 'selected' : ''}>${e(c.arm)}</option>`).join('');
    const cards = A.fm.formats.map(f => `<div class="ac-fmt ${f.in_use ? 'on' : ''}"><div class="top2"><h3>${e(f.title)}</h3>${f.in_use ? '<span class="ac-tag u">In use</span>' : f.matches ? '<span class="ac-tag s">Sample</span>' : `<span class="ac-tag t">${TN[f.term]}</span>`}</div>
      <div class="ac-cols">${f.columns.split(' · ').map(c => `<span class="${KEY.test(c) ? 'k' : ''}">${e(c)}</span>`).join('')}</div>
      <p>${e(f.when)}</p>${f.matches ? `<p><b>Matches:</b> ${e(f.matches)}</p>` : ''}
      <div class="ex">${e(A.fm.headline.label.split(' · ')[1]?.replace("shown with ", '').replace(/'s real figures.*$/, '') ?? 'Sample pupil')}: <b>${e(f.example)}</b></div>
      <div class="ac-bt"><button class="btn s p" data-act="ac-sample" data-f="${e(f.id)}">Preview with real figures</button><button class="btn s" data-act="ac-use" data-f="${e(f.id)}">Use for ${e(A.applyTo)}</button></div></div>`).join('');
    const bands = A.bands.map((b, i) => `<div class="ac-band"><input aria-label="Grade ${i + 1}" data-band="${i}" data-k="0" value="${e(b[0])}"><input aria-label="From %" type="number" min="0" max="100" data-band="${i}" data-k="1" value="${b[1]}"><input aria-label="Remark" data-band="${i}" data-k="2" value="${e(b[2])}"></div>`).join('');
    return `<div class="ac-h2">How LearnX fits each school's method <small>Every report card is three settings; a school changes any of them per class</small></div>
      <div class="ac-set">${SETTINGS.map(s => `<div class="ac-setc"><span class="no">${s.n}</span><b>${s.t}</b><p>${s.d}</p><div class="ac-say"><button data-act="ac-say" data-t="${e(s.say)}">“${e(s.say)}”</button></div></div>`).join('')}</div>
      <div class="ac-h2">Formats <small>${e(A.fm.summary)}</small></div>
      <div class="row" style="margin-bottom:10px"><label class="rc-l">Apply a format to <select id="ac-apply" data-ac="apply">${opts}</select></label><span class="hint">“Use for …” opens a preview of the change; nothing changes until it is approved.</span></div>
      <div class="ac-fmts">${cards}</div>
      <div class="ac-h2">The school's own grading scale <small>Highest band first; the last band starts at 0</small></div>
      <div class="card" style="max-width:520px"><div class="ac-bands"><div class="ac-band" style="font-size:12px;color:var(--muted);font-weight:600"><span>Grade</span><span>From %</span><span>Remark</span></div>${bands}</div>
      <div class="row" style="margin-top:10px"><button class="btn s" data-act="ac-band-add">+ Band</button>${A.bands.length > 2 ? '<button class="btn s" data-act="ac-band-del">− Band</button>' : ''}<button class="btn s p" data-act="ac-bands">Preview this scale for ${e(A.applyTo)}</button></div></div>`;
  }

  // ── Guided demonstration ─────────────────────────────────────────────────
  function guide() {
    const all = GUIDE.flatMap(p => p.steps); const n = all.filter(s => A.done[s.k]).length; let i = 0;
    return `<div class="ac-h2">A practical demonstration, step by step <small>Each step does the real work in this demo school. “Do it” uses the screen; the quoted sentence does the same thing by typing or voice.</small></div>
      <div class="row" style="margin-bottom:12px"><div class="ac-prog" style="flex:1;min-width:160px"><i style="width:${Math.round(n * 100 / all.length)}%"></i></div><span class="hint">${n} of ${all.length} steps done</span>${n ? '<button class="btn s" data-act="ac-reset">Start again</button>' : ''}</div>
      <div class="ac-guide">${GUIDE.map(p => `<div class="ac-phase"><h3>${e(p.phase)}</h3>${p.steps.map(s => { i++; return `<div class="ac-step ${A.done[s.k] ? 'done' : ''}" data-step="${s.k}"><span class="no">${A.done[s.k] ? '✓' : i}</span><div><h4>${e(s.t)}</h4><p>${e(s.d)}</p>
        <div class="ac-bt"><button class="btn s p" data-act="ac-do" data-k="${s.k}">${s.act ? 'Open' : 'Do it'}</button><q>${e(s.say)}</q></div></div></div>`; }).join('')}</div>`).join('')}</div>`;
  }

  const sampleOf = f => `/rc/sample?class_id=${encodeURIComponent(f.preview.class_id)}&term=${f.preview.term}&mode=${f.preview.mode}&student=${encodeURIComponent(f.preview.student)}`;
  const file = async path => { try { showFile((await api('GET', path)).$file, path); } catch (err) { toast(err.message); } };
  const MODE_ARG = { 1: 'term1_mode', 2: 'term2_mode', 3: 'term3_mode' };
  const step = k => GUIDE.flatMap(p => p.steps).find(s => s.k === k);

  const handlers = {
    'ac-tab': t => load(t.dataset.t),
    'ac-studio': t => openStudio(t.dataset.t, t.dataset.c),
    'ac-say': t => send(t.dataset.t, 'Academics'),
    'ac-form': t => { A.form = t.dataset.t || null; render(); setTimeout(() => document.getElementById('ac-arm-teacher')?.focus(), 0); },
    'ac-cal': t => { A.cal = t.dataset.s ? { s: t.dataset.s, t: Number(t.dataset.t) } : null; render(); },
    'ac-sample': t => file(sampleOf(A.fm.formats.find(f => f.id === t.dataset.f))),
    'ac-use': t => { const f = A.fm.formats.find(x => x.id === t.dataset.f); start('configure_report_card', { class_ref: A.applyTo, [MODE_ARG[f.term]]: f.mode }, `Use “${f.title}” for ${A.applyTo}`); },
    'ac-band-add': () => { const last = A.bands.at(-1); A.bands.splice(A.bands.length - 1, 0, ['', Math.max(1, (A.bands.at(-2)?.[1] ?? 40) - 5), '']); void last; render(); },
    'ac-band-del': () => { A.bands.splice(A.bands.length - 2, 1); render(); },
    'ac-bands': () => { const bands = A.bands.filter(b => b[0]).map(b => ({ grade: String(b[0]).toUpperCase().slice(0, 4), min: Number(b[1]) || 0, ...(b[2] ? { remark: b[2] } : {}) }));
      start('configure_report_card', { class_ref: A.applyTo, bands }, `Use our own grading for ${A.applyTo}: ${bands.map(b => `${b.grade} ${b.min}`).join(', ')}`); },
    'ac-reset': () => { A.done = {}; render(); },
    'ac-do': t => { const s = step(t.dataset.k); A.done[s.k] = true;
      if (s.act === 'ac-tab') return load(s.arg); if (s.act === 'ac-studio') return openStudio(s.arg); return send(s.say, 'Academics · demonstration'); },
  };
  const forms = {
    'ac-arm': f => { const d = new FormData(f); const students = String(d.get('students') ?? '').split(/\r?\n|\t|,/).map(x => x.trim()).filter(Boolean);
      const args = { class_name: f.dataset.c, arm: String(d.get('arm')).trim() || 'A', ...(d.get('teacher') ? { teacher: String(d.get('teacher')).trim() } : {}), ...(d.get('preset') ? { preset: d.get('preset') } : {}), ...(students.length ? { students } : {}) };
      A.form = null; A.done.arm = true; start('create_class_arm', args, `Create ${f.dataset.c}-${args.arm}${args.teacher ? ` with class teacher ${args.teacher}` : ''}${students.length ? ` and ${students.length} pupils` : ''}`); },
    'ac-cal': f => { const d = new FormData(f); const s = f.dataset.s, t = Number(f.dataset.t); const cur = A.st.structure.sessions[s][t];
      const args = { session: s, term: t }; for (const k of ['start', 'end', 'next_term_begins']) if (d.get(k) && d.get(k) !== cur[k]) args[k] = d.get(k); if (d.get('days_opened') && Number(d.get('days_opened')) !== cur.days_opened) args.days_opened = Number(d.get('days_opened'));
      if (Object.keys(args).length === 2) { toast('Nothing changed.'); return; }
      A.cal = null; A.done.calendar = true; start('set_term_calendar', args, `Set ${TN[t]} ${s} dates`); },
  };
  function onInput(ev) { const b = ev.target.dataset?.band; if (b == null) return false; A.bands[Number(b)][Number(ev.target.dataset.k)] = ev.target.dataset.k === '1' ? Number(ev.target.value) : ev.target.value; return true; }
  function onChange(ev) { if (ev.target.dataset?.ac === 'apply') { A.applyTo = ev.target.value; render(); return true; } return false; }
  return { view, load, handlers, forms, onInput, onChange, state: A };
}
