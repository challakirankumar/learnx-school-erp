"use client";
// App shell — auth gate, sidebar + header layout, module routing
import { useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Loader2, ShieldCheck, XCircle, Eye, Lock } from "lucide-react";
import { useState as useState2, useEffect as useEffect3 } from "react";
import { useApp, Route } from "@/lib/school/store";
import { Sidebar } from "./sidebar";
import { Header } from "./header";
import { LoginView } from "@/components/school/login-view";
import { DashboardView } from "@/components/school/dashboard/dashboard-view";
import { StudentsView } from "@/components/school/students/students-view";
import { StudentProfile } from "@/components/school/students/student-profile";
import { AcademicsView, GradeView, SectionView, AcademicCalendar } from "@/components/school/academics/academics-view";
import { AcademicsHub, SubjectsCatalog, SubjectDetail, LearningPathViewer, StudyResourcesPage, SmartTimetable, HomeworkManagement, UnitTestsPage, ReportCardsVault } from "@/components/school/academics/academics-hub";
import { AdmissionsView as AdmissionsDeepView } from "@/components/school/admissions-deep";
import { LmsDeepView } from "@/components/school/lms-deep";
import { StaffDeepView } from "@/components/school/staff-deep";
import { FinanceDeepView } from "@/components/school/finance-deep";
import { CommunicationDeepView } from "@/components/school/communication-deep";
import { AiDeepView } from "@/components/school/ai-deep";
import { ReportsDeepView } from "@/components/school/reports-deep";
import { StudentsDeepView } from "@/components/school/students-deep";
import { MarksBoard, MarkEntrySheet } from "@/components/school/academics/marks-view";
import { AttendanceView, MarkAttendance, SessionDetail } from "@/components/school/attendance/attendance-view";
import { StaffView, StaffProfile } from "@/components/school/staff/staff-view";
import { FinanceView } from "@/components/school/finance-view";
import { OperationsView } from "@/components/school/operations-view";
import { CommunicationView } from "@/components/school/communication-view";
import { LmsView } from "@/components/school/lms-view";
import { AiView } from "@/components/school/ai-view";
import {
  CoverageOverview, CoverageDrill, CoverageSubject, CoverageSetup, TeacherDailyUpdate,
  HodCoverageView, CoverageGantt, CoverageReportsPage,
} from "@/components/school/academics/coverage-views";
import { TranscriptWizard } from "@/components/school/academics/transcript-wizard";
import { TranscriptsHub, IssueRegister, VerifyLookup } from "@/components/school/academics/transcript-admin";
import { ProgressHub, ProgressJourney, ExitFlow } from "@/components/school/academics/progress-views";
import { LessonPlanStudio } from "@/components/school/ai-studio-view";
import { ReportsView } from "@/components/school/reports-view";
import { AdminView } from "@/components/school/admin-view";
import { SettingsView } from "@/components/school/settings-view";
import { DebugErrorBoundary } from "./debug-boundary";
import { cn } from "@/lib/utils";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 15000, refetchOnWindowFocus: false } },
});

