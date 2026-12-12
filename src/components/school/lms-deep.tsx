"use client";
// LMS — PDF §11: Overview, Digital Classrooms, Content Repository (AI Content /
// Video Lessons / Study Materials), Live Classes, Assignments, Discussion Forums,
// Online Assessments & Quizzes, Learning Resources, AI Insights, Automation & Reminders.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  MonitorPlay, Library, Video, ClipboardList, MessagesSquare, FileQuestion, Lightbulb,
  Bot, Zap, Plus, Search, Link2, CalendarDays, Users, Send, MessageSquare,
} from "lucide-react";
import { api, fmtDate, fmtDateTime } from "@/lib/school/api";
import { useApp } from "@/lib/school/store";
import { Breadcrumbs, PageHeader } from "@/components/school/shared";
import { Skeleton } from "@/components/ui/skeleton";
import { KpiCard, TabBar, DataTable, Pager, Panel, Chip, Bar, FilterBar, ModuleCardGrid } from "@/components/school/hub";
import { StudyResourcesPage as StudyResourcesEmbed } from "@/components/school/academics/academics-hub";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export function LmsDeepView({ initialView }: { initialView?: string }) {
  const [view, setView] = useState(initialView || "overview");
  const onOpen = (r: any) => setView(r.view);
  return (
    <div className="space-y-5">
      {view === "overview" ? (
        <>
          <LmsOverview onOpen={onOpen} />
        </>
      ) : (
        <div className="space-y-4">
          <Breadcrumbs />
          <TabBar active={view} onChange={setView} tabs={[
            { key: "overview", label: "Overview" },
            { key: "classrooms", label: "Digital Classrooms" },
            { key: "content", label: "Content Repository" },
            { key: "live", label: "Live Classes" },
            { key: "assignments", label: "Assignments" },
            { key: "forums", label: "Discussion Forums" },
            { key: "assessments", label: "Online Assessments" },
            { key: "resources", label: "Learning Resources" },
            { key: "ai-insights", label: "AI Insights" },
            { key: "automations", label: "Automation & Reminders" },
          ]} />
          {view === "classrooms" && <Classrooms />}
          {view === "content" && <ContentRepo />}
          {view === "live" && <LiveClasses />}
          {view === "assignments" && <Assignments />}
          {view === "forums" && <Forums />}
          {view === "assessments" && <Assessments />}
          {view === "resources" && <ResourcesPage />}
          {view === "ai-insights" && <AiInsights />}
          {view === "automations" && <Automations />}
        </div>
      )}
    </div>
  );
}

