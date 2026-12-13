// LearnX AI Command Centre · ask anything about the school's data.
// "list of students of grade 8th section B", "how many girls in class 9", "staff in the science department with phone numbers",
// "payments above 10000 this month by UPI", "students with fees due in 8-B", "average attendance by section",
// "top 5 students by fees due", "enquiries this week", "teachers who joined after 2020"…
// It reads the words against the school's OWN data (class names, sections, houses, routes, modes, departments …), so new
// fields and values in LearnX are understood without code changes. Read-only; every row passes the role's visibility rules.
import { periodOf } from './cc-understand.js';

/** What can be asked about. Add an entry (or extra field labels) for any other LearnX collection. */
export const ENTITIES = [
  { key: 'attendance', collection: 'attendance', title: 'Attendance records', one: 'record', words: /\b(absent|absentees|present today|on leave|attendance (register|records?|list))\b/, dateField: 'date', defaultToday: true, join: 'studentId',
    columns: ['date', 'student', 'class', 'status', 'parent_phone'], roles: ['super_admin', 'head', 'accountant', 'teacher'] },
  { key: 'students', collection: 'students', title: 'Students', one: 'student', words: /\b(students?|pupils?|children|kids|learners|wards?|boys|girls|admissions? list|class list|roll ?list)\b/, nameField: 'name', dateField: 'admitted',
    columns: ['roll_no', 'name', 'admission_no', 'class', 'gender', 'parent_name', 'parent_phone'], computed: ['fees_due', 'attendance_pct'], sort: [['grade', 1], ['section', 1], ['roll_no', 1]], roles: ['super_admin', 'head', 'accountant', 'teacher', 'parent'] },
  { key: 'classes', collection: 'classes', title: 'Classes', one: 'class', words: /\b(classes|sections|class teachers?|all class(es)?|class strength)\b/, nameField: 'name',
    columns: ['name', 'class_teacher', 'level', 'board', 'strength'], computed: ['strength'], roles: ['super_admin', 'head', 'accountant', 'teacher'] },
  { key: 'staff', collection: 'staff', title: 'Staff', one: 'staff member', words: /\b(staff|teachers?|employees?|faculty|teaching|non-teaching|principal|accountants?|librarians?)\b/, nameField: 'name', dateField: 'joined',
    columns: ['name', 'role', 'department', 'phone', 'email', 'class_teacher_of'], roles: ['super_admin', 'head', 'accountant'] },
  { key: 'payments', collection: 'payments', title: 'Fee payments', one: 'payment', words: /\b(payments?|receipts?|transactions?|fees? (paid|received|collected))\b/, dateField: 'date', amountField: 'amount', join: 'studentId', money: true,
    columns: ['receipt_no', 'student', 'class', 'amount', 'mode', 'date'], roles: ['super_admin', 'head', 'accountant', 'parent'] },
  { key: 'expenses', collection: 'expenses', title: 'Expenses', one: 'voucher', words: /\b(expenses?|vouchers?|spending|purchases?|bills paid)\b/, dateField: 'date', amountField: 'amount', money: true,
    columns: ['voucher_no', 'head', 'vendor', 'amount', 'mode', 'date'], roles: ['super_admin', 'head', 'accountant'] },
  { key: 'enquiries', collection: 'enquiries', title: 'Admission enquiries', one: 'enquiry', words: /\b(enquir(y|ies)|inquir(y|ies)|leads?|applications?|applicants?)\b/, dateField: 'date',
    columns: ['enquiry_no', 'child_name', 'class_wanted', 'phone', 'date', 'status'], roles: ['super_admin', 'head'] },
  { key: 'messages', collection: 'messages', title: 'Messages', one: 'message', words: /\b(messages?|sms|whatsapps?|outbox|notifications? sent)\b/, dateField: 'date', columns: ['date', 'to', 'phone', 'channel', 'status', 'text'], roles: ['super_admin', 'head'] },
];