function ModuleRouter({ route }: { route: Route }) {
  switch (route.module) {
    case "dashboard":
      return <DashboardView />;
    case "students":
      if (route.view === "profile" && route.studentId) return <StudentProfile studentId={route.studentId} />;
      if (route.view === "directory") return <StudentsView />;
      if (["portfolio", "parents", "engagement", "deep"].includes(route.view || "")) return <StudentsDeepView initialView={route.view === "deep" ? "hub" : route.view} />;
      return <StudentsDeepView initialView="hub" />;
    case "academics":
      if (route.view === "grade" && route.gradeId) return <GradeView gradeId={route.gradeId} />;
      if (route.view === "section" && route.sectionId) return <SectionView sectionId={route.sectionId} />;
      if (route.view === "calendar") return <AcademicCalendar />;
      if (route.view === "coverage" || route.view === "teacher-update") {
        if (route.view === "teacher-update") return <TeacherDailyUpdate />;
        return <CoverageOverview />;
      }
      if (route.view === "coverage-drill" && route.gradeId) return <CoverageDrill gradeId={route.gradeId} />;
      if (route.view === "coverage-subject" && route.gradeId && route.subjectId) return <CoverageSubject gradeId={route.gradeId} subjectId={route.subjectId} />;
      if (route.view === "coverage-setup") return <CoverageSetup />;
      if (route.view === "hod-coverage") return <HodCoverageView />;
      if (route.view === "coverage-gantt") return <CoverageGantt />;
      if (route.view === "coverage-reports") return <CoverageReportsPage />;
      if (route.view === "transcripts") return <TranscriptsHub />;
      if (route.view === "transcript-wizard") return <TranscriptWizard />;
      if (route.view === "transcript-register") return <IssueRegister />;
      if (route.view === "progress") return <ProgressHub />;
      if (route.view === "progress-journey" && route.studentId)
        return <ProgressJourney studentId={route.studentId} fromLevel={route.extra?.fromLevel ?? 5} toLevel={route.extra?.toLevel ?? 10} />;
      if (route.view === "subjects") return <SubjectsCatalog />;
      if (route.view === "subject" && route.subjectId) return <SubjectDetail subjectId={route.subjectId} />;
      if (route.view === "learning-path") return <LearningPathViewer />;
      if (route.view === "resources") return <StudyResourcesPage />;
      if (route.view === "timetable") return <SmartTimetable />;
      if (route.view === "homework") return <HomeworkManagement />;
      if (route.view === "unit-tests") return <UnitTestsPage />;
      if (route.view === "report-cards") return <ReportCardsVault />;
      if (route.view === "classes") return <AcademicsView />;
      return <AcademicsHub />;
    case "marks":
      if (route.view === "entry" && route.examId && route.sectionId && route.subjectId)
        return <MarkEntrySheet examId={route.examId} sectionId={route.sectionId} subjectId={route.subjectId} />;
      return <MarksBoard />;
    case "attendance":
      if (route.view === "mark") return <MarkAttendance />;
      if (route.view === "session" && route.id) return <SessionDetail id={route.id} />;
      return <AttendanceView />;
    case "staff":
      if (route.view === "profile" && route.teacherId) return <StaffProfile teacherId={route.teacherId} />;
      if (route.view === "directory") return <StaffView />;
      return <StaffDeepView />;
    case "finance":
      if (route.view === "legacy") return <FinanceView />;
      return <FinanceDeepView />;
    case "admissions":
      return <AdmissionsDeepView />;
    case "operations":
      return <OperationsView />;
    case "communication":
      if (route.view === "legacy") return <CommunicationView />;
      return <CommunicationDeepView />;
    case "lms":
      if (route.view && route.view !== "overview") return <LmsDeepView initialView={route.view} />;
      return <LmsDeepView />;
    case "ai":
      if (route.view === "lesson-plan") return <LessonPlanStudio />;
      return <AiDeepView />;
    case "reports":
      if (route.view === "legacy") return <ReportsView />;
      return <ReportsDeepView />;
    case "admin":
      return <AdminView />;
    case "settings":
      return <SettingsView />;
    default:
      return <DashboardView />;
  }
}

function Shell() {
  const { booting, user, route, sidebarCollapsed, boot, logout } = useApp();

  useEffect(() => {
    // ensure the Express + Python backend mini-services are running (self-heal)
    fetch("/api/boot").catch(() => {});
    boot();
    const onLogout = () => useApp.setState({ user: null });
    window.addEventListener("learnx:logout", onLogout);
    return () => window.removeEventListener("learnx:logout", onLogout);
  }, [boot]);

  if (booting) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-5">
          <img src="/learnx-logo.png" alt="LearnX" style={{ height: 40, width: "auto" }} className="object-contain" />
          <div className="flex items-center gap-2.5 text-sm text-slate-500 font-medium">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-800" /> Loading LearnX…
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    // public entry points: transcript QR verification & secure visitor links
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const verify = params.get("verify");
      const visitor = params.get("v");
      if (verify) return <PublicVerifyScreen serial={verify} />;
      if (visitor) return <VisitorScreen token={visitor} />;
    }
    return <LoginView />;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Sidebar />
      {/* mobile backdrop when sidebar expanded on small screens */}
      {!sidebarCollapsed && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => useApp.getState().toggleSidebar()}
          aria-hidden="true"
        />
      )}
      <div className={cn("transition-all duration-200", sidebarCollapsed ? "pl-[72px] max-lg:pl-[72px]" : "pl-[240px] max-lg:pl-0")}>
        <Header />
        <main className="p-4 lg:p-7 max-w-[1600px] mx-auto">
          <div key={`${route.module}-${route.view ?? ""}-${route.id ?? ""}-${route.studentId ?? ""}-${route.sectionId ?? ""}`} className="animate-fade-up">
            <DebugErrorBoundary>
              <ModuleRouter route={route} />
            </DebugErrorBoundary>
          </div>
        </main>
      </div>
    </div>
  );
}

export function AppShell() {
  return (
    <QueryClientProvider client={queryClient}>
      <Shell />
    </QueryClientProvider>
  );
}


