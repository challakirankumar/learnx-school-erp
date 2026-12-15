"use client";
// BNR v3 shell upgrades (Prompt M12): B03 session idle timeout per role with a
// 60-second warning (fee-desk drafts survive — the desk persists to localStorage),
// B04 privacy mode (money blurred on shared screens; reveal is permissioned,
// audited and re-blurs after 30 s), B05 role-aware Smart Actions + floating "+".
import * as React from "react";
import { Plus, Eye, EyeOff, Clock, UserPlus, Phone, Wallet, FileText, Zap, X } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { api } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Button, Modal, Banner, Panel } from "../shared";

/* ============================ B03 — idle timeout ============================ */

export function IdleTimeoutWatcher() {
  const user = useApp(s => s.user);
  const [minutes, setMinutes] = React.useState(30);
  const [warn, setWarn] = React.useState(false);
  const [countdown, setCountdown] = React.useState(60);
  // Same logout path as the shell: clear the session server + client side.
  const logout = React.useCallback(() => {
    api("/api/auth/logout", { method: "POST" }).catch(() => { });
    localStorage.removeItem("learnx_token");
    useApp.setState({ user: null });
  }, []);

  React.useEffect(() => {
    api<any>("/api/bnr/security/timeout").then(r => setMinutes(r.mine || 30)).catch(() => { });
  }, [user?.role]);

  React.useEffect(() => {
    if (!user) return;
    let lastActive = Date.now();
    let warned = false;
    const bump = () => { lastActive = Date.now(); if (warned) { warned = false; setWarn(false); } };
    const evs: (keyof WindowEventMap)[] = ["mousemove", "keydown", "click", "scroll", "touchstart"];
    evs.forEach(e => window.addEventListener(e, bump, { passive: true }));
    const timer = setInterval(() => {
      const idleMs = Date.now() - lastActive;
      const limitMs = minutes * 60_000;
      if (idleMs >= limitMs) {
        logout(); // the fee-desk draft is already persisted (localStorage) — nothing is lost
      } else if (idleMs >= limitMs - 60_000) {
        if (!warned) { warned = true; setWarn(true); }
        setCountdown(Math.max(0, Math.ceil((limitMs - idleMs) / 1000)));
      } else if (warned) {
        warned = false; setWarn(false);
      }
    }, 1000);
    return () => { evs.forEach(e => window.removeEventListener(e, bump)); clearInterval(timer); };
  }, [user, minutes, logout]);

  if (!user || !warn) return null;
  return (
    <Modal open onClose={() => { }} title="Still there?" eyebrow="Session security"
      footer={<>
        <Button variant="outline" onClick={() => logout()}>Log out now</Button>
        <Button variant="primary" onClick={() => setWarn(false)}>Stay signed in</Button>
      </>}>
      <Banner tone="warn" title={`You will be signed out in ${countdown} second${countdown === 1 ? "" : "s"}`}>
        For security, idle sessions end after {minutes} minutes (per role). Nothing is lost — the fee-desk
        draft is preserved and restored when you sign back in.
      </Banner>
      <p className="mt-2 flex items-center gap-1.5 text-[12px] text-slate-400"><Clock className="h-3.5 w-3.5" /> Timeout configured in Administration › Security › Session timeout.</p>
    </Modal>
  );
}

/* ============================ B04 — privacy mode ============================ */

let privacyListeners: (() => void)[] = [];
let revealedUntil = 0;
function notifyPrivacy() { revealedUntil = revealedUntil; privacyListeners.forEach(l => l()); }

export function usePrivacyMode() {
  const user = useApp(s => s.user);
  const [revealed, setRevealed] = React.useState(Date.now() < revealedUntil);
  React.useEffect(() => {
    const l = () => setRevealed(Date.now() < revealedUntil);
    privacyListeners.push(l);
    const t = setInterval(l, 1000); // re-blur check every second (30 s auto re-blur)
    return () => { privacyListeners = privacyListeners.filter(x => x !== l); clearInterval(t); };
  }, []);
  const canReveal = ["School Admin", "Principal", "Accounts", "Cashier", "Auditor"].includes(user?.role || "");
  const reveal = async (screen: string) => {
    if (!canReveal) return;
    try { await api<any>("/api/bnr/privacy/reveal", { method: "POST", body: JSON.stringify({ screen }) }); } catch { return; }
    revealedUntil = Date.now() + 30_000;
    notifyPrivacy();
  };
  return { revealed, canReveal, reveal };
}

