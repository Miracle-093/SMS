import { PermissionKey } from "@aethina/shared-types";
import { getOrCreateDeviceId } from "./offline-store.js";

export const deviceId = getOrCreateDeviceId();
export const demoMode = import.meta.env.VITE_DEMO_MODE === "true" || import.meta.env.DEV;

export type Session = {
  accessToken: string;
  user: { id: string; schoolId: string; displayName: string; email: string; roles: string[]; permissions: string[]; mustChangePassword: boolean };
};

export type ActiveView = "dashboard" | "users" | "students" | "academics" | "timetable" | "finance" | "budgets" | "inventory" | "payroll" | "notifications" | "approvals" | "attendance" | "school" | "sync" | "risk" | "audit";

export type AppSection = {
  id: ActiveView;
  label: string;
  group: "Command" | "Learners" | "Academics" | "Finance" | "Operations" | "Governance";
  permissions: PermissionKey[];
};

export type Persona = {
  kicker: string;
  title: string;
  summary: string;
};

export type RoleWorkspace = {
  focus: Array<{ label: string; value: string; view: ActiveView }>;
  routines: string[];
  alerts: string[];
  actions: Array<{ label: string; view: ActiveView }>;
};

export const appSections: AppSection[] = [
  { id: "dashboard", label: "Dashboard", group: "Command", permissions: [PermissionKey.DashboardRead] },
  { id: "users", label: "Users & Roles", group: "Command", permissions: [PermissionKey.UsersManage] },
  { id: "students", label: "Students", group: "Learners", permissions: [PermissionKey.StudentsRead] },
  { id: "academics", label: "Academics", group: "Academics", permissions: [PermissionKey.AcademicsRead, PermissionKey.AcademicsManage, PermissionKey.MarksEntry, PermissionKey.MarksReview, PermissionKey.ReportCardsPrepare, PermissionKey.ReportCardsPublish] },
  { id: "timetable", label: "Timetable", group: "Academics", permissions: [PermissionKey.AcademicsRead, PermissionKey.TimetableManage] },
  { id: "finance", label: "Finance", group: "Finance", permissions: [PermissionKey.FinanceRead, PermissionKey.FinanceManage] },
  { id: "budgets", label: "Budgets", group: "Finance", permissions: [PermissionKey.BudgetManage] },
  { id: "inventory", label: "Inventory", group: "Operations", permissions: [PermissionKey.InventoryManage] },
  { id: "payroll", label: "Payroll", group: "Finance", permissions: [PermissionKey.PayrollRead, PermissionKey.PayrollManage] },
  { id: "notifications", label: "Notifications", group: "Operations", permissions: [PermissionKey.MarksEntry, PermissionKey.ReportCardsPrepare, PermissionKey.NotificationsManage, PermissionKey.AnnouncementsManage] },
  { id: "approvals", label: "Approvals", group: "Governance", permissions: [PermissionKey.ApprovalReview] },
  { id: "school", label: "School Setup", group: "Command", permissions: [PermissionKey.SchoolConfigManage, PermissionKey.AcademicSetupManage, PermissionKey.TeacherSubjectsManage, PermissionKey.ClassTeachersManage] },
  { id: "attendance", label: "Staff Attendance", group: "Operations", permissions: [PermissionKey.AttendanceManage] },
  { id: "sync", label: "Sync Review", group: "Governance", permissions: [PermissionKey.SyncReview] },
  { id: "risk", label: "Risk Alerts", group: "Governance", permissions: [PermissionKey.RiskReview] },
  { id: "audit", label: "Audit", group: "Governance", permissions: [PermissionKey.AuditRead] }
];

