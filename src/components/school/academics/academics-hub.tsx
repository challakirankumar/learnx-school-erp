"use client";
// Academics — PDF §10 module hub (12 cards) + child pages:
// Academic Management (grades & sections), Curriculum & Subjects, Learning Path Viewer,
// Syllabus & Lessons (Module A coverage), Study Resources, Smart Timetable, Academic Hub,
// Homework Management, Examinations, Unit Tests, Results & Score Cards, Report Cards &
// Certificates (Module B transcripts + vault). Breadcrumbs per catalogue §22.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  GraduationCap, BookOpen, Route, ListChecks, Library, CalendarClock, School, ClipboardList,
  FileCheck2, PenLine, Trophy, Award, ArrowRight, Search, Plus, Download, Globe2, ClipboardCheck,
} from "lucide-react";
import { api, fmtDate } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader } from "@/components/school/shared";
import { Skeleton } from "@/components/ui/skeleton";
import { ModuleHub, KpiCard, TabBar, DataTable, Pager, Panel, Chip, Bar, FilterBar, Money } from "@/components/school/hub";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/* ------------------------------ Hub (12 cards) ------------------------------ */
export function AcademicsHub() {
  const { go, drill } = useApp();
  const { data } = useQuery({ queryKey: ["academics-overview"], queryFn: () => api<any>("/academics/overview") });
  /* Edition 12 (M44): the Nigerian section + its Studio show only when the signed-in
     account can reach school_structure (Bright Heritage staff or the Super Admin). */
  const { data: caps } = useQuery({ queryKey: ["cc-caps"], queryFn: () => api<any>("/api/v1/cc/me/capabilities"), staleTime: 60000 });
  const ngTools: string[] = caps?.tools ?? [];
  const cards = [
    { title: "Academic Management", desc: "Grades, sections and class structure across all wings.", icon: <GraduationCap className="h-[18px] w-[18px]" />, route: { module: "academics", view: "classes" }, meta: `${data?.grades?.length ?? 12} grades` },
    { title: "Curriculum & Subjects", desc: "Subject catalogue, boards and class-subject mapping.", icon: <BookOpen className="h-[18px] w-[18px]" />, route: { module: "academics", view: "subjects" }, meta: "CBSE" },
    { title: "Learning Path Viewer", desc: "Curriculum progression — units, chapters and topics by grade.", icon: <Route className="h-[18px] w-[18px]" />, route: { module: "academics", view: "learning-path" }, meta: "Progression" },
    { title: "Syllabus & Lessons", desc: "Syllabus coverage tracker, lesson plans and pacing.", icon: <ListChecks className="h-[18px] w-[18px]" />, route: { module: "academics", view: "coverage" }, meta: "Coverage" },
    { title: "Study Resources", desc: "Notes, worksheets, videos and sample papers repository.", icon: <Library className="h-[18px] w-[18px]" />, route: { module: "academics", view: "resources" }, meta: "Repository" },
    { title: "Smart Timetable", desc: "Section timetables, teacher allocation and calendar.", icon: <CalendarClock className="h-[18px] w-[18px]" />, route: { module: "academics", view: "timetable" }, meta: "58 sections" },
    { title: "Academic Hub", desc: "Academic calendar, events and term milestones.", icon: <School className="h-[18px] w-[18px]" />, route: { module: "academics", view: "calendar" }, meta: "AY 2026-27" },
    { title: "Homework Management", desc: "Assignments by class, submissions and review.", icon: <ClipboardList className="h-[18px] w-[18px]" />, route: { module: "academics", view: "homework" }, meta: "Homework" },
    { title: "Examinations", desc: "Exam sessions, marks entry board and publishing.", icon: <FileCheck2 className="h-[18px] w-[18px]" />, route: { module: "marks" }, meta: "Exams" },
    { title: "Unit Tests", desc: "Class unit tests, marks and topic coverage.", icon: <PenLine className="h-[18px] w-[18px]" />, route: { module: "academics", view: "unit-tests" }, meta: "Tests" },
    { title: "Results & Score Cards", desc: "Result sessions, marks lists and scorecards.", icon: <Trophy className="h-[18px] w-[18px]" />, route: { module: "marks", view: "results" }, meta: "Results" },
    { title: "Report Cards & Certificates", desc: "Templates, batch generation, transcripts and certificates.", icon: <Award className="h-[18px] w-[18px]" />, route: { module: "academics", view: "report-cards" }, meta: "Vault" },
    ...(ngTools.includes("school_structure") ? [
      { title: "Nigeria · Results & Report Cards", desc: "Early Childhood, Primary 1–6, JSS 1–3, SSS 1–3 — three terms, termly and cumulative cards.", icon: <Globe2 className="h-[18px] w-[18px]" />, route: { module: "academics", view: "nigeria" }, meta: "Bright Heritage" },
      { title: "Report Card Studio", desc: "Set up the card, enter scores and remarks, check the broadsheet, generate and publish.", icon: <ClipboardCheck className="h-[18px] w-[18px]" />, route: { module: "academics", view: "rc-studio" }, meta: "3 terms" },
    ] : []),
  ];
  return (
    <ModuleHub
      title="Academics"
      description="Curriculum, classrooms, syllabus coverage, examinations and student progress — all connected."
      cards={cards}
      onOpen={(r) => (r.view ? drill(r, { label: labelFor(r.view), route: r }) : go(r))}
    />
  );
}
export function labelFor(view: string) {
  return ({ classes: "Academic Management", subjects: "Curriculum & Subjects", "learning-path": "Learning Path Viewer",
    coverage: "Syllabus & Lessons", resources: "Study Resources", timetable: "Smart Timetable", calendar: "Academic Hub",
    homework: "Homework Management", "unit-tests": "Unit Tests", "report-cards": "Report Cards & Certificates",
    nigeria: "Nigeria · Results & Report Cards", "rc-studio": "Report Card Studio",
  } as any)[view] || "Academics";
}

