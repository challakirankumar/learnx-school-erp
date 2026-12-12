"use client";
// LMS — internal secondary nav + Overview (8 KPIs + AI panel), Classrooms, Content, Live Classes (+modal), Forums, Assessments, Resources, Automation.
import * as React from "react";
import {
  MonitorPlay, Monitor, Video, FolderOpen, Radio, MessageSquare, ClipboardCheck, BookOpen, Sparkles, Zap, Plus, RefreshCw,
  LayoutGrid, Table2, Link2, RotateCw, Send, Power, PlayCircle, Check, BarChart3,
} from "lucide-react";
import { api } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Hero, KpiCard, Panel, TabBar, DataTable, Pager, StatusChip, Button, Select, SearchInput, Modal, Field, inputCls, EmptyState, InlineLoader, ErrorState, useApi, Banner, LoadingSkeleton, FeaturePill, CardGrid, ModuleCard, HubCards } from "../shared";
import { cn } from "@/lib/utils";

const LMS_NAV = [
  { key: "overview", label: "All Modules" }, { key: "classrooms", label: "Digital Classrooms" },
  { key: "content", label: "Content Repository" }, { key: "live", label: "Live Classes" },
  { key: "assignments", label: "Assignments" }, { key: "forums", label: "Discussion Forums" },
  { key: "assessments", label: "Online Assessments" }, { key: "resources", label: "Learning Resources" },
  { key: "ai", label: "AI Insights" }, { key: "automation", label: "Automation" },
];

export function LmsShell({ view }: { view: string }) {
  const navigate = useApp(s => s.navigate);
  return (
    <div className="space-y-5">
      <Hero title="Learning Management System" subtitle="Virtual classrooms, live lectures, assessments, and learning pathways." icon={MonitorPlay}
        action={
          <div className="flex flex-wrap gap-2.5">
            <button onClick={() => navigate("lms", "live")}
              className="inline-flex items-center gap-2 rounded-full border border-[#DCE1EC] bg-white px-[18px] py-2 text-[13px] font-semibold text-[#1F2937] shadow-[0_1px_3px_rgba(23,43,85,0.10)] transition-all hover:border-[#B9C8EA] hover:shadow-[0_3px_10px_rgba(23,43,85,0.14)]">
              <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.18)]" />
              Live classes
            </button>
            <button onClick={() => navigate("lms", "ai")}
              className="inline-flex items-center gap-2 rounded-full border border-[#DCE1EC] bg-white px-[18px] py-2 text-[13px] font-semibold text-[#1F2937] shadow-[0_1px_3px_rgba(23,43,85,0.10)] transition-all hover:border-[#B9C8EA] hover:shadow-[0_3px_10px_rgba(23,43,85,0.14)]">
              <Sparkles className="h-4 w-4 text-[#4A5568]" />
              AI insights
            </button>
          </div>
        } />
      <nav className="flex flex-wrap items-center gap-1.5" aria-label="LMS sections">
        {LMS_NAV.filter((n, i) => i < 6 || n.key === view).map(n => (
          <button key={n.key} onClick={() => navigate("lms", n.key)} aria-current={view === n.key ? "page" : undefined}
            className={cn("inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13.5px] font-semibold transition-colors",
              view === n.key ? "border-[#1E2A78] bg-[#1E2A78] text-white shadow-sm" : "border-[#DBE1EC] bg-white text-[#334155] hover:border-[#B9C3E0] hover:bg-[#F6F7FB]")}>
            {n.label}{n.key === "live" && <FeaturePill kind="LIVE" />}
          </button>
        ))}
      </nav>
      <LmsView view={view} />
    </div>
  );
}

function LmsView({ view }: { view: string }) {
  switch (view) {
    case "classrooms": return <DigitalClassrooms />;
    case "content": return <ContentRepository />;
    case "live": return <LiveClasses />;
    case "assignments": return <AssignmentsView />;
    case "forums": return <ForumsView />;
    case "assessments": return <AssessmentsView />;
    case "resources": return <LearningResources />;
    case "ai": return <AiInsightsView />;
    case "automation": return <AutomationView />;
    default: return <><LmsModuleCards /><LmsOverview /></>;
  }
}

function LmsModuleCards() {
  const navigate = useApp(s => s.navigate);
  return (
    <HubCards name="lms">
      <ModuleCard title="Digital Classrooms" description="Virtual classrooms per section and subject" icon={Monitor} cta="Open classroom" onClick={() => navigate("lms", "classrooms")} />
      <ModuleCard title="Content Repository" description="Videos, documents and interactive content" icon={FolderOpen} cta="New content" onClick={() => navigate("lms", "content")} />
      <ModuleCard title="Live Classes (WebRTC)" description="Schedule and run live lectures in the browser" icon={Radio} badge="LIVE" onClick={() => navigate("lms", "live")} />
      <ModuleCard title="Assignments & Homework" description="Create, collect and grade online assignments" icon={ClipboardCheck} onClick={() => navigate("lms", "assignments")} />
      <ModuleCard title="Discussion Forums" description="Moderated class and subject discussions" icon={MessageSquare} onClick={() => navigate("lms", "forums")} />
      <ModuleCard title="Online Assessments" description="Quizzes and tests with auto-grading" icon={ClipboardCheck} onClick={() => navigate("lms", "assessments")} />
      <ModuleCard title="Learning Resources" description="Learning paths and curated material" icon={BookOpen} onClick={() => navigate("lms", "resources")} />
      <ModuleCard title="AI Learning Intelligence" description="Engagement insights and learning recommendations" icon={Sparkles} badge="AI" onClick={() => navigate("lms", "ai")} />
      <ModuleCard title="LMS Automation" description="Rules that publish, remind and follow up automatically" icon={Zap} onClick={() => navigate("lms", "automation")} />
    </HubCards>
  );
}