function LmsOverview({ onOpen }: { onOpen: (r: any) => void }) {
  const { data, isLoading } = useQuery({ queryKey: ["lms-overview"], queryFn: () => api<any>("/lms/overview") });
  if (isLoading) return <div className="space-y-4"><Skeleton className="h-8 w-56" /><Skeleton className="h-64 rounded-2xl" /></div>;
  const k = data?.kpi || {};
  return (
    <div className="space-y-5">
      <Breadcrumbs />
      <PageHeader title="LMS — Command Center" description="Digital classrooms, content, live classes, assignments and assessments in one place." />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Digital Classrooms" value={k.classrooms ?? "—"} icon={<MonitorPlay className="h-5 w-5" />} onClick={() => onOpen({ view: "classrooms" })} />
        <KpiCard label="Live Classes (upcoming)" value={k.liveUpcoming ?? "—"} tone="green" icon={<Video className="h-5 w-5" />} onClick={() => onOpen({ view: "live" })} />
        <KpiCard label="Assessments" value={k.assessments ?? "—"} tone="purple" icon={<FileQuestion className="h-5 w-5" />} onClick={() => onOpen({ view: "assessments" })} />
        <KpiCard label="Automations (on)" value={k.automations ?? "—"} tone="orange" icon={<Zap className="h-5 w-5" />} onClick={() => onOpen({ view: "automations" })} />
      </div>
      <ModuleCardGrid onOpen={onOpen} cards={[
        { title: "Digital Classrooms", desc: "Grade, section and subject classrooms with assigned teachers.", icon: <MonitorPlay className="h-[18px] w-[18px]" />, route: { view: "classrooms" }, meta: `${k.classrooms ?? 0} rooms` },
        { title: "Content Repository", desc: "AI content, video lessons and study materials.", icon: <Library className="h-[18px] w-[18px]" />, route: { view: "content" }, meta: `${k.content ?? 0} items` },
        { title: "Live Classes", desc: "Schedule and join live sessions with links and reminders.", icon: <Video className="h-[18px] w-[18px]" />, route: { view: "live" }, meta: `${k.liveUpcoming ?? 0} upcoming` },
        { title: "Assignments", desc: "Homework with submission tracking and review.", icon: <ClipboardList className="h-[18px] w-[18px]" />, route: { view: "assignments" }, meta: "Assignments" },
        { title: "Discussion Forums", desc: "Classroom threads, replies and moderation.", icon: <MessagesSquare className="h-[18px] w-[18px]" />, route: { view: "forums" }, meta: `${k.threads ?? 0} threads` },
        { title: "Online Assessments", desc: "Quizzes and objective tests with instant results.", icon: <FileQuestion className="h-[18px] w-[18px]" />, route: { view: "assessments" }, meta: `${k.assessments ?? 0} tests` },
        { title: "Learning Resources", desc: "Shared notes, worksheets and media by grade.", icon: <Library className="h-[18px] w-[18px]" />, route: { view: "resources" }, meta: `${k.resources ?? 0} files` },
        { title: "AI Insights", desc: "Engagement signals and learning recommendations.", icon: <Lightbulb className="h-[18px] w-[18px]" />, route: { view: "ai-insights" }, meta: "AI", accent: "purple" },
      ]} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel title="Recent live classes">
          <div className="space-y-2.5">
            {(data?.recentLive || []).map((lc: any) => (
              <div key={lc.id} className="flex items-center justify-between bg-[#F5F7FB] rounded-xl px-3.5 py-2.5">
                <div><p className="text-[13px] font-semibold text-[#182E55]">{lc.title}</p><p className="text-[11.5px] text-slate-500">{lc.classroom} · {fmtDateTime(lc.start_at)}</p></div>
                <Chip status={lc.status}>{lc.status}</Chip>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Latest forum threads">
          <div className="space-y-2.5">
            {(data?.recentThreads || []).map((t: any) => (
              <div key={t.id} className="flex items-center justify-between bg-[#F5F7FB] rounded-xl px-3.5 py-2.5">
                <div><p className="text-[13px] font-semibold text-[#182E55] line-clamp-1">{t.title}</p><p className="text-[11.5px] text-slate-500">{t.author_name} · {t.replies_count} replies</p></div>
                <Chip status={t.status}>{t.status}</Chip>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function Classrooms() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["lms-classrooms", page, search], queryFn: () => api<any>(`/lms/classrooms?page=${page}&limit=12${search ? `&search=${encodeURIComponent(search)}` : ""}`), placeholderData: (p: any) => p });
  return (
    <div className="space-y-4">
      <PageHeader title="Digital Classrooms" description="One classroom per class-subject, with teacher, content and sessions."
        actions={<Button className="bg-[#4169C9] hover:bg-[#3557b0] rounded-xl"><Plus className="h-4 w-4 mr-1.5" />New classroom</Button>} />
      <FilterBar>
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search classrooms…" className="pl-9 h-9 rounded-xl" />
        </div>
      </FilterBar>
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {(data?.rows || []).map((c: any) => (
              <Panel key={c.id}>
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-bold text-[14px] text-[#182E55]">{c.name}</p>
                    <p className="text-[12px] text-slate-500 mt-0.5">{c.code} · {c.teacher || "Unassigned"}</p>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 bg-[#F5F7FB] px-2 py-1 rounded-md">{c.grade}</span>
                </div>
                <p className="text-[12.5px] text-slate-500 mt-2 line-clamp-2">{c.description}</p>
                <div className="mt-3 flex items-center gap-4 text-[12px] text-slate-500">
                  <span className="inline-flex items-center gap-1"><Video className="h-3.5 w-3.5" />{c.sessions} sessions</span>
                  <span className="inline-flex items-center gap-1"><Library className="h-3.5 w-3.5" />{c.content_items} content</span>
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

function ContentRepo() {
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["lms-repo", tab, search], queryFn: () => api<any>(`/lms/content-repo?tab=${tab}${search ? `&search=${encodeURIComponent(search)}` : ""}`) });
  const counts = data?.counts || {};
  return (
    <div className="space-y-4">
      <PageHeader title="Content Repository" description="Published learning content across classrooms." />
      <TabBar active={tab} onChange={setTab} tabs={[
        { key: "all", label: "All", count: counts.all }, { key: "ai", label: "AI Content", count: counts.ai },
        { key: "video", label: "Video Lessons", count: counts.video }, { key: "materials", label: "Study Materials", count: counts.materials },
      ]} />
      <FilterBar>
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search content…" className="pl-9 h-9 rounded-xl" />
        </div>
      </FilterBar>
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <DataTable rows={data?.rows || []} columns={[
          { key: "title", label: "Title", render: (r) => <span className="font-semibold text-[#182E55]">{r.title}</span> },
          { key: "grade", label: "Class", render: (r) => `${r.grade || ""} ${r.section || ""}` },
          { key: "subject", label: "Subject" },
          { key: "type", label: "Type", render: (r) => <Chip status={r.type === "AI Content" ? "proposal" : "submitted"}>{r.type}</Chip> },
          { key: "author", label: "By" },
          { key: "created_at", label: "Published", render: (r) => fmtDate(r.created_at?.slice(0, 10)) },
        ]} />
      )}
    </div>
  );
}

function LiveClasses() {
  const [status, setStatus] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["lms-live", status], queryFn: () => api<any>(`/lms/live-classes${status ? `?status=${status}` : ""}`) });
  return (
    <div className="space-y-4">
      <PageHeader title="Live Classes" description="Scheduled sessions with join links, chapter context and reminders."
        actions={<Button className="bg-[#4169C9] hover:bg-[#3557b0] rounded-xl"><Plus className="h-4 w-4 mr-1.5" />Schedule class</Button>} />
      <TabBar active={status} onChange={setStatus} tabs={[{ key: "", label: "All" }, { key: "scheduled", label: "Scheduled" }, { key: "completed", label: "Completed" }]} />
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <DataTable rows={data?.rows || []} columns={[
          { key: "title", label: "Session", render: (r) => <span className="font-semibold text-[#182E55]">{r.title}</span> },
          { key: "classroom", label: "Classroom" },
          { key: "teacher", label: "Teacher" },
          { key: "start_at", label: "Starts", render: (r) => fmtDateTime(r.start_at) },
          { key: "end_at", label: "Ends", render: (r) => fmtDateTime(r.end_at) },
          { key: "chapter", label: "Chapter" },
          { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
          { key: "join", label: "", render: (r) => r.status === "scheduled" ? (
            <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#4169C9]"><Link2 className="h-3.5 w-3.5" />Join link</span>
          ) : "—" },
        ]} />
      )}
    </div>
  );
}

function Assignments() {
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery({ queryKey: ["lms-assignments", page], queryFn: () => api<any>(`/lms/assignments?page=${page}&limit=12`), placeholderData: (p: any) => p });
  return (
    <div className="space-y-4">
      <PageHeader title="Assignments & Homework" description="Submission progress across all classes." />
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <>
          <DataTable rows={data?.rows || []} columns={[
            { key: "title", label: "Assignment", render: (r) => <span className="font-semibold text-[#182E55]">{r.title}</span> },
            { key: "class", label: "Class", render: (r) => `${r.grade} ${r.section}` },
            { key: "subject", label: "Subject" },
            { key: "teacher", label: "Teacher" },
            { key: "assigned_date", label: "Assigned", render: (r) => fmtDate(r.assigned_date) },
            { key: "due_date", label: "Due", render: (r) => fmtDate(r.due_date) },
            { key: "sub", label: "Submissions", render: (r) => (
              <div className="flex items-center gap-2"><Bar pct={(r.submitted / Math.max(1, r.total_students)) * 100} tone="green" />
                <span className="text-[12px] font-semibold whitespace-nowrap">{r.submitted}/{r.total_students}</span></div>
            ) },
          ]} />
          <Pager page={data?.page || 1} pages={data?.pages || 1} total={data?.total || 0} onPage={setPage} />
        </>
      )}
    </div>
  );
}

function Forums() {
  const qc = useQueryClient();
  const [thread, setThread] = useState<any>(null);
  const [reply, setReply] = useState("");
  const [newThread, setNewThread] = useState({ title: "", body: "" });
  const { data, isLoading } = useQuery({ queryKey: ["lms-forums"], queryFn: () => api<any>("/lms/forums") });
  const detail = useQuery({
    queryKey: ["lms-forum", thread?.id],
    queryFn: () => api<any>(`/lms/forums/${thread.id}`),
    enabled: !!thread,
  });
  if (thread) {
    return (
      <div className="space-y-4">
        <Breadcrumbs extra={[{ label: "Thread", route: { module: "lms" } }]} />
        <PageHeader title={detail.data?.thread?.title || thread.title}
          description={`${detail.data?.thread?.classroom || "General"} · started by ${detail.data?.thread?.author_name}`}
          actions={<Button variant="outline" className="rounded-xl border-[#D8E0EF]" onClick={() => setThread(null)}>Back to threads</Button>} />
        <Panel title="Original post">
          <p className="text-[13.5px] text-slate-700 leading-relaxed">{detail.data?.thread?.body}</p>
        </Panel>
        <Panel title={`Replies (${detail.data?.replies?.length || 0})`}>
          <div className="space-y-3">
            {(detail.data?.replies || []).map((r: any) => (
              <div key={r.id} className="flex gap-3 bg-[#F5F7FB] rounded-xl p-3.5">
                <MessageSquare className="h-4 w-4 text-[#4169C9] shrink-0 mt-0.5" />
                <div><p className="text-[13px] text-slate-700 leading-relaxed">{r.body}</p>
                  <p className="text-[11px] text-slate-400 mt-1">{r.author_name} ({r.author_role}) · {fmtDateTime(r.created_at)}</p></div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-2">
            <Input value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply…" className="h-9 rounded-xl" />
            <Button disabled={!reply.trim()} onClick={async () => {
              await api(`/lms/forums/${thread.id}/reply`, { method: "POST", body: { author_name: "School Admin", author_role: "staff", body: reply } });
              setReply(""); qc.invalidateQueries({ queryKey: ["lms-forum", thread.id] }); qc.invalidateQueries({ queryKey: ["lms-forums"] });
            }} className="rounded-xl bg-[#4169C9] hover:bg-[#3557b0]"><Send className="h-4 w-4" /></Button>
          </div>
        </Panel>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <PageHeader title="Discussion Forums" description="Classroom discussion threads with replies." />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Panel title="Start a thread" className="lg:col-span-1">
          <div className="space-y-3">
            <Input value={newThread.title} onChange={(e) => setNewThread({ ...newThread, title: e.target.value })} placeholder="Thread title" className="h-9 rounded-xl" />
            <Input value={newThread.body} onChange={(e) => setNewThread({ ...newThread, body: e.target.value })} placeholder="Your question or note…" className="h-9 rounded-xl" />
            <Button disabled={!newThread.title} onClick={async () => {
              await api("/lms/forums", { method: "POST", body: { ...newThread, author_name: "School Admin", author_role: "staff" } });
              setNewThread({ title: "", body: "" }); qc.invalidateQueries({ queryKey: ["lms-forums"] });
              toast({ title: "Thread created" });
            }} className="w-full rounded-xl bg-[#4169C9] hover:bg-[#3557b0]">Post thread</Button>
          </div>
        </Panel>
        <div className="lg:col-span-2">
          {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
            <DataTable onRow={(r) => setThread(r)} rows={data?.rows || []} columns={[
              { key: "title", label: "Thread", render: (r) => <span className="font-semibold text-[#182E55]">{r.title}</span> },
              { key: "classroom", label: "Classroom" },
              { key: "author_name", label: "Started by" },
              { key: "replies", label: "Replies", render: (r) => <span className="font-semibold">{r.replies}</span> },
              { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
              { key: "created_at", label: "Last activity", render: (r) => fmtDate(r.created_at?.slice(0, 10)) },
            ]} />
          )}
        </div>
      </div>
    </div>
  );
}

function Assessments() {
  const [open, setOpen] = useState<any>(null);
  const { data, isLoading } = useQuery({ queryKey: ["lms-assessments"], queryFn: () => api<any>("/lms/assessments") });
  const detail = useQuery({ queryKey: ["lms-assessment", open?.id], queryFn: () => api<any>(`/lms/assessments/${open.id}`), enabled: !!open });
  if (open) {
    return (
      <div className="space-y-4">
        <Breadcrumbs extra={[{ label: "Results", route: { module: "lms" } }]} />
        <PageHeader title={detail.data?.assessment?.title || open.title}
          description={`${detail.data?.assessment?.classroom} · ${detail.data?.assessment?.total_marks} marks · ${detail.data?.assessment?.duration_min} min`}
          actions={<Button variant="outline" className="rounded-xl border-[#D8E0EF]" onClick={() => setOpen(null)}>Back</Button>} />
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          <KpiCard label="Attempts" value={detail.data?.results?.length ?? 0} icon={<Users className="h-5 w-5" />} />
          <KpiCard label="Average score" value={detail.data?.results?.length ? `${(detail.data.results.reduce((s: number, r: any) => s + r.score, 0) / detail.data.results.length).toFixed(1)}/${open.total_marks}` : "—"} tone="green" icon={<FileQuestion className="h-5 w-5" />} />
          <KpiCard label="Status" value={open.status} tone="purple" />
        </div>
        <Panel title="Results">
          <DataTable dense rows={detail.data?.results || []} columns={[
            { key: "student", label: "Student", render: (r) => <span className="font-medium text-[#182E55]">{r.student}</span> },
            { key: "score", label: "Score", render: (r) => <span className="font-semibold">{r.score}/{detail.data.assessment.total_marks}</span> },
            { key: "pct", label: "Percent", render: (r) => <Bar pct={(r.score / detail.data.assessment.total_marks) * 100} tone={(r.score / detail.data.assessment.total_marks) > 0.6 ? "green" : "orange"} /> },
            { key: "submitted_at", label: "Submitted", render: (r) => fmtDateTime(r.submitted_at) },
          ]} empty="No attempts yet" />
        </Panel>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <PageHeader title="Online Assessments & Quizzes" description="Objective tests with instant scoring and results."
        actions={<Button className="bg-[#4169C9] hover:bg-[#3557b0] rounded-xl"><Plus className="h-4 w-4 mr-1.5" />New assessment</Button>} />
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <DataTable onRow={(r) => setOpen(r)} rows={data?.rows || []} columns={[
          { key: "title", label: "Assessment", render: (r) => <span className="font-semibold text-[#182E55]">{r.title}</span> },
          { key: "classroom", label: "Classroom" },
          { key: "type", label: "Type", render: (r) => <Chip>{r.type}</Chip> },
          { key: "total_marks", label: "Marks" },
          { key: "duration_min", label: "Duration" },
          { key: "attempts", label: "Attempts", render: (r) => <span className="font-semibold">{r.attempts}</span> },
          { key: "avg_score", label: "Average", render: (r) => r.avg_score ? `${r.avg_score}/${r.total_marks}` : "—" },
          { key: "status", label: "Status", render: (r) => <Chip status={r.status}>{r.status}</Chip> },
          { key: "scheduled_at", label: "Scheduled", render: (r) => fmtDateTime(r.scheduled_at) },
        ]} />
      )}
    </div>
  );
}

function ResourcesPage() {
  return <StudyResourcesEmbed />;
}

function AiInsights() {
  const { data, isLoading } = useQuery({ queryKey: ["lms-ai-insights"], queryFn: () => api<any>("/lms/ai-insights") });
  if (isLoading) return <Skeleton className="h-64 rounded-2xl" />;
  return (
    <div className="space-y-4">
      <PageHeader title="AI Insights — Learning Intelligence" description="Engagement signals and recommendations. AI outputs are advisory and always require teacher review." />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel title="Students needing learning support" actions={<span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-purple-50 text-[#7456C7]">AI</span>}>
          <DataTable dense rows={data?.struggling || []} columns={[
            { key: "full_name", label: "Student", render: (r) => <span className="font-medium text-[#182E55]">{r.full_name}</span> },
            { key: "class", label: "Class", render: (r) => `${r.grade} ${r.section}` },
            { key: "attendance_pct", label: "Attendance", render: (r) => <span className={r.attendance_pct < 85 ? "text-orange-600 font-semibold" : ""}>{r.attendance_pct}%</span> },
            { key: "homework_pct", label: "Homework", render: (r) => <span className={r.homework_pct < 70 ? "text-red-600 font-semibold" : ""}>{r.homework_pct}%</span> },
          ]} />
        </Panel>
        <Panel title="Recommendations">
          <div className="space-y-3">
            {(data?.recommendations || []).map((r: any, i: number) => (
              <div key={i} className="bg-[#F5F7FB] rounded-xl p-3.5">
                <div className="flex items-center justify-between">
                  <p className="text-[13px] font-bold text-[#182E55]">{r.area}</p>
                  <Chip status={r.confidence === "high" ? "ok" : "watch"}>{r.confidence} confidence</Chip>
                </div>
                <p className="text-[12.5px] text-slate-600 mt-1 leading-relaxed">{r.insight}</p>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function Automations() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["lms-automations"], queryFn: () => api<any>("/lms/automations") });
  const toggle = async (r: any) => {
    const res = await api(`/lms/automations/${r.id}/toggle`, { method: "POST" });
    toast({ title: res.enabled ? "Automation enabled" : "Automation disabled", description: r.name });
    qc.invalidateQueries({ queryKey: ["lms-automations"] });
  };
  return (
    <div className="space-y-4">
      <PageHeader title="Automation & Reminders" description="Assignment reminders, content scheduling and progress notifications with explicit enable/disable controls." />
      {isLoading ? <Skeleton className="h-64 rounded-2xl" /> : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(data?.rows || []).map((r: any) => (
            <Panel key={r.id}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-[14px] text-[#182E55]">{r.name}</p>
                  <p className="text-[12px] text-slate-500 mt-0.5">{r.area} · {r.channel}</p>
                </div>
                <button onClick={() => toggle(r)} aria-label="Toggle automation"
                  className={cn("relative h-6 w-11 rounded-full transition-colors", r.enabled ? "bg-[#4169C9]" : "bg-slate-300")}>
                  <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", r.enabled ? "left-[22px]" : "left-0.5")} />
                </button>
              </div>
              <div className="mt-3 space-y-1 text-[12px] text-slate-500">
                <p><span className="font-semibold text-slate-600">Trigger:</span> {r.trigger}</p>
                <p><span className="font-semibold text-slate-600">Action:</span> {r.action}</p>
                <p><span className="font-semibold text-slate-600">Last run:</span> {fmtDateTime(r.last_run)} · {r.runs} runs</p>
              </div>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