const LABEL = { roll_no: 'Roll', admission_no: 'Adm. no.', arm: 'Class', class: 'Class', parent_name: 'Parent', parent_phone: 'Parent phone', transport_route: 'Transport', blood_group: 'Blood group', dob: 'Date of birth', fees_due: 'Fees due', attendance_pct: 'Attendance %',
  class_teacher: 'Class teacher', class_teacher_of: 'Class teacher of', receipt_no: 'Receipt', voucher_no: 'Voucher', enquiry_no: 'Enquiry', child_name: 'Child', class_wanted: 'Class wanted', strength: 'Students' };
export const labelOf = k => LABEL[k] ?? String(k).replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
// words that point at a field (for "with phone numbers", "by house", "blood group B+")
const FIELD_WORDS = { phone: /\bphones?( numbers?)?\b|\bmobile|\bcontacts?\b/, parent_phone: /\bparents?'? (phone|mobile|contact)s?|\bphone numbers?|\bcontacts?\b/, parent_name: /\bparents?'?( names?)?\b|\bguardians?\b|\bfathers?\b|\bmothers?\b/, email: /\be-?mails?\b/,
  dob: /\b(date of birth|dob|birthdays?|born)\b/, blood_group: /\bblood( group)?\b/, house: /\bhouses?\b/, transport_route: /\b(transport|bus|routes?|van)\b/, gender: /\bgender|\bboys and girls|\bsex\b/, section: /\bsections?\b|\bdivisions?\b/,
  grade: /\bgrades?\b|\bclass(es)?\b|\bstd\b|\bstandards?\b/, department: /\bdepartments?\b|\bdept\b/, role: /\broles?\b|\bdesignations?\b/, mode: /\b(payment )?modes?\b|\bpaid (by|via)\b|\bmethods?\b/, head: /\bheads?\b|\bcategor(y|ies)\b|\bfor what\b/, vendor: /\bvendors?\b|\bsuppliers?\b/,
  status: /\bstatus\b/, subjects: /\bsubjects?\b/, joined: /\bjoin(ed|ing)?\b/, class_teacher: /\bclass teachers?\b/, fees_due: /\bfees? (due|balance|pending|outstanding)|\bdues\b|\bowes?\b|\bowing\b|\bbalance\b/, attendance_pct: /\battendance\b/, amount: /\bamounts?\b|\bvalue\b/, date: /\bdates?\b|\bdaily\b|\bday[- ]wise\b|\bper day\b/, city: /\bcity\b|\baddress\b/, roll_no: /\broll( no| number)?s?\b/, admission_no: /\badmission (no|number)s?\b/, class_wanted: /\bclass wanted\b/ };
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };
const STOP = new Set(['the', 'and', 'all', 'with', 'for', 'list', 'show', 'give', 'get', 'who', 'are', 'how', 'many', 'much', 'what', 'which', 'this', 'that', 'from', 'class', 'grade', 'section', 'student', 'students', 'staff', 'only', 'today', 'active', 'total', 'name', 'names', 'paid', 'due', 'term', 'one', 'school', 'new', 'out', 'more', 'less', 'details', 'detail', 'number', 'numbers', 'want', 'need', 'please', 'their', 'them', 'those', 'these', 'also', 'same']);
const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = v => new RegExp(`(^|[^a-z0-9])${esc(String(v).toLowerCase())}(e?s)?($|[^a-z0-9+\\-])`);

export function pickEntity(t, allowed) {
  if (/\battendance (below|above|under|less|more|over|of at least|lower|higher)\b|\b(below|above|under|less than|more than) \d+ ?% attendance\b/.test(t)) return ENTITIES.find(e => e.key === 'students');
  const hits = ENTITIES.filter(e => e.words.test(t) && (!allowed || allowed(e)));
  return hits[0] ?? null;   // ENTITIES are ordered by specificity
}