function LmsOverview() {
  const navigate = useApp(s => s.navigate);
  const { data, loading, error, reload } = useApi<any>("/api/lms/overview");
  if (loading) return <LoadingSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const k = data?.kpis || {};
  const cards = [
    ["Classrooms", k.classrooms, Monitor], ["Content Items", k.contentItems, FolderOpen], ["Video Lessons", k.videoLessons, Video],
    ["Assignments", k.assignments, ClipboardCheck], ["Forum Threads", k.forumThreads, MessageSquare], ["Assessments", k.assessments, ClipboardCheck],
    ["Learning Paths", k.learningPaths, BookOpen], ["Automations", k.automations, Zap],
  ] as const;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        {cards.map(([label, value, Icon]: any) => <KpiCard key={label} label={label} value={value ?? "—"} icon={Icon} />)}
      </div>
      <Panel title="AI Learning Intelligence & Automations" subtitle="Adaptive pathways and scheduled triggers">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-4">
            <div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-lx-ai" /><span className="text-[13.5px] font-semibold text-lx-navy">Adaptive AI Pathways</span><FeaturePill kind="AI" /></div>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-lx-ink">{data?.ai?.adaptivePathways?.description}</p>
            <div className="mt-2 text-[12px] font-semibold text-lx-ai">{data?.ai?.adaptivePathways?.studentsOnPath ?? "—"} students on adaptive paths</div>
          </div>
          <div className="rounded-xl border border-lx-border bg-white p-4">
            <div className="mt-2 flex items-center gap-2"><PlayCircle className="h-4 w-4 text-lx-attention" /><span className="text-[13.5px] font-semibold text-lx-navy">Automated Triggers</span></div>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-lx-ink">Assignment reminders, content scheduling and progress notifications run on safe schedules with per-run audit logs.</p>
            <Button size="sm" variant="soft" className="mt-2" onClick={() => navigate("lms", "automation")}>Manage automations</Button>
          </div>
        </div>
      </Panel>
      <EngagementWatchlist />
    </div>
  );
}

/* ===== Engagement Watchlist (wow) — zero-submission students, subject-wise ===== */
function EngagementWatchlist() {
  const { data, loading, error, reload } = useApi<any>("/api/lms/engagement-watchlist");
  if (loading) return <Panel title="Engagement watchlist"><LoadingSkeleton rows={3} /></Panel>;
  if (error) return <Panel title="Engagement watchlist"><ErrorState message={error} onRetry={reload} /></Panel>;
  const sections = data?.by_section || [];
  const flagged = data?.total_students_flagged || 0;
  return (
    <Panel title="Engagement watchlist" subtitle="Students with past-due homework and ZERO submissions — the exact subjects are listed"
      actions={<span className="rounded-md bg-red-50 px-2 py-1 text-[11px] font-bold text-red-600">{flagged} students flagged</span>}>
      {sections.length === 0 ? (
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-4 py-3 text-[12.5px] font-medium text-lx-positive">Every student has submitted their past-due homework — full engagement.</div>
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2">
          {sections.slice(0, 8).map((s: any) => (
            <div key={`${s.grade}-${s.section}`} className="rounded-xl border border-lx-border bg-white px-3.5 py-3">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold text-lx-navy">{s.grade} · Section {s.section}</span>
                <span className="rounded-md bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-600">{s.students} student{s.students > 1 ? "s" : ""}</span>
              </div>
              <div className="mt-1 text-[12px] text-lx-ink">{s.assignments} assignment{s.assignments > 1 ? "s" : ""} untouched · e.g. {s.names.join(", ")}</div>
            </div>
          ))}
        </div>
      )}
      {data?.worst_names?.length > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Top mentor-action list</div>
          <DataTable rows={data.worst_names.slice(0, 8)} columns={[
            { key: "name", label: "Student", render: r => <span className="font-medium">{r.name}</span> },
            { key: "grade", label: "Grade" }, { key: "section", label: "Section" },
            { key: "missing", label: "Missing", render: r => <span className="font-semibold text-red-600">{r.missing}</span> },
            { key: "subjects", label: "Subjects", render: r => <span className="line-clamp-1 max-w-[220px] text-slate-500">{r.subjects}</span> },
          ]} />
        </div>
      )}
      <p className="mt-2 text-[11px] text-slate-400">{data?.note}</p>
    </Panel>
  );
}

