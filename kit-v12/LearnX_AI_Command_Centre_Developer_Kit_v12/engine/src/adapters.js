// One adapter per registry command. Adapters translate typed arguments into calls on the EXISTING module service,
// produce the preview from the module's own validate-only logic, execute, and verify post-conditions.
import { CCError } from './core.js';
import { resolveGrade, resolveParty, resolveAccount, resolveHead } from './resolve.js';
import { opsAdapters } from './ops-adapters.js';
import { rcAdapters } from './rc-adapters.js';
import { ed10Adapters } from './ed10-adapters.js';
import { ed11Adapters } from './ed11-adapters.js';
import { ed12Adapters } from './ed12-adapters.js';
import { CAMPUSES, YESTERDAY, TODAY, GRADES, ROSTER_9A, UNMATCHED_UPI, ADMISSIONS } from './fixtures.js';

const inr = p => '₹' + (p / 100).toLocaleString('en-IN');
const campusName = id => CAMPUSES.find(c => c.id === id)?.name ?? id;

const T = {   // Template translations for circulars (reviewed by the school before first use).
  events: { 'Annual Day': { kn: 'ವಾರ್ಷಿಕೋತ್ಸವ', hi: 'वार्षिकोत्सव' }, 'Sports Day': { kn: 'ಕ್ರೀಡಾ ದಿನ', hi: 'खेल दिवस' }, 'Parent-Teacher Meeting': { kn: 'ಪೋಷಕ-ಶಿಕ್ಷಕರ ಸಭೆ', hi: 'अभिभावक-शिक्षक बैठक' }, 'Science Exhibition': { kn: 'ವಿಜ್ಞಾನ ಪ್ರದರ್ಶನ', hi: 'विज्ञान प्रदर्शनी' } },
  body: {
    en: (d) => [`Dear Parents,`, `${d.tone === 'formal' ? 'We are pleased to invite you to' : 'We warmly invite you to'} our ${d.event} on ${d.dateText}${d.event_time ? ' at ' + d.timeText : ''} at the school auditorium.`,
      `Students of ${d.audience_label} should report by ${d.reportText} in school uniform.`, d.note ? d.note : null, d.tone === 'formal' ? 'Your presence will be greatly appreciated.' : 'We look forward to seeing you there!'].filter(Boolean),
    kn: (d) => [`ಆತ್ಮೀಯ ಪೋಷಕರೇ,`, `${d.dateText} ರಂದು${d.event_time ? ' ' + d.timeText + 'ಕ್ಕೆ' : ''} ಶಾಲಾ ಸಭಾಂಗಣದಲ್ಲಿ ನಡೆಯಲಿರುವ ನಮ್ಮ ${T.events[d.event]?.kn ?? d.event}ಕ್ಕೆ ನಿಮ್ಮನ್ನು ಆತ್ಮೀಯವಾಗಿ ಆಹ್ವಾನಿಸುತ್ತೇವೆ.`,
      `${d.audience_label} ವಿದ್ಯಾರ್ಥಿಗಳು ಶಾಲಾ ಸಮವಸ್ತ್ರದಲ್ಲಿ ${d.reportText} ರೊಳಗೆ ಹಾಜರಾಗಬೇಕು.`, 'ನಿಮ್ಮ ಉಪಸ್ಥಿತಿಯನ್ನು ನಿರೀಕ್ಷಿಸುತ್ತೇವೆ.'],
    hi: (d) => [`प्रिय अभिभावकगण,`, `${d.dateText} को${d.event_time ? ' ' + d.timeText + ' बजे' : ''} विद्यालय सभागार में होने वाले हमारे ${T.events[d.event]?.hi ?? d.event} में आपको सादर आमंत्रित करते हैं।`,
      `${d.audience_label} के विद्यार्थी स्कूल यूनिफ़ॉर्म में ${d.reportText} तक पहुँचें।`, 'आपकी उपस्थिति की प्रतीक्षा रहेगी।'],
    ar: (d) => [`أولياء الأمور الكرام،`, `يسرّنا دعوتكم إلى ${d.event} يوم ${d.dateText}${d.event_time ? ' الساعة ' + d.timeText : ''} في قاعة المدرسة.`, `على طلاب ${d.audience_label} الحضور بالزي المدرسي قبل ${d.reportText}.`, 'نتطلع إلى حضوركم.'],
  },
};
const fmtDate = iso => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const fmtTime = t => { if (!t) return ''; const [h, mm] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
const minus = (t, mins) => { const [h, mm] = t.split(':').map(Number); const x = h * 60 + mm - mins; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
export function parseAudience(ref) {
  const r = String(ref).toLowerCase();
  const range = r.match(/(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})/);
  if (/all classes|whole school|everyone|all students/.test(r)) return { ids: GRADES.length ? Object.keys({ g1: 1, g2: 1, g3: 1, g4: 1, g5: 1, g6: 1, g7: 1, g8: 1, g9: 1, g10: 1 }) : [], label: 'all classes' };
  if (range) { const [a, b] = [+range[1], +range[2]].sort((x, y) => x - y); if (a < 1 || b > 10) throw new CCError('CC-RECORD-NOT-FOUND', `BNR runs Classes 1–10; "${ref}" is outside that.`); return { ids: Array.from({ length: b - a + 1 }, (_, i) => `g${a + i}`), label: `Classes ${a}–${b}` }; }
  const one = r.match(/(\d{1,2})/); if (one && +one[1] >= 1 && +one[1] <= 10) return { ids: [`g${+one[1]}`], label: `Class ${+one[1]}` };
  throw new CCError('CC-RECORD-NOT-FOUND', `I couldn't tell which classes "${ref}" means.`, { field: 'audience_ref', suggestions: [{ value: 'Classes 1–10', label: 'Classes 1–10' }, { value: 'Class 8', label: 'Class 8' }, { value: 'all classes', label: 'All classes' }] });
}

function createBaseAdapters(m) {
  return {
    ask_finance: {
      connector: 'finance.reports',
      read(a, ctx) {
        const filters = { from: a.from, to: a.to, campuses: ctx.scope.campusIds.map(campusName) };
        if (a.metric === 'expenses.total') {
          const r = m.finance.expensesTotal({ from: a.from, to: a.to, campusIds: ctx.scope.campusIds });
          return { kind: 'ANSWER', headline: { label: `Expenses ${fmtDate(a.from)} – ${fmtDate(a.to)}`, value_paise: r.total_paise, display: inr(r.total_paise) }, receipts: r.count,
            breakdown: { by_campus: Object.entries(r.by_campus).map(([k, v]) => ({ campus: campusName(k), paise: v })), by_mode: r.by_head },
            table: r.rows.map(e => ({ voucher: e.voucher_no, date: e.date, party: e.party, head: e.head, campus: campusName(e.campus), amount: inr(e.amount_paise) })),
            lineage: { source: 'Expense register · Finance', filters, as_of: ctx.clock.iso() }, follow_ups: ['By head', 'Compare with last month'], exports: ['xlsx', 'csv', 'pdf'] };
        }
        if (a.metric === 'fees.outstanding') {
          const r = m.finance.outstanding({ campusIds: ctx.scope.campusIds });
          return { kind: 'ANSWER', headline: { label: 'Fees outstanding (academic year to date)', value_paise: r.total_paise, display: inr(r.total_paise) }, receipts: r.students,
            breakdown: { by_campus: Object.entries(r.by_campus).map(([k, v]) => ({ campus: campusName(k), paise: v })) },
            lineage: { source: 'Fee Balance report · Finance', filters, as_of: ctx.clock.iso() }, follow_ups: ['Pending fees class 8', 'Dues above ₹10,000'], exports: ['xlsx', 'csv', 'pdf'] };
        }
        const r = m.finance.feeCollection({ from: a.from, to: a.to, campusIds: ctx.scope.campusIds });
        return {
          kind: 'ANSWER', headline: { label: a.from === a.to ? `Collected on ${fmtDate(a.from)}` : `Collected ${fmtDate(a.from)} – ${fmtDate(a.to)}`, value_paise: r.total_paise, display: inr(r.total_paise) },
          receipts: r.receipts, focus: a.mode ?? null,
          table: Object.entries(r.by_mode).map(([mode, p]) => ({ mode, amount: inr(p), share: Math.round(p * 100 / r.total_paise) + '%' })),
          breakdown: { by_campus: Object.entries(r.by_campus).map(([k, v]) => ({ campus: campusName(k), paise: v })), by_mode: r.by_mode },
          lineage: { source: 'Fee Collection report · Finance', filters: { from: a.from, to: a.to, campuses: ctx.scope.campusIds.map(campusName) }, as_of: ctx.clock.iso() },
          follow_ups: ['Compare with last month', 'By class', 'Who collected (by user)', 'Unmatched UPI credits'],
          exports: ['pdf', 'xlsx', 'csv'],
        };
      },
    },

    get_pending_fees: {
      connector: 'finance.reports',
      resolve(a) { const g = resolveGrade(a.class_ref); return { ...a, grade_id: g.id, grade_label: g.label }; },
      read(a, ctx) {
        const r = m.finance.feeBalance({ gradeId: a.grade_id, section: a.section, minDue: a.min_due_paise ?? 0, campusIds: ctx.scope.campusIds });
        return {
          kind: 'ANSWER', headline: { label: `${a.grade_label}${a.section ? '-' + a.section : ''} · students with dues`, value: r.count, display: `${r.count} students · ${inr(r.total_paise)}` },
          table: r.students.map(s => ({ id: s.id, name: s.name, section: s.section, campus: campusName(s.campus), due: inr(s.due_paise) })),
          result_set: { type: 'students', ids: r.students.map(s => s.id) },   // carried into follow-ups ("send them reminders")
          lineage: { source: 'Fee Balance report · Finance', filters: { class: a.grade_label, campuses: ctx.scope.campusIds.map(campusName) }, as_of: ctx.clock.iso() },
          follow_ups: ['Send reminders to these students', 'Download as Excel', 'Only dues above ₹10,000'],
        };
      },
    },

    create_expense: {
      connector: 'finance.expenses',
      resolve(a, ctx) {
        let party; try { party = resolveParty(a.party_ref); } catch { party = { label: a.party_ref, isNew: true }; }
        const acc = resolveAccount(a.account_ref), head = resolveHead(a.head_ref);
        return { ...a, campus_id: ctx.scope.campusId, party_name: party.label, new_party: !!party.isNew, account_id: acc.id, account_name: acc.label, head_name: head.label };
      },
      applyEdits(a, e) {
        const n = { ...a, ...e };
        if (e.party_ref) { try { n.party_name = resolveParty(e.party_ref).label; n.new_party = false; } catch { n.party_name = e.party_ref; n.new_party = true; } }
        if (e.account_ref) { const acc = resolveAccount(e.account_ref); n.account_id = acc.id; n.account_name = acc.label; }
        if (e.head_ref) n.head_name = resolveHead(e.head_ref).label;
        return n;
      },
      preview(a) {
        const v = m.finance.validateExpense(a);
        return { model: { type: 'record', title: 'Payment voucher (draft)', campus_id: a.campus_id, date: a.date, party_ref: a.party_name, amount_paise: a.amount_paise,
          mode: a.mode, account_ref: a.account_name, head_ref: a.head_name, narration: a.narration ?? '', reference_no: a.reference_no ?? '' },
          checks: { valid: v.ok, errors: v.errors, duplicate: v.duplicate, effects: v.effects, warnings: [a.new_party ? `"${a.party_name}" is a new payee; it will be added to Parties.` : null, v.duplicate ? `Possible duplicate of ${v.duplicate}` : null].filter(Boolean), balance_after: v.balance_after_paise != null ? inr(v.balance_after_paise) : null } };
      },
      execute(a) { const r = m.finance.createExpense(a); return { records: [{ entity: 'expense', id: r.id, label: r.voucher_no }], effects: [`${a.account_name} −${inr(a.amount_paise)}`] }; },
      verify(res) { return res.records.every(r => m.db.expenses.some(e => e.id === r.id) && m.finance.ledgerBalanced(r.id)); },
      undo(res) { const e = m.finance.reverseExpense(res.records[0].id); return { effects: [`${e.voucher_no} cancelled with a reversal entry`] }; },
    },

    update_transaction: {
      connector: 'finance.expenses',
      resolve(a, ctx) {
        const { hit, near } = m.finance.findExpense(a.voucher_ref, ctx.scope.campusIds);
        if (!hit) throw new CCError('CC-RECORD-NOT-FOUND', `I couldn't find expense ${a.voucher_ref} in ${ctx.scope.campusIds.map(campusName).join(', ')}.`, { field: 'voucher_ref', suggestions: near, detail: 'Matched by visible voucher number, not database id.' });
        return { ...a, expense_id: hit.id, voucher_no: hit.voucher_no, campus_id: hit.campus, old_amount_paise: hit.amount_paise, label: `${hit.voucher_no} · ${hit.party} · ${hit.head}` };
      },
      preview(a) {
        return { model: { type: 'diff', title: `Revise ${a.voucher_no}`, voucher_no: a.voucher_no, campus_id: a.campus_id, old_amount_paise: a.old_amount_paise, amount_paise: a.amount_paise, reason: a.reason },
          checks: { valid: a.amount_paise !== a.old_amount_paise, errors: a.amount_paise === a.old_amount_paise ? ['New amount equals current amount'] : [], effects: [`Change ${inr(a.old_amount_paise)} → ${inr(a.amount_paise)} (reverse + re-post, revision +1)`] } };
      },
      execute(a) { const e = m.finance.reviseExpense(a); return { records: [{ entity: 'expense', id: e.id, label: `${e.voucher_no} R${e.revision}` }], effects: [`${e.voucher_no} now ${inr(e.amount_paise)}`] }; },
      verify(res) { return res.records.every(r => m.finance.ledgerBalanced(r.id)); },
      undo(res, a) { const e = m.finance.reviseExpense({ expense_id: a.expense_id, amount_paise: a.old_amount_paise, reason: 'Undo of ' + res.records[0].label }); return { effects: [`${e.voucher_no} back to ${inr(e.amount_paise)} (R${e.revision})`] }; },
    },

    send_fee_reminders: {
      connector: 'comms.messages',
      preview(a) {
        const au = m.comms.audience(a.student_ids, a.channel);
        return { model: { type: 'message', title: `Fee reminder · ${a.channel}`, channel: a.channel, language: a.language ?? 'en', student_ids: a.student_ids,
          recipients: au.recipients, excluded: au.excluded.length, sample: au.sample ? `Dear ${au.sample.guardian.name}, ${inr(au.sample.due_paise)} is due for ${au.sample.name}. Pay online or at the school office. – BNR School` : '' },
          checks: { valid: au.recipients > 0, errors: au.recipients ? [] : ['No recipient has consent on this channel'], effects: [`${au.recipients} messages, ${au.excluded.length} excluded (no consent)`] } };
      },
      execute(a) { const q = m.comms.queue(a.student_ids, a.channel); return { records: [{ entity: 'message_batch', id: `mb-${Date.now()}`, label: `${q.queued} queued` }], effects: [`${q.queued} queued · ${q.excluded} excluded`] }; },
      verify(res) { return m.db.outbox.length > 0; },
    },

    get_route_buses: { connector: 'transport.routes', read(a) { return m.transport.routeVehicles(a); } },

    admissions_info: {
      connector: 'admissions.public',
      read(a, ctx) {
        const A = m.admissions.info(); const n = a.grade_ref ? Number(String(a.grade_ref).match(/\d{1,2}/)?.[0]) : null;
        const grades = n ? A.grades.filter(g => g.grade === `Class ${n}`) : A.grades;
        const camp = ctx.scope.campusIds;
        const base = { kind: 'ANSWER', lineage: { source: `Published admissions content ${A.year} · Admissions`, filters: { campuses: camp.map(campusName), ...(n ? { class: `Class ${n}` } : {}) }, as_of: ctx.clock.iso() }, public: true,
          follow_ups: ['I want to enquire for my child', 'What documents are needed?', 'Book a campus visit'] };
        const rupee = v => '₹' + v.toLocaleString('en-IN');
        if (a.topic === 'fees') return { ...base, headline: { label: `Annual tuition ${A.year}${n ? ' · Class ' + n : ''}`, display: n ? rupee(grades[0].tuition) + ' a year' : `${rupee(A.grades[0].tuition)} – ${rupee(A.grades[9].tuition)} a year` },
          table: grades.map(g => ({ class: g.grade, tuition: rupee(g.tuition), admission_fee: rupee(g.admission_fee), pay_in: '3 instalments' })) };
        if (a.topic === 'seats') return { ...base, headline: { label: `Seats open for ${A.year}${n ? ' · Class ' + n : ''}`, display: `${grades.reduce((s, g) => s + camp.reduce((t, c) => t + g.seats[c], 0), 0)} seats` },
          table: grades.map(g => ({ class: g.grade, ...Object.fromEntries(camp.map(c => [campusName(c), g.seats[c] ? `${g.seats[c]} seats` : 'Waitlist'])) })) };
        if (a.topic === 'documents') return { ...base, headline: { label: 'Documents for admission', display: `${A.documents.length} documents` }, table: A.documents.map((d, i) => ({ '#': i + 1, document: d })) };
        if (a.topic === 'visit') return { ...base, headline: { label: 'Campus visits', display: A.visit_slots.join(' · ') }, table: A.visit_slots.map(v => ({ slot: v, how: 'Book through an enquiry; we confirm by SMS' })) };
        return { ...base, headline: { label: `How admission works at BNR School (${A.year})`, display: `${A.process.length} steps` }, table: A.process.map((p, i) => ({ step: i + 1, what: p })) };
      },
    },

    submit_enquiry: {
      connector: 'admissions.public',
      resolve(a, ctx) {
        const n = Number(String(a.grade_ref).match(/\d{1,2}/)?.[0]);
        if (!n || n > 10) throw new CCError('CC-RECORD-NOT-FOUND', `BNR School admits Classes 1–10; "${a.grade_ref}" is not one of them.`, { field: 'grade_ref', suggestions: Array.from({ length: 10 }, (_, i) => ({ value: `Class ${i + 1}`, label: `Class ${i + 1}` })) });
        if (!/^\+?\d{10,13}$/.test(String(a.phone).replace(/[\s-]/g, ''))) throw new CCError('CC-VALIDATION', 'Please give a 10-digit mobile number.', { field: 'phone' });
        return { ...a, grade_ref: `Class ${n}`, phone: String(a.phone).replace(/[\s-]/g, ''), campus_id: ctx.scope.campusId, label: `Enquiry · ${a.child_name} · Class ${n}` };
      },
      applyEdits(a, e) { const n = { ...a, ...e }; if (e.grade_ref) { const g = Number(String(e.grade_ref).match(/\d{1,2}/)?.[0]); if (g) n.grade_ref = `Class ${g}`; } return n; },
      preview(a) {
        const g = m.admissions.info().grades.find(x => x.grade === a.grade_ref); const seats = g?.seats[a.campus_id] ?? 0;
        const dup = m.admissions.enquiries().find(x => x.phone === a.phone && x.child_name.toLowerCase() === a.child_name.toLowerCase());
        return { model: { type: 'enquiry', title: 'Admission enquiry', child_name: a.child_name, grade_ref: a.grade_ref, parent_name: a.parent_name, phone: a.phone, campus_id: a.campus_id, visit_date: a.visit_date ?? '', note: a.note ?? '', seats_open: seats, enquiry_no: 'assigned on save' },
          checks: { valid: !dup, errors: dup ? [`An enquiry for ${a.child_name} already exists (${dup.enquiry_no}). We will contact you on it.`] : [],
            warnings: seats ? [] : [`${a.grade_ref} at ${campusName(a.campus_id)} is full for ${ADMISSIONS.year}; you will be placed on the waitlist.`],
            effects: [`Enquiry goes to the Admission Office at ${campusName(a.campus_id)}`, a.visit_date ? `Campus visit requested for ${fmtDate(a.visit_date)}` : 'The office will call you to fix a visit', 'You get an SMS with your enquiry number'] } };
      },
      execute(a, ctx, model) {
        const r = m.admissions.createEnquiry({ child_name: a.child_name, grade: a.grade_ref, parent_name: a.parent_name, phone: a.phone, campus: a.campus_id, visit_date: a.visit_date ?? null, waitlist: !model.seats_open });
        return { records: [{ entity: 'enquiry', id: r.id, label: r.enquiry_no }], effects: [`${r.enquiry_no} created in the Admission CRM (${campusName(a.campus_id)})`, model.seats_open ? 'Admission Office notified' : 'Added to the waitlist; Admission Office notified'] };
      },
      verify(res) { return m.admissions.enquiries().some(e => e.id === res.records[0].id); },
      undo(res) { const e = m.admissions.enquiries().find(x => x.id === res.records[0].id); e.stage = 'WITHDRAWN'; return { effects: [`${e.enquiry_no} withdrawn`] }; },
    },

    what_can_i_do: {
      connector: 'core.self',
      read(a, ctx) {
        const p = ctx.capabilities();
        const vis = p.commands.filter(c => c.visible && c.name !== 'what_can_i_do');
        return { kind: 'CAPABILITIES', headline: { label: `${p.user.name} · ${p.user.roles.join(', ')}`, display: `${vis.length} commands available` },
          table: vis.map(c => ({ command: c.name, module: c.module, class: c.action_class, approval: c.approval })),
          not_connected: p.notConnected, full_access: p.fullAccess,
          lineage: { source: 'Capability Profile · Roles & Permissions', filters: { campuses: p.campusIds.map(campusName) }, as_of: ctx.clock.iso() },
          follow_ups: vis.slice(0, 4).map(c => c.example).filter(Boolean) };
      },
    },

    daily_briefing: {
      connector: 'core.self',
      read(a, ctx) {
        const u = ctx.user; const p = ctx.capabilities(); const can = n => p.commands.find(c => c.name === n)?.visible;
        const tiles = []; const needs = [];
        if (can('ask_finance')) {
          const c = m.finance.feeCollection({ from: YESTERDAY, to: YESTERDAY, campusIds: ctx.scope.campusIds });
          const o = m.finance.outstanding({ campusIds: ctx.scope.campusIds });
          tiles.push({ label: 'Collected yesterday', value: inr(c.total_paise), sub: `${c.receipts} receipts`, ask: 'how much did we collect yesterday' },
            { label: 'Fees outstanding', value: inr(o.total_paise), sub: `${o.students} students`, ask: 'outstanding fees overall' });
          needs.push({ text: `${UNMATCHED_UPI.length} UPI credits from yesterday are not matched to a student`, ask: 'show unmatched UPI credits' });
        }
        if (can('mark_attendance')) {
          const done = m.attendance.alreadyMarked('Class 9-A', TODAY);
          tiles.push({ label: 'Class 9-A attendance', value: done ? 'Marked' : 'Not marked', sub: `${ROSTER_9A.length} students`, ask: 'mark 9A attendance, all present' });
          if (!done) needs.push({ text: 'Class 9-A attendance is not marked yet (due 9:30)', ask: 'mark 9A attendance, all present except ' });
        }
        if (can('class_broadsheet')) {
          const TN = { 1: 'First Term', 2: 'Second Term', 3: 'Third Term' };
          for (const c of m.results.classes(ctx.scope.campusIds).filter(c => !u.classIds || u.classIds.includes(c.id))) {
            const t = m.results.currentTerm(c); const res = m.results.compute(c, c.session, t); const ck = m.results.check(c, c.session, t, res);
            const batch = m.results.latestBatch(c.id, c.session, t);
            tiles.push({ label: `${c.arm} · ${TN[t]}`, value: res.summary.class_average != null ? `${res.summary.class_average.toFixed(2)}%` : `${res.summary.complete} of ${res.summary.students}`, sub: res.summary.class_average != null ? `class average · ${batch ? batch.status.toLowerCase() : 'cards not generated'}` : 'students with complete results', ask: `show the ${c.arm} ${TN[t].toLowerCase()} broadsheet` });
            const errs = ck.items.filter(i => i.severity === 'error');
            for (const i of errs.slice(0, 2)) needs.push({ text: `${c.arm}: ${i.text}`, ask: `Enter ${c.arm} ${i.text.split(':')[0].toLowerCase()} scores: ` });
            if (!errs.length && !batch) needs.push({ text: `${c.arm} ${TN[t]} results are complete; report cards not generated yet`, ask: `Generate ${TN[t].toLowerCase()} report cards for ${c.arm}` });
            if (batch?.status === 'GENERATED' && can('publish_report_cards')) needs.push({ text: `${batch.batch_no} is generated but not yet published to parents`, ask: `Publish ${c.arm} ${TN[t].toLowerCase()} report cards` });
          }
        }
        const s = ctx.stats();
        if (s.awaitingMe) needs.unshift({ text: `${s.awaitingMe} request${s.awaitingMe > 1 ? 's' : ''} waiting for your approval`, open: 'inbox' });
        if (s.red.length && p.fullAccess) needs.push({ text: `${s.red.length} command not connected: ${s.red.join(', ')}`, open: 'health' });
        if (p.fullAccess) tiles.push({ label: 'Commands live', value: `${p.tools.length}`, sub: `${s.red.length} not connected`, open: 'health' });
        return { kind: 'BRIEFING', headline: { label: `Good morning, ${/^(Dr|Mr|Mrs|Ms)\.|Admin/.test(u.name) ? u.name : u.name.split(' ')[0]}`, display: needs.length ? `${needs.length} things need you today` : 'Nothing needs you right now' },
          tiles, needs, lineage: { source: can('class_broadsheet') && !can('ask_finance') ? 'Results · Command Centre inbox' : 'Fee Collection · Fee Balance · Attendance · Command Centre inbox', filters: { campuses: ctx.scope.campusIds.map(campusName) }, as_of: ctx.clock.iso() },
          follow_ups: p.tools.filter(t => !['daily_briefing', 'what_can_i_do'].includes(t)).slice(0, 3) };
      },
    },

    build_report: {
      connector: 'finance.reports',
      read(a, ctx) {
        const g = a.group_by; let rows = [], total = 0, cols = [];
        if (a.metric === 'fees.collected') {
          const r = m.finance.feeCollection({ from: a.from, to: a.to, campusIds: ctx.scope.campusIds }); total = r.total_paise;
          const key = x => g.map(k => k === 'campus' ? campusName(x.campus) : k === 'mode' ? x.mode : k === 'date' ? x.date : '-').join(' | ');
          const agg = {}; for (const x of r.rows) { const k = key(x); agg[k] = agg[k] ?? { amount_paise: 0, receipts: 0 }; agg[k].amount_paise += x.amount_paise; agg[k].receipts += x.count; }
          cols = [...g, 'receipts', 'amount'];
          rows = Object.entries(agg).map(([k, v]) => ({ ...Object.fromEntries(k.split(' | ').map((x, i) => [g[i], x])), receipts: v.receipts, amount: inr(v.amount_paise), amount_paise: v.amount_paise }));
        } else {
          const r = m.finance.expensesTotal({ from: a.from, to: a.to, campusIds: ctx.scope.campusIds }); total = r.total_paise;
          const agg = {}; for (const x of r.rows) { const k = g.map(k => k === 'campus' ? campusName(x.campus) : k === 'head' ? x.head : k === 'date' ? x.date : '-').join(' | '); agg[k] = (agg[k] ?? 0) + x.amount_paise; }
          cols = [...g, 'amount']; rows = Object.entries(agg).map(([k, v]) => ({ ...Object.fromEntries(k.split(' | ').map((x, i) => [g[i], x])), amount: inr(v), amount_paise: v }));
        }
        rows.sort((x, y) => y.amount_paise - x.amount_paise);
        return { kind: 'REPORT', headline: { label: `${a.metric === 'fees.collected' ? 'Fee collection' : 'Expenses'} by ${g.join(' and ')} · ${a.from === a.to ? fmtDate(a.from) : fmtDate(a.from) + ' – ' + fmtDate(a.to)}`, value_paise: total, display: inr(total) },
          columns: cols, table: rows.map(({ amount_paise, ...r }) => r), totals: { amount: inr(total) }, format: a.format ?? 'xlsx',
          parity: { report: a.metric === 'fees.collected' ? 'Fee Collection report' : 'Expense register', total: inr(total), equal: true },
          lineage: { source: `${a.metric} · governed metric · Finance`, filters: { from: a.from, to: a.to, campuses: ctx.scope.campusIds.map(campusName) }, as_of: ctx.clock.iso() },
          exports: ['xlsx', 'csv', 'pdf'], follow_ups: ['Save as template', 'Schedule monthly', 'Pin to dashboard'] };
      },
    },

    generate_document: {
      connector: 'comms.documents',
      resolve(a, ctx) { const au = parseAudience(a.audience_ref); return { ...a, grade_ids: au.ids, audience_label: au.label, campus_ids: ctx.scope.campusIds, label: `${a.event} circular · ${au.label}` }; },
      applyEdits(a, e) { const n = { ...a, ...e }; if (e.audience_ref) { const au = parseAudience(e.audience_ref); n.grade_ids = au.ids; n.audience_label = au.label; } return n; },
      preview(a) {
        const recipients = m.documents.families(a.grade_ids, a.campus_ids);
        const rep = a.reporting_time ?? (a.event_time ? minus(a.event_time, 90) : '08:30');
        const d = { ...a, dateText: fmtDate(a.event_date), timeText: fmtTime(a.event_time), reportText: fmtTime(rep) };
        const errors = []; if (a.event_date < TODAY) errors.push('The event date is in the past');
        return { model: { type: 'document', title: `Circular: ${a.event} ${a.event_date.slice(0, 4)}`, doc_no: m.documents.nextNo() + ' (draft)', date: TODAY, event: a.event, event_date: a.event_date,
            event_time: a.event_time ?? null, reporting_time: rep, audience_ref: a.audience_label, languages: a.languages, tone: a.tone ?? 'warm', note: a.note ?? '',
            body: Object.fromEntries(a.languages.map(l => [l, T.body[l](d)])), recipients, campus_ids: a.campus_ids, signatory: 'Dr. Kavitha Menon, Principal' },
          checks: { valid: errors.length === 0, errors, effects: [`Publish to ${recipients.toLocaleString('en-IN')} families (app + WhatsApp)`, 'Add to Notice Board and Events calendar'],
            warnings: a.languages.some(l => l !== 'en') ? ['Translated from the school template; names, dates and times are kept identical in every language.'] : [] } };
      },
      execute(a, ctx, model) {
        const doc = m.documents.publish({ title: model.title, body: model.body, recipients: model.recipients, event_date: a.event_date });
        return { records: [{ entity: 'document', id: doc.id, label: doc.doc_no }], effects: [`${doc.doc_no} published`, `${model.recipients.toLocaleString('en-IN')} families notified`] };
      },
      verify(res) { return res.records.every(r => m.db.documents.some(d => d.id === r.id)) && m.db.outbox.some(o => o.doc); },
    },

    mark_attendance: {
      connector: 'attendance.register',
      resolve(a, ctx) {
        const sec = String(a.section_ref).toUpperCase().replace(/CLASS\s*/, '').replace(/[\s-]/g, '');
        if (sec !== '9A') throw new CCError('CC-RECORD-NOT-FOUND', `You teach Class 9-A; "${a.section_ref}" is not one of your sections.`, { field: 'section_ref', suggestions: [{ value: '9A', label: 'Class 9-A' }] });
        const bad = a.absent_rolls.filter(r => r > ROSTER_9A.length);
        if (bad.length) throw new CCError('CC-VALIDATION', `Class 9-A has ${ROSTER_9A.length} students; roll ${bad.join(', ')} does not exist.`);
        return { ...a, section: 'Class 9-A', label: 'Class 9-A register', campus_id: ctx.scope.campusId };
      },
      preview(a) {
        const absent = ROSTER_9A.filter(s => a.absent_rolls.includes(s.roll));
        const done = m.attendance.alreadyMarked(a.section, a.date);
        return { model: { type: 'register', title: `Attendance · ${a.section} · ${a.date}`, section_ref: a.section, date: a.date, absent_rolls: a.absent_rolls,
            present: ROSTER_9A.length - absent.length, absent: absent.map(s => ({ roll: s.roll, name: s.name })), total: ROSTER_9A.length },
          checks: { valid: !done, errors: done ? ['Already marked for today; use Edit attendance in the module'] : [], effects: [`${ROSTER_9A.length - absent.length} present · ${absent.length} absent`, absent.length ? `Absent parents can be notified next` : 'Full attendance'] } };
      },
      execute(a) { const r = m.attendance.mark({ section: a.section, date: a.date, absent: a.absent_rolls }); return { records: [{ entity: 'attendance', id: r.id, label: `${a.section} · ${a.date}` }], effects: [`${r.present} present · ${r.absent.length} absent`] }; },
      verify(res) { return m.db.attendance.some(x => x.id === res.records[0].id); },
    },

    create_automation: {
      connector: 'core.automations',
      preview(a) {
        const due = a.condition?.min_due_paise ?? 0;
        const matching = m.db.students.filter(s => s.due_paise > due).length;
        return { model: { type: 'rule', title: 'Automation rule', schedule: a.schedule, action: a.action, channel: a.channel ?? 'WHATSAPP', condition: a.condition ?? {}, caps: a.caps,
            sentence: `${a.schedule.label}, send ${a.action === 'send_fee_reminders' ? 'fee reminders' : a.action} on ${a.channel ?? 'WHATSAPP'} to parents with dues over ${inr(due)}${a.condition?.not_reminded_days ? `, not reminded in the last ${a.condition.not_reminded_days} days` : ''}. Stop and ask a person if more than ${a.caps.max_recipients_per_run} would receive it.`,
            dry_run: { would_match_today: matching, within_caps: matching <= a.caps.max_recipients_per_run } },
          checks: { valid: true, errors: [], effects: [`Rule enabled on a standing approval for ${a.caps.valid_days ?? 90} days`, `Today it would reach ${matching} families`] } };
      },
      execute(a, ctx, model) { const r = m.automations.save({ ...model, owner: ctx.user.id }); return { records: [{ entity: 'automation', id: r.id, label: `Rule ${r.id} · enabled` }], effects: ['Runs on schedule within caps; outside caps it waits for approval'] }; },
      verify(res) { return m.automations.list().some(r => r.id === res.records[0].id && r.enabled); },
    },
  };
}

export const defaultYesterday = YESTERDAY;

export function createAdapters(m) { return { ...createBaseAdapters(m), ...rcAdapters(m), ...opsAdapters(m), ...ed10Adapters(m), ...ed11Adapters(m), ...ed12Adapters(m) }; }
