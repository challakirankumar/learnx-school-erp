"use client";
// LearnX School ERP — single-route SPA. Source of truth: School_ERP_Screen_by_Screen_UI_Implementation_Spec_v2.pdf
import * as React from "react";
import { useApp, moduleLabel } from "@/lib/school/store";
import { canView, profileFor } from "@/lib/school/roles";
import { Lock, Wallet } from "lucide-react";
import { AppShell } from "@/components/school/app-shell";
import { LoginView } from "@/components/school/login";
import { StudentPortal } from "./student-portal";
import { AiCounsellor } from "@/components/school/counsellor";
import { Breadcrumbs, Hero } from "@/components/school/shared";
import { useSuiteFlags, ModuleFlagNotice } from "@/components/school/suite/kit";

const DashboardView = React.lazy(() => import("@/components/school/views/dashboard").then(m => ({ default: m.DashboardView })));
const AdmissionsHub = React.lazy(() => import("@/components/school/views/admissions").then(m => ({ default: m.AdmissionsHub })));
const AdmissionsPipeline = React.lazy(() => import("@/components/school/views/admissions").then(m => ({ default: m.AdmissionsPipeline })));
const AdmissionsBoardView = React.lazy(() => import("@/components/school/views/admissions").then(m => ({ default: m.AdmissionsBoardView })));
const EnrolmentDesk = React.lazy(() => import("@/components/school/admissions/enrol-desk").then(m => ({ default: m.EnrolmentDesk })));
const ParentAccounts = React.lazy(() => import("@/components/school/students/parents").then(m => ({ default: m.ParentAccounts })));
const ParentProfile = React.lazy(() => import("@/components/school/students/parents").then(m => ({ default: m.ParentProfile })));
const DriverProfile = React.lazy(() => import("@/components/school/staff/staff-plus").then(m => ({ default: m.DriverProfile })));
const ApplicationDetail = React.lazy(() => import("@/components/school/views/admissions").then(m => ({ default: m.ApplicationDetail })));
const KgVisitsView = React.lazy(() => import("@/components/school/views/admissions").then(m => ({ default: m.KgVisitsView })));
const AdmissionsSettingsView = React.lazy(() => import("@/components/school/views/admissions-settings").then(m => ({ default: m.AdmissionsSettingsView })));
const KgAdmissionView = React.lazy(() => import("@/components/school/views/admissions").then(m => ({ default: m.KgAdmissionView })));
const AdmissionForecastView = React.lazy(() => import("@/components/school/views/admissions").then(m => ({ default: m.AdmissionForecastView })));
const ManualAdmissionView = React.lazy(() => import("@/components/school/views/admissions-manual").then(m => ({ default: m.ManualAdmissionView })));
const AdmissionFeeView = React.lazy(() => import("@/components/school/views/admissions-fee").then(m => ({ default: m.AdmissionFeeView })));
const AcademicsHub = React.lazy(() => import("@/components/school/views/academics").then(m => ({ default: m.AcademicsHub })));
/* Edition 12 (M44): Academics → Nigeria and the Report Card Studio (the kit's web/academics.js + web/rc-studio.js) */
const AcademicsNgView = React.lazy(() => import("@/components/school/academics/academics-ng").then(m => ({ default: m.AcademicsNgView })));
const ResultsWorkspace = React.lazy(() => import("@/components/school/academics/results-workspace").then(m => ({ default: m.ResultsWorkspace })));
const ReportCardStudioView = React.lazy(() => import("@/components/school/academics/rc-studio").then(m => ({ default: m.ReportCardStudioView })));
const AcademicManagement = React.lazy(() => import("@/components/school/views/academics").then(m => ({ default: m.AcademicManagement })));
const SectionDetail = React.lazy(() => import("@/components/school/views/academics").then(m => ({ default: m.SectionDetail })));
const CurriculumView = React.lazy(() => import("@/components/school/views/academics").then(m => ({ default: m.CurriculumView })));
const SyllabusView = React.lazy(() => import("@/components/school/views/academics").then(m => ({ default: m.SyllabusView })));
const HomeworkView = React.lazy(() => import("@/components/school/views/academics").then(m => ({ default: m.HomeworkView })));
const ResourcesView = React.lazy(() => import("@/components/school/views/academics").then(m => ({ default: m.ResourcesView })));
const ExamsView = React.lazy(() => import("@/components/school/views/academics").then(m => ({ default: m.ExamsView })));
const UnitTestsView = React.lazy(() => import("@/components/school/views/academics").then(m => ({ default: m.UnitTestsView })));
const ResultsView = React.lazy(() => import("@/components/school/views/academics").then(m => ({ default: m.ResultsView })));
const LearningPathView = React.lazy(() => import("@/components/school/views/academics").then(m => ({ default: m.LearningPathView })));
const HiringDesk = React.lazy(() => import("@/components/school/staff/hiring-desk").then(m => ({ default: m.HiringDesk })));
const TimetableView = React.lazy(() => import("@/components/school/views/academics").then(m => ({ default: m.TimetableView })));
const PeriodAttendanceView = React.lazy(() => import("@/components/school/views/teacher-desk").then(m => ({ default: m.PeriodAttendanceView })));
const TeachingPlanView = React.lazy(() => import("@/components/school/views/teacher-desk").then(m => ({ default: m.TeachingPlanView })));
const ClassAttendanceView = React.lazy(() => import("@/components/school/views/class-attendance").then(m => ({ default: m.ClassAttendanceView })));
const LessonPlanningView = React.lazy(() => import("@/components/school/views/lesson-plan").then(m => ({ default: m.LessonPlanningView })));
const AcademicHubView = React.lazy(() => import("@/components/school/views/academics").then(m => ({ default: m.AcademicHubView })));
const LmsShell = React.lazy(() => import("@/components/school/views/lms").then(m => ({ default: m.LmsShell })));
const StudentsHub = React.lazy(() => import("@/components/school/views/students").then(m => ({ default: m.StudentsHub })));
const Directory = React.lazy(() => import("@/components/school/views/students").then(m => ({ default: m.Directory })));
const StudentProfile = React.lazy(() => import("@/components/school/views/students").then(m => ({ default: m.StudentProfile })));
// BNR Students & Reports UI: enrollment dashboard (every number opens its list).
const BnrStudentDashboard = React.lazy(() => import("@/components/school/bnr-students").then(m => ({ default: m.BnrStudentDashboard })));
const ExamClearanceView = React.lazy(() => import("@/components/school/bnr-exam").then(m => ({ default: m.ExamClearanceView })));
const BoardExportView = React.lazy(() => import("@/components/school/bnr-exam").then(m => ({ default: m.BoardExportView })));
const Certificate80CView = React.lazy(() => import("@/components/school/bnr-exam").then(m => ({ default: m.Certificate80CView })));
const IdCardGenerator = React.lazy(() => import("@/components/school/students/id-card-generator").then(m => ({ default: m.IdCardGenerator })));
const StudentBriefView = React.lazy(() => import("@/components/school/students/student-brief").then(m => ({ default: m.StudentBriefView })));
const StaffHub = React.lazy(() => import("@/components/school/views/staff").then(m => ({ default: m.StaffHub })));
const StaffUsers = React.lazy(() => import("@/components/school/views/staff").then(m => ({ default: m.StaffUsers })));
const EmployeeProfile = React.lazy(() => import("@/components/school/views/staff").then(m => ({ default: m.EmployeeProfile })));
const HrmsView = React.lazy(() => import("@/components/school/views/staff").then(m => ({ default: m.HrmsView })));
const SalaryView = React.lazy(() => import("@/components/school/views/staff").then(m => ({ default: m.SalaryView })));
const LeaveView = React.lazy(() => import("@/components/school/views/staff").then(m => ({ default: m.LeaveView })));
const FinanceSectionPage = React.lazy(() => import("@/components/school/finance/finance-sections").then(m => ({ default: m.FinanceSectionPage })));
const FinanceHub = React.lazy(() => import("@/components/school/views/finance").then(m => ({ default: m.FinanceHub })));
const FinanceApprovalsView = React.lazy(() => import("@/components/school/finance/approvals").then(m => ({ default: m.FinanceApprovalsView })));
const DocumentCentreView = React.lazy(() => import("@/components/school/finance/doc-centre").then(m => ({ default: m.DocumentCentreView })));
const StudentFeeAccount = React.lazy(() => import("@/components/school/finance/fee-account").then(m => ({ default: m.StudentFeeAccount })));
const FeeManagement = React.lazy(() => import("@/components/school/views/finance").then(m => ({ default: m.FeeManagement })));
const FinancialPlanning = React.lazy(() => import("@/components/school/views/finance").then(m => ({ default: m.FinancialPlanning })));
const PayrollView = React.lazy(() => import("@/components/school/views/finance").then(m => ({ default: m.PayrollView })));
const GatewayView = React.lazy(() => import("@/components/school/views/finance").then(m => ({ default: m.GatewayView })));
const AccountingView = React.lazy(() => import("@/components/school/views/finance").then(m => ({ default: m.AccountingView })));
const AccountingAreaV2 = React.lazy(() => import("@/components/school/accounting-v2").then(m => ({ default: m.AccountingAreaV2 })));
const ScholarshipsView = React.lazy(() => import("@/components/school/views/finance").then(m => ({ default: m.ScholarshipsView })));
// BNR finance modules (BNR handoff): Bank & Cash and Expenses & Payments deep views.
const BnrBankCashView = React.lazy(() => import("@/components/school/bnr-finance").then(m => ({ default: m.BnrBankCashView })));
const BnrExpensesView = React.lazy(() => import("@/components/school/bnr-finance").then(m => ({ default: m.BnrExpensesView })));
// Finance v2 write side (Finance & Fee Handoff v3.0): Command Center, Payout Desk,
// Report Centre, Audit Trail.
const CommandCenter = React.lazy(() => import("@/components/school/views/finance-v2").then(m => ({ default: m.CommandCenter })));
const PayoutDeskView = React.lazy(() => import("@/components/school/views/finance-v2").then(m => ({ default: m.PayoutDeskView })));
const ReportCentreView = React.lazy(() => import("@/components/school/views/finance-v2").then(m => ({ default: m.ReportCentreView })));
const AuditTrailView = React.lazy(() => import("@/components/school/views/finance-v2").then(m => ({ default: m.AuditTrailView })));
const CommunicationHub = React.lazy(() => import("@/components/school/views/communication").then(m => ({ default: m.CommunicationHub })));
const CommunicationCenter = React.lazy(() => import("@/components/school/views/communication").then(m => ({ default: m.CommunicationCenter })));
const AlertsView = React.lazy(() => import("@/components/school/views/communication").then(m => ({ default: m.AlertsView })));
const PtmView = React.lazy(() => import("@/components/school/views/communication").then(m => ({ default: m.PtmView })));
const PtmBriefView = React.lazy(() => import("@/components/school/views/communication").then(m => ({ default: m.PtmBriefView })));
const EventsView = React.lazy(() => import("@/components/school/views/communication").then(m => ({ default: m.EventsView })));
const AiHub = React.lazy(() => import("@/components/school/views/modules-extra").then(m => ({ default: m.AiHub })));
// ai-command-centre.tsx (the pre-E14 screen) is no longer routed: the hub card and the
// legacy "ai:command-centre" route both render the Edition 14 Command Centre (user request).
// Edition 13 (Master Build): the learnx-cc kit's screen, mounted with the live learnxStore
const CommandCentreE13View = React.lazy(() => import("@/components/school/views/ai-command-centre-e13").then(m => ({ default: m.CommandCentreE13View })));
const AiStudioView = React.lazy(() => import("@/components/school/views/modules-extra").then(m => ({ default: m.AiStudioView })));
const AgentsView = React.lazy(() => import("@/components/school/views/modules-extra").then(m => ({ default: m.AgentsView })));
const RouteOptimizerView = React.lazy(() => import("@/components/school/views/modules-extra").then(m => ({ default: m.RouteOptimizerView })));
const AiRiskView = React.lazy(() => import("@/components/school/views/modules-extra").then(m => ({ default: m.AiRiskView })));
const AttendanceForecastView = React.lazy(() => import("@/components/school/views/modules-extra").then(m => ({ default: m.AttendanceForecastView })));
const PerformanceForecastView = React.lazy(() => import("@/components/school/views/modules-extra").then(m => ({ default: m.PerformanceForecastView })));
const ReportsHub = React.lazy(() => import("@/components/school/views/modules-extra").then(m => ({ default: m.ReportsHub })));
const BoardPackView = React.lazy(() => import("@/components/school/views/modules-extra").then(m => ({ default: m.BoardPackView })));
const AttendanceStudioView = React.lazy(() => import("@/components/school/views/modules-extra").then(m => ({ default: m.AttendanceStudioView })));
const AttendanceManagementStudio = React.lazy(() => import("@/components/school/views/attendance-management").then(m => ({ default: m.AttendanceManagementStudio })));
const ResultsHubView = React.lazy(() => import("@/components/school/views/modules-extra").then(m => ({ default: m.ResultsHubView })));
const VaultView = React.lazy(() => import("@/components/school/views/modules-extra").then(m => ({ default: m.VaultView })));
const UdisePackView = React.lazy(() => import("@/components/school/views/modules-extra").then(m => ({ default: m.UdisePackView })));
const OperationsView = React.lazy(() => import("@/components/school/views/modules-extra").then(m => ({ default: m.OperationsView })));
const OperationsHub = React.lazy(() => import("@/components/school/operations/ops-hub").then(m => ({ default: m.OperationsHub })));
const OxTransport = React.lazy(() => import("@/components/school/operations/transport").then(m => ({ default: m.TransportView })));
const OxHostel = React.lazy(() => import("@/components/school/operations/hostel").then(m => ({ default: m.HostelView })));
const OxCanteen = React.lazy(() => import("@/components/school/operations/canteen").then(m => ({ default: m.CanteenView })));
const OxLibrary = React.lazy(() => import("@/components/school/operations/library").then(m => ({ default: m.LibraryView })));
const OxLab = React.lazy(() => import("@/components/school/operations/lab-store").then(m => ({ default: m.LabView })));
const OxStore = React.lazy(() => import("@/components/school/operations/lab-store").then(m => ({ default: m.StoreView })));
const OxHealth = React.lazy(() => import("@/components/school/operations/campus").then(m => ({ default: m.HealthView })));
const OxBiometric = React.lazy(() => import("@/components/school/operations/campus").then(m => ({ default: m.BiometricView })));
const OxVisitor = React.lazy(() => import("@/components/school/operations/gate").then(m => ({ default: m.VisitorView })));
const OxFrontDesk = React.lazy(() => import("@/components/school/operations/gate").then(m => ({ default: m.FrontDeskView })));
const AdministrationView = React.lazy(() => import("@/components/school/views/modules-extra").then(m => ({ default: m.AdministrationView })));
const AdministrationWorkspaceView = React.lazy(() => import("@/components/school/views/modules-extra").then(m => ({ default: m.AdministrationWorkspaceView })));
const SettingsView = React.lazy(() => import("@/components/school/views/settings").then(m => ({ default: m.SettingsLanding })));
const MyAccountView = React.lazy(() => import("@/components/school/views/settings").then(m => ({ default: m.MyAccountView })));
const SchoolSettingsView = React.lazy(() => import("@/components/school/views/settings").then(m => ({ default: m.SchoolSettingsView })));
const GuidesView = React.lazy(() => import("@/components/school/views/settings").then(m => ({ default: m.GuidesView })));
const CmsWorkspace = React.lazy(() => import("@/components/school/cms/cms-workspace").then(m => ({ default: m.CmsWorkspace })));
const TranscriptGeneratorView = React.lazy(() => import("@/components/school/views/transcripts").then(m => ({ default: m.TranscriptGeneratorView })));
const TranscriptRegisterView = React.lazy(() => import("@/components/school/views/transcripts").then(m => ({ default: m.TranscriptRegisterView })));
const CurriculumCoverageView = React.lazy(() => import("@/components/school/views/coverage").then(m => ({ default: m.CurriculumCoverageView })));
const LongitudinalProgressView = React.lazy(() => import("@/components/school/views/progress").then(m => ({ default: m.LongitudinalProgressView })));
const ExitWorkflowView = React.lazy(() => import("@/components/school/views/progress").then(m => ({ default: m.ExitWorkflowView })));
// Governance modules (School_ERP_Module_Architecture_Handoff.pdf): Roles & Permissions,
// Compliance/Audit/Backup, Support Ticketing.
const RolesPermissionsView = React.lazy(() => import("@/components/school/views/governance").then(m => ({ default: m.RolesPermissionsView })));
const CustomRoleView = React.lazy(() => import("@/components/school/views/governance").then(m => ({ default: m.CustomRoleView })));
const ComplianceView = React.lazy(() => import("@/components/school/views/governance").then(m => ({ default: m.ComplianceView })));
const SupportHubView = React.lazy(() => import("@/components/school/views/governance").then(m => ({ default: m.SupportHubView })));
const RaiseTicketView = React.lazy(() => import("@/components/school/views/governance").then(m => ({ default: m.RaiseTicketView })));
const TicketQueueView = React.lazy(() => import("@/components/school/views/governance").then(m => ({ default: m.TicketQueueView })));
const TicketDetailView = React.lazy(() => import("@/components/school/views/governance").then(m => ({ default: m.TicketDetailView })));
const SupportKbView = React.lazy(() => import("@/components/school/views/governance").then(m => ({ default: m.SupportKbView })));
const SupportSlaReportView = React.lazy(() => import("@/components/school/views/governance").then(m => ({ default: m.SupportSlaReportView })));
const SupportStaffActivityView = React.lazy(() => import("@/components/school/views/governance").then(m => ({ default: m.SupportStaffActivityView })));
const SupportReportsView = React.lazy(() => import("@/components/school/views/governance").then(m => ({ default: m.SupportReportsView })));

