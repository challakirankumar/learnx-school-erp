// LearnX AI Command Centre · Operations, navigation and campus commands. Shape of a command: see cc-commands.js.
//
// The Operations suite (transport, hostel, canteen, library, labs, store, health, attendance devices, visitors and the
// front desk) lives behind /api/ox in the app. These commands read it with the signed-in person's own session, so every
// figure is what that person would see on the Operations screens, and every change still goes through preview → approve.
// "open …" takes the person to any screen of the application by name — including the workspaces that used to sit
// under "Control Tower & Suite" and now live in Administration, Finance and Operations.
/* eslint-disable no-unused-vars */
import { ALL, STAFF, ADM, SRC, docShell, esc, fmtDate } from './cc-cmd-shared.js';

/* ── the app's Operations API, with the signed-in session ── */
async function ox(path, body) {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') throw new Error('Operations data is available inside the LearnX app.');
  const token = localStorage.getItem('learnx_token');
  const r = await fetch(`/api/ox${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(j.error || `The Operations service answered ${r.status}`);
  return j;
}
const inr = n => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
const pad = s => String(s ?? '').trim();

/* ── every screen a person can be taken to: [label, module, view, params, keywords] ── */
export const PAGES = [
  ['Dashboard', 'dashboard', undefined, undefined, 'home dashboard overview'],
  ['Admissions', 'admissions', undefined, undefined, 'admissions admission hub'],
  ['Admission management', 'admissions', 'pipeline', undefined, 'admission management applications enquiries applicants followups'],
  ['Admissions pipeline board', 'admissions', 'board', undefined, 'pipeline board kanban stages funnel'],
  ['Enrolment & section allotment', 'admissions', 'enrolment', undefined, 'enrol enrolment enrollment allot allotment section sections placement allocate house new admission'],
  ['Seat forecast', 'admissions', 'forecast', undefined, 'seat forecast seats'],
  ['Academics', 'academics', undefined, undefined, 'academics academic hub'],
  ['Exams, Results & Report Cards', 'academics', 'results-workspace', undefined, 'exams exam results result report cards reportcards marks marks entry broadsheet grades'],
  ['Exam clearance desk', 'academics', 'exam-clearance', undefined, 'exam clearance eligibility hall ticket'],
  ['Smart timetable', 'academics', 'timetable', undefined, 'timetable time table schedule periods'],
  ['Class attendance', 'academics', 'class-attendance', undefined, 'attendance register class attendance roll call'],
  ['Academic management', 'academics', 'academic-management', undefined, 'grades sections classes academic management'],
  ['Curriculum coverage & syllabus', 'academics', 'coverage', { tab: 'dashboard' }, 'curriculum coverage syllabus lessons topics'],
  ['AI lesson planning', 'academics', 'lesson-plan', undefined, 'lesson plan lesson planning'],
  ['Student progress report', 'academics', 'progress', undefined, 'progress report longitudinal'],
  ['Transcript generator', 'academics', 'transcript-generator', undefined, 'transcript transcripts certificate'],
  ['LMS', 'lms', undefined, undefined, 'lms learning online classes'],
  ['Students', 'students', undefined, undefined, 'students student list pupils'],
  ['Student directory', 'students', 'directory', undefined, 'student directory search students profiles 360'],
  ['Parent accounts', 'students', 'parents', undefined, 'parent parents guardian guardians family families accounts portal login password'],
  ['Staff', 'staff', undefined, undefined, 'staff teachers employees hr'],
  ['Staff & users', 'staff', 'users', undefined, 'staff users accounts logins drivers bus drivers attendants employees directory'],
  ['Finance', 'finance', undefined, undefined, 'finance money accounts hub'],
  ['Fee management', 'finance', 'fee', undefined, 'fee fees fee management invoices defaulters dues'],
  ['Collect fee', 'finance', 'fee', { tab: 'collect' }, 'collect fee fee collection receipt counter'],
  ['Student fee accounts', 'finance', 'fee', { tab: 'accounts' }, 'student fee account discount waiver concession edit invoice due date instalment'],
  ['Fee defaulter risk', 'finance', 'fee', { tab: 'risk' }, 'defaulters defaulter risk overdue dues recovery'],
  ['Fee reminder automation', 'finance', 'fee', { tab: 'reminders' }, 'fee reminders reminder rules automation whatsapp sms'],
  ['Late fees', 'finance', 'fee', { tab: 'fines' }, 'late fee late fine fines penalty'],
  ['Generate fee invoices', 'finance', 'fee', { tab: 'generate' }, 'generate invoices raise invoices billing term'],
  ['Fee approvals', 'finance', 'fee', { tab: 'inbox' }, 'fee approvals waiver approval concession approval refund approval'],
  ['Fee reports', 'finance', 'fee', { tab: 'reports' }, 'fee reports collection register outstanding report csv'],
  ['Payout desk', 'finance', 'payout', undefined, 'payout pay vendor payment'],
  ['Bank & cash', 'finance', 'bnr-bank', undefined, 'bank cash day sheet'],
  ['Expenses & payments', 'finance', 'bnr-expenses', undefined, 'expenses vouchers expense'],
  ['Accounting', 'finance', 'accounting', undefined, 'accounting ledger vouchers balance sheet'],
  ['Payroll & payslips', 'finance', 'payroll', undefined, 'payroll salary payslips'],
  ['Scholarships & grants', 'finance', 'scholarships', undefined, 'scholarship scholarships grants'],
  ['Online payments', 'finance', 'gateway', undefined, 'online payments gateway payment links'],
  ['Finance report centre', 'finance', 'reports', undefined, 'finance reports report centre'],
  ['Procurement & purchase', 'finance', 'procurement', undefined, 'procurement purchase orders po indent grn vendor bills stores'],
  ['Budget & board studio', 'finance', 'budget', undefined, 'budget board pack budget studio'],
  ['Donations & alumni', 'finance', 'donations', undefined, 'donations donors alumni campaigns'],
  ['Event & project accounts', 'finance', 'events', undefined, 'event accounts event budget p&l projects'],
  ['Operations', 'operations', 'hub', undefined, 'operations campus ops'],
  ['Transport & buses', 'operations', 'transport', undefined, 'transport bus buses routes stops vehicles gps trips'],
  ['Fleet, fuel & maintenance', 'operations', 'fleet', undefined, 'fleet fuel maintenance servicing trip sheets'],
  ['Hostel', 'operations', 'hostel', undefined, 'hostel rooms beds boarding outpass mess menu'],
  ['Canteen & POS', 'operations', 'canteen', undefined, 'canteen pos food wallet wallets cafeteria'],
  ['Library', 'operations', 'library', undefined, 'library books loans issue return'],
  ['Lab & asset inventory', 'operations', 'lab', undefined, 'lab labs laboratory equipment breakage'],
  ['Uniform & store', 'operations', 'store', undefined, 'uniform uniforms store stationery kits'],
  ['Assets & maintenance', 'operations', 'assets', undefined, 'assets asset register qr tags service tickets depreciation'],
  ['Health tracker', 'operations', 'health', undefined, 'health sick room nurse medical infirmary'],
  ['Biometric, RFID & face', 'operations', 'biometric', undefined, 'biometric rfid face punch punches devices attendance devices'],
  ['Visitor entry', 'operations', 'visitor', undefined, 'visitor visitors gate entry pass badge watchlist'],
  ['Front desk', 'operations', 'frontdesk', undefined, 'front desk reception calls enquiries complaints gate pass postal lost found'],
  ['Communication', 'communication', undefined, undefined, 'communication messages'],
  ['Communication center', 'communication', 'center', undefined, 'campaigns templates communication center'],
  ['Announcements & alerts', 'communication', 'alerts', undefined, 'announcements notices alerts notifications'],
  ['PTM management', 'communication', 'ptm', undefined, 'ptm parent teacher meeting'],
  ['Events & calendar', 'communication', 'events', undefined, 'events calendar functions activities'],
  ['AI Center', 'ai', undefined, undefined, 'ai center studio'],
  ['Reports', 'reports', undefined, undefined, 'reports analytics'],
  ['Administration', 'administration', undefined, undefined, 'administration admin'],
  ['Control Tower', 'administration', 'control-tower', undefined, 'control tower approvals inbox board pack daily brief'],
  ['Compliance calendar & insurance', 'administration', 'compliance-calendar', undefined, 'compliance calendar insurance licences renewals inspections'],
  ['Document vault & e-sign', 'administration', 'vault', undefined, 'vault documents e-sign esign signatures'],
  ['Master data manager', 'administration', 'master-data', undefined, 'master data duplicates parties'],
  ['Self-service portals', 'administration', 'portals', undefined, 'portals parent portal staff portal vendor portal'],
  ['Roles & permissions', 'administration', 'roles', undefined, 'roles permissions access'],
  ['Compliance, audit & backup', 'administration', 'compliance', undefined, 'audit log backup consent dpdp'],
  ['Support tickets', 'administration', 'support', undefined, 'support tickets helpdesk'],
  ['Users, security & system', 'administration', 'system', undefined, 'users security system logins'],
  ['Settings', 'settings', undefined, undefined, 'settings preferences school settings'],
].map(([label, module, view, params, kw]) => ({ label, module, view, params, kw: kw.split(' ') }));

const STOP = new Set(['open', 'go', 'to', 'goto', 'take', 'me', 'the', 'page', 'screen', 'module', 'show', 'navigate', 'launch', 'please', 'a', 'an', 'of', 'for', 'and', 'my', 'want', 'i', 'need', 'workspace', 'section', 'tab']);
export function findPage(text) {
  const words = text.toLowerCase().replace(/[^a-z0-9& ]/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w));
  if (!words.length) return null;
  const phrase = words.join(' ');
  let best = null, bestScore = 0;
  for (const p of PAGES) {
    let s = 0;
    if (p.label.toLowerCase() === phrase) s += 100;
    if (p.label.toLowerCase().includes(phrase)) s += 20;
    if (p.kw.join(' ').includes(phrase) && phrase.includes(' ')) s += 15;
    for (const w of words) { if (p.kw.includes(w)) s += 6; else if (p.kw.some(k => k.startsWith(w) && w.length >= 4)) s += 3; if (p.label.toLowerCase().split(/[^a-z]+/).includes(w)) s += 2; }
    if (!p.view && s) s -= 1;   // prefer the specific screen over the hub when both match
    if (s > bestScore) { best = p; bestScore = s; }
  }
  return bestScore >= 5 ? best : null;
}
const openOf = p => ({ module: p.module, view: p.view, params: p.params, label: p.label });

/* ── which Operations module a sentence is about ── */
const MODS = [
  ['visitors', /\bvisitors?\b|\bgate (board|entry)\b|\bwatch ?list\b|\bon campus\b/, 'visitor', 'Visitor entry'],
  ['frontdesk', /\bfront ?desk\b|\breception\b|\bcomplaints?\b|\bgate ?pass(es)?\b|\bappointments?\b|\bpostal\b|\blost (and|&) found\b|\bcall log\b/, 'frontdesk', 'Front desk'],
  ['transport', /\btransport\b|\bbus(es)?\b|\broutes?\b|\bvehicles?\b|\btrips?\b/, 'transport', 'Transport & buses'],
  ['hostel', /\bhostel\b|\bboarders?\b|\boutpass(es)?\b|\bbeds?\b|\bmess\b/, 'hostel', 'Hostel'],
  ['canteen', /\bcanteen\b|\bpos\b|\bwallets?\b|\bcafeteria\b|\bfood\b/, 'canteen', 'Canteen & POS'],
  ['library', /\blibrary\b|\bbooks?\b|\boverdue books?\b|\bloans?\b/, 'library', 'Library'],
  ['lab', /\blabs?\b|\blaborator(y|ies)\b|\bbreakages?\b/, 'lab', 'Lab & asset inventory'],
  ['store', /\buniforms?\b|\bstore stock\b|\bstationery\b|\bkits?\b/, 'store', 'Uniform & store'],
  ['health', /\bhealth\b|\bsick\b|\bnurse\b|\binfirmary\b|\bmedical\b/, 'health', 'Health tracker'],
  ['biometric', /\bbiometric\b|\brfid\b|\bpunch(es)?\b|\battendance devices?\b|\bface (scan|devices?)\b/, 'biometric', 'Biometric, RFID & face'],
];
const modOf = t => MODS.find(([, re]) => re.test(t)) ?? null;
const LABEL = { routes: 'Active routes', vehicles: 'Vehicles', students: 'Students on buses', incidents: 'Open incidents', seat_pct: 'Seat use %', live: 'Live trips', trips_today: 'Trips today', busiest: 'Busiest route', health: 'Transport health',
  blocks: 'Blocks', beds: 'Beds', occupied: 'Occupied', pct: 'Occupancy %', waiting: 'Awaiting a bed', outpasses: 'Outpasses open', out_now: 'Out now',
  items: 'Menu items', sales: 'Sales today', orders_today: 'Orders today', float: 'Wallet balances', low: 'Low stock', online_pending: 'Online orders pending',
  titles: 'Titles', copies: 'Copies', issued: 'On loan', overdue: 'Overdue', fines: 'Fines due', holds: 'Holds', due_tomorrow: 'Due tomorrow', due_week: 'Due this week',
  assets: 'Assets', bookings: 'Bookings', breakages: 'Breakages', value: 'Asset value', skus: 'SKUs', billed: 'Billed to fees', awaiting: 'Awaiting receipt', stock_value: 'Stock value',
  visits: 'Visits (30 days)', today: 'Today', follow: 'Follow-ups', sent_home: 'Sent home', alerts: 'Medical alerts', devices: 'Devices', online: 'Online', present: 'Punched in', late: 'Late', missing: 'Missing punch', enrolled: 'Enrolled',
  inside: 'On campus', pending: 'Waiting for approval', expected: 'Expected', watchlist: 'On watchlist', overstays: 'Overstays', out: 'Checked out today',
  logs: "Today's logs", open: 'Open items', complaints: 'Open complaints', breached: 'Past SLA', appts_today: 'Appointments today', gate_active: 'Active gate passes', lost: 'Unclaimed lost items', pickups: 'Early pickups' };
const MONEY = new Set(['sales', 'float', 'fines', 'value', 'billed', 'stock_value']);
const SKIP = new Set(['seats', 'gps', 'digital', 'student_loans', 'staff_loans', 'uniform', 'store', 'finger', 'face', 'rfid', 'ready', 'staff', 'appts', 'calls', 'postal']);

/* ── tiny parsers for the write commands ── */
const nameAfter = (raw, words) => raw.match(new RegExp(`\\b(?:${words})\\s+(?:mr\\.?|mrs\\.?|ms\\.?|dr\\.?)?\\s*([A-Z][a-zA-Z.'-]+(?:\\s[A-Z][a-zA-Z.'-]+){0,3})`))?.[0]?.replace(new RegExp(`^.*?\\b(?:${words})\\s+`), '').trim() ?? null;
const phoneOf = raw => raw.match(/(?:\+?91[\s-]?)?\b[6-9]\d{9}\b|\b0\d{9,10}\b/)?.[0]?.replace(/[\s-]/g, '') ?? null;
function whenOf(raw, today) {
  const t = raw.toLowerCase(); let d = null;
  if (/\btomorrow\b/.test(t)) { const x = new Date(today + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); d = x.toISOString().slice(0, 10); }
  else if (/\btoday\b/.test(t)) d = today;
  else { const m = t.match(/\b(\d{4}-\d{2}-\d{2})\b/); if (m) d = m[1]; }
  const tm = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/) || t.match(/\bat\s+(\d{1,2}):(\d{2})\b/);
  if (!d && !tm) return null;
  let h = tm ? Number(tm[1]) : 10; const mi = tm?.[2] ? Number(tm[2]) : 0;
  if (tm?.[3] === 'pm' && h < 12) h += 12; if (tm?.[3] === 'am' && h === 12) h = 0;
  return `${d ?? today} ${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
}
const CATEGORY = t => /\bparent|mother|father|guardian\b/.test(t) ? 'Parent' : /\bvendor|supplier|contractor\b/.test(t) ? 'Vendor' : /\bdelivery|courier|parcel\b/.test(t) ? 'Delivery' : /\binterview|candidate\b/.test(t) ? 'Interview' : /\bguest|speaker|lecture|alumni|official\b/.test(t) ? 'Guest' : null;

export const OPERATIONS = [
  // ════════════ GO ANYWHERE ════════════
  { name: 'open_page', title: 'Open a screen', area: 'Navigate', kind: 'READ', roles: STAFF, words: ['open', 'goto', 'navigate'],
    example: 'open visitor entry', match: [[/^(?:please\s+)?(?:open|go to|goto|take me to|navigate to|launch|bring up|switch to)\b/, 14], [/\b(?:open|go to|take me to)\b.*\b(page|screen|module|workspace)\b/, 6]],
    // "open 8-B maths sheet", "open JSS 1-A" belong to the exam and class commands
    not: /\b\d{1,2}\s*-\s*[a-h]\b|\b(jss|sss|pry|primary|nursery|creche)\s*\d|\bsheet\b/,
    args: (e, t) => { const p = findPage(t); return { page: p ? p.label : null }; },
    need: [{ key: 'page', ask: 'Which screen should I open?', options: async () => PAGES.filter(p => p.view || ['students', 'staff', 'finance', 'operations'].includes(p.module)).slice(0, 40).map(p => ({ label: p.label, value: p.label })) }],
    async run(a) {
      const p = PAGES.find(x => x.label === a.page) ?? findPage(String(a.page || ''));
      if (!p) return { title: 'Open a screen', headline: 'I could not find that screen', summary: `Try a name such as “visitor entry”, “fee management”, “timetable” or “control tower”.`, next: ['open visitor entry', 'open fee management', 'open transport'] };
      return { title: `Opening ${p.label}`, headline: p.label, summary: `Taking you to ${p.label}.`, open: openOf(p), autoOpen: true, next: [] };
    } },

  // ════════════ OPERATIONS TODAY ════════════
  { name: 'operations_today', title: 'Operations at a glance', area: 'Operations', kind: 'READ', roles: STAFF, words: ['operations', 'campus', 'ops'],
    example: 'how is the campus today', match: [[/\boperations\b|\bcampus (status|today|summary)\b|\bhow is (the )?campus\b|\bfront office\b|\bneeds attention\b/, 9]], not: /^(?:open|go to|take me to)\b/,
    async run(a, X) {
      const h = await ox('/hub'); const c = h.cards || {};
      const names = { transport: 'Transport', hostel: 'Hostel', canteen: 'Canteen', library: 'Library', lab: 'Labs', store: 'Uniform & store', health: 'Health', biometric: 'Devices', visitor: 'Visitors', frontdesk: 'Front desk' };
      const tiles = Object.entries(names).filter(([k]) => c[k]).map(([k, l]) => ({ label: l, value: c[k].a, sub: c[k].b }));
      const alerts = h.alerts || [];
      return { title: 'Operations today', headline: alerts.length ? `${alerts.length} thing${alerts.length > 1 ? 's' : ''} need attention` : 'Everything is running normally',
        summary: 'Live from Transport, Hostel, Canteen, Library, Labs, Store, Health, attendance devices, Visitors and the Front desk.', tiles,
        insights: alerts.slice(0, 8).map(x => x.text), open: { module: 'operations', view: 'hub', label: 'Operations' },
        next: ['visitors', 'complaints', 'overdue books', 'transport status'] };
    } },

  { name: 'ops_module', title: 'Status of an Operations module', area: 'Operations', kind: 'READ', roles: STAFF, words: ['transport', 'buses', 'hostel', 'canteen', 'library', 'labs', 'uniforms', 'health', 'biometric', 'visitors', 'frontdesk', 'complaints', 'outpasses'],
    example: 'who is on campus now', match: MODS.map(([, re]) => [re, 7]).concat([[/\bwho is (on campus|inside|in the school)\b|\boverdue books\b|\blow stock\b|\bsick room\b|\bopen complaints\b/, 6]]),
    not: /^(?:open|go to|take me to|navigate to)\b|\bpre-?regist|\blog (a )?complaint\b|\bapprove\b|\bregister (a )?complaint\b/,
    args: (e, t) => ({ mod: modOf(t)?.[0] ?? null }),
    need: [{ key: 'mod', ask: 'Which part of Operations?', options: async () => MODS.map(([k, , , l]) => ({ label: l, value: k })) }],
    async run(a, X) {
      const m = MODS.find(x => x[0] === a.mod) ?? MODS[0]; const [key, , view, label] = m;
      const d = await ox(`/${key}`); const k = d.kpis || {};
      const tiles = Object.entries(k).filter(([n, v]) => !SKIP.has(n) && v != null && LABEL[n]).slice(0, 8).map(([n, v]) => ({ label: LABEL[n], value: MONEY.has(n) ? inr(v) : typeof v === 'number' ? v.toLocaleString('en-IN') : String(v) }));
      const out = { title: label, headline: `${label} — live`, summary: `As of now, from the ${label} screen.`, tiles, open: { module: 'operations', view, label }, next: [`open ${label.toLowerCase()}`] };
      const hub = await ox('/hub').catch(() => ({ alerts: [] })); const hk = key === 'visitors' ? 'visitor' : key;
      out.insights = (hub.alerts || []).filter(x => x.module === hk).map(x => x.text).concat(d.advice || []);
      if (key === 'visitors') {
        const on = d.rows.filter(v => v.status === 'Inside'); const wait = d.rows.filter(v => v.status === 'Awaiting approval');
        out.table = { columns: ['visitor', 'category', 'host', 'status', 'since'], rows: [...wait, ...on].map(v => ({ visitor: v.name, category: v.category, host: v.host, status: v.status === 'Inside' ? (v.overstay ? 'On campus · overstay' : 'On campus') : 'Waiting for approval', since: (v.in_at || v.created_at || '').slice(11, 16) })) };
        out.next = [...wait.slice(0, 2).map(v => `approve visitor ${v.name}`), 'pre-register a visitor', 'open visitor entry'];
      } else if (key === 'frontdesk') {
        const open = d.complaints.filter(c => ['open', 'in progress'].includes(c.status));
        out.table = { columns: ['code', 'from', 'issue', 'priority', 'sla', 'assigned', 'status'], rows: open.map(c => ({ code: c.code, from: c.name, issue: c.issue, priority: c.priority, sla: `${(c.sla_due || '').replace(' ', ' at ')}${c.breached ? ' · PAST SLA' : ''}`, assigned: c.assigned || 'Unassigned', status: c.status })) };
        out.next = ['log a complaint', 'open front desk'];
      } else if (key === 'library') {
        const od = d.loans.filter(l => l.state === 'overdue');
        out.table = { columns: ['member', 'class', 'book', 'due', 'days late', 'fine'], rows: od.map(l => ({ member: l.member, class: l.member_class, book: l.title, due: fmtDate(l.due_at), 'days late': l.late_days, fine: inr(l.fine) })) };
      } else if (key === 'transport') {
        out.table = { columns: ['route', 'bus', 'driver', 'trip', 'status', 'boarded'], rows: (d.trips || []).map(t => ({ route: t.name, bus: t.bus, driver: t.driver_name, trip: t.kind, status: t.status, boarded: t.boarded })) };
      } else if (key === 'store' || key === 'canteen' || key === 'lab') {
        const list = key === 'store' ? d.items.filter(i => i.qty <= i.min_qty).map(i => ({ item: i.name, size: i.size || '—', 'in stock': i.qty, 'reorder at': i.min_qty }))
          : key === 'canteen' ? d.food.filter(f => f.stock <= f.reorder).map(f => ({ item: f.name, size: f.category, 'in stock': f.stock, 'reorder at': f.reorder }))
          : d.assets.filter(x => x.available <= x.min_qty).map(x => ({ item: x.name, size: x.lab, 'in stock': x.available, 'reorder at': x.min_qty }));
        if (list.length) out.table = { columns: ['item', 'size', 'in stock', 'reorder at'], rows: list };
      } else if (key === 'hostel') {
        out.table = { columns: ['pass', 'student', 'type', 'leaving', 'return', 'status'], rows: (d.outpasses || []).filter(o => ['Pending', 'Approved', 'Out'].includes(o.status)).map(o => ({ pass: o.pass_no, student: o.name || o.student_name || '', type: o.kind, leaving: (o.leave_at || '').replace('T', ' '), return: (o.return_at || '').replace('T', ' '), status: o.status })) };
      } else if (key === 'health') {
        out.table = { columns: ['when', 'student', 'complaint', 'action'], rows: (d.visits || []).slice(0, 12).map(v => ({ when: (v.visited_at || '').slice(0, 16), student: v.name || '', complaint: v.complaint, action: v.action || '' })) };
      }
      if (out.table && !out.table.rows.length) delete out.table;
      return out;
    } },

  // ════════════ VISITORS ════════════
  { name: 'preregister_visitor', title: 'Pre-register a visitor (QR invite)', area: 'Operations', kind: 'WRITE', roles: STAFF, words: ['preregister'],
    example: 'pre-register visitor Ramesh Kumar 9876543210 to meet the Principal tomorrow 11am',
    match: [[/\bpre-?regist(er|ration)\b|\bexpect(ing)? (a )?visitor\b|\bvisitor (is )?coming\b|\binvite (a )?(visitor|guest)\b|\bqr invite\b/, 12]],
    args: (e, t, raw) => ({ name: nameAfter(raw, 'visitor|guest|for|named|invite|register') , phone: phoneOf(raw), host: raw.match(/\b(?:to meet|meeting|meet|host(?:ed by)?)\s+(?:the\s+)?([A-Za-z.]+(?:\s[A-Za-z.]+){0,2}?)(?=\s+(?:on|at|tomorrow|today|\d)|[,.]|$)/i)?.[1] ?? null,
      expected: whenOf(raw, new Date().toISOString().slice(0, 10)), _raw: raw, category: CATEGORY(t) ?? 'Guest', purpose: raw.match(/\b(?:for|about|purpose)\s*:?\s+(?!the principal)([a-z][a-z ]{3,40})$/i)?.[1] ?? null }),
    need: [{ key: 'name', ask: "What is the visitor's full name?" }, { key: 'phone', ask: "The visitor's mobile number?" },
      { key: 'host', ask: 'Whom will they meet?', options: async () => ['Principal', 'Vice Principal', 'Admissions office', 'Accounts', 'Class teacher', 'Transport Manager'].map(x => ({ label: x, value: x })) },
      { key: 'expected', ask: 'When are they coming? (for example “tomorrow 11am”)' }],
    async plan(a, X) {
      if (typeof a.expected === 'string' && !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(a.expected)) a.expected = whenOf(a.expected, X.today) ?? a.expected;
      if (!a.expected && a._raw) a.expected = whenOf(a._raw, X.today);
      const meta = [['Visitor', a.name], ['Mobile', a.phone], ['Category', a.category], ['To meet', a.host], ['Expected', a.expected], ['Purpose', a.purpose || a.category]];
      const errors = []; if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(a.expected || ''))) errors.push('Say when they are coming, for example “tomorrow 11am”.');
      return { title: `Pre-register · ${a.name}`, fields: meta, checks: { errors, warnings: [] }, effects: ['Creates the visitor pass and a QR invite', 'Security scans the QR at the gate to check them in and out', 'The watchlist is checked before saving'],
        doc: docShell(X.school, { title: 'Visitor QR Invite', subtitle: 'Pass number given on approval', meta, draft: true, body: '<p>The QR code is created when you approve. Share it with the visitor — the gate scans it on arrival.</p>' }) };
    },
    async execute(a, X) {
      const r = await ox('/visitors', { name: a.name, phone: a.phone, host: a.host, category: a.category, purpose: a.purpose || a.category, expected_at: a.expected, pre_register: true });
      let qr = ''; try { const QR = (await import('qrcode')).default; qr = await QR.toDataURL(r.token, { width: 220, margin: 1 }); } catch { /* the pass still prints from the Visitor screen */ }
      const meta = [['Pass no.', r.pass_no], ['Visitor', a.name], ['Mobile', a.phone], ['To meet', a.host], ['Expected', a.expected]];
      return { summary: `${a.name} is pre-registered (${r.pass_no}). Share the QR invite — the gate scans it on arrival.`, records: [{ col: 'ox_visitors', id: r.id, label: r.pass_no }],
        docs: [{ title: `QR invite ${r.pass_no}`, html: docShell(X.school, { title: 'Visitor QR Invite', subtitle: r.pass_no, meta, proof: X.proof(), body: `${qr ? `<p style="text-align:center"><img src="${qr}" alt="QR" style="width:200px;height:200px"></p>` : ''}<p style="text-align:center;font-family:monospace;font-size:11px">${esc(r.token)}</p><p>Show this QR at the school gate. It works once to check in and once to check out.</p>` }) }],
        open: { module: 'operations', view: 'visitor', label: 'Visitor entry' }, next: ['visitors', 'open visitor entry'] };
    } },

  { name: 'approve_visitor', title: 'Approve a visitor waiting at the gate', area: 'Operations', kind: 'WRITE', roles: STAFF, words: [],
    example: 'approve visitor Arjun Nair', match: [[/\b(approve|let in|allow)\b.*\b(visitor|guest|vendor|him|her)\b|\bapprove visitor\b/, 12], [/\breject\b.*\bvisitor\b/, 12]],
    args: (e, t, raw) => ({ who: raw.replace(/^.*?\b(?:approve|let in|allow|reject)\s+(?:the\s+)?(?:visitor|guest|vendor)?\s*/i, '').trim() || null, decision: /\breject|turn away|deny\b/.test(t) ? 'reject' : 'approve' }),
    need: [{ key: 'who', ask: 'Which visitor?', options: async () => (await ox('/visitors')).rows.filter(v => v.status === 'Awaiting approval').map(v => ({ label: `${v.name} · ${v.category} · to meet ${v.host}`, value: v.name })) }],
    async plan(a, X) {
      const d = await ox('/visitors'); const wait = d.rows.filter(v => v.status === 'Awaiting approval');
      const v = wait.find(x => x.name.toLowerCase() === String(a.who).toLowerCase()) ?? wait.find(x => x.name.toLowerCase().includes(String(a.who).toLowerCase().split(' ')[0]));
      a._id = v?.id; const errors = v ? [] : [`No visitor named “${a.who}” is waiting for approval.`];
      const meta = v ? [['Visitor', v.name], ['Category', v.category], ['To meet', v.host], ['Purpose', v.purpose], ['Waiting since', (v.created_at || '').slice(11, 16)]] : [['Visitor', a.who]];
      return { title: `${a.decision === 'reject' ? 'Reject' : 'Approve'} · ${v?.name ?? a.who}`, fields: meta, checks: { errors, warnings: v?.watch_hit ? ['This visitor matched the watchlist.'] : [] },
        effects: a.decision === 'reject' ? ['The visitor is turned away at the gate', 'Recorded in the visitor audit log'] : ['The visitor is checked in and the pass prints at the gate', 'Recorded in the visitor audit log'] };
    },
    async execute(a, X) {
      await ox(`/visitors/${a._id}/${a.decision}`, {});
      return { summary: a.decision === 'reject' ? `${a.who} was turned away. The gate has been told.` : `${a.who} is approved and checked in.`, records: [{ col: 'ox_visitors', id: a._id, label: a.who }], next: ['visitors'] };
    } },

  // ════════════ FRONT DESK ════════════
  { name: 'log_complaint', title: 'Log a complaint (with SLA)', area: 'Operations', kind: 'WRITE', roles: STAFF, words: [],
    example: 'log complaint from Mrs Rao 9845012000 about the bus coming late, high priority',
    match: [[/\b(log|register|record|raise|file|new)\b.*\bcomplaint\b|\bcomplaint (from|by|about)\b|\bcomplains?\b/, 11]], not: /\b(list|show|how many|open complaints|which complaints)\b/,
    args: (e, t, raw) => {
      const prio = /\b(urgent|high|critical|serious)\b/.test(t) ? 'High' : /\blow\b/.test(t) ? 'Low' : 'Normal';
      const cat = /\bbus|transport|route|driver\b/.test(t) ? 'Transport' : /\bcanteen|food|meal\b/.test(t) ? 'Canteen' : /\bfee|fees|receipt|payment\b/.test(t) ? 'Fees' : /\bteacher|staff|rude\b/.test(t) ? 'Staff conduct' : /\btap|toilet|washroom|leak|fan|light|building|classroom\b/.test(t) ? 'Facilities' : /\bsafety|bully|injur\b/.test(t) ? 'Safety' : /\bmarks|homework|exam|teaching\b/.test(t) ? 'Academics' : 'General';
      const issue = raw.match(/\b(?:about|regarding|that|:)\s+(.+?)(?:,?\s*(?:high|low|normal|urgent)\s+priority)?$/i)?.[1] ?? null;
      return { name: nameAfter(raw, 'from|by'), phone: phoneOf(raw), issue, priority: prio, category: cat };
    },
    need: [{ key: 'name', ask: 'Who is complaining (name)?' }, { key: 'issue', ask: 'What is the complaint about?' }],
    async plan(a, X) {
      const sla = { High: 24, Normal: 48, Low: 72 }[a.priority];
      const meta = [['Complainant', a.name], ['Phone', a.phone || '—'], ['Category', a.category], ['Priority', a.priority], ['Respond within', `${sla} hours`], ['Complaint', a.issue]];
      return { title: `Complaint · ${a.name}`, fields: meta, checks: { errors: [], warnings: [] }, effects: ['Opens a tracked complaint at the Front desk with an SLA', a.priority === 'High' ? 'The Principal is notified straight away' : 'It shows on the Front desk dashboard until resolved'],
        doc: docShell(X.school, { title: 'Complaint acknowledgement', subtitle: 'Number given on approval', meta, draft: true, body: '<p>We have recorded your complaint and will respond within the time shown.</p>' }) };
    },
    async execute(a, X) {
      const r = await ox('/frontdesk/complaint', { name: a.name, phone: a.phone, issue: a.issue, priority: a.priority, category: a.category });
      return { summary: `Complaint ${r.code} is open for ${a.name} (${a.priority} priority).`, records: [{ col: 'ox_fd_complaints', id: r.id, label: r.code }],
        open: { module: 'operations', view: 'frontdesk', label: 'Front desk' }, next: ['complaints'] };
    } },
];
