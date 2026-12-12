// Edition 11 · Conversation design. Every reply from the Command Centre has the same, readable anatomy:
//   [kind chip · step · run · time]  →  "I understood: …" (with any spelling or language fixes)  →  one or two plain
//   sentences  →  key numbers  →  a small chart  →  what stands out  →  the first rows  →  actions  →  next steps.
// Kinds are colour-coded and named in words (Answer, Analysis, Report, Needs your approval, One detail needed, Done,
// Did you mean, Not allowed), so nobody has to decode a status. Pure functions of the card; app.js wires the clicks.
import { parseCell, fmt, money } from './engine/src/docs/format.js';

export function createChat({ e, LABEL, fmtVal, WS, S }) {
  const KIND = { answer: ['Answer', 'k-ans'], STRUCTURE: ['School structure', 'k-ans'], FORMATS: ['Report card formats', 'k-rep'], REPORT: ['Report', 'k-rep'], ANALYSIS: ['Analysis', 'k-ana'], CHILD: ['Your child', 'k-ans'], CLASS: ['Your class', 'k-ans'], STATEMENT: ['Statement', 'k-rep'],
    plan: ['Needs your approval', 'k-plan'], clarify: ['One detail needed', 'k-ask'], done: ['Done', 'k-done'], document: ['File ready', 'k-done'], suggest: ['Did you mean…', 'k-sug'], refusal: ['Not possible', 'k-no'], error: ['Something went wrong', 'k-no'], note: ['Note', 'k-note'], wait: ['Sent for approval', 'k-plan'] };
  const time = at => { try { return new Date(at ?? Date.now()).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); } catch { return ''; } };
  const head = (kind, c, extra = '') => { const [l, cls] = KIND[kind] ?? KIND.note; return `<div class="ch"><span class="kc ${cls}">${e(l)}</span>${c.step ? `<span class="st">${e(c.step)}</span>` : ''}${extra}${c.run?.run_no ? `<span class="rn">${e(c.run.run_no)}</span>` : ''}<time>${e(time(c.at))}</time></div>`; };

  // "I understood": the command in words, each detail as a chip, plus any corrections the understanding layer made.
  function understood(c, title) {
    const a = c.understood ?? {}; const meta = c.meta ?? {};
    const chips = [];
    if (a.from && a.to) chips.push(['Period', a.from === a.to ? fmtVal('date', a.from) : `${fmtVal('date', a.from)} – ${fmtVal('date', a.to)}`]);
    if (a.compare_from) chips.push(['Compared with', `${fmtVal('date', a.compare_from)} – ${fmtVal('date', a.compare_to)}`]);
    const MEASURE = { collection: 'Fee collection', expenses: 'Expenses', dues: 'Fee dues', attendance: 'Attendance', students: 'Students', marks: 'Marks', enquiries: 'Enquiries' };
    const measure = m => MEASURE[m] ?? String(m).split(/[._]/).map(w => ({ fees: 'Fees', collected: 'collected', outstanding: 'outstanding', expenses: 'Expenses', income: 'Income' }[w] ?? w)).join(' ').replace(/^\w/, ch => ch.toUpperCase());
    const QUESTION = { total: 'Total', average: 'Average', top: `Highest${a.n ? ' ' + a.n : ''}`, bottom: `Lowest${a.n ? ' ' + a.n : ''}`, breakdown: 'Breakdown', trend: 'Trend', compare: 'Compare', why: 'Why it changed' };
    if (a.metric) chips.unshift(['Measure', measure(a.metric)], ...(a.op && QUESTION[a.op] ? [['Question', QUESTION[a.op]]] : []));
    if (a.focus) chips.push(['About', a.focus]);
    for (const [k, v] of Object.entries(a)) { if (['from', 'to', 'compare_from', 'compare_to', 'period_said', 'compare_said', 'student_ids', 'metric', 'op', 'n', 'focus'].includes(k) || v == null || v === '') continue; chips.push([LABEL[k] ?? k.replace(/_/g, ' '), k === 'by' ? `by ${v}` : fmtVal(k, v)]); }
    if (a.student_ids) chips.push(['Students', String(a.student_ids.length)]);
    const fixes = (meta.corrections ?? []).filter(([f]) => f !== 'Hinglish').map(([f, t]) => `“${f}” → ${t}`);
    const notes = [meta.corrections?.some(([f]) => f === 'Hinglish') ? 'understood your Hinglish' : null, fixes.length ? `read ${fixes.join(', ')}` : null, meta.refined ? `same question as before, now for ${meta.refined.said}` : null].filter(Boolean);
    if (title) { const d = String(title); title = (d.includes(':') ? d.split(':').slice(1).join(':') : d).split(/\s\(|;|, and |, sent/)[0].trim().replace(/^\w/, ch => ch.toUpperCase()); if (title.length > 80) title = title.slice(0, 78).replace(/\s\S*$/, '') + '…'; }
    if (!title && !chips.length && !notes.length) return '';
    return `<div class="und"><span class="ul">I understood</span>${title ? `<b>${e(title)}</b>` : ''}${chips.map(([k, v]) => `<span class="uc"><i>${e(k)}</i> ${e(v)}</span>`).join('')}${notes.length ? `<span class="un">✓ ${e(notes.join(' · '))}</span>` : ''}</div>`;
  }

  // A small, honest chart: horizontal bars (categories) or a line (time). Values labelled; one axis; no colour-only meaning.
  function chart(ch) {
    if (!ch?.labels?.length || ch.labels.length < 2) return '';
    const unit = ch.unit; const show = v => v == null ? '—' : unit === 'money' ? compactMoney(v) : unit === 'pct' ? `${v}%` : String(v);
    const series = ch.series.slice(0, 2); const all = series.flatMap(s => s.values).filter(v => typeof v === 'number'); const max = Math.max(...all.map(Math.abs), 1);
    const legend = series.length > 1 ? `<div class="lg">${series.map((s, i) => `<span><i class="sw s${i}"></i>${e(s.name)}</span>`).join('')}</div>` : '';
    if (ch.type === 'line' && ch.labels.length >= 3) {
      const W = 320, H = 110, P = 8; const n = ch.labels.length; const min = Math.min(0, ...all);
      const x = i => P + i * (W - 2 * P) / (n - 1); const y = v => H - 18 - ((v - min) / (max - min || 1)) * (H - 30);
      const pts = series[0].values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
      const hi = series[0].values.indexOf(Math.max(...series[0].values));
      return `<figure class="mc"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${e(series[0].name)} trend"><line x1="${P}" x2="${W - P}" y1="${H - 18}" y2="${H - 18}" class="ax"/><polyline points="${pts}" class="ln"/>
        ${series[0].values.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${i === hi || i === n - 1 ? 3.6 : 2.4}" class="pt"><title>${e(ch.labels[i])}: ${e(show(v))}</title></circle>`).join('')}
        ${ch.labels.map((l, i) => (n <= 7 || i % Math.ceil(n / 6) === 0 || i === n - 1) ? `<text x="${x(i).toFixed(1)}" y="${H - 4}" text-anchor="middle">${e(String(l).slice(0, 6))}</text>` : '').join('')}
        <text x="${x(hi).toFixed(1)}" y="${(y(series[0].values[hi]) - 7).toFixed(1)}" text-anchor="middle" class="vl">${e(show(series[0].values[hi]))}</text></svg></figure>`;
    }
    const rows = ch.labels.slice(0, 8).map((l, i) => `<div class="br"><span class="bl" title="${e(l)}">${e(l)}</span><span class="bt">${series.map((s, k) => `<span class="bf s${k}" style="width:${Math.max(1, Math.abs(s.values[i] ?? 0) * 100 / max).toFixed(1)}%"></span>`).join('')}</span><span class="bv">${series.map(s => e(show(s.values[i]))).join(' / ')}</span></div>`).join('');
    return `<figure class="mc">${legend}<div class="bars2">${rows}</div>${ch.labels.length > 8 ? `<figcaption>+ ${ch.labels.length - 8} more in the document</figcaption>` : ''}</figure>`;
  }
  const compactMoney = p => { const r = Math.abs(p) / 100; const s = p < 0 ? '−' : ''; return r >= 1e7 ? `${s}₹${(r / 1e7).toFixed(2)} Cr` : r >= 1e5 ? `${s}₹${(r / 1e5).toFixed(2)} L` : r >= 1e3 ? `${s}₹${(r / 1e3).toFixed(1)}k` : money(p); };

  // Derive a chart from a plain answer table when the answer did not bring one.
  function chartFromTable(a) {
    const rows = a.table ?? []; const cols = a.columns ?? Object.keys(rows[0] ?? {}); if (rows.length < 2 || rows.length > 14) return null;
    const typed = cols.map(c => ({ c, types: new Set(rows.map(r => parseCell(r[c]).type).filter(Boolean)) }));
    const val = typed.find(x => x.types.size === 1 && ['money'].includes([...x.types][0])) ?? typed.find(x => x.types.size === 1 && ['int', 'pct'].includes([...x.types][0]) && !/roll|no|rank|period|year/i.test(x.c));
    const lab = typed.find(x => x !== val && ([...x.types][0] === 'text' || [...x.types][0] === 'date'));
    if (!val || !lab) return null;
    const t = [...val.types][0];
    return { type: 'bar', labels: rows.map(r => String(r[lab.c])), series: [{ name: LABEL[val.c] ?? val.c, values: rows.map(r => parseCell(r[val.c]).value) }], unit: t === 'money' ? 'money' : t === 'pct' ? 'pct' : 'int' };
  }
  function miniTable(a) {
    const rows = a.table ?? []; if (!rows.length) return '';
    const cols = (a.columns ?? Object.keys(rows[0])).filter(c => c !== 'id' && c !== 'rank').slice(0, 4); const lbl = Object.fromEntries((a.spec?.sections?.find(x => x.type === 'table')?.columns ?? []).map(c => [c.key, c.label]));
    const right = c => rows.slice(0, 5).every(r => ['money', 'int', 'number', 'pct'].includes(parseCell(r[c]).type) || r[c] === '—');
    return `<div class="mt"><table><thead><tr>${cols.map(c => `<th class="${right(c) ? 'r' : ''}">${e(lbl[c] ?? LABEL[c] ?? c.replace(/_/g, ' '))}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, 5).map(r => `<tr>${cols.map(c => `<td class="${right(c) ? 'r' : ''}">${e(r[c] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>${rows.length > 5 ? `<div class="more">${rows.length - 5} more row${rows.length - 5 === 1 ? '' : 's'} in the document</div>` : ''}</div>`;
  }
  const tiles = list => list?.length ? `<div class="tl6">${list.map(t => `<div class="t6 ${e(t.tone ?? '')}"><span>${e(t.label)}</span><b>${e(t.value)}</b>${t.sub ? `<small>${e(t.sub)}</small>` : ''}</div>`).join('')}</div>` : '';
  const kpis = list => list?.length ? `<div class="kp">${list.slice(0, 3).map(k => `<div><span>${e(k.label)}</span><b>${e(k.value)}</b>${k.sub ? `<small>${e(k.sub)}</small>` : ''}</div>`).join('')}</div>` : '';
  const next = list => list?.length ? `<div class="nx"><span>Next</span>${list.slice(0, 4).map(x => `<button class="nxb" data-act="say" data-t="${e(x)}">${e(x)}</button>`).join('')}</div>` : '';
  const actions = (c, label = 'Open') => `<div class="act"><button class="btn s p" data-act="open" data-id="${e(c.run.id)}">${e(label)} →</button>${c.document ? `<button class="btn s" data-act="ws-file" data-f="pdf" data-doc="${e(c.document.id)}">⤓ PDF</button><button class="btn s" data-act="ws-file" data-f="xlsx" data-doc="${e(c.document.id)}">⤓ Excel</button>` : ''}</div>`;
  const wrap = (kind, body, tone = '') => `<div class="cm cc msg ${tone}"><div class="av" aria-hidden="true">LX</div><div class="cb ${kind}">${body}</div></div>`;

  function answer(c) {
    const a = c.answer; const kind = KIND[a.kind] ? a.kind : 'answer';
    const title = c.what ?? null;
    const big = `<div class="hl"><span>${e(a.headline?.label ?? '')}</span><b class="num">${e(a.headline?.display ?? '')}</b></div>`;
    const ch = a.chart ?? chartFromTable(a);
    const special = ['BRIEFING', 'CAPABILITIES', 'CATALOGUE', 'DOCUMENTS'].includes(a.kind);
    return wrap('k-' + kind, `${head(kind, c)}${understood(c, title)}${big}${a.summary && !special ? `<p class="sum">${e(a.summary)}</p>` : ''}
      ${tiles(a.tiles)}${a.kind === 'ANALYSIS' ? kpis(a.kpis) : ''}${special ? '' : chart(ch)}
      ${a.insights?.length ? `<ul class="ins">${a.insights.slice(0, 3).map(x => `<li>${e(x)}</li>`).join('')}</ul>` : ''}
      ${special || a.tiles ? '' : miniTable(a)}${actions(c, c.document || a.kind === 'REPORT' || a.kind === 'ANALYSIS' ? 'Open document' : 'Open details')}${next(a.follow_ups)}`);
  }
  function plan(c, st, gatesHtml, buttons) {
    return wrap('k-plan', `${head('plan', c)}${understood(c, c.what ?? String(c.fn ?? '').replace(/_/g, ' '))}
      <p class="sum">Nothing has been saved. Here is what I will do once you approve.</p>
      <ol class="pl">${c.plan.steps.map(s => `<li><b>${e(String(s.function).replace(/@[\d.]+$/, '').replace(/_/g, ' ').replace(/^\w/, ch => ch.toUpperCase()))}</b> in ${e(s.module)}${s.target ? ` · ${e(s.target)}` : ''}</li>`).join('')}</ol>
      ${gatesHtml}${c.then?.length ? `<div class="then">After approval I will also: ${c.then.map(t => `<b>${e(t)}</b>`).join(', ')}</div>` : ''}${buttons}`);
  }
  function suggest(c) {
    return wrap('k-sug', `${head('suggest', c)}${understood({ meta: c.understood })}<p class="sum">${e(c.text)}</p>
      <div class="sg">${c.candidates.map(k => `<button class="sgb" data-act="say" data-t="${e(k.say)}"><b>${e(k.label)}</b><small>Try: “${e(k.say)}”</small></button>`).join('')}</div>
      <div class="hint">Or rephrase it in your own words. You can also tap ⚡ Quick actions.</div>`);
  }
  function me(m) {
    const ini = (S.caps?.user?.name ?? 'You').replace(/^(Mr|Mrs|Ms|Dr)\.?\s+/, '').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
    return `<div class="cm me msg"><div class="cb"><div class="ch"><span class="src">${m.source === 'spoken' ? '🎙 spoken' : m.source === 'tap' ? '👆 tapped' : m.source && m.source !== 'typed' ? e(m.source) : ''}</span><time>${e(time(m.at))}</time></div>${e(m.text)}</div><div class="av me" aria-hidden="true">${e(ini)}</div></div>`;
  }
  function welcome(intro) {
    const name = (S.caps?.user?.name ?? '').replace(/\s+S\.$/, '');
    const role = S.caps?.user?.roles?.[0] ?? '';
    const ex = role === 'PARENT' ? [['Ask', ['How is my child doing?', 'When is the next exam?', 'Fee statement']], ['Do', ['My son will be absent tomorrow due to fever']]]
      : role === 'VISITOR' ? [['Ask', ['What are the fees for class 5?', 'Is there a seat in grade 1?', 'What documents are needed?']], ['Do', ['I want admission for my son in class 3']]]
      : role === 'TEACHER' ? [['Ask', ['How is my class today?', 'Who is free in period 4?']], ['Analyse', ['Which student has the lowest attendance in my class?']], ['Do', ['Mark attendance for 9A, all present except roll 4']]]
      : [['Ask', ['How much did we collect today?', 'Day book for October']], ['Analyse', ['Why did collection drop this month?', 'Which class has the highest fee dues?', 'Expenses trend month by month']], ['Do', ['Collect 16000 from Saanvi Nair by UPI and print the receipt', 'Absent students today, then inform their parents']]];
    return `<div class="welcome msg"><div class="av big" aria-hidden="true">LX</div><h3>${name ? `Hello ${e(name)}.` : 'Hello.'} What would you like to do?</h3>
      ${intro ? `<p class="wi">${String(intro).replace(/^\s*(Hello|Hi|Good (morning|afternoon|evening))[^.!]*[.!]\s*/i, '')}</p>` : ''}<p>English, Hindi, Kannada, Arabic or Hinglish all work, and spelling mistakes are fine. Ask two things at once if you like (“… and print it”). Try one of these:</p>
      ${ex.map(([g, list]) => `<div class="wg"><span>${e(g)}</span>${list.map(x => `<button class="nxb" data-act="say" data-t="${e(x)}">${e(x)}</button>`).join('')}</div>`).join('')}</div>`;
  }
  return { answer, plan, suggest, me, welcome, wrap, head, understood, chart, KIND };
}

export const CHAT_CSS = `
.conv .scroll{display:flex;flex-direction:column;gap:14px;padding:16px 14px}
.welcome.msg{max-width:100%;box-shadow:none}.cm.msg,.cm.msg.me,.cm.msg.ok,.cm.msg.warn,.cm.msg.bad{max-width:100%;border-radius:0;padding:0;background:none;border:0;box-shadow:none;color:inherit;align-self:stretch}
.cm{display:flex;gap:9px;align-items:flex-start;max-width:100%}.cm.me{justify-content:flex-end}.cm .cb{min-width:0;border-radius:14px;padding:10px 13px;font-size:14px;line-height:1.5}
.cm.cc .cb{flex:1;background:var(--surface);border:1px solid var(--line);border-top:3px solid var(--kc,var(--line-2));box-shadow:0 1px 2px rgba(15,30,69,.04)}
.cm.me .cb{background:var(--blue);color:#fff;max-width:78%;border-bottom-right-radius:4px}.cm.me .ch{color:rgba(255,255,255,.75)}.cm.me .ch time{color:inherit}
.av{flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font:800 11px var(--f-head);background:var(--ink,#14244A);color:#fff;letter-spacing:.02em}.av.me{background:var(--surface-2);color:var(--ink-2);border:1px solid var(--line)}.av.big{width:44px;height:44px;font-size:14px}
.ch{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11.5px;color:var(--muted);margin-bottom:6px}.ch time{margin-left:auto}.ch .rn{font-family:var(--f-mono);font-size:11px}.ch .st{font-weight:700;color:var(--ink-2)}
.kc{font:700 11px var(--f-head);letter-spacing:.04em;text-transform:uppercase;padding:2px 8px;border-radius:99px;background:var(--kb);color:var(--kt)}
.k-answer,.k-CHILD,.k-CLASS{--kc:#2F57E4}.k-ans{--kb:#EAF0FF;--kt:#2F57E4}.k-REPORT,.k-STATEMENT{--kc:#4B3FC2}.k-rep{--kb:#EEECFD;--kt:#4B3FC2}.k-ANALYSIS{--kc:#7A3FC2}.k-ana{--kb:#F3EAFE;--kt:#7A3FC2}
.k-plan{--kc:#E0A100;--kb:#FFF5DB;--kt:#8A5D00}.k-ask{--kc:#0E8FA8;--kb:#E3F6F9;--kt:#0B6F83}.k-done{--kc:#17885C;--kb:#E6F6EE;--kt:#17885C}.k-sug{--kc:#9AA6BF;--kb:#EEF1F6;--kt:#4A5675}.k-no{--kc:#C93C3C;--kb:#FDECEC;--kt:#B02E2E}.k-note{--kb:#EEF1F6;--kt:#4A5675}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .kc{background:rgba(255,255,255,.08);color:var(--kc)}}:root[data-theme="dark"] .kc{background:rgba(255,255,255,.08);color:var(--kc)}
.und{display:flex;flex-wrap:wrap;gap:5px;align-items:center;font-size:12.5px;margin:0 0 8px;padding:6px 8px;border-radius:8px;background:var(--surface-2)}.und .ul{font-weight:700;color:var(--muted);font-size:11px;text-transform:uppercase;letter-spacing:.05em;margin-right:2px}.und b{font-weight:600}
.uc{background:var(--surface);border:1px solid var(--line);border-radius:99px;padding:1px 8px}.uc i{font-style:normal;color:var(--muted)}.un{color:#17885C;font-weight:600}
.hl{display:flex;flex-direction:column;gap:1px;margin:2px 0 4px}.hl span{font-size:12.5px;color:var(--muted)}.hl b{font:800 22px var(--f-head);letter-spacing:-.01em;line-height:1.2}
.sum{margin:4px 0 8px;font-size:14px;line-height:1.55}
.kp{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:6px;margin:6px 0 8px}.kp div{border:1px solid var(--line);border-radius:9px;padding:6px 9px}.kp span{display:block;font-size:11px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.kp b{font:700 15px var(--f-head)}.kp small{display:block;font-size:11px;color:var(--muted)}
.tl6{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:6px;margin:8px 0}.t6{border:1px solid var(--line);border-left:4px solid #9AA6BF;border-radius:9px;padding:7px 9px}.t6 span{display:block;font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}.t6 b{font:700 15px var(--f-head)}.t6 small{display:block;font-size:11.5px;color:var(--muted)}
.t6.ok{border-left-color:#17885C}.t6.warn{border-left-color:#E0A100}.t6.bad{border-left-color:#C93C3C}.t6.info{border-left-color:#2F57E4}
.mc{margin:6px 0 8px;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}.mc svg{width:100%;height:auto;display:block}.mc .ax{stroke:var(--line-2);stroke-width:1}.mc .ln{fill:none;stroke:#2F57E4;stroke-width:2;stroke-linejoin:round}.mc .pt{fill:#2F57E4;stroke:var(--surface);stroke-width:1.5}.mc text{font:10px var(--f-body,system-ui);fill:var(--muted)}.mc text.vl{fill:var(--ink);font-weight:700}
.mc figcaption{font-size:11px;color:var(--muted);margin-top:4px}.lg{display:flex;gap:12px;font-size:11.5px;color:var(--muted);margin-bottom:6px}.lg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}
.bars2{display:flex;flex-direction:column;gap:5px}.br{display:grid;grid-template-columns:minmax(70px,30%) 1fr auto;gap:8px;align-items:center;font-size:12px}.bl{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--ink-2)}.bt{display:flex;flex-direction:column;gap:2px}.bf{display:block;height:8px;border-radius:0 4px 4px 0}.bv{font-variant-numeric:tabular-nums;font-weight:600;white-space:nowrap}
.sw.s0,.bf.s0{background:#2F57E4}.sw.s1,.bf.s1{background:#E8833A}
.ins{margin:4px 0 8px;padding:0;list-style:none;display:flex;flex-direction:column;gap:4px}.ins li{position:relative;padding:6px 9px 6px 26px;border-radius:8px;background:#FFF9E8;font-size:13px;line-height:1.45}.ins li::before{content:"💡";position:absolute;left:7px;top:5px;font-size:12px}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .ins li{background:rgba(224,161,0,.12)}}:root[data-theme="dark"] .ins li{background:rgba(224,161,0,.12)}
.mt{margin:4px 0 8px;border:1px solid var(--line);border-radius:9px;overflow:hidden}.mt table{width:100%;border-collapse:collapse;font-size:12.5px}.mt th{background:var(--surface-2);text-align:left;font-weight:600;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);padding:5px 8px}.mt td{padding:5px 8px;border-top:1px solid var(--line);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:180px}.mt .r{text-align:right;font-variant-numeric:tabular-nums}.mt .more{font-size:11.5px;color:var(--muted);padding:5px 8px;border-top:1px solid var(--line)}
.act{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}.nx{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:8px;padding-top:8px;border-top:1px dashed var(--line)}.nx>span{font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.05em}
.nxb{border:1px solid var(--line-2);background:var(--surface);color:var(--ink);border-radius:99px;padding:4px 11px;font-size:12.5px;cursor:pointer}.nxb:hover{border-color:var(--blue);color:var(--blue)}
.pl{margin:4px 0 8px;padding-left:20px;font-size:13.5px}.pl li{margin:2px 0}.then{font-size:12.5px;background:var(--surface-2);border-radius:8px;padding:6px 9px;margin:6px 0}
.sg{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:6px;margin:6px 0}.sgb{display:flex;flex-direction:column;gap:2px;text-align:left;border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--surface);cursor:pointer}.sgb:hover{border-color:var(--blue)}.sgb small{color:var(--muted);font-size:11.5px}
.welcome{border:1px dashed var(--line-2);border-radius:14px;padding:16px;background:var(--surface)}.welcome h3{margin:8px 0 4px;font:800 18px var(--f-head)}.welcome p{margin:0 0 10px;color:var(--muted);font-size:13.5px}.welcome p.wi{color:var(--ink);font-size:14px}.wg{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:6px}.wg>span{width:64px;font-size:11px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.05em}
.cm.cc.warn .cb{--kc:#E0A100}.cm.cc.bad .cb{--kc:#C93C3C}
@media (max-width:560px){.cm.me .cb{max-width:88%}.av{width:26px;height:26px;font-size:10px}.wg>span{width:100%}.br{grid-template-columns:minmax(60px,34%) 1fr auto}}
`;