// Volume 2 (Finance & School Operations Suite): Super Admin Control Tower +
// eleven companion modules (fleet, store, assets, donations, events, wallet,
// compliance, vault, budget, portals, master-data) behind the Suite hub.
const ControlTowerView = React.lazy(() => import("@/components/school/suite/control-tower").then(m => ({ default: m.ControlTowerView })));
const FleetModuleView = React.lazy(() => import("@/components/school/suite/fleet").then(m => ({ default: m.FleetModuleView })));
const StoreModuleView = React.lazy(() => import("@/components/school/suite/store").then(m => ({ default: m.StoreModuleView })));
const AssetsModuleView = React.lazy(() => import("@/components/school/suite/assets").then(m => ({ default: m.AssetsModuleView })));
const DonationsModuleView = React.lazy(() => import("@/components/school/suite/donations").then(m => ({ default: m.DonationsModuleView })));
const EventsModuleView = React.lazy(() => import("@/components/school/suite/events").then(m => ({ default: m.EventsModuleView })));
const ComplianceModuleView = React.lazy(() => import("@/components/school/suite/compliance").then(m => ({ default: m.ComplianceModuleView })));
const VaultModuleView = React.lazy(() => import("@/components/school/suite/vault-budget").then(m => ({ default: m.VaultModuleView })));
const BudgetModuleView = React.lazy(() => import("@/components/school/suite/vault-budget").then(m => ({ default: m.BudgetModuleView })));
const PortalsModuleView = React.lazy(() => import("@/components/school/suite/portals").then(m => ({ default: m.PortalsModuleView })));
const MasterDataModuleView = React.lazy(() => import("@/components/school/suite/master-data").then(m => ({ default: m.MasterDataModuleView })));