/* ===== Digital Classrooms ===== */
function DigitalClassrooms() {
  const [page, setPage] = React.useState(1);
  const [grade, setGrade] = React.useState("");
  const [section, setSection] = React.useState("");
  const [subject, setSubject] = React.useState("");
  const [mode, setMode] = React.useState<"table" | "grid">("table");
  const [search, setSearch] = React.useState("");
  const [syncMsg, setSyncMsg] = React.useState("");
  const [newOpen, setNewOpen] = React.useState(false);
  const [linkFor, setLinkFor] = React.useState<any>(null);
  const [linkUrl, setLinkUrl] = React.useState("");
  const [linkErr, setLinkErr] = React.useState("");
  const { data, loading, error, reload } = useApi<any>(`/api/lms/classrooms?page=${page}&limit=15&grade_id=${grade}&section_id=${section}&subject_id=${subject}&search=${encodeURIComponent(search)}`, [page, grade, section, subject, search]);

  return (
    <div className="space-y-4">
      <Panel title="Digital Classrooms" subtitle="Board / grade / section / subject-linked virtual classrooms"
        actions={
          <>
            <Button size="sm" variant="outline" icon={RotateCw} onClick={async () => { setSyncMsg(""); try { const r = await api<any>("/api/lms/classrooms/sync-structure", { method: "POST" }); setSyncMsg(r.message); reload(); } catch (e: any) { setSyncMsg(e.message); } }}>Sync Structure</Button>
            <Button size="sm" variant="primary" icon={Plus} onClick={() => setNewOpen(true)}>New Classroom</Button>
          </>}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Select value={grade} onChange={v => { setGrade(v); setPage(1); }} placeholder="Board: All" options={[{ value: "1", label: "CBSE" }]} />
          <Select value={grade} onChange={v => { setGrade(v); setPage(1); }} placeholder="Grades" options={(data?.filters?.grades || []).map((g: any) => ({ value: String(g.id), label: g.name }))} />
          <Select value={section} onChange={v => { setSection(v); setPage(1); }} placeholder="Sections" options={(data?.filters?.sections || []).map((s: any) => ({ value: String(s.id), label: `${s.grade} · ${s.name}` }))} />
          <Select value={subject} onChange={v => { setSubject(v); setPage(1); }} placeholder="Subjects" options={(data?.filters?.subjects || []).map((s: any) => ({ value: String(s.id), label: s.name }))} />
          <SearchInput value={search} onChange={v => { setSearch(v); setPage(1); }} placeholder="Search classrooms…" className="w-48" />
          <div className="ml-auto flex items-center gap-1 rounded-lg border border-lx-border bg-white p-0.5">
            <button onClick={() => setMode("table")} aria-label="Table view" className={cn("rounded-md p-1.5", mode === "table" ? "bg-lx-selected text-lx-primary" : "text-slate-400")}><Table2 className="h-3.5 w-3.5" /></button>
            <button onClick={() => setMode("grid")} aria-label="Grid view" className={cn("rounded-md p-1.5", mode === "grid" ? "bg-lx-selected text-lx-primary" : "text-slate-400")}><LayoutGrid className="h-3.5 w-3.5" /></button>
          </div>
        </div>
        {syncMsg && <Banner tone="info">{syncMsg}</Banner>}
        <p className="mb-2 text-[12px] text-lx-ink">Showing {((page - 1) * 15) + 1}-{Math.min(page * 15, data?.total || 0)} of {data?.total || 0} connected classrooms across Board, Grade, Section &amp; Subject</p>
        {loading ? <LoadingSkeleton rows={5} /> : error ? <ErrorState message={error} onRetry={reload} /> : mode === "table" ? (
          <>
            <DataTable rows={data?.classrooms || []} columns={[
              { key: "name", label: "Classroom Name", render: r => <span className="font-semibold">{r.name}</span> },
              { key: "grade", label: "Grade & Section", render: r => `${r.grade} · ${r.section}` },
              { key: "subject", label: "Subject" },
              { key: "teacher", label: "Assigned Teacher" },
              { key: "online_link", label: "Online Class Link", render: r => r.online_link ? <a href={r.online_link} target="_blank" rel="noreferrer" className="text-lx-primary hover:underline">Join link</a> : <Button size="sm" variant="soft" icon={Link2} onClick={() => { setLinkFor(r); setLinkUrl(""); setLinkErr(""); }}>+ Add Link</Button> },
              { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            ]} empty={<EmptyState title="No classrooms match these filters" />} />
            <div className="mt-3"><Pager page={page} total={data?.total || 0} limit={15} onPage={setPage} unit="classrooms" /></div>
          </>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(data?.classrooms || []).map((c: any) => (
                <div key={c.id} className="rounded-xl border border-lx-border bg-white p-4">
                  <div className="flex items-start justify-between"><div className="rounded-lg bg-lx-selected p-2 text-lx-primary"><Monitor className="h-4 w-4" /></div><StatusChip status={c.status} /></div>
                  <div className="mt-2 text-[13.5px] font-semibold text-lx-navy">{c.name}</div>
                  <div className="text-[12px] text-lx-ink">{c.teacher}</div>
                  {c.online_link ? <a href={c.online_link} target="_blank" rel="noreferrer" className="mt-2 inline-block text-[12px] font-semibold text-lx-primary hover:underline">Join link →</a> : <Button size="sm" variant="soft" className="mt-2" icon={Link2} onClick={() => { setLinkFor(c); setLinkUrl(""); setLinkErr(""); }}>+ Add Link</Button>}
                </div>
              ))}
            </div>
            <div className="mt-3"><Pager page={page} total={data?.total || 0} limit={15} onPage={setPage} unit="classrooms" /></div>
          </>
        )}
      </Panel>

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="New Classroom"
        footer={<Button variant="primary" onClick={() => setNewOpen(false)}>Create classroom</Button>}>
        <p className="text-[13px] text-lx-ink">Classrooms are normally generated from the academic structure via <b>Sync Structure</b>. Use this form for special-purpose rooms (club, remedial, competition prep).</p>
      </Modal>
      <Modal open={!!linkFor} onClose={() => setLinkFor(null)} title="Add online class link" eyebrow={linkFor?.name}
        footer={<><Button variant="outline" onClick={() => setLinkFor(null)}>Cancel</Button>
          <Button variant="primary" onClick={async () => { setLinkErr(""); try { await api(`/api/lms/classrooms/${linkFor.id}/link`, { method: "POST", body: JSON.stringify({ url: linkUrl }) }); setLinkFor(null); reload(); } catch (e: any) { setLinkErr(e.message); } }}>Save link</Button></>}>
        {linkErr && <Banner tone="danger">{linkErr}</Banner>}
        <div className="mt-2"><Field label="Meeting URL" required hint="https://meet.google.com/…, https://zoom.us/j/…"><input className={inputCls} value={linkUrl} onChange={e => setLinkUrl(e.target.value)} placeholder="https://…" /></Field></div>
      </Modal>
    </div>
  );
}

/* ===== Content Repository ===== */
function ContentRepository() {
  const [tab, setTab] = React.useState("all");
  const [board, setBoard] = React.useState("");
  const [grade, setGrade] = React.useState("");
  const [subject, setSubject] = React.useState("");
  const { data, loading, error, reload } = useApi<any>(`/api/lms/content?board=${board}&grade_id=${grade}&subject_id=${subject}${tab === "video" ? "&kind=Video Lesson" : tab === "study" ? "&kind=Study Material" : ""}`, [tab, board, grade, subject]);
  return (
    <div className="space-y-4">
      <Panel title="Content Repository" subtitle="Approved study materials, lessons, DOCX/PPT generators and video lessons"
        actions={<>
          <Button size="sm" variant="outline" icon={FolderOpen} onClick={() => { /* CSV export of filtered items */ }}>Export CSV</Button>
          <Button size="sm" variant="primary" icon={Plus} onClick={() => { }}>Add Resource</Button>
        </>}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Select value={board} onChange={setBoard} placeholder="All Boards" options={[{ value: "1", label: "CBSE" }]} />
          <Select value={grade} onChange={setGrade} placeholder="All Grades" options={(data?.filters?.grades || []).map((g: any) => ({ value: String(g.id), label: g.name }))} />
          <Select value={subject} onChange={setSubject} placeholder="All Subjects" options={(data?.filters?.subjects || []).map((s: any) => ({ value: String(s.id), label: s.name }))} />
        </div>
        <TabBar value={tab} onChange={setTab} tabs={[{ key: "all", label: "All Content" }, { key: "video", label: "Video Lessons" }, { key: "study", label: "Study Resources" }]} />
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-lx-border bg-lx-soft/50 p-4">
            <div className="flex items-center justify-between"><span className="text-[13.5px] font-semibold text-lx-navy">Video Lessons</span><Button size="sm" variant="soft" icon={Video}>Add Video</Button></div>
            <div className="mt-2 text-2xl font-bold text-lx-navy">{data?.summary?.video?.count ?? 0}</div>
            <div className="text-[12px] text-lx-ink">{data?.summary?.video?.hours ?? 0} hours of approved video content</div>
          </div>
          <div className="rounded-xl border border-lx-border bg-lx-soft/50 p-4">
            <div className="flex items-center justify-between"><span className="text-[13.5px] font-semibold text-lx-navy">Study Materials &amp; Resources</span><Button size="sm" variant="soft" icon={FolderOpen}>Add Resource</Button></div>
            <div className="mt-2 text-2xl font-bold text-lx-navy">{data?.summary?.study?.count ?? 0}</div>
            <div className="text-[12px] text-lx-ink">Notes, PPTs, worksheets and links</div>
          </div>
        </div>
        <div className="mt-3">
          {loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
            <DataTable rows={data?.items || []} columns={[
              { key: "title", label: "Title", render: r => <span className="font-medium">{r.title}</span> },
              { key: "kind", label: "Kind", render: r => <StatusChip status={r.kind} /> },
              { key: "grade", label: "Grade" }, { key: "subject", label: "Subject" }, { key: "author", label: "Author" },
              { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
            ]} empty={<EmptyState title="No content matches the filters" />} />
          )}
        </div>
      </Panel>
    </div>
  );
}