/** Blurs any money figure unless privacy is revealed (B04). Wrap desk totals and balances. */
export function MoneyText({ children, screen = "fee desk" }: { children: React.ReactNode; screen?: string }) {
  const { revealed, canReveal, reveal } = usePrivacyMode();
  const blurred = !revealed;
  return (
    <span className="inline-flex items-center gap-1">
      <span className={blurred ? "blur-[5px] select-none" : ""}>{children}</span>
      {blurred && (
        <button aria-label="Reveal amount" title="Reveal (audited, re-blurs after 30 s)"
          onClick={() => reveal(screen)}
          className={canReveal ? "text-slate-400 hover:text-lx-primary" : "cursor-not-allowed text-slate-300"}
          disabled={!canReveal}>
          <Eye className="h-3.5 w-3.5" />
        </button>
      )}
      {!blurred && <EyeOff className="h-3.5 w-3.5 text-slate-300" aria-hidden />}
    </span>
  );
}

/* ====================== B05 — Smart Actions + floating "+" ====================== */

const ACTIONS: Record<string, { label: string; icon: any; go: (n: any) => void }[]> = {
  Cashier: [
    { label: "Collect fee", icon: IndianRupee, go: n => n("finance", "fee") },
    { label: "My collections", icon: FileText, go: n => n("finance", "reports") },
  ],
  "Front Office": [
    { label: "New enquiry", icon: Phone, go: n => n("admissions", "pipeline", { enq_open: 1 }, "Admission Pipeline") },
    { label: "Follow-ups", icon: Zap, go: n => n("admissions", "pipeline") },
  ],
  "Admission Officer": [
    { label: "New enquiry", icon: Phone, go: n => n("admissions", "pipeline", { enq_open: 1 }, "Admission Pipeline") },
    { label: "New application", icon: FileText, go: n => n("admissions", "pipeline") },
  ],
  Registrar: [
    { label: "Quick Admit", icon: UserPlus, go: n => n("students", undefined, { quick_admit: 1 }, "Students") },
    { label: "New application", icon: FileText, go: n => n("admissions", "pipeline") },
  ],
  Accounts: [
    { label: "New expense", icon: Wallet, go: n => n("finance", "bnr-expenses", undefined, "Expenses & Payments") },
    { label: "Day Sheet", icon: FileText, go: n => n("finance", "bnr-bank", undefined, "Bank & Cash") },
  ],
  Accountant: [
    { label: "New expense", icon: Wallet, go: n => n("finance", "bnr-expenses", undefined, "Expenses & Payments") },
    { label: "Day Sheet", icon: FileText, go: n => n("finance", "bnr-bank", undefined, "Bank & Cash") },
  ],
  Principal: [
    { label: "Quick Admit", icon: UserPlus, go: n => n("students", undefined, { quick_admit: 1 }, "Students") },
    { label: "Send announcement", icon: Phone, go: n => n("communication") },
  ],
  "School Admin": [
    { label: "New student (Quick Admit)", icon: UserPlus, go: n => n("students", undefined, { quick_admit: 1 }, "Students") },
    { label: "Send announcement", icon: Phone, go: n => n("communication") },
    { label: "New expense", icon: Wallet, go: n => n("finance", "bnr-expenses", undefined, "Expenses & Payments") },
  ],
  Teacher: [
    { label: "Lesson plan", icon: FileText, go: n => n("academics", "lesson-plan") },
    { label: "Mark attendance", icon: Zap, go: n => n("academics") },
  ],
};

export function roleActions(role?: string) {
  return ACTIONS[role || ""] || [
    { label: "Universal search", icon: Zap, go: () => { } },
  ];
}

export function SmartActionsCard() {
  const user = useApp(s => s.user);
  const navigate = useApp(s => s.navigate);
  const actions = roleActions(user?.role);
  if (!user) return null;
  return (
    <Panel title="Smart Actions" subtitle={`B05 · shortcuts for ${user.role}`}>
      <div className="flex flex-wrap gap-2">
        {actions.map(a => (
          <Button key={a.label} variant="outline" icon={a.icon} onClick={() => a.go(navigate)}>{a.label}</Button>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-slate-400">Each shortcut opens the canonical screen — nothing is duplicated.</p>
    </Panel>
  );
}

export function FloatingPlus() {
  const user = useApp(s => s.user);
  const navigate = useApp(s => s.navigate);
  const [open, setOpen] = React.useState(false);
  const actions = roleActions(user?.role);
  if (!user) return null;
  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2 print:hidden">
      {open && (
        <div className="w-56 rounded-2xl border border-lx-border bg-white p-1.5 shadow-xl">
          {actions.map(a => (
            <button key={a.label} onClick={() => { setOpen(false); a.go(navigate); }}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-lx-navy hover:bg-lx-soft">
              <a.icon className="h-4 w-4 text-lx-primary" />{a.label}
            </button>
          ))}
        </div>
      )}
      <button aria-label="Quick create" onClick={() => setOpen(o => !o)}
        className="flex h-12 w-12 items-center justify-center rounded-full bg-lx-primary text-white shadow-lg transition-transform hover:scale-105">
        {open ? <X className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
      </button>
    </div>
  );
}
