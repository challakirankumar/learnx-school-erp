// LearnX AI Command Centre · "find": ask anything about the school's records (read-only).
import { ENTITIES, pickEntity, planQuery, runQuery, labelOf, rowsOf } from './cc-query.js';
import { docShell, docTable, fmtDate, esc } from './cc-cmd-shared.js';

const money = (X, v) => v == null ? '' : X.money(v);
function cell(X, k, v) { if (v == null || v === '') return '—'; if (['amount', 'fees_due'].includes(k)) return money(X, v); if (k === 'attendance_pct') return `${v}%`; if (['date', 'dob', 'joined', 'admitted'].includes(k)) return fmtDate(v); if (Array.isArray(v)) return v.join(', '); return v; }
const plural = (n, one) => `${n} ${n === 1 ? one : one.endsWith('y') && !/[aeiou]y$/.test(one) ? one.slice(0, -1) + 'ies' : /(s|sh|ch|x)$/.test(one) ? one + 'es' : one + 's'}`;

export const QUERY = [
  { name: 'find', title: 'Find anything in the school records', area: 'Ask anything', kind: 'READ', roles: ['super_admin', 'head', 'accountant', 'teacher', 'parent'], words: ['find', 'list', 'search'],
    example: 'list of students of grade 8th section B',
    match: [[/\b(list|show|give|get|find|display|search|who are|which|how many|number of|count|all|details? of|names? of|total|export|print)\b.*\b(students?|pupils?|children|boys|girls|staff|teachers?|employees?|payments?|receipts?|transactions?|expenses?|vouchers?|enquir(y|ies)|classes|sections|messages?)\b/, 7],
      [/^(students?|pupils?|staff|teachers?|employees?|classes|payments|vouchers|enquiries)\b/, 6], [/\b(students?|pupils?) (of|in|from) (grade|class|std|section)/, 8], [/\b(students?|pupils?|staff|teachers?|payments?|expenses?) (with|of|in|from|who|whose|having|using|above|below|by|joined)\b/, 9], [/\b(top|bottom|highest|lowest) \d* ?(students?|pupils?|payments?|expenses?)/, 9]],
    not: /\b(collect|record|mark|remind|notify|message .*:|generate|publish|close|create|enter|add|set up|configure|admission for)\b/,
    args: (e, t, raw, lex, ctx) => ({ t, raw, last: ctx?.last?.cmd === 'find' ? ctx.last.args._plan : null }),
    async run(a, X) {
      const allowed = ent => ent.roles.includes(X.user.role);
      let ent = pickEntity(a.t, allowed); let base = null; const any = pickEntity(a.t);
      if (!ent && any && !a.last) return { title: any.title, summary: `Your role cannot see ${any.title.toLowerCase()}.` };
      const refine = a.last && (!ent || /^(only|just|and|also|now|same|those|them|these|filter|sort(ed)?|order(ed)?|with|without|by|top|bottom|show (only|just)|but|alphabetical)\b/.test(a.t) && !/\b(students?|pupils?|staff|teachers?|employees?|payments?|receipts?|expenses?|vouchers?|enquir\w*|classes|messages?)\b/.test(a.t));
      if (refine) { ent = ENTITIES.find(x => x.key === a.last.entity); base = a.last; }
      if (!ent) return { title: 'What should I look for?', summary: 'Say what to list, e.g. “students of grade 8 section B”, “staff in the science department”, “payments this week by UPI”.', next: ['students of grade 8 section B', 'staff', 'payments this week'] };
      if (!allowed(ent)) return { title: ent.title, summary: `Your role cannot see ${ent.title.toLowerCase()}.` };
      const rows = await rowsOf(ent, X, a.t);
      const plan = planQuery(a.t, a.raw, ent, rows, X, base); a._plan = plan;
      const { rows: out, total } = await runQuery(ent, plan, rows, X);
      const scope = [...plan.filters.map(f => f.label), plan.period?.label].filter(Boolean);
      const chips = [['Looking in', ent.title], ...plan.filters.map(f => ['Filter', f.label]), ...(plan.period ? [['Period', plan.period.label]] : []), ...(plan.groupBy ? [['Grouped by', labelOf(plan.groupBy)]] : []), ...(plan.agg !== 'list' ? [['Answer', plan.agg]] : [])];
      const title = `${ent.title}${scope.length ? ' · ' + scope.join(' · ') : ''}`;
      const amountField = ent.amountField ?? (plan.columns.includes('fees_due') ? 'fees_due' : null);
      const next = [];
      if (ent.key === 'students' && plan.filters.some(f => f.field === 'grade')) { const g = scope.slice(0, 2).join(' '); next.push(`attendance of ${g}`.replace('Grade ', 'grade ').replace('Section ', 'section '), `${g} with fees due`.replace('Grade ', 'grade ').replace('Section ', 'section '), 'only girls', 'with parent phone numbers'); }
      else if (ent.key === 'students') next.push('students by grade', 'students with fees due above 10000', 'students with attendance below 75%');
      if (ent.key === 'staff') next.push('staff by department', 'teachers with phone numbers');
      if (ent.money) next.push(`${ent.key} by mode this month`, `total ${ent.key} this month`);
      // grouped answer
      if (plan.groupBy) {
        const groups = {}; for (const r of (await runQuery(ent, { ...plan, limit: null }, rows, X)).rows) { const k = cell(X, plan.groupBy, r[plan.groupBy]); groups[k] ??= { n: 0, s: 0 }; groups[k].n++; groups[k].s += Number(r[amountField] ?? 0); }
        const G = Object.entries(groups).sort((x, y) => String(x[0]).localeCompare(String(y[0]), undefined, { numeric: true }));
        const useSum = plan.agg === 'sum' && amountField; const vals = G.map(([, v]) => useSum ? v.s : plan.agg === 'avg' && amountField ? Math.round(v.s / v.n) : v.n);
        const colName = useSum ? 'total' : plan.agg === 'avg' ? 'average' : 'count';
        return { title: `${title} · by ${labelOf(plan.groupBy).toLowerCase()}`, chips, headline: useSum ? X.money(vals.reduce((s, v) => s + v, 0)) : `${total} ${total === 1 ? ent.one : ent.one + 's'}`.replace('staff members', 'staff'),
          summary: `${G.length} ${labelOf(plan.groupBy).toLowerCase()} groups. Largest: ${G[vals.indexOf(Math.max(...vals))]?.[0]} (${useSum ? X.money(Math.max(...vals)) : Math.max(...vals)}).`,
          chart: { labels: G.map(x => String(x[0])), values: vals }, table: { columns: [labelOf(plan.groupBy), colName], rows: G.map(([k], i) => ({ [labelOf(plan.groupBy)]: k, [colName]: useSum || (plan.agg === 'avg' && amountField) ? X.money(vals[i]) : vals[i] })) }, next };
      }
      if (plan.agg === 'count') { const tiles = ent.key === 'students' ? [{ label: 'Boys', value: String(out.filter(r => r.gender === 'Male').length) }, { label: 'Girls', value: String(out.filter(r => r.gender === 'Female').length) }] : [];
        return { title, chips, headline: plural(total, ent.one), summary: `${plural(total, ent.one)}${scope.length ? ` (${scope.join(', ')})` : ''}.`, tiles, next: ['list them', ...next].slice(0, 4) }; }
      if (plan.agg === 'sum' && amountField) { const s = out.reduce((x, r) => x + Number(r[amountField] ?? 0), 0); return { title, chips, headline: X.money(s), summary: `${X.money(s)} across ${plural(total, ent.one)}${scope.length ? ` (${scope.join(', ')})` : ''}.`, table: { columns: plan.columns.map(labelOf), rows: out.slice(0, 200).map(r => Object.fromEntries(plan.columns.map(k => [labelOf(k), cell(X, k, r[k])]))) }, next }; }
      if (plan.agg === 'avg') { const k = plan.columns.includes('attendance_pct') ? 'attendance_pct' : amountField; const v = out.filter(r => r[k] != null); const avg = v.length ? v.reduce((x, r) => x + Number(r[k]), 0) / v.length : 0;
        return { title, chips, headline: k === 'attendance_pct' ? `${avg.toFixed(1)}%` : X.money(avg), summary: `Average ${labelOf(k).toLowerCase()} over ${plural(v.length, ent.one)}${scope.length ? ` (${scope.join(', ')})` : ''}.`, next }; }
      // a list
      const cols = plan.columns.filter(k => out.some(r => r[k] != null && r[k] !== ''));
      const tableRows = out.map(r => Object.fromEntries(cols.map(k => [labelOf(k), cell(X, k, r[k])])));
      const tiles = [];
      if (ent.key === 'students') tiles.push({ label: 'Students', value: String(total) }, { label: 'Boys', value: String(out.filter(r => r.gender === 'Male').length) }, { label: 'Girls', value: String(out.filter(r => r.gender === 'Female').length) });
      if (amountField) tiles.push({ label: `Total ${labelOf(amountField).toLowerCase()}`, value: X.money(out.reduce((x, r) => x + Number(r[amountField] ?? 0), 0)) });
      const one = total === 1 && out[0] ? out[0] : null;
      const summary = !total ? `No ${ent.title.toLowerCase()} match${scope.length ? ` ${scope.join(', ')}` : ''}.` : `${plural(total, ent.one)}${scope.length ? ` — ${scope.join(', ')}` : ''}${plan.limit && total > out.length ? ` (showing ${out.length})` : ''}.${ent.key === 'students' && total > 1 ? ` ${plural(Number(tiles[1].value), 'boy')}, ${plural(Number(tiles[2].value), 'girl')}.` : ''}`;
      const cls = plan.filters.find(f => f.field === 'grade') ? await X.store.list('classes', c => c.grade === plan.filters.find(f => f.field === 'grade').value && (!plan.filters.find(f => f.field === 'section') || c.section === plan.filters.find(f => f.field === 'section').value)) : [];
      const meta = [['Records', String(total)], ...scope.map(s => ['Filter', s]), ...(cls.length === 1 ? [['Class teacher', cls[0].class_teacher]] : []), ['Printed', fmtDate(X.today)]];
      return { title, chips, headline: plural(total, ent.one).replace('staff members', 'staff'), summary, tiles, table: { columns: cols.map(labelOf), rows: tableRows },
        csv: [cols.map(labelOf).join(','), ...out.map(r => cols.map(k => `"${String(cell(X, k, r[k])).replace(/"/g, '""')}"`).join(','))].join('\n'),
        docs: total ? [{ title: `${ent.title} list`, html: docShell(X.school, { title: `${ent.title} list`, subtitle: scope.join(' · '), meta, body: docTable(cols.map(k => [labelOf(k), labelOf(k), ['amount', 'fees_due', 'attendance_pct', 'roll_no'].includes(k) ? 'n' : undefined]), tableRows) }) }] : [],
        next: one && ent.key === 'students' ? [`profile ${one.name}`, `statement ${one.name}`] : next.slice(0, 4) };
    } },
];
export { esc };