/* ------------------------------ Subjects ------------------------------ */
export function SubjectsCatalog() {
  const { drill } = useApp();
  const { data, isLoading } = useQuery({ queryKey: ["acad-subjects"], queryFn: () => api<any>("/acad/subjects") });
  const [search, setSearch] = useState("");
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  const rows = (data?.rows || []).filter((r: any) => r.name.toLowerCase().includes(search.toLowerCase()));
  return (
    <div className="space-y-4">
      <Breadcrumbs />
      <PageHeader title="Curriculum & Subjects" description="Subject master used by academics, LMS, exams, reports and communication audiences." />
      <FilterBar>
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search subjects…" className="pl-9 h-9 rounded-xl" />
        </div>
      </FilterBar>
      <DataTable
        columns={[
          { key: "name", label: "Subject", render: (r) => <span className="font-semibold text-[#182E55]">{r.name}</span> },
          { key: "code", label: "Code" },
          { key: "type", label: "Type", render: (r) => <Chip status={r.type === "CORE" ? "core" : r.type}>{r.type}</Chip> },
          { key: "sections", label: "Sections" },
          { key: "teachers", label: "Teachers" },
          {
            key: "act", label: "", render: (r) => (
              <button onClick={() => drill({ module: "academics", view: "subject", subjectId: r.id }, { label: r.name, route: { module: "academics", view: "subject", subjectId: r.id } })}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#4169C9] hover:gap-2 transition-all">Subject Detail <ArrowRight className="h-3.5 w-3.5" /></button>
            ),
          },
        ]}
        rows={rows}
      />
    </div>
  );
}

