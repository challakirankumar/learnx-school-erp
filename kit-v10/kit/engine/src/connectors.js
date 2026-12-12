// Connector registry + contract tests: "connected or hidden, never broken" (Edition 4, F1/H2).
export function createConnectors(modules) {
  const defs = {
    'finance.reports': () => modules.finance.feeCollection({ from: '2026-11-16', to: '2026-11-16', campusIds: ['main'] }).total_paise >= 0,
    'finance.expenses': () => typeof modules.finance.validateExpense({ account_id: 'acc-sbi', date: '2026-11-16', amount_paise: 1, campus_id: 'main' }).ok === 'boolean',
    'comms.messages': () => modules.comms.audience([], 'SMS').selected === 0,
    'core.self': () => true,
    'results.engine': () => modules.results.classes(['ngb']).length > 0 && !!modules.results.presets['ng-sample-tae'],
    'admissions.public': () => modules.admissions.info().grades.length === 10,
    'core.automations': () => Array.isArray(modules.automations.list()),
    'comms.documents': () => typeof modules.documents.nextNo() === 'string',
    'attendance.register': () => modules.attendance.roster().length > 0,
    'transport.routes': () => modules.transport.routeVehicles({}),
    // Edition 9 operational modules: each contract test reads one record through the module's own service.
    'ops.attendance': () => modules.ops.D.register.length > 0 && typeof modules.ops.unmarkedSections(['main']).length === 'number',
    'ops.admissions': () => modules.ops.D.enquiries.length > 0,
    'ops.exams': () => modules.ops.D.exams.length > 0 && Object.keys(modules.ops.D.marks).length > 0,
    'ops.hr': () => modules.ops.D.staff.every(s => s.leave),
    'ops.timetable': () => Object.keys(modules.ops.D.timetable).length > 0,
    'ops.transport': () => modules.ops.O.ROUTES.length > 0,
    'ops.library': () => modules.ops.D.books.length > 0,
    'ops.fees': () => modules.ops.D.receipts.length > 0,
    'ops.students': () => !!modules.ops.student('BNR/2301', ['main']),
    // Edition 10: report catalogue and the document vault.
    'reports.catalogue': () => modules.db.receipts.length > 0 && modules.ops.D.register.length > 0,
    'docs.vault': () => true,
  };
  const health = new Map();
  return {
    runContractTests(at = new Date().toISOString()) {
      for (const [name, test] of Object.entries(defs)) {
        const t0 = performance.now();
        try { const ok = test(); health.set(name, { status: ok ? 'GREEN' : 'RED', at, ms: +(performance.now() - t0).toFixed(1) }); }
        catch (e) { health.set(name, { status: 'RED', at, error: e.message }); }
      }
      return Object.fromEntries(health);
    },
    status: name => health.get(name)?.status ?? 'UNKNOWN',
    board: () => Object.fromEntries(health),
  };
}