// Feature-flag key per suite workspace (Volume 2 master prompt: one flag per
// module). A switched-off module deep-link renders a clear notice (its API 404s).
const SUITE_VIEW_FLAG: Record<string, string> = {
  fleet: "fleet", store: "store", assets: "assets", donations: "donations", events: "events",
  wallet: "wallet", compliance: "compliance", vault: "vault", budget: "budget",
  portals: "portals", "master-data": "master_data",
};

function SuiteFlagGuard({ view, children }: { view?: string; children: React.ReactNode }) {
  const { flags } = useSuiteFlags();
  const flagKey = SUITE_VIEW_FLAG[view || ""];
  if (flags && flagKey && flags[flagKey] === false)
    return <div className="space-y-5"><Breadcrumbs /><ModuleFlagNotice label={flagKey.replace(/_/g, " ")} /></div>;
  return <>{children}</>;
}

// Old suite:* / tower:* routes (saved state, deep links) → the workspace's new home.
function Rehome() {
  const { route, navigate } = useApp();
  React.useEffect(() => { navigate(route.module, route.view, route.params); }, [route.module, route.view, route.params, navigate]);
  return null;
}

/** Shown when a role opens a module or screen it does not use (deep link, old bookmark, search). */
function NoAccess({ module }: { module: string }) {
  const { navigate, user } = useApp();
  const p = profileFor(user?.role);
  return (
    <div className="mx-auto mt-10 max-w-lg rounded-[22px] border border-lx-border bg-white p-8 text-center shadow-sm">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EEF2FF] text-[#1E2A78]"><Lock className="h-6 w-6" /></div>
      <h1 className="mt-4 text-[19px] font-bold text-[#0B1020]">{moduleLabel(module)} isn&apos;t part of your workspace</h1>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-slate-500">Your role is <b className="text-[#0B1020]">{p.label}</b>. {p.tagline} Ask your school administrator if you need access.</p>
      <button onClick={() => navigate("dashboard")} className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#0E1A3F] px-5 text-[13.5px] font-semibold text-white hover:bg-[#1B2B6E]">Go to my dashboard</button>
    </div>
  );
}

function ModuleRouter({ inner = false }: { inner?: boolean }) {
  const { route, user } = useApp();
  const { module, view, params } = route;
  const key = module === "finance" ? `finance:${view || "hub"}:${JSON.stringify(params || {})}` : `${module}:${view || "hub"}:${params?.id ?? ""}`;
  if (module !== "suite" && module !== "tower" && !canView(user?.role, module, view)) return <NoAccess key={key} module={module} />;
  if (module === "suite" || module === "tower") return <Rehome key={key} />;
  if (/^my[a-z]+$/.test(module)) return <StudentPortal key={key} section={module.slice(2)} />;
  // Finance: every screen except the home opens inside its section page (header + tabs stay put).
  if (module === "finance" && (view || "hub") !== "hub" && !inner)
    return <FinanceSectionPage key="finance-section" view={view} params={params}>{view === "section" ? null : <ModuleRouter inner />}</FinanceSectionPage>;
  const sv = (flagView: string, el: React.ReactNode) => <SuiteFlagGuard view={flagView}>{el}</SuiteFlagGuard>;
  switch (`${module}:${view || "hub"}`) {
    // Former "Control Tower & Suite" workspaces, now inside the module each belongs to.
    case "administration:control-tower": return <ControlTowerView key={key} />;
    case "administration:compliance-calendar": return sv("compliance", <ComplianceModuleView key={key} />);
    case "administration:vault": return sv("vault", <VaultModuleView key={key} />);
    case "administration:portals": return sv("portals", <PortalsModuleView key={key} />);
    case "administration:master-data": return sv("master-data", <MasterDataModuleView key={key} />);
    case "finance:procurement": return sv("store", <StoreModuleView key={key} />);
    case "finance:donations": return sv("donations", <DonationsModuleView key={key} />);
    case "finance:events": return sv("events", <EventsModuleView key={key} />);
    case "finance:budget": return sv("budget", <BudgetModuleView key={key} />);
    case "operations:fleet": return sv("fleet", <FleetModuleView key={key} />);
    case "operations:assets": return sv("assets", <AssetsModuleView key={key} />);
    case "dashboard:hub": return <DashboardView key={key} />;
    case "admissions:hub": return <AdmissionsHub key={key} />;
    case "admissions:pipeline": return <AdmissionsPipeline key={key} />;
    case "admissions:board": return <AdmissionsBoardView key={key} />;
    case "admissions:enrolment": return <EnrolmentDesk key={key} focusId={params?.id ? Number(params.id) : undefined} />;
    case "admissions:application": return <ApplicationDetail key={key} id={Number(params?.id)} />;
    case "admissions:manual": return <ManualAdmissionView key={key} jobId={params?.jobId ? Number(params.jobId) : undefined} enquiryId={params?.enquiry_id ? Number(params.enquiry_id) : undefined} />;
    case "admissions:fee": return <AdmissionFeeView key={key} />;
    case "admissions:forecast": return <AdmissionForecastView key={key} />;
    case "admissions:kg": return <KgAdmissionView key={key} />;
    case "admissions:visits": return <KgVisitsView key={key} />;
    case "admissions:settings": return <AdmissionsSettingsView key={key} />;
    case "academics:hub": return <AcademicsHub key={key} />;
    case "academics:results-workspace": return <ResultsWorkspace key={key} params={params} />;
    case "academics:nigeria": return <ResultsWorkspace key={key} params={{ view: "setup" }} />;
    case "academics:nigeria-demo": return <AcademicsNgView key={key} />;
    case "academics:rc-studio": return <ReportCardStudioView key={key} />;
    case "academics:exam-clearance": return <ExamClearanceView key={key} />;
    case "academics:board-export": return <BoardExportView key={key} />;
    case "academics:cert-80c": return <Certificate80CView key={key} />;
    case "academics:academic-management": return <AcademicManagement key={key} />;
    case "academics:grade": return <AcademicManagement key={key} />;
    case "academics:section": return <SectionDetail key={key} id={Number(params?.id)} />;
    case "academics:curriculum": return <CurriculumView key={key} />;
    case "academics:learning-path": return <LearningPathView key={key} />;
    case "academics:syllabus": return <SyllabusView key={key} />;
    case "academics:resources": return <ResourcesView key={key} />;
    case "academics:timetable": return <TimetableView key={key} prefillSection={params?.section_id ? Number(params.section_id) : undefined} />;
    case "academics:class-attendance": return <ClassAttendanceView key={key} prefill={params} />;
    case "academics:period-attendance": return <PeriodAttendanceView key={key} prefill={params} />;
    case "academics:teaching-plan": return <TeachingPlanView key={key} />;
    case "academics:lesson-plan": return <LessonPlanningView key={key} prefillId={params?.id ? Number(params.id) : (params?.open ? Number(params.open) : undefined)} prefillTab={typeof params?.tab === "string" ? params.tab : undefined} />;
    case "academics:hub2": return <AcademicHubView key={key} />;
    case "academics:hub-view": return <AcademicHubView key={key} />;
    case "academics:homework": return <HomeworkView key={key} />;
    case "academics:exams": return <ExamsView key={key} prefill={params} />;
    case "academics:unit-tests": return <UnitTestsView key={key} />;
    case "academics:results": return <ResultsWorkspace key={key} params={params} />;
    case "academics:results-legacy": return <ResultsView key={key} />;
    // Academic Modules (Developer Handoff PDF): Transcript Generator, Issue
    // Register, Curriculum Coverage, Longitudinal Progress.
    case "academics:transcript-generator": return <TranscriptGeneratorView key={key} prefillStudent={params?.student_id ? Number(params.student_id) : undefined} openDoc={params?.id ? Number(params.id) : undefined} />;
    case "academics:transcript-register": return <TranscriptRegisterView key={key} />;
    case "academics:coverage": return <CurriculumCoverageView key={key} initialTab={typeof params?.tab === "string" ? params.tab : undefined} />;
    case "academics:progress": return <LongitudinalProgressView key={key} prefillStudent={params?.student_id ? Number(params.student_id) : undefined} />;
    case "lms:hub": return <LmsShell key={key} view="overview" />;
    case "lms:overview": case "lms:classrooms": case "lms:content": case "lms:live": case "lms:assignments":
    case "lms:forums": case "lms:assessments": case "lms:resources": case "lms:ai": case "lms:automation":
      return <LmsShell key={key} view={view!} />;
    case "students:hub": return <StudentsHub key={key} />;
    case "students:dashboard": return <BnrStudentDashboard key={key} academicYearId={params?.academic_year_id ? Number(params.academic_year_id) : undefined} />;
    case "students:directory": return <Directory key={key} initial={params} />;
    case "students:profile": return <StudentProfile key={key} id={Number(params?.id)} />;
    case "students:parents": return <ParentAccounts key={key} />;
    case "students:parent": return <ParentProfile key={key} id={Number(params?.id)} />;
    case "students:idcard": return <IdCardGenerator key={key} id={Number(params?.id)} />;
    // Exit / Leaving Workflow — owned by Student Lifecycle (handoff PDF).
    case "students:lifecycle": return <ExitWorkflowView key={key} openCase={params?.id ? Number(params.id) : undefined} />;
    case "staff:hub": return <StaffHub key={key} />;
    case "staff:users": return <StaffUsers key={key} />;
    case "staff:employee": return <EmployeeProfile key={key} id={Number(params?.id)} />;
    case "staff:driver": return <DriverProfile key={key} id={Number(params?.id)} />;
    case "staff:hrms": return <HrmsView key={key} />;
    case "staff:salary": return <SalaryView key={key} />;
    case "staff:leave": return <LeaveView key={key} />;
    case "staff:hiring": return <HiringDesk key={key} />;
    case "finance:hub": return <FinanceHub key={key} />;
    case "finance:approvals": return <FinanceApprovalsView key={key} initialGroup={typeof params?.group === "string" ? params.group : undefined} />;
    case "finance:salary": return <SalaryView key={key} />;
    case "finance:documents": return <DocumentCentreView key={key} initialType={typeof params?.type === "string" ? params.type : undefined} />;
    case "finance:command-center": return <CommandCenter key={key} />;
    case "finance:payout": return <PayoutDeskView key={key} />;
    case "finance:reports": return <ReportCentreView key={key} />;
    case "finance:audit": return <AuditTrailView key={key} />;
    case "finance:fee": return <FeeManagement key={key} params={params} />;
    case "finance:collect-student": return (
      <div key={key} className="space-y-4">
        <Hero title="Student fee account" subtitle="Invoices, payments, receipts and balance for one learner." icon={Wallet} />
        <StudentFeeAccount key={key} id={Number(params?.id)} />
      </div>
    );
    case "finance:planning": return <FinancialPlanning key={key} />;
    case "finance:payroll": return <PayrollView key={key} />;
    case "finance:gateway": return <GatewayView key={key} />;
    case "finance:accounting": return <AccountingAreaV2 key={key} initialTab={typeof params?.tab === "string" ? params.tab : undefined} />;
    case "finance:scholarships": return <ScholarshipsView key={key} />;
    case "finance:bnr-bank": return <BnrBankCashView key={key} />;
    case "finance:bnr-expenses": return <BnrExpensesView key={key} />;
    case "communication:hub": return <CommunicationHub key={key} />;
    case "communication:center": return <CommunicationCenter key={key} />;
    case "communication:alerts": return <AlertsView key={key} />;
    case "communication:ptm": return <PtmView key={key} />;
    case "communication:ptm-brief": return <PtmBriefView key={key} />;
    case "communication:student-brief": return <StudentBriefView key={key} prefillId={params?.studentId ? Number(params.studentId) : undefined} />;
    case "communication:events": return <EventsView key={key} />;
    case "ai:hub": return <AiHub key={key} />;
    case "ai:counsellor": return <AiCounsellor key={key} />;
    case "ai:command-centre": // removed as a separate module (user request): the hub card and every
      // cross-link now go to the Edition 14 screen; keep the route alive so old links land there too.
      return <CommandCentreE13View key={key} />;
    case "ai:command-centre-e13": return <CommandCentreE13View key={key} />;
    case "ai:studio": return <AiStudioView key={key} openPaper={params?.id ? Number(params.id) : undefined} />;
    case "ai:agents": return <AgentsView key={key} />;
    case "ai:route-optimizer": return <RouteOptimizerView key={key} />;
    case "ai:risk": return <AiRiskView key={key} />;
    case "ai:attendance-forecast": return <AttendanceForecastView key={key} />;
    case "ai:performance-forecast": return <PerformanceForecastView key={key} />;
    case "reports:hub": return <ReportsHub key={key} />;
    case "reports:board-pack": return <BoardPackView key={key} />;
    case "reports:attendance": return <AttendanceManagementStudio key={key} />;
    case "reports:results": return <ResultsHubView key={key} />;
    case "reports:vault": return <VaultView key={key} />;
    case "reports:udise": return <UdisePackView key={key} />;
    case "operations:hub": return <OperationsHub key={key} />;
    case "operations:overview": return <OperationsView key={key} />;
    case "operations:transport": return <OxTransport key={key} />;
    case "operations:hostel": return <OxHostel key={key} />;
    case "operations:canteen": return <OxCanteen key={key} />;
    case "operations:library": return <OxLibrary key={key} />;
    case "operations:lab": return <OxLab key={key} />;
    case "operations:store": return <OxStore key={key} />;
    case "operations:health": return <OxHealth key={key} />;
    case "operations:biometric": return <OxBiometric key={key} />;
    case "operations:visitor": return <OxVisitor key={key} />;
    case "operations:frontdesk": return <OxFrontDesk key={key} />;
    case "administration:hub": return <AdministrationView key={key} />;
    // Governance (Handoff PDF): Roles & Permissions, Compliance/Audit/Backup, Support Ticketing
    case "administration:roles": return <RolesPermissionsView key={key} />;
    case "administration:role-form": return <CustomRoleView key={key} editId={params?.id ? Number(params.id) : undefined} />;
    case "administration:compliance": return <ComplianceView key={key + ":" + (params?.tab || "")} initialTab={typeof params?.tab === "string" ? params.tab : undefined} />;
    case "administration:audit": return <ComplianceView key={key} initialTab="audit" />;
    case "administration:support": return <SupportHubView key={key} />;
    case "administration:support-raise": return <RaiseTicketView key={key} />;
    case "administration:support-queue": return <TicketQueueView key={key + ":" + (params?.mine || params?.raised || "all")} mode={(params?.mine ? "mine" : params?.raised ? "raised" : "all") as any} />;
    case "administration:support-ticket": return <TicketDetailView key={key} id={Number(params?.id)} />;
    case "administration:support-kb": return <SupportKbView key={key} />;
    case "administration:support-sla": return <SupportSlaReportView key={key} />;
    case "administration:support-staff": return <SupportStaffActivityView key={key} />;
    case "administration:support-reports": return <SupportReportsView key={key} />;
    case "administration:system": return <AdministrationWorkspaceView key={key} />;
    case "settings:hub": return <SettingsView key={key} />;
    case "settings:account": return <MyAccountView key={key} />;
    case "settings:school": return <SchoolSettingsView key={key} section={typeof params?.section === "string" ? params.section : undefined} />;
    case "settings:guides": return <GuidesView key={key} />;
    case "settings:cms": return <CmsWorkspace key={key} tab={typeof params?.tab === "string" ? params.tab : undefined} pageId={params?.pageId ? Number(params.pageId) : undefined} formId={params?.formId ? Number(params.formId) : undefined} />;
    default: return <DashboardView key={key} />;
  }
}

export function LearnXApp() {
  const { user, setUser } = useApp();
  const [booted, setBooted] = React.useState(false);

  React.useEffect(() => {
    let live = true;
    (async () => {
      // Restore session if a token exists; deterministic 401 clears it, transient errors keep it.
      const token = localStorage.getItem("learnx_token");
      if (!token) { setBooted(true); return; }
      try {
        const { api, waitForApi } = await import("@/lib/school/api");
        let me: any;
        try { me = await api("/api/auth/me"); }
        catch (e: any) {
          if (e.status === 401) { localStorage.removeItem("learnx_token"); setBooted(true); return; }
          await waitForApi(20000);
          me = await api("/api/auth/me").catch(() => null);
          if (!me) { setBooted(true); return; }
        }
        if (live && me?.user) setUser(me.user);
      } finally { if (live) setBooted(true); }
    })();
    return () => { live = false; };
  }, [setUser]);

  const logout = () => {
    import("@/lib/school/api").then(({ api }) => api("/api/auth/logout", { method: "POST" }).catch(() => { }));
    localStorage.removeItem("learnx_token");
    window.history.replaceState({}, "", "/login"); // signed out → back to the Portal Login page
    setUser(null);
  };

  if (!booted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-lx-page">
        <div className="flex items-center gap-3 text-lx-ink"><span className="h-5 w-5 animate-spin rounded-full border-2 border-lx-primary border-t-transparent" />Starting LearnX…</div>
      </div>
    );
  }
  if (!user) return <LoginView />;
  return (
    <AppShell onLogout={logout}>
      <ModuleRouter />
    </AppShell>
  );
}