export function SubjectDetail({ subjectId }: { subjectId: number }) {
  const { data, isLoading } = useQuery({ queryKey: ["acad-subject", subjectId], queryFn: () => api<any>(`/acad/subjects/${subjectId}`) });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  const s = data?.subject;
  return (
    <div className="space-y-4">
      <Breadcrumbs extra={[{ label: s?.name, route: { module: "academics", view: "subject", subjectId } }]} />
      <PageHeader title={s?.name} description={`${s?.code} · ${s?.type} subject · average syllabus coverage ${data?.coverage_pct ? Math.round(data.coverage_pct) + "%" : "—"}`} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Sections" value={data?.sections?.length ?? 0} icon={<BookOpen className="h-5 w-5" />} />
        <KpiCard label="Teachers" value={new Set((data?.sections || []).map((x: any) => x.teacher)).size} tone="green" icon={<GraduationCap className="h-5 w-5" />} />
        <KpiCard label="Coverage" value={data?.coverage_pct ? Math.round(data.coverage_pct) + "%" : "—"} tone="orange" icon={<Bar pct={data?.coverage_pct || 0} />} />
        <KpiCard label="Type" value={s?.type} tone="purple" icon={<Award className="h-5 w-5" />} />
      </div>
      <Panel title="Class-subject mapping">
        <DataTable
          columns={[
            { key: "grade", label: "Grade" }, { key: "section", label: "Section" },
            { key: "teacher", label: "Teacher", render: (r) => r.teacher || "—" },
          ]}
          rows={data?.sections || []}
          empty="No sections assigned"
        />
      </Panel>
    </div>
  );
}