const PAST = /\b(transferred|left|inactive|withdrawn|alumni|former|passed out|tc issued|deleted)\b/;
export async function rowsOf(ent, X, t = '') {
  const vis = new Set((await X.students()).map(s => s.id)); const stu = new Map((await X.store.list('students')).map(s => [s.id, s]));
  let rows;
  if (ent.key === 'students') rows = PAST.test(t) && X.allStudents ? await X.allStudents() : await X.students();
  else rows = await X.store.list(ent.collection);
  if (ent.join === 'studentId') rows = rows.filter(r => vis.has(r.studentId)).map(r => { const s = stu.get(r.studentId) ?? {}; return { ...r, student: s.name, class: s.arm ?? s.classId, grade: s.grade, section: s.section, gender: s.gender, parent_phone: s.parent_phone, house: s.house, roll_no: s.roll_no }; });
  if (ent.key === 'students') rows = rows.map(r => ({ ...r, class: r.arm ?? r.classId }));
  if (ent.key === 'attendance') rows = rows.map(r => ({ ...r, status: { P: 'Present', A: 'Absent', L: 'On leave' }[r.status] ?? r.status }));
  if (ent.key === 'classes' && X.user.role === 'teacher') rows = rows.filter(c => X.user.classIds.includes(c.id));
  return rows;
}