export type SchoolConfig = {
  school: { id: string; name: string; code: string; phone?: string; email?: string; address?: string; admissionNumberPrefix?: string; currentAcademicYearId?: string; currentTermId?: string };
  academicYears: Array<{ id: string; name: string; startsAt?: string; endsAt?: string; isActive: boolean; terms: Array<{ id: string; name: string; startsAt?: string; endsAt?: string; isCurrent: boolean }> }>;
  classes: Array<{ id: string; name: string; level: number; streams: Array<{ id: string; name: string }> }>;
  subjects: Array<{ id: string; code: string; name: string; teacherId?: string | null; teacher?: { firstName: string; lastName: string } | null }>;
  gradeBoundaries: Array<{ id: string; grade: string; minScore: string; maxScore: string; remark?: string }>;
  teachers?: Array<{ id: string; userId?: string | null; staffId: string; firstName: string; lastName: string }>;
  teacherSubjectAssignments?: Array<{ id: string; teacherId: string; subjectId: string; classId: string; streamId?: string | null; teacher?: { firstName: string; lastName: string } }>;
  classTeacherAssignments?: Array<{ id: string; teacherId: string; classId: string; streamId?: string | null; academicYearId?: string; teacher?: { firstName: string; lastName: string }; class?: { name: string }; stream?: { name: string } | null }>;
  academicScopeAssignments?: Array<{ id: string; userId: string; band: "LOWER" | "MIDDLE" | "UPPER"; minLevel: number; maxLevel: number; user?: { id: string; displayName: string; email: string } }>;
};

export type StudentQuickFilter = {
  label: string;
  classId: string;
  streamId?: string | null;
};

export type WorkspaceScopeSummary = {
  title: string;
  description: string;
  chips: string[];
  studentFilters: StudentQuickFilter[];
};

export type Student = {
  id: string;
  admissionNo: string;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  gender: string;
  dateOfBirth: string;
  admissionDate: string;
  status: string;
  currentClassId?: string;
  currentStreamId?: string;
  currentAcademicYearId?: string;
  emergencyContact?: string;
  medicalNotes?: string | null;
  notes?: string | null;
  syncStatus?: string;
  currentClass?: { name: string };
  currentStream?: { name: string };
  guardians?: Array<{ relationship: string; guardian: { fullName: string; phone: string; email?: string; address?: string } }>;
  portalCredential?: { username: string; mustReset: boolean; isActive: boolean };
  promotions?: Array<{ id: string; promotionDate: string; previousClassId?: string; newClassId: string; notes?: string }>;
};

export type AttendanceRecord = {
  id: string;
  attendanceDate: string;
  checkInAt?: string | null;
  checkOutAt?: string | null;
  status: string;
  approvalStatus: string;
  correctionReason?: string | null;
  requestedCheckInAt?: string | null;
  requestedCheckOutAt?: string | null;
  teacher: { staffId: string; firstName: string; lastName: string };
};

export type SyncConflictRecord = {
  id: string;
  entityType: string;
  entityId: string;
  localVersion: number;
  serverVersion: number;
  sensitivity: string;
  reason: string;
  createdAt: string;
  localPayload: unknown;
  serverPayload: unknown;
};

export type AuditRecord = {
  id: string;
  createdAt: string;
  action: string;
  entityType: string;
  entityId: string;
  actorId?: string | null;
  metadata?: unknown;
};

export type DashboardSummary = {
  asOf: string;
  activeStudents: number;
  teachers: number;
  expectedFees: number | null;
  collectedFees: number | null;
  outstandingFees: number | null;
  collectionPercentage: number | null;
  discountsWaivers: number | null;
  expenses: number | null;
  netCashMovement: number | null;
  attendanceToday: number;
  pendingBudgetApprovals: number;
  pendingExpenseApprovals: number;
  unresolvedSyncConflicts: number;
  suspiciousFinancialActivities: number;
  lowStockItems: number;
  marksAwaitingApproval?: number;
  publishedReportCards?: number;
  activePayrollRuns?: number;
  failedNotifications?: number;
  portalLoginsToday?: number;
};

export type TeacherWorkspaceSummary = {
  teacher: { id: string; staffId: string; firstName: string; lastName: string } | null;
  classTeacherAssignments: Array<{ id: string; classId: string; streamId?: string | null; label: string; academicYear: string; term: string }>;
  subjectAssignments: Array<{ id: string; subjectId: string; classId: string; streamId?: string | null; subject: string; label: string }>;
  classLearners: Array<{ classId: string; streamId?: string | null; label: string; activeStudents: number }>;
  openAssessments: Array<{ id: string; name: string; status: string; subject: string; examination: string; classId?: string | null; streamId?: string | null }>;
  timetable: Array<{ id: string; dayOfWeek: number; periodNumber: number; startsAt: string; endsAt: string; room?: string | null; subject: string; class: string }>;
  announcements: Array<{ id: string; title: string; message: string; priority: string; publishAt: string }>;
};

