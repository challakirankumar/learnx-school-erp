"use client";
import { DLOC } from "@/lib/school/locale";
// Top header — search bar (⌘K), live clock, All HQ campus selector, quick actions,
// notifications bell with real unread count, user profile dropdown
import { useEffect, useState, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Search, Building2, Bell, ChevronDown, Pencil, UserPlus, Megaphone,
  ClipboardCheck, FileSpreadsheet, CalendarDays, CheckCheck, LogOut, Settings as SettingsIcon,
} from "lucide-react";
import { api } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Avatar } from "@/components/school/shared";
import { CommandPalette } from "./command-palette";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger, DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const CAMPUSES = [
  { key: "all", label: "All HQ" },
  { key: "primary", label: "Primary Wing" },
  { key: "middle", label: "Middle School" },
  { key: "high", label: "Senior Wing" },
];

function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const update = () => setNow(new Date());
    const t0 = setTimeout(update, 0);
    const t = setInterval(update, 30000);
    return () => {
      clearTimeout(t0);
      clearInterval(t);
    };
  }, []);
  return now;
}

export function Header() {
  const { user, campus, setCampus, go, logout } = useApp();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const now = useClock();
  const qc = useQueryClient();

  const { data: notif } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api<{ notifications: any[]; unread: number }>("/notifications"),
    refetchInterval: 60000,
  });
  const unread = notif?.unread ?? 0;

  const markAllRead = useCallback(async () => {
    try {
      await api("/notifications/read", { method: "POST" });
      qc.invalidateQueries({ queryKey: ["notifications"] });
    } catch { /* noop */ }
  }, [qc]);

  const dateLabel = now
    ? now.toLocaleDateString(DLOC(), { weekday: "short", month: "short", day: "numeric" }) +
      " · " +
      now.toLocaleTimeString(DLOC(), { hour: "numeric", minute: "2-digit", hour12: true })
    : "";

  return (
    <header className="h-16 bg-white border-b border-slate-200 flex items-center gap-3 px-4 lg:px-6 sticky top-0 z-30">
      {/* Search */}
      <button
        onClick={() => setPaletteOpen(true)}
        className="hidden md:flex items-center gap-2.5 w-80 rounded-full bg-slate-100 hover:bg-slate-200/70 transition-colors px-4 h-9 text-left"
      >
        <Search className="h-4 w-4 text-slate-400 shrink-0" />
        <span className="text-sm text-slate-400 flex-1 truncate">Search students, staff, modules...</span>
        <kbd className="text-[10px] font-sans font-medium text-slate-500 bg-slate-200 rounded-md px-1.5 py-0.5">⌘K</kbd>
      </button>
      <button
        onClick={() => setPaletteOpen(true)}
        className="md:hidden p-2 rounded-full bg-slate-100 text-slate-500"
        aria-label="Search"
      >
        <Search className="h-4 w-4" />
      </button>

      <div className="flex-1" />

      {/* Live date/time */}
      <span className="hidden lg:block text-sm font-medium text-slate-600 tabular-nums">{dateLabel}</span>

      {/* Campus selector */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-9 gap-2 text-[13px] font-medium text-slate-700 border-slate-200">
            <Building2 className="h-4 w-4 text-slate-400" />
            <span className="hidden sm:inline">{CAMPUSES.find((c) => c.key === campus)?.label || "All HQ"}</span>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuLabel className="text-xs text-slate-500">Filter dashboard by wing</DropdownMenuLabel>
          {CAMPUSES.map((c) => (
            <DropdownMenuCheckboxItem
              key={c.key}
              checked={campus === c.key}
              onCheckedChange={() => setCampus(c.key)}
            >
              {c.label}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Quick create (pencil) */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-9 w-9 rounded-lg bg-violet-50 text-violet-600 hover:bg-violet-100 hover:text-violet-700" aria-label="Quick actions">
            <Pencil className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="text-xs text-slate-500">Quick actions</DropdownMenuLabel>
          <DropdownMenuItem onClick={() => go({ module: "students", view: "new" })}>
            <UserPlus className="h-4 w-4 text-slate-400" /> Enroll new student
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => go({ module: "communication", view: "compose" })}>
            <Megaphone className="h-4 w-4 text-slate-400" /> Post announcement
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => go({ module: "attendance", view: "mark" })}>
            <ClipboardCheck className="h-4 w-4 text-slate-400" /> Mark attendance
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => go({ module: "marks", view: "board" })}>
            <FileSpreadsheet className="h-4 w-4 text-slate-400" /> Enter marks
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => go({ module: "academics", view: "calendar" })}>
            <CalendarDays className="h-4 w-4 text-slate-400" /> Academic calendar
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Notifications */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className="relative p-2 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors"
            aria-label={`Notifications (${unread} unread)`}
          >
            <Bell className="h-[18px] w-[18px]" />
            {unread > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-[380px] p-0">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <span className="text-sm font-semibold text-slate-800">Notifications</span>
            <button onClick={markAllRead} className="text-xs font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1">
              <CheckCheck className="h-3.5 w-3.5" /> Mark all read
            </button>
          </div>
          <div className="max-h-[380px] overflow-y-auto learnx-scroll">
            {(notif?.notifications || []).length === 0 && (
              <p className="py-8 text-center text-sm text-slate-400">No notifications</p>
            )}
            {(notif?.notifications || []).slice(0, 12).map((n) => (
              <div
                key={n.id}
                className={cn("px-4 py-3 border-b border-slate-50 flex gap-3", !n.is_read && "bg-indigo-50/40")}
              >
                <span className={cn("mt-1.5 h-2 w-2 rounded-full shrink-0", n.is_read ? "bg-slate-200" : "bg-indigo-500")} />
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-slate-800 leading-snug">{n.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{n.body}</p>
                  <p className="text-[11px] text-slate-400 mt-1">{n.type} · {String(n.created_at).slice(0, 10)}</p>
                </div>
              </div>
            ))}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Profile */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex items-center gap-2.5 rounded-xl pl-1 pr-2 py-1 hover:bg-slate-100 transition-colors" aria-label="Account">
            <Avatar name={user?.name || "User"} color={user?.avatar_color} size={36} />
            <span className="hidden sm:block text-left">
              <span className="block text-[13px] font-semibold text-slate-800 leading-tight">{user?.name}</span>
              <span className="block text-[11px] text-slate-500 leading-tight">
                {user?.role === "SUPER_ADMIN"
                  ? "School Super Admin"
                  : user?.role === "PRINCIPAL"
                  ? "Principal"
                  : user?.role === "ACCOUNTANT"
                  ? "Accounts Officer"
                  : "Teacher"}
              </span>
            </span>
            <ChevronDown className="h-4 w-4 text-slate-400 hidden sm:block" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel>
            <p className="text-sm font-semibold text-slate-800">{user?.name}</p>
            <p className="text-xs font-normal text-slate-500">{user?.email}</p>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => go({ module: "settings" })}>
            <SettingsIcon className="h-4 w-4 text-slate-400" /> Settings
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => go({ module: "admin" })}>
            <Building2 className="h-4 w-4 text-slate-400" /> Administration
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-red-600 focus:text-red-600" onClick={() => logout()}>
            <LogOut className="h-4 w-4" /> Logout
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <CommandPalette open={paletteOpen} setOpen={setPaletteOpen} />
    </header>
  );
}
