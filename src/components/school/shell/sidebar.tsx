"use client";
// Sidebar — PDF §3: 240px white rail, active item light-blue bg (#EDF3FF) + primary blue (#4169C9)
import { LayoutGrid, UserPlus, BookOpen, Monitor, GraduationCap, Users, ClipboardList, MessageSquare, Bot, BarChart3, Shield, Settings, LogOut, ChevronsLeft, ChevronsRight, ClipboardCheck } from "lucide-react";
import { CurrencyIcon as IndianRupee } from "@/components/school/currency-icon";
import { useApp, ModuleKey } from "@/lib/school/store";
import { LearnXLogo } from "@/components/school/learnx-logo";
import { cn } from "@/lib/utils";

const NAV: { key: ModuleKey; label: string; icon: any }[] = [
  { key: "dashboard", label: "Dashboard", icon: LayoutGrid },
  { key: "admissions", label: "Admissions", icon: UserPlus },
  { key: "academics", label: "Academics", icon: BookOpen },
  { key: "lms", label: "LMS", icon: Monitor },
  { key: "students", label: "Students", icon: GraduationCap },
  { key: "staff", label: "Staff", icon: Users },
  { key: "finance", label: "Finance", icon: IndianRupee },
  { key: "operations", label: "Operations", icon: ClipboardList },
  { key: "communication", label: "Communication", icon: MessageSquare },
  { key: "ai", label: "AI Center", icon: Bot },
  { key: "reports", label: "Reports", icon: BarChart3 },
  { key: "admin", label: "Administration", icon: Shield },
  { key: "settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const { route, go, user, logout, sidebarCollapsed, toggleSidebar } = useApp();
  const collapsed = sidebarCollapsed;

  return (
    <aside
      className={cn(
        "fixed inset-y-0 left-0 z-40 bg-white border-r border-slate-200 flex flex-col transition-all duration-200",
        collapsed ? "w-[72px]" : "w-[240px]"
      )}
    >
      {/* Logo */}
      <div className={cn("h-16 flex items-center border-b border-slate-100 shrink-0", collapsed ? "justify-center px-2" : "px-5 justify-between")}>
        <button onClick={() => go({ module: "dashboard" })} className="flex items-center" aria-label="LearnX home">
          <LearnXLogo size={collapsed ? 26 : 28} showText={!collapsed} />
        </button>
        {!collapsed && (
          <button
            onClick={toggleSidebar}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            aria-label="Collapse sidebar"
          >
            <ChevronsLeft className="h-4 w-4" />
          </button>
        )}
      </div>
      {collapsed && (
        <button
          onClick={toggleSidebar}
          className="mx-auto mt-2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          aria-label="Expand sidebar"
        >
          <ChevronsRight className="h-4 w-4" />
        </button>
      )}

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto learnx-scroll px-3 py-3 space-y-1">
        {NAV.map(({ key, label, icon: Icon }) => {
          const isActive =
            route.module === key ||
            (key === "academics" && route.module === "marks") ||
            (key === "operations" && route.module === "attendance");
          return (
            <button
              key={key}
              onClick={() => go({ module: key })}
              title={collapsed ? label : undefined}
              className={cn(
                "w-full flex items-center gap-3 rounded-xl text-[13.5px] font-medium transition-all duration-150 group relative",
                collapsed ? "justify-center py-2.5" : "px-3 py-2.5",
                isActive
                  ? "bg-[#EDF3FF] text-[#4169C9] shadow-[inset_3px_0_0_0_#4169C9] sm:shadow-none"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              )}
            >
              <span
                className={cn(
                  "flex items-center justify-center rounded-lg shrink-0 transition-colors",
                  collapsed ? "h-6 w-6" : "h-7 w-7",
                  isActive ? "bg-white text-[#4169C9] shadow-sm" : "text-slate-500 group-hover:text-slate-700"
                )}
              >
                <Icon className={collapsed ? "h-4 w-4" : "h-[17px] w-[17px]"} strokeWidth={2} />
              </span>
              {!collapsed && <span className={cn(isActive && "font-semibold")}>{label}</span>}
              {!collapsed && isActive && key === "dashboard" && (
                <ClipboardCheck className="ml-auto h-4 w-4 text-indigo-400" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Logout */}
      <div className="border-t border-slate-200 p-3 shrink-0">
        <button
          onClick={() => logout()}
          className={cn(
            "w-full flex items-center gap-3 rounded-xl text-[13.5px] font-medium text-slate-600 hover:bg-red-50 hover:text-red-600 transition-colors py-2.5",
            collapsed ? "justify-center" : "px-3"
          )}
          title={collapsed ? "Logout" : undefined}
        >
          <span className="flex items-center justify-center h-7 w-7 rounded-lg text-slate-500">
            <LogOut className="h-[17px] w-[17px]" />
          </span>
          {!collapsed && <span>Logout</span>}
        </button>
      </div>
    </aside>
  );
}