/* ------------------------------ Learning Path Viewer ------------------------------ */
export function LearningPathViewer() {
  const [grade, setGrade] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["learning-path", grade],
    queryFn: () => api<any>(`/acad/learning-path${grade ? `?grade=${encodeURIComponent(grade)}` : ""}`),
  });
  const bySubject: any = {};
  for (const r of data?.rows || []) (bySubject[`${r.grade} · ${r.subject}`] ||= []).push(r);
  return (
    <div className="space-y-4">
      <Breadcrumbs extra={[{ label: "Curriculum Progression", route: { module: "academics", view: "learning-path" } }]} />
      <PageHeader title="Learning Path Viewer" description="Curriculum progression — how units, chapters and topics sequence through each grade." />
      <FilterBar>
        <span className="text-[12px] font-semibold text-slate-500">Grade</span>
        {(data?.grades || ["Grade 1", "Grade 5", "Grade 8", "Grade 10", "Grade 12"]).map((g: string) => (
          <button key={g} onClick={() => setGrade(grade === g ? "" : g)}
            className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold border transition-colors ${grade === g ? "bg-[#4169C9] text-white border-[#4169C9]" : "bg-white border-[#D8E0EF] text-slate-600"}`}>{g}</button>
        ))}
      </FilterBar>
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {Object.entries(bySubject).slice(0, 12).map(([key, nodes]: any) => (
            <Panel key={key} title={key} actions={<span className="text-[11px] text-slate-400">{nodes.length} nodes</span>}>
              <div className="space-y-2.5">
                {nodes.slice(0, 8).map((n: any) => (
                  <div key={n.node} className="flex items-start gap-2.5">
                    <span className={`mt-1 h-2 w-2 rounded-full shrink-0 ${n.node_type === "unit" ? "bg-[#4169C9]" : n.node_type === "chapter" ? "bg-[#7456C7]" : "bg-slate-300"}`} />
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-[#182E55] leading-snug">{n.node}</p>
                      <p className="text-[11.5px] text-slate-400">{n.node_type} · {n.planned_periods ?? "—"} periods{n.coverage_entries ? ` · ${n.coverage_entries} coverage logs` : ""}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Study Resources ------------------------------ */
export function StudyResourcesPage() {
  const [type, setType] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["lms-resources", type], queryFn: () => api<any>(`/lms/resources${type ? `?type=${type}` : ""}`) });
  return (
    <div className="space-y-4">
      <Breadcrumbs />
      <PageHeader title="Study Resources" description="Notes, worksheets, videos and sample papers shared by teachers."
        actions={<Button className="bg-[#4169C9] hover:bg-[#3557b0] rounded-xl"><Plus className="h-4 w-4 mr-1.5" />Add resource</Button>} />
      <TabBar active={type} onChange={setType} tabs={[
        { key: "", label: "All" }, { key: "PDF notes", label: "PDF notes" }, { key: "Video", label: "Videos" },
        { key: "Presentation", label: "Presentations" }, { key: "Worksheet", label: "Worksheets" },
        { key: "Sample paper", label: "Sample papers" }, { key: "Question bank", label: "Question banks" },
      ]} />
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <DataTable
          columns={[
            { key: "title", label: "Title", render: (r) => <span className="font-semibold text-[#182E55]">{r.title}</span> },
            { key: "grade", label: "Grade" }, { key: "subject", label: "Subject" },
            { key: "type", label: "Type", render: (r) => <Chip>{r.type}</Chip> },
            { key: "uploaded_by_name", label: "Uploaded by" },
            { key: "size_kb", label: "Size", render: (r) => `${(r.size_kb / 1024).toFixed(1)} MB` },
            { key: "created_at", label: "Added", render: (r) => fmtDate(r.created_at?.slice(0, 10)) },
          ]}
          rows={data?.rows || []}
        />
      )}
    </div>
  );
}

/* ------------------------------ Smart Timetable ------------------------------ */
export function SmartTimetable() {
  const { drill } = useApp();
  const { data, isLoading } = useQuery({ queryKey: ["academics-overview"], queryFn: () => api<any>("/academics/overview") });
  return (
    <div className="space-y-4">
      <Breadcrumbs extra={[{ label: "Timetable", route: { module: "academics", view: "timetable" } }]} />
      <PageHeader title="Smart Timetable" description="Pick a section to view its weekly schedule, teacher allocation and room usage." />
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {(data?.sections || []).slice(0, 32).map((s: any) => (
            <button key={s.id} onClick={() => drill({ module: "academics", view: "section", sectionId: s.id }, { label: `${s.grade_name || ""} ${s.name}`, route: { module: "academics", view: "section", sectionId: s.id } })}
              className="bg-white rounded-2xl border border-[#D8E0EF] p-4 text-left hover:border-[#4169C9]/50 hover:shadow-md transition-all">
              <p className="font-bold text-[14px] text-[#182E55]">{s.grade_name || s.name} {s.grade_name ? `— ${s.name}` : ""}</p>
              <p className="text-[12px] text-slate-500 mt-1">{s.student_count} students · Class teacher: {s.class_teacher || "—"}</p>
              <span className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-[#4169C9]">View timetable <ArrowRight className="h-3.5 w-3.5" /></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Homework Management ------------------------------ */
export function HomeworkManagement() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ["acad-homework", page], queryFn: () => api<any>(`/acad/homework?page=${page}&limit=12`) });
  return (
    <div className="space-y-4">
      <Breadcrumbs extra={[{ label: "Assignments", route: { module: "academics", view: "homework" } }]} />
      <PageHeader title="Homework Management" description="Homework assigned across sections with live submission counts." />
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(data?.rows || []).map((h: any) => (
              <Panel key={h.id}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-[14px] text-[#182E55]">{h.title}</p>
                    <p className="text-[12px] text-slate-500 mt-0.5">{h.grade} {h.section} · {h.subject} · {h.teacher || "—"}</p>
                  </div>
                  <Chip status={h.status}>{h.status}</Chip>
                </div>
                <p className="text-[12.5px] text-slate-500 mt-2 line-clamp-2">{h.description}</p>
                <div className="mt-3 flex items-center gap-3 text-[12px] text-slate-500">
                  <span>Assigned {fmtDate(h.assigned_date)}</span><span>·</span><span>Due {fmtDate(h.due_date)}</span>
                </div>
                <div className="mt-2.5 flex items-center gap-2.5">
                  <Bar pct={(h.submitted / Math.max(1, h.total)) * 100} tone="green" />
                  <span className="text-[12px] font-semibold text-slate-600">{h.submitted}/{h.total} submitted</span>
                </div>
              </Panel>
            ))}
          </div>
          <Pager page={data?.page || 1} pages={data?.pages || 1} total={data?.total || 0} onPage={setPage} />
        </>
      )}
    </div>
  );
}

/* ------------------------------ Unit Tests ------------------------------ */
export function UnitTestsPage() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ["unit-tests", page], queryFn: () => api<any>(`/acad/unit-tests?page=${page}&limit=15`) });
  return (
    <div className="space-y-4">
      <Breadcrumbs />
      <PageHeader title="Unit Tests" description="Class unit tests with marks entry status and averages." />
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <>
          <DataTable
            columns={[
              { key: "test_no", label: "Test #", render: (r) => `UT-${r.test_no}` },
              { key: "grade", label: "Class", render: (r) => `${r.grade} ${r.section}` },
              { key: "subject", label: "Subject" },
              { key: "topic", label: "Topic" },
              { key: "test_date", label: "Date", render: (r) => fmtDate(r.test_date) },
              { key: "max_marks", label: "Max" },
              { key: "entries", label: "Marks entered", render: (r) => <span className="font-semibold">{r.entries}</span> },
              { key: "avg_marks", label: "Average", render: (r) => r.avg_marks ? `${r.avg_marks}/${r.max_marks}` : "—" },
              { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
            ]}
            rows={data?.rows || []}
          />
          <Pager page={data?.page || 1} pages={data?.pages || 1} total={data?.total || 0} onPage={setPage} />
        </>
      )}
    </div>
  );
}

/* ------------------------------ Report Cards & Certificates (vault) ------------------------------ */
export function ReportCardsVault() {
  const { go } = useApp();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const { data: overview } = useQuery({ queryKey: ["vault-overview"], queryFn: () => api<any>("/vault/overview") });
  const { data, isLoading } = useQuery({
    queryKey: ["vault-cards", page, search],
    queryFn: () => api<any>(`/vault/report-cards?page=${page}&limit=15${search ? `&search=${encodeURIComponent(search)}` : ""}`),
  });
  return (
    <div className="space-y-4">
      <Breadcrumbs extra={[{ label: "Report Card Vault", route: { module: "academics", view: "report-cards" } }]} />
      <PageHeader title="Report Cards & Certificates" description="Templates, batch generation, published report cards and MOE transcripts."
        actions={<Button onClick={() => go({ module: "academics", view: "transcripts" })} className="bg-[#4169C9] hover:bg-[#3557b0] rounded-xl">MOE Transcript Wizard</Button>} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Published cards" value={overview?.published ?? "—"} icon={<Award className="h-5 w-5" />} />
        <KpiCard label="This term" value={overview?.thisTerm ?? "—"} tone="green" icon={<FileCheck2 className="h-5 w-5" />} />
        <KpiCard label="Templates" value={overview?.templates ?? "—"} tone="purple" icon={<BookOpen className="h-5 w-5" />} />
        <KpiCard label="Certificates issued" value={overview?.certificates ?? "—"} tone="orange" icon={<Trophy className="h-5 w-5" />} />
      </div>
      <FilterBar>
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search student or admission no…" className="pl-9 h-9 rounded-xl" />
        </div>
        <Button variant="outline" className="rounded-xl border-[#D8E0EF]"><Download className="h-4 w-4 mr-1.5" />Export</Button>
      </FilterBar>
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <>
          <DataTable
            onRow={() => {}}
            columns={[
              { key: "full_name", label: "Student", render: (r) => <span className="font-semibold text-[#182E55]">{r.full_name}</span> },
              { key: "admission_no", label: "Admission No" },
              { key: "grade", label: "Class", render: (r) => `${r.grade || ""} ${r.section || ""}` },
              { key: "exam", label: "Exam" },
              { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
              { key: "published_at", label: "Published", render: (r) => fmtDate(r.published_at?.slice(0, 10)) },
              { key: "published_by", label: "By" },
            ]}
            rows={data?.rows || []}
          />
          <Pager page={data?.page || 1} pages={data?.pages || 1} total={data?.total || 0} onPage={setPage} />
        </>
      )}
    </div>
  );
}