/* ------------------------- public screens (no login) ------------------------- */
function PublicVerifyScreen({ serial }: { serial: string }) {
  const [result, setResult] = useState2<any>(null);
  const [busy, setBusy] = useState2(true);
  useEffect3(() => {
    (async () => {
      try {
        const res = await fetch(`/api/transcripts/verify?serial=${encodeURIComponent(serial)}&XTransformPort=3001`);
        setResult(await res.json());
      } catch {
        setResult({ valid: false, message: "Verification service unreachable." });
      } finally {
        setBusy(false);
      }
    })();
  }, [serial]);
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-6">
          <img src="/learnx-logo.png" alt="LearnX" style={{ height: 36, width: "auto" }} />
        </div>
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-8 text-center">
          {busy ? (
            <Loader2 className="h-8 w-8 animate-spin text-indigo-600 mx-auto" />
          ) : result?.valid ? (
            <>
              <ShieldCheck className="h-12 w-12 text-emerald-500 mx-auto" />
              <h1 className="mt-3 text-xl font-bold text-slate-900">Valid transcript</h1>
              <p className="mt-2 text-[14px] text-slate-700"><b>{result.name}</b></p>
              <p className="text-[12.5px] text-slate-500 mt-1">Serial <span className="font-mono">{result.serial_no}</span></p>
              <p className="text-[12.5px] text-slate-500">Issued {result.issue_date} · copy: {result.copy_type}</p>
            </>
          ) : (
            <>
              <XCircle className="h-12 w-12 text-red-500 mx-auto" />
              <h1 className="mt-3 text-xl font-bold text-slate-900">Not valid</h1>
              <p className="mt-2 text-[13px] text-slate-500">{result?.message || result?.detail || "No transcript found with this serial number."}</p>
            </>
          )}
        </div>
        <div className="mt-5">
          <VerifyLookup />
        </div>
      </div>
    </div>
  );
}

function VisitorScreen({ token }: { token: string }) {
  const [otp, setOtp] = useState2("");
  const [data, setData] = useState2<any>(null);
  const [error, setError] = useState2<string | null>(null);
  const [busy, setBusy] = useState2(false);
  const open = async (code?: string) => {
    setBusy(true); setError(null);
    try {
      const qs = code ? `?otp=${encodeURIComponent(code)}&` : "?";
      const res = await fetch(`/api/visitor/${token}${qs}XTransformPort=3001`);
      const j = await res.json();
      if (j.otp_required) { setData({ otp_required: true }); }
      else if (res.ok) setData(j);
      else setError(j.detail || "This link is not available.");
    } catch {
      setError("This link is not available.");
    } finally {
      setBusy(false);
    }
  };
  useEffect3(() => { open(); }, []);
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-6">
          <img src="/learnx-logo.png" alt="LearnX" style={{ height: 36, width: "auto" }} />
        </div>
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-8 text-center relative overflow-hidden">
          {data && !data.otp_required && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <span className="text-3xl font-black text-slate-900/5 -rotate-12 whitespace-nowrap">VISITOR COPY</span>
            </div>
          )}
          {busy ? <Loader2 className="h-8 w-8 animate-spin text-indigo-600 mx-auto" /> : error ? (
            <>
              <XCircle className="h-12 w-12 text-red-500 mx-auto" />
              <h1 className="mt-3 text-lg font-bold text-slate-900">Link unavailable</h1>
              <p className="mt-1 text-[13px] text-slate-500">{error}</p>
            </>
          ) : data?.otp_required ? (
            <>
              <Lock className="h-10 w-10 text-indigo-600 mx-auto" />
              <h1 className="mt-3 text-lg font-bold text-slate-900">Enter the OTP</h1>
              <p className="mt-1 text-[12.5px] text-slate-500">The one-time code was provided with your secure link.</p>
              <div className="mt-4 flex gap-2 max-w-[240px] mx-auto">
                <input value={otp} onChange={(e) => setOtp(e.target.value)} className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-center text-[15px] tracking-widest" />
                <button onClick={() => open(otp)} className="px-4 rounded-xl bg-indigo-800 text-white text-[13px] font-semibold">Open</button>
              </div>
            </>
          ) : data ? (
            <>
              <Eye className="h-10 w-10 text-indigo-600 mx-auto" />
              <h1 className="mt-3 text-lg font-bold text-slate-900">{data.student?.full_name}</h1>
              <p className="text-[12.5px] text-slate-500">{data.student?.grade} {data.student?.section ? `- ${data.student.section}` : ""}</p>
              {data.report && (
                <div className="mt-4 rounded-xl bg-slate-50 border border-slate-100 p-4 text-left">
                  <p className="text-[12.5px] text-slate-700"><b>{data.report.serial_no}</b> · {data.report.version_type} version</p>
                  <p className="text-[11.5px] text-slate-400 mt-0.5">Time-limited, view-only access. Every view is audit-logged. {data.watermark}</p>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