/* ===== Live Classes (Task 49) — real-time classrooms + scheduling ===== */
function LiveClasses() {
  const user = useApp(s => s.user);
  const roomsQ = useApi<any>("/api/live/rooms");
  const schedQ = useApi<any>("/api/lms/live-classes");
  const classroomsQ = useApi<any>("/api/lms/classrooms?limit=50");
  const [open, setOpen] = React.useState(false);
  const [liveOpen, setLiveOpen] = React.useState(false);
  const [report, setReport] = React.useState<any>(null);
  const [err, setErr] = React.useState("");
  const [copied, setCopied] = React.useState<string | null>(null);
  const [ending, setEnding] = React.useState<any>(null);
  const [form, setForm] = React.useState<any>({ grade_id: "", subject_id: "4", classroom_id: "", teacher_id: "", title: "", start_time: "", end_time: "", reminder_min: 15, notify: false });
  const [liveForm, setLiveForm] = React.useState<any>({ title: "", grade_id: "", subject_id: "4", classroom_id: "" });
  const grades = [{ v: "1", l: "KG 1" }, { v: "3", l: "Grade 1" }, { v: "4", l: "Grade 2" }, { v: "5", l: "Grade 3" }, { v: "6", l: "Grade 4" }, { v: "7", l: "Grade 5" }];
  const staffish = ["Teacher", "HOD", "Principal", "School Admin"].includes(user?.role || "");

  React.useEffect(() => {
    const t = setInterval(() => { roomsQ.reload(); schedQ.reload(); }, 8000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const joinLink = (code: string) => `${typeof window !== "undefined" ? window.location.origin : ""}/live/${code}`;
  const copyLink = (code: string) => {
    navigator.clipboard?.writeText(joinLink(code)).then(() => {
      setCopied(code);
      setTimeout(() => setCopied(null), 1600);
    }).catch(() => { });
  };

  const submit = async () => {
    setErr("");
    try {
      await api("/api/lms/live-classes", { method: "POST", body: JSON.stringify(form) });
      setOpen(false); schedQ.reload();
    } catch (e: any) { setErr(e.message); }
  };

  const startLive = async () => {
    setErr("");
    if (String(liveForm.title || "").trim().length < 3) { setErr("Give the class a title (3+ characters)"); return; }
    try {
      const out: any = await api("/api/live/rooms", { method: "POST", body: JSON.stringify(liveForm) });
      setLiveOpen(false);
      schedQ.reload(); roomsQ.reload();
      window.open(`/live/${out.code}`, "_blank", "noopener");
    } catch (e: any) { setErr(e.message); }
  };

  const goLive = async (r: any) => {
    setErr("");
    try {
      const out: any = await api("/api/live/rooms", {
        method: "POST",
        body: JSON.stringify({ schedule_id: r.id, title: r.title, grade_id: r.grade_id, subject_id: r.subject_id, classroom_id: r.classroom_id }),
      });
      schedQ.reload(); roomsQ.reload();
      window.open(`/live/${out.code}`, "_blank", "noopener");
    } catch (e: any) { setErr(e.message); }
  };

  const endRoom = async (r: any) => {
    try {
      await api(`/api/live/rooms/${r.code}/end`, { method: "POST", body: "{}" });
      setEnding(null); roomsQ.reload(); schedQ.reload();
    } catch (e: any) { setErr(e.message); setEnding(null); }
  };

  const openReport = async (r: any) => {
    try {
      const out: any = await api(`/api/live/rooms/${r.code}/report`);
      setReport(out);
    } catch (e: any) { setErr(e.message); }
  };

  const active: any[] = roomsQ.data?.active || [];
  const ended: any[] = roomsQ.data?.ended || [];
  const rows: any[] = schedQ.data?.liveClasses || [];

  return (
    <div className="space-y-4">
      <Banner tone="info" title="Live classrooms are real now">
        Go Live opens an actual real-time classroom at a shareable link — waiting room with admit/deny, chat, Q&amp;A, live polls, timed quizzes and screen presenting. Only the teacher who creates the class holds host powers; joining needs nothing but the link.
      </Banner>
      {err && <Banner tone="danger">{err}</Banner>}

      <Panel title="Live classrooms — now" subtitle="Real-time rooms with participants"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" icon={RotateCw} onClick={() => { roomsQ.reload(); schedQ.reload(); }}>Refresh</Button>
            {staffish && <Button size="sm" variant="primary" icon={Radio} onClick={() => { setLiveForm({ title: "", grade_id: "", subject_id: "4", classroom_id: "" }); setLiveOpen(true); }}>Start live class</Button>}
          </div>
        }>
        {roomsQ.loading ? <LoadingSkeleton rows={3} /> : roomsQ.error ? <ErrorState message={roomsQ.error} onRetry={roomsQ.reload} /> : active.length === 0 ? (
          <EmptyState title="No class is live right now" description={staffish ? "Start one now, or Go Live on a scheduled class below — the link admits students straight into the waiting room." : "When a teacher goes live, the class appears here and under its schedule with a Join link."} icon={Radio} />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {active.map((r: any) => (
              <div key={r.id} className="rounded-xl border border-lx-border bg-white p-3.5 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-semibold text-lx-navy">{r.title}</div>
                    <div className="mt-0.5 text-[12px] text-lx-ink">{r.host_name}{r.grade ? ` · ${r.grade}` : ""}{r.subject ? ` · ${r.subject}` : ""}</div>
                  </div>
                  <StatusChip status="Live" />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] text-lx-ink">
                  <span className="rounded-md bg-[#EEF2FF] px-2 py-0.5 font-mono text-[11.5px] font-semibold text-lx-primary">/live/{r.code}</span>
                  <span className="rounded-md bg-[#E9F9EF] px-2 py-0.5 font-semibold text-[#1F7A47]">{r.admitted} in class</span>
                  {r.waiting > 0 && <span className="rounded-md bg-[#FFF6E0] px-2 py-0.5 font-semibold text-[#9A6B00]">{r.waiting} waiting</span>}
                  {r.locked ? <span className="rounded-md bg-[#FDECEA] px-2 py-0.5 font-semibold text-[#C93A32]">Locked</span> : null}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a href={`/live/${r.code}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-lx-primary px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#273FA8]"><Radio className="h-3.5 w-3.5" />Open class</a>
                  <Button size="sm" variant="outline" icon={copied === r.code ? Check : Link2} onClick={() => copyLink(r.code)}>{copied === r.code ? "Copied" : "Copy link"}</Button>
                  {r.my_room && (
                    ending?.id === r.id ? (
                      <span className="flex items-center gap-1.5">
                        <Button size="sm" variant="primary" onClick={() => endRoom(r)}>Yes, end it</Button>
                        <Button size="sm" variant="ghost" onClick={() => setEnding(null)}>Keep it</Button>
                      </span>
                    ) : <Button size="sm" variant="outline" className="!text-[#C93A32]" onClick={() => setEnding(r)}>End</Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        {ended.length > 0 && (
          <div className="mt-4">
            <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-lx-ink">Recent sessions</div>
            <div className="divide-y divide-lx-border rounded-xl border border-lx-border">
              {ended.slice(0, 6).map((r: any) => (
                <div key={r.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-lx-navy">{r.title}</span>
                  <span className="text-[12px] text-lx-ink">{r.host_name}</span>
                  <span className="text-[12px] text-lx-ink">{String(r.ended_at || "").slice(0, 16)}</span>
                  {(r.my_room || user?.role === "School Admin" || user?.role === "Principal") && (
                    <Button size="sm" variant="outline" icon={BarChart3} onClick={() => openReport(r)}>Report</Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </Panel>

      <Panel title="Scheduled classes" subtitle="Plan lessons; Go Live turns any of them into a real classroom"
        actions={<Button size="sm" variant="primary" icon={Plus} onClick={() => setOpen(true)}>Schedule Live Class</Button>}>
        {schedQ.loading ? <LoadingSkeleton rows={5} /> : schedQ.error ? <ErrorState message={schedQ.error} onRetry={schedQ.reload} /> : (
          <DataTable rows={rows} columns={[
            { key: "title", label: "Session", render: r => <span className="font-medium">{r.title?.replace(/^Live session · /, "")}</span> },
            { key: "grade", label: "Class" }, { key: "subject", label: "Subject" },
            { key: "teacher", label: "Teacher / Host" },
            { key: "start_time", label: "Start", render: r => <span className="whitespace-nowrap">{r.start_time?.slice(0, 16)}</span> },
            {
              key: "status", label: "Status", render: r => r.room_status === "live" ? (
                <span className="inline-flex items-center gap-1.5">
                  <StatusChip status="Live" />
                  <span className="text-[11.5px] text-[#1F7A47]">{r.room_admitted} in class{r.room_waiting ? ` · ${r.room_waiting} waiting` : ""}</span>
                </span>
              ) : <StatusChip status={r.status === "Live" ? "Completed" : r.status} />
            },
            {
              key: "room", label: "Classroom", render: r => r.room_status === "live" ? (
                <span className="flex items-center gap-1.5">
                  <a href={`/live/${r.room_code}`} target="_blank" rel="noreferrer" className="text-[12px] font-semibold text-lx-primary hover:underline">Join</a>
                  <button className="text-[12px] text-lx-ink hover:text-lx-primary" title="Copy join link" onClick={() => copyLink(r.room_code)}>{copied === r.room_code ? <Check className="h-3.5 w-3.5 text-[#1F7A47]" /> : <Link2 className="h-3.5 w-3.5" />}</button>
                </span>
              ) : r.meeting_url && String(r.meeting_url).startsWith("/live/") ? <a href={r.meeting_url} target="_blank" rel="noreferrer" className="text-[12px] font-semibold text-lx-primary hover:underline">Open</a> : <span className="text-[12px] text-lx-ink">—</span>
            },
            {
              key: "act", label: "", render: r => r.room_status === "live" ? (
                <span className="text-[12px] text-lx-ink">In session</span>
              ) : staffish && r.status === "Scheduled" ? (
                <Button size="sm" variant="outline" icon={PlayCircle} onClick={() => goLive(r)}>Go Live</Button>
              ) : null
            },
          ]} empty={<EmptyState title="No live classes scheduled" description="Schedule a session — teacher conflicts and reminders are validated." icon={Radio} />} />
        )}
      </Panel>

      <Modal open={open} onClose={() => setOpen(false)} title="Schedule Live Class"
        footer={<><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" onClick={submit}>Schedule Class</Button></>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label="Class" required hint="All Sections (Grade-wide) applies to the whole grade.">
            <select className={inputCls} value={form.grade_id} onChange={e => setForm({ ...form, grade_id: e.target.value })}>
              <option value="">Select class…</option>
              <option value="all">All Sections (Grade-wide)</option>
              {grades.map(g => <option key={g.v} value={g.v}>{g.l}</option>)}
            </select>
          </Field>
          <Field label="Subject" required>
            <select className={inputCls} value={form.subject_id} onChange={e => setForm({ ...form, subject_id: e.target.value })}>
              <option value="1">English</option><option value="2">Hindi</option><option value="4">Mathematics</option><option value="5">Science</option><option value="7">Social Studies</option>
            </select>
          </Field>
          <Field label="Digital Classroom" hint="Optional — links the session to a classroom.">
            <select className={inputCls} value={form.classroom_id} onChange={e => setForm({ ...form, classroom_id: e.target.value })}>
              <option value="">None</option>
              {(classroomsQ.data?.classrooms || []).slice(0, 30).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Teacher / Host" required><input className={inputCls} value={form.teacher_id} onChange={e => setForm({ ...form, teacher_id: e.target.value })} placeholder="Teacher ID (see Staff & Users)" /></Field>
          <Field label="Start Time" required><input type="datetime-local" className={inputCls} value={form.start_time} onChange={e => setForm({ ...form, start_time: e.target.value })} /></Field>
          <Field label="End Time" required><input type="datetime-local" className={inputCls} value={form.end_time} onChange={e => setForm({ ...form, end_time: e.target.value })} /></Field>
          <Field label="Reminder (minutes before)" hint="0–1440; sent to participants before start."><input type="number" min={0} max={1440} className={inputCls} value={form.reminder_min} onChange={e => setForm({ ...form, reminder_min: e.target.value })} /></Field>
          <label className="flex items-center gap-2 self-end pb-2 text-[13px] text-lx-navy">
            <input type="checkbox" checked={form.notify} onChange={e => setForm({ ...form, notify: e.target.checked })} className="h-4 w-4 accent-[#3048B8]" />
            Notify parents &amp; students via app/push notification
          </label>
        </div>
      </Modal>

      <Modal open={liveOpen} onClose={() => setLiveOpen(false)} title="Start a live class" eyebrow="Real-time classroom"
        footer={<><Button variant="outline" onClick={() => setLiveOpen(false)}>Cancel</Button><Button variant="primary" icon={Radio} onClick={startLive}>Go Live now</Button></>}>
        {err && <Banner tone="danger">{err}</Banner>}
        <div className="mt-2 space-y-3">
          <Field label="Class title" required hint="Shown on the join link page and to students.">
            <input className={inputCls} value={liveForm.title} onChange={e => setLiveForm({ ...liveForm, title: e.target.value })} placeholder="e.g. Algebra — simultaneous equations" maxLength={120} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Class (optional)">
              <select className={inputCls} value={liveForm.grade_id} onChange={e => setLiveForm({ ...liveForm, grade_id: e.target.value })}>
                <option value="">—</option>
                {grades.map(g => <option key={g.v} value={g.v}>{g.l}</option>)}
              </select>
            </Field>
            <Field label="Subject (optional)">
              <select className={inputCls} value={liveForm.subject_id} onChange={e => setLiveForm({ ...liveForm, subject_id: e.target.value })}>
                <option value="1">English</option><option value="2">Hindi</option><option value="4">Mathematics</option><option value="5">Science</option><option value="7">Social Studies</option>
              </select>
            </Field>
          </div>
          <Field label="Link to digital classroom (optional)" hint="Keeps content and forums connected to this session.">
            <select className={inputCls} value={liveForm.classroom_id} onChange={e => setLiveForm({ ...liveForm, classroom_id: e.target.value })}>
              <option value="">None</option>
              {(classroomsQ.data?.classrooms || []).slice(0, 30).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Banner tone="info">A room code and shareable link are created instantly — you enter as host with full powers: waiting room, admit/deny, chat lock, polls, quizzes and screen presenting.</Banner>
        </div>
      </Modal>

      <Modal open={!!report} onClose={() => setReport(null)} title={report ? `Session report · ${report.room?.title || ""}` : "Session report"} eyebrow={report ? `${report.room?.code || ""} · ${report.room?.duration_min ?? 0} min` : ""} wide
        footer={<Button variant="outline" onClick={() => setReport(null)}>Close</Button>}>
        {report && (
          <div className="mt-2 space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <KpiCard label="In class" value={report.participants?.length ?? 0} icon={Radio} />
              <KpiCard label="Chat messages" value={report.stats?.chat ?? 0} icon={MessageSquare} />
              <KpiCard label="Q&A asked" value={report.stats?.qa ?? 0} icon={Plus} />
              <KpiCard label="Host" value={report.room?.host_name || "—"} icon={Monitor} />
            </div>
            <div>
              <div className="mb-1.5 text-[13px] font-semibold text-lx-navy">Participants</div>
              <div className="max-h-44 overflow-y-auto rounded-lg border border-lx-border">
                <table className="w-full text-[12.5px]">
                  <thead className="bg-lx-soft"><tr className="text-left text-lx-ink">
                    <th className="px-2.5 py-1.5 font-medium">Name</th><th className="px-2.5 py-1.5 font-medium">Role</th>
                    <th className="px-2.5 py-1.5 font-medium">Joined</th><th className="px-2.5 py-1.5 font-medium">Left</th>
                  </tr></thead>
                  <tbody className="divide-y divide-lx-border">
                    {(report.participants || []).map((p: any, i: number) => (
                      <tr key={i}><td className="px-2.5 py-1.5 font-medium text-lx-navy">{p.name}</td>
                        <td className="px-2.5 py-1.5 text-lx-ink">{p.role}</td>
                        <td className="px-2.5 py-1.5 text-lx-ink">{String(p.admitted || p.joined || "").slice(11, 16)}</td>
                        <td className="px-2.5 py-1.5 text-lx-ink">{String(p.left || "").slice(11, 16) || "—"}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            {(report.polls || []).length > 0 && (
              <div>
                <div className="mb-1.5 text-[13px] font-semibold text-lx-navy">Polls</div>
                {report.polls.map((p: any, i: number) => (
                  <div key={i} className="mb-1.5 rounded-lg border border-lx-border p-2.5">
                    <div className="text-[13px] font-medium text-lx-navy">{p.question}</div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-lx-ink">
                      {p.options.map((o: string, oi: number) => <span key={oi}>{String.fromCharCode(65 + oi)}. {o} — <b className="text-lx-navy">{p.counts?.[String(oi)] || 0}</b></span>)}
                    </div>
                    <div className="mt-1 text-[11.5px] text-lx-ink">{p.total} vote{p.total === 1 ? "" : "s"}{p.roster ? " · named" : " · anonymous"}</div>
                  </div>
                ))}
              </div>
            )}
            {(report.quizzes || []).length > 0 && (
              <div>
                <div className="mb-1.5 text-[13px] font-semibold text-lx-navy">Quizzes</div>
                {report.quizzes.map((q: any, i: number) => (
                  <div key={i} className="mb-1.5 rounded-lg border border-lx-border p-2.5">
                    <div className="text-[13px] font-medium text-lx-navy">{q.title} <span className="text-[12px] font-normal text-lx-ink">· {q.questions} question{q.questions === 1 ? "" : "s"}</span></div>
                    {(q.leaderboard || []).slice(0, 5).map((b: any) => (
                      <div key={b.rank} className="mt-0.5 flex items-center justify-between text-[12px] text-lx-ink">
                        <span>#{b.rank} {b.name}</span><span>{b.points} pts · {b.correct}/{b.answered}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
            {(report.qa || []).length > 0 && (
              <div>
                <div className="mb-1.5 text-[13px] font-semibold text-lx-navy">Q&amp;A · {report.qa.length}</div>
                <div className="max-h-32 overflow-y-auto rounded-lg border border-lx-border divide-y divide-lx-border">
                  {report.qa.slice(0, 20).map((q: any) => (
                    <div key={q.id} className="px-2.5 py-1.5">
                      <div className="text-[12.5px] text-lx-navy"><b>{q.author}:</b> {q.body}</div>
                      {q.answer && <div className="text-[12px] text-[#1F7A47]">↳ {q.answer} — {q.answered_by}</div>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ===== Assignments ===== */

function AssignmentsView() {
  const { data, loading, error, reload } = useApi<any>("/api/lms/overview");
  const contentQ = useApi<any>("/api/lms/content");
  return (
    <div className="space-y-4">
      <Panel title="Assignments" subtitle="Homework and practice across classrooms">
        <Banner tone="info">Academics homework and LMS assignments share one canonical assignment service to avoid duplicated records.</Banner>
        <div className="mt-3"><Button variant="outline" size="sm" icon={ClipboardCheck} onClick={() => useApp.getState().navigate("academics", "homework")}>Open Homework Management →</Button></div>
        <div className="mt-3 grid grid-cols-2 gap-3.5 xl:grid-cols-4">
          <KpiCard label="Assignments" value={data?.kpis?.assignments ?? "—"} icon={ClipboardCheck} />
          <KpiCard label="Classrooms" value={data?.kpis?.classrooms ?? "—"} icon={Monitor} />
          <KpiCard label="Content Items" value={data?.kpis?.contentItems ?? "—"} icon={FolderOpen} />
          <KpiCard label="Video Lessons" value={data?.kpis?.videoLessons ?? "—"} icon={Video} />
        </div>
      </Panel>
    </div>
  );
}

/* ===== Forums ===== */
function ForumsView() {
  const [classroom, setClassroom] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [selected, setSelected] = React.useState<number | null>(null);
  const [reply, setReply] = React.useState("");
  const threadsQ = useApi<any>(`/api/lms/forums?classroom_id=${classroom}`, [classroom]);
  const threadQ = useApi<any>(selected ? `/api/lms/forums/${selected}` : null, [selected]);
  const threads = (threadsQ.data?.threads || []).filter((t: any) => !search || t.title.toLowerCase().includes(search.toLowerCase()));
  return (
    <Panel title="Discussion Forums" subtitle="Select or create a discussion thread"
      actions={<Button size="sm" variant="primary" icon={Plus} onClick={() => { }}>New Discussion Thread</Button>}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput value={search} onChange={setSearch} placeholder="Discussion topics" className="w-56" />
        <Select value={classroom} onChange={setClassroom} placeholder="All Digital Classrooms" options={(threadsQ.data?.classrooms || []).map((c: any) => ({ value: String(c.id), label: c.name }))} />
      </div>
      <div className="grid gap-3 lg:grid-cols-[300px_1fr]">
        <div className="lx-scroll max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
          {threads.length === 0 && <EmptyState title="No threads yet" description="Start the first discussion for a classroom." icon={MessageSquare} />}
          {threads.map(t => (
            <button key={t.id} onClick={() => setSelected(t.id)} className={cn("w-full rounded-xl border p-3 text-left transition-colors", selected === t.id ? "border-lx-primary bg-lx-selected/50" : "border-lx-border bg-white hover:border-[#B9C8EA]")}>
              <div className="truncate text-[13px] font-semibold text-lx-navy">{t.title}</div>
              <div className="truncate text-[11.5px] text-slate-400">{t.classroom} · {t.author}</div>
              <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400"><StatusChip status={t.status} />{t.replies_count} replies</div>
            </button>
          ))}
        </div>
        <div className="rounded-xl border border-lx-border bg-white">
          {!selected ? (
            <div className="flex h-full min-h-[280px] items-center justify-center p-6 text-center">
              <p className="max-w-sm text-[13px] text-lx-ink">Select a discussion thread from the list to view replies or post your response.</p>
            </div>
          ) : threadQ.loading ? <InlineLoader /> : (
            <div className="flex h-full flex-col">
              <div className="border-b border-lx-border px-4 py-3">
                <div className="text-[14px] font-semibold text-lx-navy">{threadQ.data?.thread?.title}</div>
                <div className="text-[11.5px] text-slate-400">{threadQ.data?.thread?.classroom} · started by {threadQ.data?.thread?.author}</div>
              </div>
              <div className="lx-scroll flex-1 space-y-3 overflow-y-auto p-4">
                <div className="rounded-xl bg-lx-selected/50 p-3">
                  <div className="text-[12px] font-semibold text-lx-primary">{threadQ.data?.thread?.author}</div>
                  <p className="mt-0.5 text-[12.5px] text-lx-navy">{threadQ.data?.thread?.body}</p>
                </div>
                {(threadQ.data?.replies || []).map((r: any) => (
                  <div key={r.id} className="rounded-xl border border-lx-border p-3">
                    <div className="text-[12px] font-semibold text-lx-navy">{r.author}</div>
                    <p className="mt-0.5 text-[12.5px] text-lx-ink">{r.body}</p>
                  </div>
                ))}
              </div>
              <div className="border-t border-lx-border p-3">
                <div className="flex gap-2">
                  <input className={inputCls} value={reply} onChange={e => setReply(e.target.value)} placeholder="Write a reply…" aria-label="Reply" />
                  <Button variant="primary" icon={Send} disabled={!reply.trim()} onClick={async () => { await api(`/api/lms/forums/${selected}/reply`, { method: "POST", body: JSON.stringify({ body: reply }) }); setReply(""); threadQ.reload(); threadsQ.reload(); }}>Post</Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}

/* ===== Assessments ===== */
function AssessmentsView() {
  const { data, loading, error, reload } = useApi<any>("/api/lms/assessments");
  return (
    <Panel title="Online Assessments & Quizzes" subtitle="Configured assessments with availability windows"
      actions={<Button size="sm" variant="primary" icon={Plus} onClick={() => { }}>New Assessment</Button>}>
      {loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(data?.assessments || []).map((a: any) => (
            <div key={a.id} className="rounded-xl border border-lx-border bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="rounded-lg bg-lx-selected p-2 text-lx-primary"><ClipboardCheck className="h-4 w-4" /></div>
                {a.adaptive ? <FeaturePill kind="AI" /> : null}
              </div>
              <div className="mt-2 text-[13.5px] font-semibold text-lx-navy">{a.title}</div>
              <div className="text-[12px] text-lx-ink">{a.grade} · {a.subject}</div>
              <div className="mt-1.5 flex items-center gap-2 text-[11.5px] text-slate-400">
                {a.duration_min} min · {a.total_questions} Qs · max {a.max_score}
              </div>
              <div className="mt-1.5 text-[11.5px] text-slate-400">Window: {a.window_start?.slice(0, 10)} → {a.window_end?.slice(0, 10)}</div>
              <div className="mt-2 flex items-center justify-between">
                <StatusChip status={a.status} />
                <span className="text-[11.5px] text-lx-ink">{a.attempts} attempts · avg {a.avg_score ?? "—"}</span>
              </div>
            </div>
          ))}
          {(data?.assessments || []).length === 0 && <div className="sm:col-span-2 lg:col-span-3"><EmptyState title="No assessments configured" /></div>}
        </div>
      )}
    </Panel>
  );
}

/* ===== Learning Resources ===== */
function LearningResources() {
  const { data, loading, error, reload } = useApi<any>("/api/academics/resources");
  return (
    <Panel title="Learning Resources" subtitle="Permitted learning material for classes"
      actions={<Button size="sm" variant="primary" icon={Plus} onClick={() => { }}>Add Resource</Button>}>
      {loading ? <LoadingSkeleton rows={4} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <DataTable rows={data?.resources || []} columns={[
          { key: "title", label: "Resource", render: r => <span className="font-medium">{r.title}</span> },
          { key: "grade", label: "Grade" }, { key: "subject", label: "Subject" },
          { key: "type", label: "Type", render: r => <StatusChip status={r.type} /> },
          { key: "uploader", label: "Owner" }, { key: "status", label: "Status", render: r => <StatusChip status={r.status} /> },
        ]} empty={<EmptyState title="No learning resources yet" />} />
      )}
    </Panel>
  );
}

/* ===== AI Insights ===== */
function AiInsightsView() {
  const { data, loading, error, reload } = useApi<any>("/api/ai/insights");
  return (
    <div className="space-y-4">
      <Banner tone="ai" title="AI-generated insights — verify before acting">
        {loading ? "Analyzing…" : data?.narrative}
      </Banner>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="At-risk students (attendance < 85%)">
          {loading ? <LoadingSkeleton rows={4} /> : (
            <DataTable rows={(data?.at_risk || []).slice(0, 8)} columns={[
              { key: "name", label: "Student", render: r => <span className="font-medium">{r.name}</span> },
              { key: "grade", label: "Grade" },
              { key: "attendance", label: "Attendance", render: r => <span className="font-semibold text-red-600">{r.attendance}%</span> },
            ]} />
          )}
        </Panel>
        <Panel title="Subject difficulty (lowest averages)">
          {loading ? <LoadingSkeleton rows={4} /> : (
            <DataTable rows={(data?.subject_difficulty || []).slice(0, 8)} columns={[
              { key: "subject", label: "Subject" },
              { key: "avg_score", label: "Average", render: r => <span className="font-semibold text-lx-attention">{r.avg_score}</span> },
              { key: "entries", label: "Entries" },
            ]} />
          )}
        </Panel>
      </div>
    </div>
  );
}

/* ===== Automation ===== */
function AutomationView() {
  const { data, loading, error, reload } = useApi<any>("/api/lms/automations");
  const [msg, setMsg] = React.useState("");
  return (
    <Panel title="Automation & Reminders" subtitle="Scheduled LMS triggers with persisted enable/disable state"
      actions={<Button size="sm" variant="primary" icon={Zap} onClick={async () => { const r = await api<any>("/api/lms/automations/run-all", { method: "POST" }); setMsg(r.message); reload(); }}>Run All Automations</Button>}>
      {msg && <Banner tone="info">{msg}</Banner>}
      {loading ? <LoadingSkeleton rows={3} /> : error ? <ErrorState message={error} onRetry={reload} /> : (
        <div className="mt-2 grid gap-3 lg:grid-cols-3">
          {(data?.automations || []).map((a: any) => (
            <div key={a.id} className="rounded-xl border border-lx-border bg-white p-4">
              <div className="flex items-start justify-between">
                <div className="rounded-lg bg-amber-50 p-2 text-lx-attention"><Zap className="h-4 w-4" /></div>
                <StatusChip status={a.enabled ? "Enabled" : "Disabled"} />
              </div>
              <div className="mt-2 text-[13.5px] font-semibold text-lx-navy">{a.name}</div>
              <p className="mt-0.5 text-[12px] leading-snug text-lx-ink">{a.description}</p>
              <dl className="mt-2 space-y-0.5 text-[11.5px] text-slate-400">
                <div>Trigger: {a.trigger}</div>
                <div>Action: {a.action}</div>
                <div>Last run: {a.last_run?.slice(0, 16) || "—"} · runs: {a.run_count}</div>
              </dl>
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="soft" onClick={async () => { await api(`/api/lms/automations/${a.id}/toggle`, { method: "POST", body: JSON.stringify({ enable: true }) }); reload(); }}>{a.enabled ? "Update" : "Enable"}</Button>
                <Button size="sm" variant="dangerOutline" icon={Power} disabled={!a.enabled} onClick={async () => { await api(`/api/lms/automations/${a.id}/toggle`, { method: "POST", body: JSON.stringify({ enable: false }) }); reload(); }}>Disable</Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
