// "Understand the user first": Capability Profile, approval policy and pre-flight.
// Fixes Edition 4 F3: School Super Admin has every module and command; sensitive actions are confirmed with OTP
// (self-approval, logged) unless the school switches on dual control for that action.
import { CCError } from './core.js';
import { ROLES, USERS } from './fixtures.js';

export function permissionsOf(user) {
  const perms = new Set(); let all = false;
  for (const r of user.roles) { const d = ROLES[r]; if (d?.all) all = true; (d?.permissions ?? []).forEach(p => perms.add(p)); }
  return { all, perms };
}
const can = (user, fn) => { const p = permissionsOf(user); return p.all || p.perms.has(fn.permission); };
const isSuper = u => u.roles.includes('SUPER_ADMIN');

/** Who must approve this run, evaluated on the actual preview (amount, recipients…), not just the command name. */
export function approvalFor(fn, user, policy, previewModel = {}) {
  if (fn.action_class === 'READ') return policy.readRequiresPlan ? { gates: ['PLAN'] } : { gates: [] };
  let cls = fn.action_class;
  const rule = fn.approval?.approve_if;
  if (rule?.field && previewModel[rule.field] > rule.gt) cls = 'APPROVE';
  if (rule?.count_field && previewModel[rule.count_field] >= Math.min(rule.gte, policy.bulkMessageThreshold)) cls = 'APPROVE';
  if (user.roles.includes('VISITOR')) return { gates: ['PLAN', 'PREVIEW', 'OTP'], effectiveClass: cls, note: 'Phone verification by OTP before anything is saved' };
  if (cls !== 'APPROVE') return { gates: ['PLAN', 'PREVIEW'], effectiveClass: cls };
  const dual = policy.dualControl.includes(fn.name);
  if (isSuper(user) && !dual) return { gates: ['PLAN', 'PREVIEW', 'OTP'], effectiveClass: cls, note: 'Self-approval by Super Admin with OTP' };
  const role = fn.approval?.approver_role ?? 'PRINCIPAL';
  // The approving authority approves their own request with OTP (self-approval, logged) instead of waiting for a peer.
  if (user.roles.includes(role) && !dual) return { gates: ['PLAN', 'PREVIEW', 'OTP'], effectiveClass: cls, note: `Self-approval by ${role.replace('_', ' ').toLowerCase()} with OTP` };
  // Approvers come from the same school/campus as the requester.
  const sameSchool = u => u.campusIds.some(c => user.campusIds.includes(c));
  const approver = Object.values(USERS).find(u => u.roles.includes(role) && u.id !== user.id && sameSchool(u)) ?? Object.values(USERS).find(u => u.roles.includes('SUPER_ADMIN') && u.id !== user.id && sameSchool(u));
  return { gates: ['PLAN', 'PREVIEW', 'APPROVER'], effectiveClass: cls, approverRole: role, approver: approver && { id: approver.id, name: approver.name }, sla: '4 h' };
}

/** Capability Profile: drives the greeting, the "What can I do?" card, suggestions and the model's tool list. */
export function capabilityProfile(user, registry, connectors, policy) {
  const commands = registry.list().map(fn => {
    const enabled = policy.enabledModules.includes(fn.module);
    const connected = connectors.status(fn.connector) === 'GREEN';
    const allowed = can(user, fn);
    const ap = approvalFor(fn, user, policy);
    return { name: fn.name, module: fn.module, action_class: fn.action_class, description: fn.description, example: fn.examples?.[0], allowed, enabled, connected,
      visible: allowed && enabled && connected, approval: ap.gates.includes('OTP') ? ((policy.stepUp ?? 'CONFIRM') === 'CONFIRM' ? 'You confirm' : 'OTP') : ap.gates.includes('APPROVER') ? `Approver: ${ap.approver?.name}` : ap.gates.length ? 'You approve' : 'Instant' };
  });
  return { user: { id: user.id, name: user.name, roles: user.roles }, campusIds: user.campusIds, fullAccess: permissionsOf(user).all,
    commands, tools: commands.filter(c => c.visible).map(c => c.name),
    notConnected: commands.filter(c => c.allowed && !c.connected).map(c => c.name) };
}

/** Pre-flight runs before planning and again before execution. */
export function preflight(user, fn, connectors, policy) {
  if (!policy.enabledModules.includes(fn.module)) return { outcome: 'NOT_ENABLED', message: `${fn.name} isn't switched on for this school yet. I've told your admin.` };
  if (!can(user, fn)) {
    const whoCan = Object.values(USERS).filter(u => u.id !== user.id && can(u, fn) && !u.public && u.campusIds.some(c => user.campusIds.includes(c))).sort((x, y) => Number(!!permissionsOf(x).all) - Number(!!permissionsOf(y).all)).map(u => u.name);
    return { outcome: 'NOT_ALLOWED', message: `Your role can't do this. ${whoCan.slice(0, 2).join(' or ')} can. Send them a request?`, whoCan };
  }
  if (connectors.status(fn.connector) !== 'GREEN') return { outcome: 'NOT_CONNECTED', message: `${fn.name} isn't connected to ${fn.module} yet. Open the module directly instead?` };
  const ap = approvalFor(fn, user, policy);
  if (ap.gates.includes('APPROVER')) return { outcome: 'ALLOWED_WITH_APPROVAL', message: `You can prepare this. ${ap.approver?.name} (${ap.approverRole}) approves it, usually within ${ap.sla}.`, approval: ap };
  return { outcome: 'ALLOWED', approval: ap, message: ap.gates.length ? 'Allowed. I will show you the plan and the preview first.' : 'Allowed. Answering now.' };
}

export function assertPreflight(pf) {
  const map = { NOT_ALLOWED: 'CC-PERMISSION', NOT_ENABLED: 'CC-NOT-ENABLED', NOT_CONNECTED: 'CC-NOT-CONNECTED' };
  if (map[pf.outcome]) throw new CCError(map[pf.outcome], pf.message, { whoCan: pf.whoCan });
}
