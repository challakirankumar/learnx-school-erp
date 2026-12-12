"use client";
// ⌘K command palette — searches students, staff, sections & modules (live API)
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import {
  GraduationCap, Users, LayoutGrid, BookOpen, ArrowRight, School,
} from "lucide-react";
import { api } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Avatar } from "@/components/school/shared";

type SearchResults = {
  students: any[];
  staff: any[];
  sections: any[];
  modules: { key: string; label: string }[];
};

export function CommandPalette({ open, setOpen }: { open: boolean; setOpen: (o: boolean) => void }) {
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<SearchResults>({ students: [], staff: [], sections: [], modules: [] });
  const [loading, setLoading] = useState(false);
  const { go, drill, crumbs } = useApp();

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, setOpen]);

  useEffect(() => {
    if (!open) return;
    if (term.trim().length < 2) {
      setResults({ students: [], staff: [], sections: [], modules: [] });
      return;
    }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await api<SearchResults>(`/search?q=${encodeURIComponent(term.trim())}`);
        setResults(res);
      } catch {
        setResults({ students: [], staff: [], sections: [], modules: [] });
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => clearTimeout(t);
  }, [term, open]);

  const openStudent = (s: any) => {
    setOpen(false);
    go({ module: "students" });
    setTimeout(() => drill(
      { module: "students", view: "profile", studentId: s.id },
      { label: s.full_name, route: { module: "students", view: "profile", studentId: s.id } }
    ), 10);
  };
  const openStaff = (t: any) => {
    setOpen(false);
    go({ module: "staff" });
    setTimeout(() => drill(
      { module: "staff", view: "profile", teacherId: t.id },
      { label: t.full_name, route: { module: "staff", view: "profile", teacherId: t.id } }
    ), 10);
  };
  const openSection = (s: any) => {
    setOpen(false);
    go({ module: "academics" });
    setTimeout(() => drill(
      { module: "academics", view: "section", sectionId: s.id },
      { label: `${s.grade}-${s.section}`, route: { module: "academics", view: "section", sectionId: s.id } }
    ), 10);
  };
  const openModule = (m: any) => {
    setOpen(false);
    go({ module: m.key });
  };

  const hasAny =
    results.students.length + results.staff.length + results.sections.length + results.modules.length > 0;

  return (
    <CommandDialog open={open} onOpenChange={setOpen} title="Search" description="Search students, staff, sections and modules">
      <CommandInput placeholder="Search students, staff, modules..." value={term} onValueChange={setTerm} />
      <CommandList className="learnx-scroll">
        {term.trim().length >= 2 && !loading && !hasAny && <CommandEmpty>No results found.</CommandEmpty>}
        {term.trim().length < 2 && (
          <CommandEmpty>Type at least 2 characters to search across the school.</CommandEmpty>
        )}
        {results.modules.length > 0 && (
          <CommandGroup heading="Modules">
            {results.modules.map((m) => (
              <CommandItem key={m.key} onSelect={() => openModule(m)} value={`module ${m.label}`}>
                <LayoutGrid className="h-4 w-4 text-slate-400" />
                <span>{m.label}</span>
                <ArrowRight className="ml-auto h-3.5 w-3.5 text-slate-300" />
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {results.students.length > 0 && (
          <CommandGroup heading="Students">
            {results.students.map((s) => (
              <CommandItem key={s.id} onSelect={() => openStudent(s)} value={`student ${s.full_name} ${s.admission_no}`}>
                <Avatar name={s.full_name} color={s.photo_color} size={22} />
                <span className="font-medium">{s.full_name}</span>
                <span className="text-xs text-slate-400 ml-1">{s.admission_no}</span>
                <span className="ml-auto text-[11px] font-semibold text-indigo-600 bg-indigo-50 rounded-md px-1.5 py-0.5">
                  {s.grade}-{s.section}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {results.staff.length > 0 && (
          <CommandGroup heading="Staff">
            {results.staff.map((t) => (
              <CommandItem key={t.id} onSelect={() => openStaff(t)} value={`staff ${t.full_name}`}>
                <Users className="h-4 w-4 text-slate-400" />
                <span className="font-medium">{t.full_name}</span>
                <span className="text-xs text-slate-400 ml-1">{t.designation} · {t.department}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {results.sections.length > 0 && (
          <CommandGroup heading="Classes">
            {results.sections.map((s) => (
              <CommandItem key={s.id} onSelect={() => openSection(s)} value={`section ${s.grade}-${s.section}`}>
                <School className="h-4 w-4 text-slate-400" />
                <span className="font-medium">{s.grade}-{s.section}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}