export type RosterPreviewResult = {
  classId: string;
  streamId?: string | null;
  totalRows: number;
  validRows: Array<{ admissionNo?: string; firstName: string; middleName?: string; lastName: string }>;
  errors: Array<{ rowNumber: number; messages: string[]; row: { admissionNo?: string; firstName: string; middleName?: string; lastName: string } }>;
  existingMatches: Array<{ row: { admissionNo?: string; firstName: string; middleName?: string; lastName: string }; student: { admissionNo: string; firstName: string; lastName: string } }>;
  mode: "PREVIEW_ONLY";
  nextStep: string;
};

export type FinanceOverview = {
  expectedFees: number;
  collectedFees: number;
  outstandingFees: number;
  collectionPercentage: number;
  discounts: number;
  expenses: number;
  netCashMovement: number;
  budgets: Array<BudgetRecord & { remainingAmount: number; utilizationPercentage: number }>;
};

export type InvoiceRecord = {
  id: string;
  invoiceNo: string;
  status: string;
  amount: string | number;
  amountPaid: string | number;
  balance: string | number;
  dueDate: string;
  student: Student;
  payments?: Array<{ id: string; receiptNo: string; amount: string | number; method: string; paidAt: string; receipt?: { id: string; receiptNo: string } | null; reversals?: Array<{ id: string; approvalStatus: string; reason?: string | null }> }>;
};

export type FeeStructureRecord = {
  id: string;
  classId: string;
  category: string;
  name: string;
  amount: string | number;
  dueDate?: string | null;
  isActive: boolean;
  class?: { name: string };
};

export type BudgetRecord = {
  id: string;
  name: string;
  department: string;
  category: string;
  amount: string | number;
  committedAmount: string | number;
  spentAmount: string | number;
  approvalStatus: string;
  year: number;
  requests?: Array<{ id: string; amount: string | number; reason: string; approvalStatus: string }>;
};

export type ApprovalRecord = {
  id: string;
  entityType: string;
  entityId: string;
  requestedBy: string;
  currentApprover?: string | null;
  status: string;
  approvalLevel: number;
  createdAt: string;
  comment?: string | null;
};

export type RiskAlertRecord = {
  id: string;
  category: string;
  severity: string;
  entityType: string;
  entityId: string;
  amount?: string | number | null;
  reason: string;
  status: string;
  createdAt: string;
  notes?: string | null;
};

export type UserRecord = {
  id: string;
  email: string;
  displayName: string;
  isActive: boolean;
  mustChangePassword: boolean;
  failedLoginAttempts: number;
  lockedUntil?: string | null;
  lastLoginAt?: string | null;
  roles: Array<{ role: { id: string; name: string } }>;
  academicScopeAssignments?: Array<{ id: string; band: "LOWER" | "MIDDLE" | "UPPER"; minLevel: number; maxLevel: number }>;
};

export type RoleOption = {
  id: string;
  name: string;
  description?: string | null;
  permissions: Array<{ permission: { key: string } }>;
  _count?: { users: number };
};

export type RegistrationForm = {
  admissionNo: string;
  firstName: string;
  middleName: string;
  lastName: string;
  gender: "FEMALE" | "MALE" | "OTHER";
  dateOfBirth: string;
  currentClassId: string;
  currentStreamId: string;
  currentAcademicYearId: string;
  admissionDate: string;
  previousSchool: string;
  status: "ACTIVE" | "APPLICANT" | "INACTIVE" | "GRADUATED";
  guardianFullName: string;
  guardianRelationship: string;
  guardianPhone: string;
  guardianEmail: string;
  guardianAddress: string;
  emergencyContact: string;
  medicalNotes: string;
  photoUrl: string;
  supportingDocuments: string;
  notes: string;
};

export const emptyForm: RegistrationForm = {
  admissionNo: "",
  firstName: "",
  middleName: "",
  lastName: "",
  gender: "OTHER",
  dateOfBirth: "2018-01-15",
  currentClassId: "",
  currentStreamId: "",
  currentAcademicYearId: "",
  admissionDate: new Date().toISOString().slice(0, 10),
  previousSchool: "",
  status: "ACTIVE",
  guardianFullName: "",
  guardianRelationship: "Guardian",
  guardianPhone: "",
  guardianEmail: "",
  guardianAddress: "",
  emergencyContact: "",
  medicalNotes: "",
  photoUrl: "",
  supportingDocuments: "",
  notes: ""
};

export type MetricState = "loading" | "ready" | "unavailable";