/** Parse the words into a query plan against the actual rows. */
export function planQuery(t, raw, ent, rows, X, base = null) {
  const plan = base ? structuredClone(base) : { entity: ent.key, filters: [], agg: 'list', groupBy: null, sort: null, limit: null, columns: [...ent.columns], period: null };
  const add = f => { plan.filters = plan.filters.filter(x => x.field !== f.field || (f.op !== 'eq' && x.op !== f.op)); plan.filters.push(f); };
  const fields = new Set(rows.slice(0, 50).flatMap(r => Object.keys(r)));
  // class & section ("grade 8th section b", "class viii-b", "8b", "std 8", "jss 1-a", "kg 1 gold")
  if (fields.has('grade')) {
    const grades = [...new Set(rows.map(r => r.grade).filter(Boolean))].map(String); const sections = [...new Set(rows.map(r => r.section).filter(Boolean))].map(String);
    let gHit = null, sHit = null;
    for (const g of grades.sort((a, b) => b.length - a.length)) {
      const n = g.match(/^\d+$/) ? Number(g) : null; const roman = n ? Object.keys(ROMAN).find(k => ROMAN[k] === n) : null;
      const alts = n ? [`${n}(?:st|nd|rd|th)?`, roman].filter(Boolean) : [esc(g.toLowerCase()).replace(/\\? /g, '\\s*')];
      const pre = n ? '(?:grade|class|std\\.?|standard|gr\\.?)\\s*' : '';
      const sec = sections.length ? `(?:\\s*[-/]?\\s*(?:section|sec|div|division)?\\s*(${sections.map(s => esc(s.toLowerCase())).join('|')})\\b)?` : '';
      const res = [new RegExp(`\\b${pre}(?:${alts.join('|')})\\b${sec}`), ...(n ? [new RegExp(`\\b(${n}(?:st|nd|rd|th)|${roman})\\b\\s*(?:grade|class|std|standard)?${sec}`), new RegExp(`\\b${n}\\s*[-/]?\\s*(${sections.map(s => esc(s.toLowerCase())).join('|')})\\b(?!\\d)`)] : [])];
      for (const re of res) { const m = t.match(re); if (m) { gHit = g; if (m[1] && sections.map(s => s.toLowerCase()).includes(m[1])) sHit = sections.find(s => s.toLowerCase() === m[1]); break; } }
      if (gHit) break;
    }
    if (!sHit) { const m = t.match(new RegExp(`\\b(?:section|sec|div|division)\\s*[-:]?\\s*(${sections.map(s => esc(s.toLowerCase())).join('|') || 'zz'})\\b`)); if (m) sHit = sections.find(s => s.toLowerCase() === m[1]); }
    if (gHit) add({ field: 'grade', op: 'eq', value: gHit, label: `Grade ${gHit}`.replace(/^Grade (\D)/, '$1') });
    if (sHit) add({ field: 'section', op: 'eq', value: sHit, label: `Section ${sHit}` });
  }
  // gender words
  if (fields.has('gender')) { if (/\b(girls?|female|daughters?)\b/.test(t) && !/\bboys? and girls?\b|girls? and boys?/.test(t)) add({ field: 'gender', op: 'eq', value: 'Female', label: 'Girls' }); else if (/\b(boys?|male|sons?)\b/.test(t) && !/boys? and girls?/.test(t)) add({ field: 'gender', op: 'eq', value: 'Male', label: 'Boys' }); }
  if (ent.key === 'attendance') { if (/\babsent|absentees\b/.test(t)) add({ field: 'status', op: 'eq', value: 'Absent', label: 'Absent' }); else if (/\bon leave\b/.test(t)) add({ field: 'status', op: 'eq', value: 'On leave', label: 'On leave' }); else if (/\bpresent\b/.test(t)) add({ field: 'status', op: 'eq', value: 'Present', label: 'Present' }); }
  // any other categorical value that appears in the words (house, route, mode, department, role, head, blood group, status, city …)
  const SKIP = new Set(['id', 'name', 'student', 'studentId', 'classId', 'grade', 'section', 'gender', 'phone', 'parent_phone', 'parent_name', 'email', 'date', 'dob', 'joined', 'admitted', 'roll_no', 'admission_no', 'receipt_no', 'voucher_no', 'enquiry_no', 'text', 'note', 'run_no', 'by', 'source', 'arm', 'class', 'to', 'child_name']);
  const usedVals = new Set();
  for (const f of fields) {
    if (SKIP.has(f)) continue; const vals = [...new Set(rows.map(r => r[f]).flatMap(v => Array.isArray(v) ? v : [v]).filter(v => typeof v === 'string' && v.length >= 2))];
    if (!vals.length || vals.length > 80) continue;
    for (const v of vals.sort((a, b) => b.length - a.length)) { const lv = v.toLowerCase(); if (STOP.has(lv) || /^\d+$/.test(lv)) continue;
      if (usedVals.has(lv)) continue; const head = lv.split(/\s*[·(,]\s*/)[0]; const short = lv.split(/[\s·(]+/)[0]; const m = wordRe(lv).test(t) || (head !== lv && head.length >= 4 && wordRe(head).test(t)) || (short.length >= 4 && !STOP.has(short) && vals.filter(x => x.toLowerCase().startsWith(short)).length === 1 && wordRe(short).test(t) && !(ent.nameField && rows.some(r => String(r[ent.nameField]).toLowerCase().split(' ').includes(short))));
      if (m) { usedVals.add(lv); add({ field: f, op: Array.isArray(rows.find(r => r[f] != null)?.[f]) ? 'has' : 'eq', value: v, label: `${labelOf(f)}: ${v}` }); break; } }
  }
  // a person by name (full, or a unique first / last name)
  const nameField = ent.nameField ?? (fields.has('student') ? 'student' : null);
  if (nameField) { const names = [...new Set(rows.map(r => r[nameField]).filter(Boolean))]; const full = names.filter(n => t.includes(n.toLowerCase())).sort((a, b) => b.length - a.length)[0];
    if (full) add({ field: nameField, op: 'eq', value: full, label: full });
    else for (const w of t.split(/[^a-z]+/).filter(w => w.length >= 3 && !STOP.has(w))) { const hit = names.filter(n => n.toLowerCase().split(' ').includes(w)); if (hit.length && hit.length <= 12 && !ent.words.test(w) && !Object.values(FIELD_WORDS).some(re => re.test(w))) { add({ field: nameField, op: 'in', value: hit, label: `${w.replace(/^\w/, c => c.toUpperCase())}` }); break; } } }
  // special meanings
  if (ent.computed?.includes('fees_due') && FIELD_WORDS.fees_due.test(t) && !/\b(above|over|more than|below|under|less than)\b/.test(t)) add({ field: 'fees_due', op: 'gt', value: 0, label: 'Fees due' });
  if (/\bfully paid\b|\bno dues\b|\bcleared\b/.test(t) && ent.computed?.includes('fees_due')) add({ field: 'fees_due', op: 'lte', value: 0, label: 'Fully paid' });
  // numbers: above / below / between
  const numField = Object.keys(FIELD_WORDS).find(k => (ent.computed?.includes(k) || fields.has(k)) && ['fees_due', 'attendance_pct', 'amount', 'roll_no'].includes(k) && FIELD_WORDS[k].test(t)) ?? ent.amountField ?? (ent.computed?.includes('fees_due') ? 'fees_due' : null);
  const cmp = t.match(/\b(above|over|more than|greater than|at least|minimum of|below|under|less than|lower than|at most|maximum of)\s*(?:₹|rs\.?|inr|₦|n)?\s*([\d,]+(?:\.\d+)?)\s*(k|%|percent)?/);
  if (cmp && numField) { let n = Number(cmp[2].replace(/,/g, '')); if (cmp[3] === 'k') n *= 1000; const op = /above|over|more|greater/.test(cmp[1]) ? 'gt' : /least|minimum/.test(cmp[1]) ? 'gte' : /most|maximum/.test(cmp[1]) ? 'lte' : 'lt'; plan.filters = plan.filters.filter(f => f.field !== numField); add({ field: numField, op, value: n, label: `${labelOf(numField)} ${({ gt: '>', gte: '≥', lt: '<', lte: '≤' })[op]} ${n}${numField === 'attendance_pct' ? '%' : ''}` }); }
  const btw = t.match(/\bbetween\s*(?:₹|rs\.?|₦)?\s*([\d,]+)\s*(?:and|to|-)\s*(?:₹|rs\.?|₦)?\s*([\d,]+)/); if (btw && numField) add({ field: numField, op: 'between', value: [Number(btw[1].replace(/,/g, '')), Number(btw[2].replace(/,/g, ''))], label: `${labelOf(numField)} ${btw[1]}–${btw[2]}` });
  // dates
  const per = periodOf(t, X.today); const yr = t.match(/\b(after|since|before|in)\s+(20\d\d)\b/);
  if (ent.dateField && per && !(ent.key === 'students' && !/admitted|joined|new admissions?/.test(t))) plan.period = per;
  else if (ent.dateField && yr) add({ field: ent.dateField, op: yr[1] === 'before' ? 'lt' : yr[1] === 'in' ? 'year' : 'gte', value: yr[1] === 'in' ? yr[2] : `${yr[2]}-${yr[1] === 'after' ? '12-31' : '01-01'}`, label: `${labelOf(ent.dateField)} ${yr[1]} ${yr[2]}` });
  if (ent.defaultToday && !plan.period && !base) plan.period = { from: X.today, to: X.today, label: 'today' };
  // what to compute
  if (/\bhow many\b|\bnumber of\b|\bcount\b|\bstrength\b|\btotal (no|number)\b/.test(t)) plan.agg = 'count';
  else if (ent.money && /\b(total|sum|how much|overall)\b/.test(t)) plan.agg = 'sum';
  else if (/\baverage|\bavg\b|\bmean\b/.test(t)) plan.agg = 'avg';
  const top = t.match(/\b(top|highest|maximum|max|most|best|largest|biggest|bottom|lowest|minimum|min|least|smallest)\s*(\d+)?\b/);
  if (top && numField) { plan.sort = [numField, /bottom|lowest|minimum|min|least|smallest/.test(top[1]) ? 1 : -1]; plan.limit = top[2] ? Number(top[2]) : /^(highest|maximum|max|most|largest|biggest|lowest|minimum|min|least|smallest)$/.test(top[1]) && !/\bstudents\b|\bpayments\b|\bexpenses\b/.test(t) ? 1 : 10; if (!plan.columns.includes(numField)) plan.columns.push(numField); }
  const first = t.match(/\b(first|latest|last|recent)\s+(\d+)\b/); if (first) { plan.limit = Number(first[2]); if (/latest|last|recent/.test(first[1]) && ent.dateField) plan.sort = [ent.dateField, -1]; }
  const g = t.match(/\b(?:by|per|for each|each|group(?:ed)? by)\s+([a-z ]+?)(?:\s+(?:this|last|today|in|of|for|with)\b|$)|\b([a-z]+)[- ]wise\b/);
  if (g) { const word = (g[1] ?? g[2]).trim(); const key = word === 'class' && fields.has('class') ? 'class' : Object.keys(FIELD_WORDS).find(k => FIELD_WORDS[k].test(word) && (fields.has(k) || k === 'date')); if (key && !['amount', 'fees_due', 'attendance_pct'].includes(key)) { plan.groupBy = key; if (plan.agg === 'list') plan.agg = ent.money ? 'sum' : 'count'; } }
  const so = t.match(/\b(?:sort(?:ed)?|order(?:ed)?|arrange[d]?)\s+(?:by|on)\s+([a-z ]+)/); if (so) { const key = Object.keys(FIELD_WORDS).find(k => FIELD_WORDS[k].test(so[1])) ?? (/name|alphabet/.test(so[1]) ? (ent.nameField ?? 'name') : null); if (key) plan.sort = [key, /desc|highest|largest|latest|newest/.test(t) ? -1 : 1]; }
  if (/\balphabetical(ly)?\b|\ba to z\b|\ba-z\b/.test(t)) plan.sort = [ent.nameField ?? 'name', 1];
  // extra columns that were mentioned ("with phone numbers and blood group")
  for (const [k, re] of Object.entries(FIELD_WORDS)) if (re.test(t) && (fields.has(k) || ent.computed?.includes(k)) && !plan.columns.includes(k) && !['grade', 'section', 'date', 'amount', 'gender'].includes(k)) plan.columns.push(k);
  if (plan.filters.some(f => f.field === 'fees_due') && !plan.columns.includes('fees_due')) plan.columns.push('fees_due');
  return plan;
}

const test = (r, f) => { const v = r[f.field]; switch (f.op) { case 'eq': return String(v ?? '').toLowerCase() === String(f.value).toLowerCase(); case 'in': return f.value.includes(v); case 'has': return Array.isArray(v) && v.includes(f.value);
  case 'gt': return v > f.value; case 'gte': return v >= f.value; case 'lt': return v < f.value; case 'lte': return v <= f.value; case 'between': return v >= f.value[0] && v <= f.value[1]; case 'year': return String(v ?? '').startsWith(f.value); default: return true; } };

/** Run a plan. Returns { ent, plan, rows, result } where result is the shaped answer. */
export async function runQuery(ent, plan, rows, X) {
  const need = new Set([...plan.filters.map(f => f.field), ...plan.columns, plan.groupBy, plan.sort?.[0]].filter(Boolean));
  if (need.has('fees_due')) for (const r of rows) r.fees_due = await X.balanceOf(r.id);
  if (need.has('attendance_pct')) { const att = await X.store.list('attendance'); const by = {}; for (const a of att) { (by[a.studentId] ??= [0, 0]); by[a.studentId][1]++; if (a.status !== 'A') by[a.studentId][0]++; } for (const r of rows) { const x = by[r.id]; r.attendance_pct = x ? Math.round(x[0] * 1000 / x[1]) / 10 : null; } }
  if (need.has('strength')) { const st = await X.store.list('students'); for (const r of rows) r.strength = st.filter(s => s.classId === r.id).length; }
  let out = rows.filter(r => plan.filters.every(f => test(r, f)));
  if (plan.period && ent.dateField) out = out.filter(r => r[ent.dateField] >= plan.period.from && r[ent.dateField] <= plan.period.to);
  const sortKeys = plan.sort ? [plan.sort] : ent.sort ?? (ent.dateField && ent.key !== 'students' ? [[ent.dateField, -1]] : [[ent.nameField ?? 'name', 1]]);
  out.sort((a, b) => { for (const [k, d] of sortKeys) { const x = a[k], y = b[k]; if (x == null && y == null) continue; if (x == null) return 1; if (y == null) return -1; const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }); if (c) return c * d; } return 0; });
  const total = out.length; if (plan.limit) out = out.slice(0, plan.limit);
  return { rows: out, total };
}
