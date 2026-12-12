// LearnX Report Card Studio · the Results screen for schools that run three terms (Nigeria: Nursery/KG, Primary 1–6, JSS 1–3, SSS 1–3).
// It reads through /rc/* and never writes directly. Every change it makes (set-up, scores, generating, publishing) starts the
// SAME Command Centre command a person could type or speak, so it gets the same plan → preview → approval → proof.

const TN = { 1: 'First Term', 2: 'Second Term', 3: 'Third Term' };
const MODES = { TERM_ONLY: 'This term only', TERM_WITH_PREVIOUS: 'This term, with earlier term totals shown', CUMULATIVE_AVERAGE: 'Cumulative: average of the terms so far', WEIGHTED: 'Weighted session average' };
const SCALES = { WAEC: 'WAEC / NECO (A1–F9)', PRIMARY_AF: 'Primary (A–F)', EARLY_YEARS: 'Early years (descriptive)' };
const SHORT = { honesty: 'Hon.', leadership: 'Lead.', punctuality: 'Punc.', cleanliness: 'Clean.', attentiveness: 'Attn.', maturity: 'Mat.', attendance: 'Attend.', politeness: 'Pol.' };
const norm = x => String(x ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const f2 = v => v == null || v === '' ? '—' : Number(v).toFixed(2);

export function createReportStudio({ e, api, render, toast, caps, start, showFile }) {
  const R = { classes: null, presets: null, cid: null, tab: 'setup', term: null, sub: null, grid: null, edits: {}, bs: null, bsMode: '', kind: 'auto', custom: null, pasteKey: null, err: null, rm: null, remEdits: {}, domEdits: {}, school: null, brand: {} };
  const can = t => caps()?.tools?.includes(t);
  const cls = () => R.classes?.find(c => c.id === R.cid);

  async function load(keep = false) {
    R.err = null;
    try {
      R.classes = await api('GET', '/rc/classes'); R.presets ??= await api('GET', '/rc/presets'); R.school = await api('GET', '/rc/school');
      if (!keep || !cls()) { R.cid = R.classes[0]?.id ?? null; R.term = cls()?.current_term ?? 1; R.sub = cls()?.subjects[0]?.id; R.custom = null; R.edits = {}; R.bs = null; }
      if (cls() && !R.custom) resetCustom();
      if (R.tab === 'scores') await loadGrid(); if (R.tab === 'results') await loadBroadsheet(); if (R.tab === 'remarks') await loadRemarks();
    } catch (err) { R.err = err.message; }
    render();
  }
  function resetCustom() { const c = cls().config; R.custom = { components: c.components.map(x => ({ label: x.label, max: x.max })), scale: c.scale, m1: c.term_modes[1], m2: c.term_modes[2], m3: c.term_modes[3], w: [30, 30, 40], pass: '' }; }
  async function loadGrid() { R.grid = null; render(); R.grid = await api('GET', `/rc/grid?class_id=${encodeURIComponent(R.cid)}&term=${R.term}&subject_id=${encodeURIComponent(R.sub)}`); R.pasteKey ??= R.grid.components.at(-1).key; if (!R.grid.components.some(c => c.key === R.pasteKey)) R.pasteKey = R.grid.components.at(-1).key; render(); }
  async function loadBroadsheet() {
    R.bs = null; render();
    try { const r = await api('POST', '/runs', { fn: 'class_broadsheet', args: { class_ref: cls().arm, term: R.term, ...(R.bsMode ? { mode: R.bsMode } : {}) }, utterance: `Report Card Studio · ${cls().arm} ${TN[R.term]} broadsheet`, channel: 'canvas' }); R.bs = { run: r.run.id, a: r.answer }; }
    catch (err) { R.bs = { error: err.message }; }
    render();
  }
  async function loadRemarks() { R.rm = null; render(); try { R.rm = await api('GET', `/rc/remarks?class_id=${encodeURIComponent(R.cid)}&term=${R.term}`); } catch (err) { R.rm = { error: err.message }; } render(); }
  // Images are shrunk in the browser before upload so a phone photo becomes a small, card-sized image.
  const shrink = (file, max, type = 'image/jpeg') => new Promise((ok, no) => { const fr = new FileReader(); fr.onerror = no; fr.onload = () => { const im = new Image(); im.onerror = () => no(new Error('That file is not an image.')); im.onload = () => {
    const k = Math.min(1, max / Math.max(im.width, im.height)); const cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
    const g = cv.getContext('2d'); if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); } g.drawImage(im, 0, 0, cv.width, cv.height); ok(cv.toDataURL(type, 0.86)); }; im.src = fr.result; }; fr.readAsDataURL(file); });
  const file = async (path, title) => { try { const f = (await api('GET', path)).$file; showFile(f, path); } catch (err) { toast(err.message); } };

  // ── View ──
  function view() {
    if (R.err) return `<div class="page"><h1>Report Card Studio</h1><div class="empty">${e(R.err)}</div></div>`;
    if (!R.classes) return `<div class="page"><h1>Report Card Studio</h1><div class="empty">Loading classes…</div></div>`;
    if (!R.classes.length) return `<div class="page"><h1>Report Card Studio</h1><p class="lede">No classes use termly report cards in your campus yet. Switch “Acting as” to Mrs. Funmilayo Adebayo (Head Teacher, Bright Heritage) to see the Nigerian demo school.</p></div>`;
    const c = cls();
    return `<div class="page rcs"><div class="rc-head"><div><div class="eyebrow">Results · Report Card Studio</div><h1>Report cards for ${e(c.arm)}</h1>
      <p class="lede">Set how the card is calculated, enter scores, check the broadsheet, then generate termly or cumulative report cards. Every change shows a preview first and is kept with proof.</p></div></div>
      <div class="rc-classes">${R.classes.map(x => `<button class="rc-cls ${x.id === R.cid ? 'on' : ''}" data-act="rc-class" data-id="${e(x.id)}"><b>${e(x.arm)}</b><span>${e(x.level)} · ${x.students} students · ${e(x.teacher)}</span><span class="rc-sm">${e(TN[x.current_term])} ${e(x.session)} · ${e(x.config.name)}</span></button>`).join('')}</div>
      <nav class="rc-tabs" role="tablist">${[['setup', '1 · Set up the card'], ['scores', '2 · Enter scores'], ['remarks', '3 · Remarks & ratings'], ['results', '4 · Check results'], ['print', '5 · Generate, print & publish']].map(([k, l]) => `<button role="tab" aria-selected="${R.tab === k}" class="${R.tab === k ? 'on' : ''}" data-act="rc-tab" data-t="${k}">${l}</button>`).join('')}</nav>
      <div class="rc-body">${({ setup, scores, remarks, results, print })[R.tab](c)}</div></div>`;
  }

  const termSel = (id = 'rc-term') => `<label class="rc-l">Term <select id="${id}" data-rc="term">${[1, 2, 3].map(t => `<option value="${t}" ${t === R.term ? 'selected' : ''}>${TN[t]}</option>`).join('')}</select></label>`;

  function setup(c) {
    const cf = c.config; const canCfg = can('configure_report_card'); const C = R.custom; const sum = C.components.reduce((s, x) => s + (Number(x.max) || 0), 0);
    return `${branding()}<div class="rc-grid2">
      <div class="card"><div class="eyebrow">How ${e(c.arm)} is calculated now</div><div class="tw" style="margin-top:8px"><table><tbody>${c.settings.map(r => `<tr><th style="width:34%">${e(r.setting)}</th><td>${e(r.value)}</td></tr>`).join('')}</tbody></table></div></div>
      <div class="card"><div class="eyebrow">The three terms</div><div class="rc-terms">${[1, 2, 3].map(t => `<div class="rc-term"><b>${TN[t]}</b><span>${e(cf.term_mode_labels[t])}</span><i>${t === 1 ? 'Total = ' + cf.components.map(x => x.label).join(' + ') : cf.term_modes[t] === 'CUMULATIVE_AVERAGE' ? 'Each subject: average of the term totals so far, then the overall average' : cf.term_modes[t] === 'TERM_WITH_PREVIOUS' ? 'Graded on this term; earlier term totals printed for reference' : cf.term_modes[t] === 'WEIGHTED' ? 'Each subject: weighted average of the three terms' : 'Graded on this term only'}</i></div>`).join('')}</div>
        <p class="hint">Every school can choose differently. A third-term report can be a term-only card or the cumulative end-of-session report used for promotion.</p></div>
    </div>
    <h3 class="rc-h3">Start from a ready set-up</h3>
    <div class="rc-presets">${R.presets.map(p => `<div class="card rc-preset ${cf.name === p.name ? 'on' : ''}"><b>${e(p.name)}</b>
      <div class="known">${p.components.map(x => `<span class="kv">${e(x.label)} <b>/${x.max}</b></span>`).join('')}</div>
      <div class="hint" style="margin:4px 0">${e(SCALES[p.scale])} · Third term: ${e(MODES[p.term_modes[3]])}</div>
      ${cf.name === p.name ? '<span class="status SUCCEEDED">IN USE</span>' : canCfg ? `<button class="btn s" data-act="rc-preset" data-id="${e(p.id)}">Use for ${e(c.arm)} →</button>` : ''}</div>`).join('')}</div>
    <h3 class="rc-h3">Or build your school's own format</h3>
    <form class="card rc-custom" data-form="rc-custom">
      <div class="eyebrow">Assessment components (as printed on the card)</div>
      <div class="rc-comps">${C.components.map((x, i) => `<div class="rc-comp"><input aria-label="Component ${i + 1} name" data-rc="clabel" data-i="${i}" value="${e(x.label)}" maxlength="20"><span>out of</span><input aria-label="Component ${i + 1} maximum" class="num" data-rc="cmax" data-i="${i}" value="${e(x.max)}" inputmode="numeric" style="width:64px">${C.components.length > 1 ? `<button type="button" class="btn s d" data-act="rc-delcomp" data-i="${i}" aria-label="Remove">✕</button>` : ''}</div>`).join('')}
        ${C.components.length < 6 ? '<button type="button" class="btn s" data-act="rc-addcomp">+ Add component</button>' : ''}<span class="rc-sum num" id="rc-sum">Adds up to <b>${sum}</b>${sum === 100 ? ' ✓' : ' · the total is capped at 100'}</span></div>
      <div class="rc-row">
        <label class="rc-l">Grading <select data-rc="scale">${Object.entries(SCALES).map(([k, v]) => `<option value="${k}" ${C.scale === k ? 'selected' : ''}>${e(v)}</option>`).join('')}</select></label>
        ${[1, 2, 3].map(t => `<label class="rc-l">${TN[t]} <select data-rc="m${t}">${Object.entries(MODES).filter(([k]) => t > 1 || ['TERM_ONLY'].includes(k)).map(([k, v]) => `<option value="${k}" ${C['m' + t] === k ? 'selected' : ''}>${e(v)}</option>`).join('')}</select></label>`).join('')}
      </div>
      <div class="rc-row"><label class="rc-l">Weights for a weighted session (T1/T2/T3) ${[0, 1, 2].map(i => `<input class="num" style="width:54px" data-rc="w" data-i="${i}" value="${C.w[i]}" inputmode="numeric" aria-label="Weight term ${i + 1}">`).join('')}</label>
        <label class="rc-l">Promotion pass mark % <input class="num" style="width:64px" data-rc="pass" value="${e(C.pass)}" placeholder="${e(String(c.settings.find(s => s.setting.startsWith('Promotion'))?.value.match(/≥ (\d+)/)?.[1] ?? 50))}" inputmode="numeric"></label></div>
      <div class="row">${canCfg ? `<button class="btn p">Preview this set-up</button><button type="button" class="btn" data-act="rc-resetcustom">Reset</button><span class="hint" style="margin:0">Shows before → after and the effect on scores already entered. The Head Teacher confirms with OTP.</span>` : '<span class="hint">Only the Head Teacher can change how report cards are calculated. You can still enter scores and generate cards.</span>'}</div>
    </form>`;
  }

  function branding() {
    const S = { ...R.school, ...R.brand }; const canB = can('update_school_branding'); const changed = Object.keys(R.brand).length;
    const ini = (S.name ?? '').split(/\s+/).filter(w => /^[A-Z]/.test(w)).map(w => w[0]).join('').slice(0, 3);
    return `<div class="card rc-brand"><div class="eyebrow">What prints on every card${canB ? '' : ' (set by the Head Teacher)'}</div>
      <div class="rc-bhead" style="--c:${e(S.theme)}"><div class="rc-blogo">${S.logo ? `<img src="${e(S.logo)}" alt="School logo">` : `<span>${e(ini)}</span>`}</div><div class="rc-bname"><b>${e(S.name?.toUpperCase())}</b><span>${e(S.address)}</span><i>“${e(S.motto)}”</i></div><div class="rc-bsig">${S.signature ? `<img src="${e(S.signature)}" alt="Signature">` : '<span>signature</span>'}</div></div>
      ${canB ? `<div class="rc-row" style="margin-top:10px">
        <label class="rc-l">Logo <input type="file" accept="image/png,image/jpeg,image/webp" data-rc="logo" aria-label="Upload school logo"></label>
        <label class="rc-l">Head Teacher's signature <input type="file" accept="image/png,image/jpeg,image/webp" data-rc="signature" aria-label="Upload signature"></label>
        <label class="rc-l">Colour <input type="color" value="${e(S.theme)}" data-rc="btheme" aria-label="Card colour"></label></div>
      <div class="rc-row"><label class="rc-l" style="flex:1">Motto <input style="flex:1;min-width:180px" value="${e(S.motto)}" data-rc="bmotto" maxlength="80"></label><label class="rc-l" style="flex:2">Address <input style="flex:1;min-width:220px" value="${e(S.address)}" data-rc="baddress" maxlength="160"></label></div>
      <div class="row"><button class="btn p" data-act="rc-brand" ${changed ? '' : 'disabled'}>Preview branding change</button>${changed ? '<button class="btn" data-act="rc-brandreset">Undo changes</button>' : ''}<span class="hint" style="margin:0">Images are resized here before upload. Cards already generated keep their branding.</span></div>` : ''}</div>`;
  }

  function remarks(c) {
    const head = `<div class="rc-row">${termSel()}${can('enter_remarks') ? `<button class="btn s" data-act="rc-suggest">Fill every empty remark with LearnX's suggestion</button>` : ''}</div>`;
    if (!R.rm) return head + '<div class="empty">Loading pupils…</div>'; if (R.rm.error) return head + `<div class="empty">${e(R.rm.error)}</div>`;
    const isHead = can('update_school_branding'); const A = R.rm.affective, P = R.rm.psychomotor;
    const remCh = Object.entries(R.remEdits).filter(([sid, v]) => Object.keys(v).length).length; const domCh = Object.keys(R.domEdits).length;
    const sel = (st, g, k) => { const v = R.domEdits[st.id]?.[g]?.[k] ?? st.domains[g]?.[k] ?? ''; return `<select class="rc-dom ${R.domEdits[st.id]?.[g]?.[k] != null ? 'chg' : ''}" data-rc="dom" data-s="${e(st.id)}" data-g="${g}" data-k="${k}" aria-label="${e(st.name)} ${k}"><option value="">–</option>${[1, 2, 3, 4, 5].map(n => `<option ${String(v) === String(n) ? 'selected' : ''}>${n}</option>`).join('')}</select>`; };
    return `${head}<p class="hint" style="margin:0">Empty boxes print LearnX's suggestion (shown in grey), written from each pupil's own result. Ratings: 1 very poor … 5 excellent.</p>
    <div class="tw rc-sheet"><table class="rc-rem"><thead><tr><th>Pupil</th><th style="min-width:220px">Class teacher's remark</th>${isHead ? '<th style="min-width:200px">Head teacher\'s remark</th>' : ''}${A.map(([k, l]) => `<th title="${l}">${SHORT[k] ?? l}</th>`).join('')}${P.map(([k, l]) => `<th title="${l}">${SHORT[k] ?? l}</th>`).join('')}</tr></thead>
    <tbody>${R.rm.students.map(st => `<tr><td><div class="rc-pupil"><label class="rc-ph" title="Set photo">${st.photo ? `<img src="${e(st.photo)}" alt="">` : e(st.name.split(' ').map(w => w[0]).join('').slice(0, 2))}<input type="file" accept="image/*" data-rc="photo" data-s="${e(st.id)}" aria-label="Photo for ${e(st.name)}" hidden></label><div><b>${e(st.name)}</b><span>${st.average != null ? `${f2(st.average)}% · ${e(st.grade)}${st.position ? ' · pos ' + st.position : ''}` : 'incomplete'}</span></div></div></td>
      <td><textarea rows="2" class="rc-ta" data-rc="rem" data-s="${e(st.id)}" data-k="class_teacher" placeholder="${e(st.suggested.class_teacher)}" aria-label="Class teacher remark for ${e(st.name)}">${e(R.remEdits[st.id]?.class_teacher ?? st.remarks.class_teacher ?? '')}</textarea></td>
      ${isHead ? `<td><textarea rows="2" class="rc-ta" data-rc="rem" data-s="${e(st.id)}" data-k="head_teacher" placeholder="${e(st.suggested.head_teacher)}" aria-label="Head teacher remark for ${e(st.name)}">${e(R.remEdits[st.id]?.head_teacher ?? st.remarks.head_teacher ?? '')}</textarea></td>` : ''}
      ${A.map(([k]) => `<td>${sel(st, 'affective', k)}</td>`).join('')}${P.map(([k]) => `<td>${sel(st, 'psychomotor', k)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <div class="rc-save"><span id="rc-remchg"><b>${remCh}</b> remark${remCh === 1 ? '' : 's'} and <b>${domCh}</b> pupil${domCh === 1 ? '\'s' : 's\''} ratings changed</span>
      <button class="btn p" data-act="rc-saverem" ${remCh ? '' : 'disabled'}>Preview and save remarks</button><button class="btn p" data-act="rc-savedom" ${domCh ? '' : 'disabled'}>Preview and save ratings</button>
      <span class="hint" style="margin:0">Click a pupil's initials to add a photo. Or say: “remark for ${e(R.rm.students[0]?.name ?? 'Tobi Adeyemi')}: …”</span></div>`;
  }

  function cellVal(sid, k) { const ed = R.edits[sid]?.[k]; return ed !== undefined ? ed : R.grid.students.find(s => s.id === sid).values[k]; }
  const bad = (v, max) => v !== '' && v != null && !/^(abs|ex)$/i.test(String(v)) && (!/^\d+(\.\d+)?$/.test(String(v)) || Number(v) > max);
  function changes() { const out = []; for (const [sid, vals] of Object.entries(R.edits)) { const st = R.grid.students.find(s => s.id === sid); const v = Object.fromEntries(Object.entries(vals).filter(([k, x]) => x !== '' && String(x) !== String(st.values[k] ?? ''))); if (Object.keys(v).length) out.push({ st, v }); } return out; }

  function scores(c) {
    const G = R.grid; const pr = G?.progress?.find(p => p.id === R.sub);
    const head = `<div class="rc-row">${termSel()}<label class="rc-l">Subject <select data-rc="sub">${c.subjects.map(s => { const p = G?.progress?.find(x => x.id === s.id); return `<option value="${e(s.id)}" ${s.id === R.sub ? 'selected' : ''}>${e(s.name)}${p ? ` (${p.complete}/${p.of})` : ''}</option>`; }).join('')}</select></label>
      ${pr ? `<span class="kv">${e(G.subject.name)}: <b>${pr.complete} of ${pr.of}</b> complete</span>` : ''}</div>`;
    if (!G) return head + '<div class="empty">Loading scores…</div>';
    const ch = changes(); const invalid = G.students.some(st => G.components.some(k => bad(cellVal(st.id, k.key), k.max)));
    const incomplete = G.progress.filter(p => p.complete < p.of);
    return `${head}
    ${incomplete.length ? `<div class="rc-todo">${incomplete.map(p => `<button class="chip" data-act="rc-gosub" data-id="${e(p.id)}">${e(p.name)}: ${p.of - p.complete} missing</button>`).join('')}</div>` : '<div class="lineage">All subjects complete for this term ✓</div>'}
    <div class="tw rc-sheet"><table><thead><tr><th>#</th><th>Student</th>${G.components.map(k => `<th class="num">${e(k.label)}<span class="rc-max">/${k.max}</span></th>`).join('')}<th class="num">Total<span class="rc-max">/${G.total_max}</span></th><th>Status</th></tr></thead>
      <tbody>${G.students.map((st, i) => { const vals = G.components.map(k => cellVal(st.id, k.key)); const done = vals.every(v => v !== '' && v != null); const tot = vals.every(v => /^\d+(\.\d+)?$/.test(String(v))) ? vals.reduce((s, v) => s + Number(v), 0) : null;
        return `<tr><td class="num">${i + 1}</td><td>${e(st.name)}</td>${G.components.map(k => { const v = cellVal(st.id, k.key); const changed = R.edits[st.id]?.[k.key] !== undefined && String(R.edits[st.id][k.key]) !== String(st.values[k.key] ?? ''); return `<td><input class="rc-cell num ${bad(v, k.max) ? 'bad' : ''} ${changed ? 'chg' : ''}" data-rc="cell" data-s="${e(st.id)}" data-k="${e(k.key)}" data-max="${k.max}" value="${e(v ?? '')}" inputmode="numeric" aria-label="${e(st.name)} ${e(k.label)}" placeholder="—"></td>`; }).join('')}
          <td class="num"><b id="rc-tot-${e(st.id)}">${tot ?? (st.total ?? '—')}</b></td><td>${done ? '<span class="ok-g">✓</span>' : `<span class="rc-miss">missing ${e(G.components.filter(k => { const v = cellVal(st.id, k.key); return v === '' || v == null; }).map(k => k.label).join(', '))}</span>`}</td></tr>`; }).join('')}</tbody></table></div>
    <div class="card rc-paste"><div class="eyebrow">Paste a column from Excel or the teacher's mark sheet</div>
      <div class="rc-row"><label class="rc-l">Into <select data-rc="pastekey">${G.components.map(k => `<option value="${e(k.key)}" ${k.key === R.pasteKey ? 'selected' : ''}>${e(k.label)} (/${k.max})</option>`).join('')}</select></label><span class="hint" style="margin:0">One student per line: name, then the score. ABS = absent, EX = exempt.</span></div>
      <textarea id="rc-paste" rows="3" placeholder="Abdullahi Yakubu&#9;52&#10;Blessing Okafor&#9;47" aria-label="Pasted scores"></textarea><div class="row" style="margin:6px 0 0"><button class="btn s" data-act="rc-paste">Fill the column</button></div></div>
    <div class="rc-save"><span id="rc-chg"><b>${ch.length}</b> student${ch.length === 1 ? '' : 's'} changed${invalid ? ' · <span class="bad-r">some scores are above the maximum</span>' : ''}</span>
      <button class="btn p" data-act="rc-save" ${!ch.length || invalid ? 'disabled' : ''}>${ch.length ? `Preview and save ${ch.length} ${ch.length === 1 ? 'student' : 'students'}` : 'Preview and save'}</button><button class="btn" data-act="rc-discard" ${ch.length ? '' : 'disabled'}>Discard</button>
      <span class="hint" style="margin:0">Or say it: “Enter ${e(c.arm)} ${e(G.subject.name.toLowerCase())} exam scores: …”</span></div>`;
  }

  function results(c) {
    const head = `<div class="rc-row">${termSel()}<label class="rc-l">Calculate as <select data-rc="bsmode"><option value="">School setting · ${e(c.config.term_mode_labels[R.term])}</option>${Object.entries(MODES).filter(([k]) => R.term > 1 || k === 'TERM_ONLY').map(([k, v]) => `<option value="${k}" ${R.bsMode === k ? 'selected' : ''}>${e(v)}</option>`).join('')}</select></label></div>`;
    if (!R.bs) return head + '<div class="empty">Calculating…</div>';
    if (R.bs.error) return head + `<div class="empty">${e(R.bs.error)}</div>`;
    const a = R.bs.a; const items = a.checks?.items ?? [];
    return `${head}<div class="rc-hl"><div class="hero num" style="font-size:30px">${e(a.headline.display)}</div><p class="lede">${e(a.headline.label)}</p></div>
      ${items.length ? `<div class="card checks">${items.map(i => `<div class="ck ${i.severity === 'error' ? 'x' : i.severity === 'warn' ? 'w' : ''}"><span class="i">${i.severity === 'error' ? '✕' : i.severity === 'warn' ? '!' : 'i'}</span>${e(i.text)}${i.where ? ` <span class="hint" style="margin:0">· ${e(i.where)}</span>` : ''}</div>`).join('')}</div>` : '<div class="lineage">No problems found ✓</div>'}
      <div class="tw rc-bs"><table><thead><tr>${a.columns.map(k => `<th>${e(k)}</th>`).join('')}</tr></thead><tbody>${a.table.map(r => `<tr class="rc-click" data-act="rc-card" data-s="${e(r.student)}" title="Preview ${e(r.student)}'s report card">${a.columns.map(k => `<td class="${k === 'student' ? '' : 'num'} ${r[k] === 'missing' ? 'rc-miss' : ''}">${e(r[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <div class="exports"><span class="hint" style="margin:0">Click a student to preview their card.</span><button class="btn s" data-act="rc-bsfile" data-f="broadsheet">Print broadsheet</button><button class="btn s" data-act="rc-bsfile" data-f="broadsheet_csv">Broadsheet CSV</button><button class="btn s" data-act="rc-bsfile" data-f="reportcards">Preview all cards (draft)</button></div>`;
  }

  function print(c) {
    const canPub = can('publish_report_cards'); const auto = c.config.term_mode_labels[R.term];
    const kinds = [['auto', `As set for ${c.arm}`, auto], ['termly', 'Termly report', R.term > 1 ? 'This term, with earlier term totals shown' : 'This term only'], ['cumulative', 'Cumulative session report', 'Each subject averaged over the terms so far; promotion on the Third Term']];
    return `<div class="rc-row">${termSel()}</div>
    <div class="rc-kinds" role="radiogroup" aria-label="Report type">${kinds.map(([k, l, s]) => `<button role="radio" aria-checked="${R.kind === k}" class="rc-kind ${R.kind === k ? 'on' : ''}" data-act="rc-kind" data-k="${k}"><b>${e(l)}</b><span>${e(s)}</span></button>`).join('')}</div>
    <div class="row"><button class="btn p" data-act="rc-generate">Check and preview ${e(TN[R.term])} report cards</button><span class="hint" style="margin:0">Checks for missing or out-of-range scores first. Nothing is visible to parents until you publish.</span></div>
    <h3 class="rc-h3">Generated report cards</h3>
    ${c.batches.length ? `<div class="tw"><table><thead><tr><th>Batch</th><th>Term</th><th>Calculation</th><th class="num">Cards</th><th>By</th><th>Status</th><th></th></tr></thead><tbody>${[...c.batches].reverse().map(b => `<tr><td class="mono">${e(b.batch_no)}</td><td>${e(TN[b.term])} ${e(b.session)}</td><td>${e(b.mode_label)}</td><td class="num">${b.cards}</td><td>${e(b.by)}</td><td><span class="status ${b.status === 'PUBLISHED' ? 'SUCCEEDED' : 'AWAITING_APPROVER'}">${e(b.status)}</span></td>
      <td><span class="row" style="margin:0;flex-wrap:wrap"><button class="btn s" data-act="rc-bfile" data-id="${e(b.id)}" data-f="reportcards">Print all cards</button><button class="btn s" data-act="rc-bfile" data-id="${e(b.id)}" data-f="broadsheet">Broadsheet</button><button class="btn s" data-act="rc-bfile" data-id="${e(b.id)}" data-f="broadsheet_csv">CSV</button>${b.status !== 'PUBLISHED' && canPub ? `<button class="btn s g" data-act="rc-publish" data-t="${b.term}" data-ss="${e(b.session)}">Publish to parents</button>` : ''}</span></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="empty">None yet for this class. Generate above; the cards and broadsheet are kept as a frozen, numbered batch.</div>'}
    ${!canPub ? '<p class="hint">Publishing to parents is done by the Head Teacher.</p>' : ''}`;
  }

  // ── Actions ──
  const handlers = {
    'rc-class': async t => { R.cid = t.dataset.id; R.term = cls().current_term; R.sub = cls().subjects[0].id; R.edits = {}; R.bs = null; R.bsMode = ''; resetCustom(); R.remEdits = {}; R.domEdits = {}; render(); if (R.tab === 'scores') await loadGrid(); if (R.tab === 'results') await loadBroadsheet(); if (R.tab === 'remarks') await loadRemarks(); },
    'rc-tab': async t => { R.tab = t.dataset.t; render(); if (R.tab === 'scores') await loadGrid(); if (R.tab === 'results') await loadBroadsheet(); if (R.tab === 'remarks') await loadRemarks(); },
    'rc-preset': t => { const p = R.presets.find(x => x.id === t.dataset.id); start('configure_report_card', { class_ref: cls().arm, preset: p.id }, `Use the “${p.name}” set-up for ${cls().arm}`, { class_ref: cls().arm, preset: p.name }); },
    'rc-addcomp': () => { R.custom.components.push({ label: 'Project', max: 10 }); render(); },
    'rc-delcomp': t => { R.custom.components.splice(Number(t.dataset.i), 1); render(); },
    'rc-resetcustom': () => { resetCustom(); render(); },
    'rc-gosub': async t => { R.sub = t.dataset.id; R.edits = {}; await loadGrid(); },
    'rc-discard': () => { R.edits = {}; render(); },
    'rc-paste': () => {
      const txt = document.getElementById('rc-paste')?.value ?? ''; const miss = []; let n = 0;
      for (const line of txt.split(/\n/).map(l => l.trim()).filter(Boolean)) {
        const m = line.match(/^(.*?)[\t,;:\s]+(\d{1,3}(?:\.\d+)?|abs|ex)\s*$/i); if (!m) { miss.push(line); continue; }
        const q = norm(m[1]); const st = R.grid.students.find(s => norm(s.name) === q) ?? R.grid.students.find(s => norm(s.name).includes(q) || q.includes(norm(s.name)));
        if (!st) { miss.push(m[1]); continue; } (R.edits[st.id] ??= {})[R.pasteKey] = /^(abs|ex)$/i.test(m[2]) ? m[2].toUpperCase() : m[2]; n++;
      }
      render(); toast(`${n} score${n === 1 ? '' : 's'} filled${miss.length ? ` · not matched: ${miss.slice(0, 3).join(', ')}` : ''}. Check them, then preview and save.`);
    },
    'rc-save': () => {
      const ch = changes(); const G = R.grid;
      start('enter_scores', { class_ref: cls().arm, term: G.term, session: G.session, subject_ref: G.subject.name, scores: ch.map(x => ({ student_ref: x.st.name, values: Object.fromEntries(Object.entries(x.v).map(([k, v]) => [k, /^\d+$/.test(String(v)) ? Number(v) : String(v).toUpperCase()])) })) },
        `Enter ${G.subject.name} scores for ${ch.length} student${ch.length === 1 ? '' : 's'} in ${cls().arm} (${TN[G.term]})`, { class_ref: cls().arm, subject_ref: G.subject.name, term: TN[G.term], scores: `${ch.length} students` }).then(ok => { if (ok) R.edits = {}; });
    },
    'rc-card': t => file(`/runs/${R.bs.run}/outputs/reportcards?student=${encodeURIComponent(t.dataset.s)}`),
    'rc-bsfile': t => file(`/runs/${R.bs.run}/outputs/${t.dataset.f}`),
    'rc-bfile': t => file(`/rc/batches/${t.dataset.id}/outputs/${t.dataset.f}`),
    'rc-kind': t => { R.kind = t.dataset.k; render(); },
    'rc-brandreset': () => { R.brand = {}; render(); },
    'rc-brand': () => { const b = R.brand; const args = {}; for (const k of ['motto', 'address', 'theme', 'logo', 'signature']) if (b[k] != null && b[k] !== R.school[k]) args[k] = b[k];
      if (!Object.keys(args).length) return toast('Nothing changed.');
      start('update_school_branding', args, `Update report card branding: ${Object.keys(args).map(k => ({ motto: 'motto', address: 'address', theme: 'colour', logo: 'logo', signature: 'signature' })[k]).join(', ')}`, Object.fromEntries(Object.entries(args).map(([k, v]) => [k, /^data:/.test(v) ? 'new image' : v]))).then(ok => { if (ok) R.brand = {}; }); },
    'rc-suggest': () => start('enter_remarks', { class_ref: cls().arm, term: R.term, use_suggested: true }, `Fill every empty remark for ${cls().arm} (${TN[R.term]}) with LearnX's suggestions`, { class_ref: cls().arm, term: TN[R.term], use_suggested: 'yes' }),
    'rc-saverem': () => { const list = Object.entries(R.remEdits).filter(([, v]) => Object.keys(v).length).map(([sid, v]) => ({ student_ref: R.rm.students.find(s => s.id === sid).name, ...v }));
      start('enter_remarks', { class_ref: cls().arm, term: R.term, remarks: list }, `Save remarks for ${list.length} pupil${list.length === 1 ? '' : 's'} in ${cls().arm} (${TN[R.term]})`, { class_ref: cls().arm, term: TN[R.term], remarks: `${list.length} pupils` }).then(ok => { if (ok) R.remEdits = {}; }); },
    'rc-savedom': () => { const list = Object.entries(R.domEdits).map(([sid, v]) => ({ student_ref: R.rm.students.find(s => s.id === sid).name, ...(v.affective ? { affective: v.affective } : {}), ...(v.psychomotor ? { psychomotor: v.psychomotor } : {}) }));
      start('rate_domains', { class_ref: cls().arm, term: R.term, ratings: list }, `Save affective and psychomotor ratings for ${list.length} pupil${list.length === 1 ? '' : 's'} in ${cls().arm} (${TN[R.term]})`, { class_ref: cls().arm, term: TN[R.term], ratings: `${list.length} pupils` }).then(ok => { if (ok) R.domEdits = {}; }); },
    'rc-generate': () => start('generate_report_cards', { class_ref: cls().arm, term: R.term, kind: R.kind }, `Generate ${TN[R.term]} ${R.kind === 'cumulative' ? 'cumulative ' : R.kind === 'termly' ? 'termly ' : ''}report cards for ${cls().arm}`, { class_ref: cls().arm, term: TN[R.term], kind: R.kind }),
    'rc-publish': t => start('publish_report_cards', { class_ref: cls().arm, term: Number(t.dataset.t), session: t.dataset.ss }, `Publish ${TN[t.dataset.t]} report cards for ${cls().arm} to parents`, { class_ref: cls().arm, term: TN[t.dataset.t] }),
  };
  const forms = {
    'rc-custom': () => {
      const C = R.custom; const comps = C.components.map(x => ({ label: String(x.label).trim(), max: Number(x.max) })).filter(x => x.label);
      if (comps.some(x => !Number.isInteger(x.max) || x.max < 1 || x.max > 100)) return toast('Each component needs a whole-number maximum between 1 and 100.');
      const args = { class_ref: cls().arm, components: comps, scale: C.scale, term1_mode: C.m1, term2_mode: C.m2, term3_mode: C.m3 };
      if ([C.m2, C.m3].includes('WEIGHTED')) args.weights = C.w.map(Number);
      if (C.pass !== '' && !Number.isNaN(Number(C.pass))) args.pass_mark = Number(C.pass);
      start('configure_report_card', args, `Set up ${cls().arm} report card: ${comps.map(x => `${x.label} ${x.max}`).join(', ')}; ${SCALES[C.scale]}; third term ${MODES[C.m3].toLowerCase()}`,
        { class_ref: cls().arm, components: comps.map(x => `${x.label} /${x.max}`).join(' · '), scale: SCALES[C.scale], term3_mode: MODES[C.m3] });
    },
  };
  // Inputs update state without a full re-render (so typing in the score sheet is smooth).
  function onInput(ev) {
    const t = ev.target; const k = t.dataset?.rc; if (!k) return false;
    if (k === 'cell') {
      (R.edits[t.dataset.s] ??= {})[t.dataset.k] = t.value.trim();
      t.classList.toggle('bad', bad(t.value.trim(), Number(t.dataset.max))); t.classList.toggle('chg', String(t.value.trim()) !== String(R.grid.students.find(s => s.id === t.dataset.s).values[t.dataset.k] ?? ''));
      const vals = R.grid.components.map(c => String(cellVal(t.dataset.s, c.key) ?? '')); const tot = document.getElementById('rc-tot-' + t.dataset.s);
      if (tot) tot.textContent = vals.every(v => /^\d+(\.\d+)?$/.test(v)) ? vals.reduce((x, v) => x + Number(v), 0) : '—';
      const ch = changes(); const invalid = !!document.querySelector('.rc-cell.bad'); const el = document.getElementById('rc-chg');
      if (el) el.innerHTML = `<b>${ch.length}</b> student${ch.length === 1 ? '' : 's'} changed${invalid ? ' · <span class="bad-r">some scores are above the maximum</span>' : ''}`;
      const sv = document.querySelector('[data-act="rc-save"]'); if (sv) { sv.disabled = !ch.length || invalid; sv.textContent = ch.length ? `Preview and save ${ch.length} ${ch.length === 1 ? 'student' : 'students'}` : 'Preview and save'; }
      const dc = document.querySelector('[data-act="rc-discard"]'); if (dc) dc.disabled = !ch.length;
      return true;
    }
    if (k === 'rem') { const st = R.rm.students.find(x => x.id === t.dataset.s); const v = t.value; const o = st.remarks[t.dataset.k] ?? '';
      const E = (R.remEdits[st.id] ??= {}); if (v.trim() === o) delete E[t.dataset.k]; else E[t.dataset.k] = v; t.classList.toggle('chg', v.trim() !== o);
      const n = Object.values(R.remEdits).filter(x => Object.keys(x).length).length; const b = document.querySelector('[data-act="rc-saverem"]'); if (b) b.disabled = !n;
      const el = document.getElementById('rc-remchg'); if (el) el.firstElementChild.textContent = n; return true; }
    if (k === 'bmotto' || k === 'baddress') { R.brand[k.slice(1)] = t.value; const b = document.querySelector('[data-act="rc-brand"]'); if (b) b.disabled = false; return true; }
    const C = R.custom;
    if (k === 'clabel') C.components[t.dataset.i].label = t.value; if (k === 'cmax') C.components[t.dataset.i].max = t.value;
    if (k === 'w') C.w[t.dataset.i] = t.value; if (k === 'pass') C.pass = t.value;
    if (k === 'cmax') { const s = C.components.reduce((a, x) => a + (Number(x.max) || 0), 0); const el = document.getElementById('rc-sum'); if (el) el.innerHTML = `Adds up to <b>${s}</b>${s === 100 ? ' ✓' : ' · the total is capped at 100'}`; }
    return ['clabel', 'cmax', 'w', 'pass'].includes(k);
  }
  async function onChange(ev) {
    const t = ev.target; const k = t.dataset?.rc; if (!k) return false;
    if (k === 'dom') { const st = R.rm.students.find(x => x.id === t.dataset.s); const v = t.value === '' ? null : Number(t.value);
      if (v == null || v === st.domains[t.dataset.g]?.[t.dataset.k]) { delete R.domEdits[st.id]?.[t.dataset.g]?.[t.dataset.k]; if (R.domEdits[st.id] && !Object.values(R.domEdits[st.id]).some(g => Object.keys(g).length)) delete R.domEdits[st.id]; }
      else ((R.domEdits[st.id] ??= {})[t.dataset.g] ??= {})[t.dataset.k] = v;
      render(); return true; }
    if (k === 'btheme') { R.brand.theme = t.value.toUpperCase(); render(); return true; }
    if (k === 'logo' || k === 'signature' || k === 'photo') { const f = t.files?.[0]; if (!f) return true;
      try { const url = await shrink(f, k === 'photo' ? 360 : k === 'logo' ? 320 : 480, k === 'photo' ? 'image/jpeg' : 'image/png');
        if (k === 'photo') { const st = R.rm.students.find(x => x.id === t.dataset.s); start('set_student_photo', { class_ref: cls().arm, student_ref: st.name, photo: url }, `Set the report card photo for ${st.name}`, { student_ref: st.name, class_ref: cls().arm }); }
        else { R.brand[k] = url; render(); } } catch (err) { toast(err.message); } return true; }
    if (k === 'term') { R.term = Number(t.value); R.edits = {}; R.remEdits = {}; R.domEdits = {}; if (R.tab === 'scores') await loadGrid(); else if (R.tab === 'remarks') await loadRemarks(); else if (R.tab === 'results') { if (R.term === 1 && R.bsMode && R.bsMode !== 'TERM_ONLY') R.bsMode = ''; await loadBroadsheet(); } else render(); }
    else if (k === 'sub') { R.sub = t.value; R.edits = {}; await loadGrid(); }
    else if (k === 'bsmode') { R.bsMode = t.value; await loadBroadsheet(); }
    else if (k === 'pastekey') R.pasteKey = t.value;
    else if (k === 'scale') R.custom.scale = t.value;
    else if (/^m[123]$/.test(k)) { R.custom[k] = t.value; render(); }
    else return false;
    return true;
  }
  return { view, load, handlers, forms, onInput, onChange, state: R };
}
