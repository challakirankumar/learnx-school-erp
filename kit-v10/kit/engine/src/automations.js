// Automations Studio: "When … then …" rules. A rule runs under a STANDING approval only while it stays within its caps;
// anything outside the caps falls back to a normal run that waits for approval. Every firing leaves proof.
import { CCError } from './core.js';

export function createAutomations(engine) {
  const rules = new Map();
  return {
    define(rule) {
      for (const k of ['id', 'name', 'when', 'then', 'owner', 'caps']) if (!rule[k]) throw new CCError('CC-VALIDATION', `rule.${k} is required`);
      if (!rule.standingApproval?.by) throw new CCError('CC-VALIDATION', 'A standing approval (who approved, until when) is required');
      rules.set(rule.id, { ...rule, firings: [] }); return rules.get(rule.id);
    },
    /** Fire a rule for an event. Returns the run outcome and whether it stayed inside the caps. */
    async fire(ruleId, event) {
      const rule = rules.get(ruleId); const owner = engine.user(rule.owner);
      const args = rule.then.args(event);
      const started = await engine.start(owner, { fn: rule.then.fn, args, campus: rule.campus ?? 'ALL', utterance: `automation:${rule.name}` });
      if (started.answer) return { withinCaps: true, ...started };
      const pv = engine.approvePlan(owner, started.run.id);
      const m = pv.preview.model;
      const within = (rule.caps.maxRecipients == null || (m.recipients ?? 0) <= rule.caps.maxRecipients) && (rule.caps.maxAmountPaise == null || (m.amount_paise ?? 0) <= rule.caps.maxAmountPaise);
      engine.ledger.append(started.run.id, 'AUTOMATION', { rule: rule.id, standing_approval: rule.standingApproval, within_caps: within });
      rule.firings.push({ at: engine.clock.iso(), run: started.run.run_no, within });
      if (!within) return { withinCaps: false, run: pv.run, needs: 'Approval (outside caps)', preview: pv.preview };
      const run = engine.ledger.get(started.run.id);
      engine.ledger.approve(run, 'STANDING', owner, rule.standingApproval);
      run.approval = { gates: ['PLAN', 'PREVIEW'] };
      const res = await engine.approvePreview(owner, run.id, { sha256: pv.preview.sha256, idempotencyKey: `${rule.id}:${event.key}` });
      return { withinCaps: true, ...res };
    },
    list: () => [...rules.values()],
  };
}
