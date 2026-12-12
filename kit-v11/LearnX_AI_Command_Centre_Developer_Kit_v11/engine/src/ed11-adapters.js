// Edition 11 adapters: the Analyst (analyze), parents' own commands (my_child_overview, child_fee_statement,
// request_child_leave) and the teacher's class view (my_class_today). Parents only ever see their own children.
import { CCError } from './core.js';
import { CAMPUSES } from './fixtures.js';
import { runAnalysis, insightsForSpec } from './analyst.js';
import { money, dateText, amountWords } from './docs/format.js';

const campusName = id => CAMPUSES.find(c => c.id === id)?.name ?? id;
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

export function ed11Adapters(m) {
  const D = m.ops.D; const O = m.ops;
  const staffName = id => D.staff.find(s => s.id === id)?.name ?? id;
  const section = s => O.O.SECTIONS.find(x => x.id === s.section_id);
  /** The parent's child: their only child, or the one they name. Never anyone else's. */
  function childOf(user, ref) {
    const kids = (user.childIds ?? []).map(id => D.register.find(s => s.id === id)).filter(Boolean);
    if (!kids.length) throw new CCError('CC-PERMISSION', 'No child is linked to your account yet. Please ask the school office to link your child.');
    if (!ref || kids.length === 1) return kids[0];
    const k = kids.find(s => s.name.toLowerCase().includes(String(ref).toLowerCase().split(' ')[0])); if (!k) throw new CCError('CC-PERMISSION', `You can only see your own children (${kids.map(s => s.name).join(', ')}).`);
    return k;
  }
  const marksOf = s => D.marks[s.id] ?? null;
  const ttToday = (s, today) => { const day = DAY[new Date(today + 'T00:00:00Z').getUTCDay()]; return (D.timetable[s.section_id]?.[day] ?? []).map((p, i) => ({ period: i + 1, time: O.O.PERIOD_TIMES?.[i] ?? '', subject: p.subject, teacher: staffName(p.teacher) })); };
  const notesFor = sid => (D.leaveNotes ??= []).filter(n => n.student === sid);

  return {
    analyze: { connector: 'reports.catalogue',
      read(a, ctx) {
        const r = runAnalysis(m, a, { ...ctx, utterance: ctx.utterance });
        return r;
      } },

    my_child_overview: { connector: 'ops.students',
      read(a, ctx) {
        const s = childOf(ctx.user, a.child_ref); const sec = section(s); const today = O.today;
        const mk = marksOf(s); const avg = mk ? Math.round(Object.values(mk).reduce((x, y) => x + y, 0) * 10 / Object.values(mk).length) / 10 : null;
        const best = mk ? Object.entries(mk).sort((x, y) => y[1] - x[1])[0] : null, weak = mk ? Object.entries(mk).sort((x, y) => x[1] - y[1])[0] : null;
        const exams = D.exams.filter(e => e.grade === s.grade && e.date >= today).sort((x, y) => x.date.localeCompare(y.date));
        const absentToday = (D.absences[s.section_id] ?? []).includes(s.id);
        const route = s.route ? O.O.ROUTES?.find(r => r.id === s.route) : null;
        const notes = notesFor(s.id).filter(n => n.to >= today);
        const tiles = [
          { label: 'Attendance', value: `${s.attendance_pct}%`, sub: s.attendance_pct < 75 ? 'Below the 75% required' : 'Term to date', tone: s.attendance_pct < 75 ? 'bad' : s.attendance_pct < 80 ? 'warn' : 'ok' },
          { label: 'Fees due', value: money(s.fee_due_paise), sub: s.fee_due_paise ? 'Term 2 · due 10 Dec 2026' : 'All paid', tone: s.fee_due_paise ? 'warn' : 'ok' },
          { label: 'Last exam average', value: avg != null ? `${avg}%` : '—', sub: avg != null ? `Term 1 · best ${best[0]} ${best[1]}` : 'No marks published yet', tone: avg == null ? 'idle' : avg < 50 ? 'bad' : 'ok' },
          { label: 'Next exam', value: exams[0] ? dateText(exams[0].date) : 'None scheduled', sub: exams[0] ? `${exams[0].name} · ${exams[0].time ?? ''}` : '', tone: exams[0] ? 'info' : 'idle' },
          { label: 'Today', value: absentToday ? 'Marked absent' : notes.some(n => n.from <= today) ? 'On informed leave' : 'In school', sub: `${s.grade}-${s.section} · ${sec?.teacher ?? ''}`, tone: absentToday ? 'warn' : 'ok' },
          { label: 'Transport', value: route ? `Route ${route.id}` : s.route ? `Route ${s.route}` : 'Own transport', sub: route ? `${route.name ?? ''}` : '', tone: 'idle' }];
        const insights = [];
        if (s.attendance_pct < 75) insights.push(`${s.name.split(' ')[0]}'s attendance is ${s.attendance_pct}%, under the 75% needed to sit the final exams. ${Math.ceil((75 - s.attendance_pct) * 1.2)} more days of regular attendance would bring it back above 75%.`);
        else if (s.attendance_pct < 80) insights.push(`Attendance is ${s.attendance_pct}%: just above the 75% requirement, so please avoid further absences.`);
        if (weak && weak[1] < 50) insights.push(`${weak[0]} needs attention (${weak[1]} in Term 1). You can ask the class teacher for extra practice.`);
        if (s.fee_due_paise) insights.push(`${money(s.fee_due_paise)} of Term 2 fees is due by 10 Dec 2026. Ask “send me a payment link” or pay at the office.`);
        if (exams[0]) insights.push(`Next: ${exams[0].name} on ${dateText(exams[0].date)}.`);
        const focus = a.focus ?? 'all';
        const head = { attendance: [`${s.name}'s attendance`, `${s.attendance_pct}%`], fees: [`${s.name}'s fees due`, money(s.fee_due_paise)], marks: [`${s.name}'s Term 1 average`, avg != null ? `${avg}%` : '—'], exams: [`${s.name}'s next exam`, exams[0] ? `${exams[0].name} · ${dateText(exams[0].date)}` : 'None scheduled'], timetable: [`${s.name}'s timetable today`, `${ttToday(s, today).length} periods`], transport: [`${s.name}'s transport`, route ? `Route ${route.id}` : 'Own transport'], all: [`How ${s.name.split(' ')[0]} is doing`, `${s.grade}-${s.section} · ${campusName(s.campus)}`] }[focus];
        const tables = focus === 'timetable' ? { columns: ['period', 'time', 'subject', 'teacher'], table: ttToday(s, today) }
          : focus === 'marks' || (focus === 'all' && mk) ? { columns: ['subject', 'marks', 'result'], table: Object.entries(mk ?? {}).map(([k, v]) => ({ subject: k, marks: v, result: v >= 75 ? 'Very good' : v >= 50 ? 'Good' : v >= 35 ? 'Needs practice' : 'Below pass mark' })) }
          : focus === 'exams' ? { columns: ['exam', 'date', 'time'], table: exams.map(e => ({ exam: e.name, date: dateText(e.date), time: e.time ?? '' })) } : { columns: [], table: [] };
        return { kind: 'CHILD', headline: { label: head[0], display: head[1] }, summary: focus === 'all' ? `${s.name} (${s.grade}-${s.section}, ${campusName(s.campus)}): attendance ${s.attendance_pct}%${s.attendance_pct < 75 ? ' (below 75%)' : ''}, ${s.fee_due_paise ? `${money(s.fee_due_paise)} fees due` : 'fees all paid'}, ${avg != null ? `Term 1 average ${avg}%` : 'no exam marks published yet'}${exams[0] ? `; next exam ${dateText(exams[0].date)}` : ''}.` : focus === 'marks' && avg == null ? `No exam marks have been published for ${s.name} yet.` : `${head[0]}: ${head[1]}.`,
          tiles, insights, child: { name: s.name, class: `${s.grade}-${s.section}`, adm_no: s.adm_no, teacher: sec?.teacher }, ...tables,
          lineage: { source: 'Student register · attendance · exams · fees (own child only)', filters: {}, as_of: ctx.clock.iso() },
          follow_ups: ['Fee statement', s.fee_due_paise ? 'Send me a payment link' : 'Today’s timetable', `${s.name.split(' ')[0]} will be absent tomorrow`] };
      } },

    child_fee_statement: { connector: 'ops.fees',
      read(a, ctx) {
        const s = childOf(ctx.user, a.child_ref);
        const paid = D.receipts.filter(r => r.student === s.id && !r.cancelled).sort((x, y) => x.date.localeCompare(y.date));
        const conc = (D.concessions ?? []).filter(c => c.student === s.id && c.status === 'APPROVED');
        const paidSum = paid.reduce((x, r) => x + r.amount_paise, 0);
        const rows = [...paid.map(r => ({ date: r.date, particulars: `${r.head} · ${r.mode}`, ref: r.no, charged: null, paid: r.amount_paise })), { date: '2026-12-10', particulars: 'Term 2 balance due', ref: '—', charged: s.fee_due_paise, paid: null }];
        const spec = { kind: 'record', title: 'FEE STATEMENT', subtitle: `${s.name} · ${s.grade}-${s.section} · ${s.adm_no}`, number: `FS/${s.adm_no.replace(/\W/g, '')}/2026-27`, date: O.today,
          meta: [['Student', s.name], ['Class', `${s.grade}-${s.section}`], ['Parent', s.guardian.name], ['Campus', campusName(s.campus)], ['Paid this year', money(paidSum)], ['Balance due', money(s.fee_due_paise)]],
          sections: [{ type: 'table', columns: [{ key: 'date', label: 'Date', type: 'date' }, { key: 'particulars', label: 'Particulars', type: 'text' }, { key: 'ref', label: 'Receipt / ref.', type: 'text' }, { key: 'charged', label: 'Due', type: 'money' }, { key: 'paid', label: 'Paid', type: 'money' }], rows, totals: { charged: s.fee_due_paise, paid: paidSum } },
            { type: 'amount', paise: s.fee_due_paise, words: s.fee_due_paise ? `Balance due: ${amountWords(s.fee_due_paise)}` : 'Nothing is due. Thank you.' },
            ...(conc.length ? [{ type: 'list', title: 'Concessions', items: conc.map(c => `${c.category ?? 'Concession'} ${c.pct ?? ''}%`) }] : [])],
          notes: ['Receipts issued through the school office or online appear here. For any difference, please contact the accounts office.'], provenance: { source: 'Fee Collection · own child only', as_of: ctx.clock.iso() } };
        return { kind: 'STATEMENT', headline: { label: `Fee statement · ${s.name}`, display: s.fee_due_paise ? `${money(s.fee_due_paise)} due` : 'All paid' }, summary: `${paid.length} payment${paid.length === 1 ? '' : 's'} recorded this year (${money(paidSum)}). ${s.fee_due_paise ? `${money(s.fee_due_paise)} is due by 10 Dec 2026.` : 'Nothing is due.'}`,
          columns: ['date', 'particulars', 'ref', 'charged', 'paid'], table: rows.map(r => ({ date: dateText(r.date), particulars: r.particulars, ref: r.ref, charged: r.charged == null ? '—' : money(r.charged), paid: r.paid == null ? '—' : money(r.paid) })), spec,
          lineage: { source: 'Fee Collection', filters: {}, as_of: ctx.clock.iso() }, follow_ups: ['Download as PDF', s.fee_due_paise ? 'Send me a payment link' : 'How is my child doing?'] };
      } },

    request_child_leave: { connector: 'ops.students',
      resolve(a, ctx) {
        const s = childOf(ctx.user, a.child_ref); const from = a.from ?? addDays(O.today, 1); const to = a.to && a.to >= from ? a.to : from;
        return { ...a, student_id: s.id, from, to, campus_id: s.campus, label: `Leave note · ${s.name}` };
      },
      applyEdits(a, e) { return { ...a, ...e }; },
      preview(a, ctx) {
        const s = D.register.find(x => x.id === a.student_id); const sec = section(s);
        const days = Math.round((Date.parse(a.to) - Date.parse(a.from)) / 864e5) + 1;
        const exams = D.exams.filter(e => e.grade === s.grade && e.date >= a.from && e.date <= a.to);
        const errors = [], warnings = [];
        if (a.from < O.today) errors.push('Leave can be informed for today or later. For past days, please write to the class teacher.');
        if (days > 7) warnings.push('More than a week: the school may ask for a medical certificate.');
        if (exams.length) warnings.push(`${exams.map(e => `${e.name} on ${dateText(e.date)}`).join(', ')} falls in these dates. Please speak to the class teacher about a re-test.`);
        if (s.attendance_pct - days * 0.8 < 75) warnings.push(`Attendance is ${s.attendance_pct}%; these ${days} day${days === 1 ? '' : 's'} may take it under the required 75%.`);
        const body = `Dear ${sec?.teacher ?? 'Class Teacher'},\n\nThis is to inform you that ${s.name} of ${s.grade}-${s.section} will not be able to attend school ${days === 1 ? `on ${dateText(a.from)}` : `from ${dateText(a.from)} to ${dateText(a.to)}`}${a.reason ? ` because of ${a.reason.replace(/^(due to|because of)\s+/i, '')}` : ''}. Kindly grant leave.\n\nThank you,\n${ctx.user.name}`;
        return { model: { type: 'ops', title: `Leave note for ${s.name}`, sub: `${s.grade}-${s.section} · to ${sec?.teacher ?? 'class teacher'}`, fields: ['from', 'to', 'reason'], labels: { from: 'From', to: 'To', reason: 'Reason' }, from: a.from, to: a.to, reason: a.reason ?? '', days, note: body, campus_id: s.campus },
          checks: { valid: !errors.length, errors, warnings, effects: [`Sent to ${sec?.teacher ?? 'the class teacher'} in LearnX`, `Attendance for ${days === 1 ? dateText(a.from) : `${dateText(a.from)} – ${dateText(a.to)}`} shows “informed leave”`] } };
      },
      execute(a, ctx) {
        const s = D.register.find(x => x.id === a.student_id); const no = `LN/2026-27/${String((D.leaveNotes ??= []).length + 101).padStart(5, '0')}`;
        D.leaveNotes.push({ no, student: s.id, section_id: s.section_id, from: a.from, to: a.to, reason: a.reason ?? '', by: ctx.user.name, at: ctx.clock.iso(), status: 'INFORMED' }); m.db.writes++;
        return { records: [{ entity: 'leave_note', id: no, label: no }], effects: [`${no} sent to ${section(s)?.teacher ?? 'the class teacher'}`, `${s.name}: informed leave ${a.from === a.to ? dateText(a.from) : `${dateText(a.from)} – ${dateText(a.to)}`}`] };
      },
      verify(res) { return D.leaveNotes.some(n => n.no === res.records[0].id); },
      undo(res) { const n = D.leaveNotes.find(x => x.no === res.records[0].id); n.status = 'WITHDRAWN'; D.leaveNotes.splice(D.leaveNotes.indexOf(n), 1); return { effects: [`${n.no} withdrawn`] }; } },

    my_class_today: { connector: 'ops.students',
      read(a, ctx) {
        const me = D.staff.find(s => s.name === ctx.user.name);
        const secId = a.section_ref ? String(a.section_ref).replace(/class\s*|\s|-/gi, '').toUpperCase() : O.O.SECTIONS.find(x => x.teacher === ctx.user.name)?.id ?? me?.sections?.[0];
        const sec = O.O.SECTIONS.find(x => x.id === secId); if (!sec) throw new CCError('CC-VALIDATION', 'Which class? For example “9A”.', { field: 'section_ref' });
        if (!ctx.user.roles.some(r => ['SUPER_ADMIN', 'PRINCIPAL', 'OFFICE_ADMIN'].includes(r)) && !(me?.sections ?? []).includes(secId)) throw new CCError('CC-PERMISSION', `You don't teach ${secId}.`);
        const kids = D.register.filter(s => s.section_id === secId); const today = O.today;
        const marked = !O.unmarkedSections([sec.campus]).some(x => (x.id ?? x) === secId);
        const absent = marked ? (D.absences[secId] ?? []).map(id => kids.find(k => k.id === id)).filter(Boolean) : [];
        const informed = (D.leaveNotes ?? []).filter(n => n.section_id === secId && n.from <= addDays(today, 7) && n.to >= today);
        const low = kids.filter(k => k.attendance_pct < 75).sort((x, y) => x.attendance_pct - y.attendance_pct);
        const day = DAY[new Date(today + 'T00:00:00Z').getUTCDay()];
        const mine = []; for (const [sid, days] of Object.entries(D.timetable)) (days[day] ?? []).forEach((p, i) => { if (me && p.teacher === me.id) mine.push({ period: i + 1, time: O.O.PERIOD_TIMES?.[i] ?? '', class: sid, subject: p.subject }); });
        mine.sort((x, y) => x.period - y.period);
        const tiles = [{ label: 'On roll', value: String(kids.length), sub: `${sec.grade}-${sec.section} · ${sec.room}`, tone: 'idle' }, { label: 'Attendance today', value: marked ? `${kids.length - absent.length} present` : 'Not marked yet', sub: marked ? `${absent.length} absent` : 'Mark it now: “mark attendance for 9A”', tone: marked ? 'ok' : 'warn' },
          { label: 'Below 75%', value: String(low.length), sub: low.slice(0, 2).map(k => k.name.split(' ')[0]).join(', '), tone: low.length ? 'warn' : 'ok' }, { label: 'Leave notes', value: String(informed.length), sub: informed[0] ? `${D.register.find(k => k.id === informed[0].student)?.name} · ${dateText(informed[0].from)}` : 'None this week', tone: informed.length ? 'info' : 'idle' },
          { label: 'My periods today', value: String(mine.length), sub: mine[0] ? `First: P${mine[0].period} ${mine[0].class}` : '', tone: 'idle' }];
        const insights = [!marked ? `${secId} attendance is not marked yet: ask “mark attendance for ${secId}, all present except …”.` : null, low.length ? `${low.length} student${low.length === 1 ? '' : 's'} below 75%: ${low.slice(0, 4).map(k => `${k.name} (${k.attendance_pct}%)`).join(', ')}.` : null,
          informed.length ? `Parents informed leave: ${informed.map(n => `${D.register.find(k => k.id === n.student)?.name} ${n.from === n.to ? dateText(n.from) : `${dateText(n.from)}–${dateText(n.to)}`}${n.reason ? ` (${n.reason})` : ''}`).join('; ')}.` : null].filter(Boolean);
        return { kind: 'CLASS', headline: { label: `${secId} today · ${dateText(today)}`, display: marked ? `${kids.length - absent.length}/${kids.length} present` : 'Attendance not marked' }, summary: `${secId}: ${kids.length} on roll; ${marked ? `${absent.length} absent` : 'attendance not marked yet'}; ${low.length} below 75%; ${informed.length} leave note${informed.length === 1 ? '' : 's'} from parents.`,
          tiles, insights, columns: ['period', 'time', 'class', 'subject'], table: mine, lineage: { source: 'Attendance · timetable · parent leave notes', filters: { section: secId }, as_of: ctx.clock.iso() },
          follow_ups: [marked ? 'Inform parents of today’s absentees' : `Mark attendance for ${secId}`, 'Students below 75% attendance this term'] };
      } },
  };
}
export { insightsForSpec };
