"use client";
// LearnX store — auth session + route state with breadcrumbs, persisted.
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type User = { id: number; name: string; email: string; role: string; branch: string; employee_id?: string };

export type Route = { module: string; view?: string; params?: Record<string, any> };

type Crumb = { label: string; module?: string; view?: string; params?: Record<string, any> };

type State = {
  user: User | null;
  route: Route;
  crumbs: Crumb[];
  sidebarOpen: boolean;
  sidebarCollapsed: boolean;
  campus: string;
  term: string;   // B01 (v3): Term scope read from the header by lists, KPIs and reports
  board: string;  // B01 (v3): Board / curriculum scope (CBSE, ICSE, IGCSE, state board…)
  setUser: (u: User | null) => void;
  navigate: (module: string, view?: string, params?: Record<string, any>, crumbLabel?: string | (string | { label: string; view?: string; params?: Record<string, any> })[]) => void;
  back: () => void;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebarCollapsed: () => void;
  setCampus: (c: string) => void;
  setTerm: (t: string) => void;
  setBoard: (b: string) => void;
};

// The former "Control Tower & Suite" sidebar module was dissolved into the modules
// each workspace belongs to. Old links (notifications, Command Centre answers, saved
// routes, the tower's own tiles) still arrive as suite:* / tower:* and are rewritten here.
export const SUITE_HOME: Record<string, [string, string, string]> = {
  hub: ["administration", "control-tower", "Control Tower"],
  "control-tower": ["administration", "control-tower", "Control Tower"],
  fleet: ["operations", "fleet", "Fleet, Fuel & Maintenance"],
  assets: ["operations", "assets", "Assets & Maintenance"],
  wallet: ["operations", "canteen", "Canteen & POS"],
  store: ["finance", "procurement", "Procurement & Purchase"],
  donations: ["finance", "donations", "Donations & Alumni"],
  events: ["finance", "events", "Event & Project Accounts"],
  budget: ["finance", "budget", "Budget & Board Studio"],
  compliance: ["administration", "compliance-calendar", "Compliance Calendar & Insurance"],
  vault: ["administration", "vault", "Document Vault & e-Sign"],
  portals: ["administration", "portals", "Self-service Portals"],
  "master-data": ["administration", "master-data", "Master Data Manager"],
};
export function rehome(module: string, view?: string): { module: string; view?: string; label?: string } {
  if (module === "tower") return { module: "administration", view: "control-tower", label: "Control Tower" };
  if (module !== "suite") return { module, view };
  const h = SUITE_HOME[view || "hub"] || SUITE_HOME.hub;
  return { module: h[0], view: h[1], label: h[2] };
}

export const useApp = create<State>()(
  persist(
    (set, get) => ({
      user: null,
      route: { module: "dashboard" },
      crumbs: [{ label: "Dashboard" }],
      sidebarOpen: false,
      sidebarCollapsed: false,
      campus: "All HQ",
      term: (typeof window !== "undefined" && ["6","7","8","9"].includes(new Date().getMonth().toString())) ? "Term 1"
        : (typeof window !== "undefined" && ["10","11","12"].includes(new Date().getMonth().toString())) ? "Term 2" : "Term 3",
      board: "CBSE",
      setUser: (u) => set({ user: u }),
      navigate: (module0, view0, params, crumbLabel0) => {
        const h = rehome(module0, view0);
        const module = h.module, view = h.view;
        const crumbLabel = h.label && (module0 === "suite" || module0 === "tower") ? h.label : crumbLabel0;
        const raw: (string | { label: string; view?: string; params?: Record<string, any> })[] = Array.isArray(crumbLabel) ? crumbLabel : [crumbLabel || view || moduleLabel(module)];
        // Crumb entries may be plain labels or {label, view, params} objects so an
        // intermediate crumb (e.g. the Support hub) can navigate back to its real view.
        const labels: { label: string; view?: string; params?: Record<string, any> }[] = raw.map(x => typeof x === "string" ? { label: x } : x);
        const next: Crumb[] = [{ label: "Dashboard", module: "dashboard" }];
        if (module !== "dashboard") next.push({ label: moduleLabel(module), module });
        for (let i = 0; i < labels.length; i++) {
          const isLast = i === labels.length - 1;
          next.push({ label: labels[i].label, module, view: isLast ? view : labels[i].view, params: isLast ? params : labels[i].params });
        }
        set({ route: { module, view, params }, crumbs: next.slice(0, 7), sidebarOpen: false });
      },
      back: () => {
        const { crumbs } = get();
        if (crumbs.length <= 1) return set({ route: { module: "dashboard" }, crumbs: [{ label: "Dashboard" }] });
        const target = crumbs[crumbs.length - 2];
        set({ route: { module: target.module || "dashboard", view: target.view, params: target.params }, crumbs: crumbs.slice(0, -1) });
      },
      setSidebarOpen: (open) => set({ sidebarOpen: open }),
      toggleSidebarCollapsed: () => set({ sidebarCollapsed: !get().sidebarCollapsed }),
      setCampus: (c) => set({ campus: c }),
      setTerm: (t) => set({ term: t }),
      setBoard: (b) => set({ board: b }),
    }),
    {
      name: "learnx_state",
      partialize: (s) => ({ user: s.user, route: s.route, crumbs: s.crumbs, campus: s.campus, sidebarCollapsed: s.sidebarCollapsed }) as any,
      // A saved route that points at the dissolved suite module lands on its new home.
      merge: (persisted: any, current) => {
        const m = { ...current, ...(persisted || {}) } as State;
        if (m.route && (m.route.module === "suite" || m.route.module === "tower")) {
          const h = rehome(m.route.module, m.route.view);
          m.route = { module: h.module, view: h.view, params: m.route.params };
          m.crumbs = [{ label: "Dashboard", module: "dashboard" }, { label: moduleLabel(h.module), module: h.module }, { label: h.label || "", module: h.module, view: h.view }];
        }
        return m;
      },
    }
  )
);

export function moduleLabel(module: string): string {
  const map: Record<string, string> = {
    dashboard: "Dashboard", admissions: "Admissions", academics: "Academics", lms: "LMS", students: "Students",
    staff: "Staff", finance: "Finance", operations: "Operations", communication: "Communication",
    ai: "AI Center", reports: "Reports", administration: "Administration", settings: "Settings",
    // Merged module (user request): one row for the tower + the eleven-module suite.
    tower: "Control Tower & Suite", suite: "Suite",
    // Student portal
    mytimetable: "My Timetable", myhomework: "Homework", myattendance: "Attendance", myresults: "Exams & Results", myfees: "Fees",
    mylibrary: "Library", mytransport: "Transport", myactivities: "Clubs & Events", myprofile: "My Profile",
  };
  return map[module] || module;
}
