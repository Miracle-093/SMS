import { PermissionKey } from "@aethina/shared-types";
import {
  appSections,
  emptyForm,
  type ActiveView,
  type AppSection,
  type MetricState,
  type Persona,
  type RegistrationForm,
  type RoleOption,
  type RoleWorkspace,
  type SchoolConfig,
  type Session,
  type Student,
  type StudentQuickFilter,
  type UserRecord,
  type WorkspaceScopeSummary
} from "./types.js";

export function sameText(left: string | null | undefined, right: string | null | undefined) {
  return Boolean(left && right && left.trim().toLowerCase() === right.trim().toLowerCase());
}

export function gradeBoundaryOverlaps(boundaries: SchoolConfig["gradeBoundaries"], minScore: number, maxScore: number, grade: string) {
  if (!Number.isFinite(minScore) || !Number.isFinite(maxScore) || minScore > maxScore) return true;
  return boundaries.some((item) => {
    if (sameText(item.grade, grade)) return true;
    const existingMin = Number(item.minScore);
    const existingMax = Number(item.maxScore);
    return minScore <= existingMax && maxScore >= existingMin;
  });
}

export function setupDuplicateSummary(config: SchoolConfig) {
  const messages: string[] = [];
  const classNames = duplicateValues(config.classes.map((item) => item.name));
  const subjectCodes = duplicateValues(config.subjects.map((item) => item.code));
  const subjectNames = duplicateValues(config.subjects.map((item) => item.name));
  const streamDuplicates = config.classes
    .map((klass) => ({ klass, duplicates: duplicateValues(klass.streams.map((stream) => stream.name)) }))
    .filter((item) => item.duplicates.length > 0);
  if (classNames.length) messages.push(`Duplicate classes: ${classNames.join(", ")}.`);
  if (streamDuplicates.length) messages.push(`Duplicate streams: ${streamDuplicates.map((item) => `${item.klass.name} (${item.duplicates.join(", ")})`).join("; ")}.`);
  if (subjectCodes.length) messages.push(`Duplicate subject codes: ${subjectCodes.join(", ")}.`);
  if (subjectNames.length) messages.push(`Duplicate subject names: ${subjectNames.join(", ")}.`);
  return messages;
}

export function duplicateValues(values: string[]) {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const value of values) {
    const normalized = value.trim().toLowerCase();
    if (!normalized) continue;
    if (seen.has(normalized)) duplicates.add(value);
    seen.add(normalized);
  }
  return [...duplicates];
}

export function toRegistration(form: RegistrationForm, schoolId: string) {
  const isoDate = (value: string) => new Date(value).toISOString();
  return {
    schoolId,
    admissionNo: form.admissionNo || null,
    firstName: form.firstName.trim(),
    middleName: form.middleName.trim() || null,
    lastName: form.lastName.trim(),
    gender: form.gender,
    dateOfBirth: isoDate(form.dateOfBirth),
    currentClassId: form.currentClassId,
    currentStreamId: form.currentStreamId || null,
    currentAcademicYearId: form.currentAcademicYearId,
    admissionDate: isoDate(form.admissionDate),
    previousSchool: form.previousSchool.trim() || null,
    status: form.status,
    guardianFullName: form.guardianFullName.trim(),
    guardianRelationship: form.guardianRelationship.trim(),
    guardianPhone: form.guardianPhone.trim(),
    guardianEmail: form.guardianEmail.trim() || null,
    guardianAddress: form.guardianAddress.trim() || null,
    emergencyContact: form.emergencyContact.trim(),
    medicalNotes: form.medicalNotes.trim() || null,
    photoUrl: form.photoUrl.trim() || null,
    supportingDocuments: form.supportingDocuments.split(",").map((item) => item.trim()).filter(Boolean),
    notes: form.notes.trim() || null
  };
}

export function fromStudent(student: Student, config: SchoolConfig | null): RegistrationForm {
  const guardian = student.guardians?.[0];
  return {
    ...emptyForm,
    admissionNo: student.admissionNo,
    firstName: student.firstName,
    middleName: student.middleName ?? "",
    lastName: student.lastName,
    gender: student.gender as RegistrationForm["gender"],
    dateOfBirth: new Date(student.dateOfBirth).toISOString().slice(0, 10),
    currentClassId: student.currentClassId ?? config?.classes[0]?.id ?? "",
    currentStreamId: student.currentStreamId ?? "",
    currentAcademicYearId: student.currentAcademicYearId ?? config?.school.currentAcademicYearId ?? "",
    admissionDate: new Date(student.admissionDate).toISOString().slice(0, 10),
    status: student.status as RegistrationForm["status"],
    guardianFullName: guardian?.guardian.fullName ?? "",
    guardianRelationship: guardian?.relationship ?? "Guardian",
    guardianPhone: guardian?.guardian.phone ?? "",
    guardianEmail: guardian?.guardian.email ?? "",
    guardianAddress: guardian?.guardian.address ?? "",
    emergencyContact: student.emergencyContact ?? "",
    medicalNotes: student.medicalNotes ?? "",
    notes: student.notes ?? "",
    previousSchool: "",
    photoUrl: "",
    supportingDocuments: ""
  };
}

export function readJson<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "") as T;
  } catch {
    return fallback;
  }
}

export function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : [];
}

export function sectionsForUser(permissions: string[]) {
  const permissionSet = new Set(permissions);
  return appSections.filter((section) => section.permissions.some((permission) => permissionSet.has(permission)));
}

export function isTeachingWorkspace(user: Session["user"]) {
  const roles = user.roles.map(normalizeRoleName);
  return roles.includes("teacher") || roles.includes("class teacher");
}

export function rosterScopeKey(filter: StudentQuickFilter | undefined) {
  return filter ? `${filter.classId}:${filter.streamId ?? ""}` : "";
}

export function parseRosterRows(value: string) {
  const lines = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const rows = lines.filter((line, index) => {
    const normalized = line.toLowerCase().replace(/\s/g, "");
    return !(index === 0 && normalized.includes("firstname") && normalized.includes("lastname"));
  });
  return rows.map((line) => {
    const cells = line.split(",").map((cell) => cell.trim());
    if (cells.length === 2) {
      return { firstName: cells[0] ?? "", lastName: cells[1] ?? "" };
    }
    return {
      admissionNo: cells[0] || undefined,
      firstName: cells[1] ?? "",
      lastName: cells[2] ?? "",
      middleName: cells[3] || undefined
    };
  });
}

export function marksProgressFor(students: any[], draft: Record<string, { score: string; teacherComment: string }>, maxScore: number) {
  const total = students.length;
  const entered = students.filter((student) => (draft[student.id]?.score ?? "") !== "").length;
  const saved = students.filter((student) => student.mark?.score !== undefined && student.mark?.score !== null).length;
  const invalid = students.filter((student) => {
    const score = draft[student.id]?.score ?? "";
    if (score === "") return false;
    const numeric = Number(score);
    return !Number.isFinite(numeric) || numeric < 0 || numeric > maxScore;
  }).length;
  return { total, entered, saved, invalid };
}

export function assessmentOpenForMarks(status?: string | null) {
  return ["DRAFT", "OPEN", "MARKS_ENTRY", "RETURNED_FOR_CORRECTION"].includes((status ?? "DRAFT").toUpperCase());
}

export function reviewDecisionLabel(decision: "APPROVED" | "REJECTED" | "RETURNED" | "PUBLISHED") {
  if (decision === "RETURNED") return "Returned for correction";
  if (decision === "PUBLISHED") return "Published";
  if (decision === "REJECTED") return "Rejected";
  return "Approved";
}

export function assessmentPlacementLabel(config: SchoolConfig | null, assessment: { classId?: string | null; streamId?: string | null }) {
  if (!assessment.classId) return "Whole school assessment";
  return classStreamLabel(config ?? { classes: [], school: { id: "", name: "", code: "" }, academicYears: [], subjects: [], gradeBoundaries: [] }, assessment.classId, assessment.streamId);
}

export function workspaceScopeFor(user: Session["user"], config: SchoolConfig): WorkspaceScopeSummary | null {
  const normalizedRoles = user.roles.map(normalizeRoleName);
  const roleText = normalizedRoles.join(" ");
  const teacher = config.teachers?.find((item) => item.userId === user.id);
  const subjectAssignments = teacher ? (config.teacherSubjectAssignments ?? []).filter((assignment) => assignment.teacherId === teacher.id) : [];
  const classAssignments = teacher ? (config.classTeacherAssignments ?? []).filter((assignment) => assignment.teacherId === teacher.id) : [];
  const explicitScopes = (config.academicScopeAssignments ?? []).filter((scope) => scope.userId === user.id);
  const dosClasses = explicitScopes.length
    ? classesForAcademicScopes(explicitScopes, config.classes)
    : classesForDosRole(roleText, config.classes);

  if (dosClasses.length > 0) {
    const label = explicitScopes.length ? explicitScopes.map(academicScopeLabel).join(", ") : dosBandLabel(roleText);
    return {
      title: label,
      description: "Academic records, reports, setup, and timetable actions are limited to this school division.",
      chips: dosClasses.map((klass) => `${klass.name}${klass.streams.length ? ` - ${klass.streams.length} stream${klass.streams.length === 1 ? "" : "s"}` : ""}`),
      studentFilters: dosClasses.map((klass) => ({ label: klass.name, classId: klass.id }))
    };
  }

  if (classAssignments.length > 0) {
    const filters = classAssignments.map((assignment) => ({
      label: classStreamLabel(config, assignment.classId, assignment.streamId),
      classId: assignment.classId,
      streamId: assignment.streamId
    }));
    return {
      title: `Class Teacher: ${filters.map((item) => item.label).join(", ")}`,
      description: "This workspace centers on assigned learners, report-card preparation, timetable follow-up, and guardian support.",
      chips: [...filters.map((item) => item.label), `${subjectAssignments.length} assigned subject${subjectAssignments.length === 1 ? "" : "s"}`],
      studentFilters: filters
    };
  }

  if (subjectAssignments.length > 0) {
    const subjectLabels = subjectAssignments.map((assignment) => {
      const subject = config.subjects.find((item) => item.id === assignment.subjectId);
      return `${subject?.name ?? "Subject"} - ${classStreamLabel(config, assignment.classId, assignment.streamId)}`;
    });
    return {
      title: "Assigned Teaching Load",
      description: "Marks entry, rosters, and timetable views are scoped to assigned subjects and classes.",
      chips: subjectLabels,
      studentFilters: uniqueFilters(subjectAssignments.map((assignment) => ({
        label: classStreamLabel(config, assignment.classId, assignment.streamId),
        classId: assignment.classId,
        streamId: assignment.streamId
      })))
    };
  }

  if (roleText.includes("bursar") || roleText.includes("accountant")) {
    return {
      title: "Finance Office",
      description: "Fees, receipts, balances, reminders, budgets, and cash-flow records are handled from this workspace.",
      chips: ["UGX fee accounts", "Receipts", "Budgets", "Cash flow"],
      studentFilters: []
    };
  }

  return null;
}

export function classesForDosRole(roleText: string, classes: SchoolConfig["classes"]) {
  if (roleText.includes("lower")) return classes.filter((klass) => klass.level >= 1 && klass.level <= 2);
  if (roleText.includes("middle")) return classes.filter((klass) => klass.level >= 3 && klass.level <= 4);
  if (roleText.includes("upper")) return classes.filter((klass) => klass.level >= 5 && klass.level <= 6);
  return [];
}

export function classesForAcademicScopes(scopes: Array<{ minLevel: number; maxLevel: number }>, classes: SchoolConfig["classes"]) {
  return classes.filter((klass) => scopes.some((scope) => klass.level >= scope.minLevel && klass.level <= scope.maxLevel));
}

export function dosBandLabel(roleText: string) {
  if (roleText.includes("lower")) return "Lower School DOS: S1-S2";
  if (roleText.includes("middle")) return "Middle School DOS: S3-S4";
  if (roleText.includes("upper")) return "Upper School DOS: S5-S6";
  return "Dean of Studies";
}

export function classStreamLabel(config: SchoolConfig, classId: string, streamId?: string | null) {
  const klass = config.classes.find((item) => item.id === classId);
  const stream = klass?.streams.find((item) => item.id === streamId);
  return [klass?.name ?? "Class", stream?.name].filter(Boolean).join(" ");
}

export function uniqueFilters(filters: StudentQuickFilter[]) {
  const seen = new Set<string>();
  return filters.filter((filter) => {
    const key = `${filter.classId}:${filter.streamId ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function roleWorkspaceFor(persona: Persona, sections: AppSection[]): RoleWorkspace {
  const available = new Map(sections.map((section) => [section.id, section]));
  const actionViews = workspaceActionViews(persona, sections);
  const focusViews = workspaceFocusViews(persona, sections);
  const actionFor = (view: ActiveView) => available.get(view);
  const focus = focusViews
    .map((view) => actionFor(view))
    .filter((section): section is AppSection => Boolean(section))
    .map((section) => ({ label: section.group, value: section.label, view: section.id }));
  const actions = actionViews
    .map((view) => actionFor(view))
    .filter((section): section is AppSection => Boolean(section))
    .map((section) => ({ label: section.label, view: section.id }));
  return {
    focus: focus.length ? focus : sections.slice(0, 3).map((section) => ({ label: section.group, value: section.label, view: section.id })),
    actions: actions.length ? actions : sections.slice(0, 5).map((section) => ({ label: section.label, view: section.id })),
    ...workspaceCopy(persona)
  };
}

export function workspaceActionViews(persona: Persona, sections: AppSection[]): ActiveView[] {
  const title = persona.title.toLowerCase();
  if (title.includes("administrator")) return ["users", "dashboard", "approvals", "risk", "sync"];
  if (title.includes("academic control")) return ["students", "school", "academics", "timetable", "notifications"];
  if (title.includes("class teacher")) return ["academics", "students", "timetable", "attendance"];
  if (title.includes("head teacher")) return ["dashboard", "academics", "approvals", "notifications"];
  if (title.includes("bursar") || title.includes("accounts")) return ["finance", "budgets", "payroll", "approvals", "risk"];
  if (title.includes("teacher")) return ["academics", "timetable", "students", "attendance"];
  return sections.slice(0, 5).map((section) => section.id);
}

export function workspaceFocusViews(persona: Persona, sections: AppSection[]): ActiveView[] {
  const title = persona.title.toLowerCase();
  if (title.includes("administrator")) return ["dashboard", "users", "audit"];
  if (title.includes("academic control")) return ["school", "students", "academics"];
  if (title.includes("class teacher")) return ["academics", "students", "timetable"];
  if (title.includes("head teacher")) return ["dashboard", "academics", "approvals"];
  if (title.includes("bursar") || title.includes("accounts")) return ["finance", "budgets", "payroll"];
  if (title.includes("teacher")) return ["academics", "timetable", "attendance"];
  return sections.slice(0, 3).map((section) => section.id);
}

export function workspaceCopy(persona: Persona) {
  const title = persona.title.toLowerCase();
  if (title.includes("administrator")) {
    return {
      routines: ["Review users and role access.", "Check approvals, risks, sync conflicts, and audit activity.", "Confirm school setup is ready for the current term."],
      alerts: ["Inactive staff with active responsibilities.", "Open sensitive sync conflicts.", "Unreviewed finance or approval exceptions."]
    };
  }
  if (title.includes("academic control")) {
    return {
      routines: ["Review admissions and class placement.", "Maintain subjects, streams, terms, and grade boundaries.", "Approve assessments and publish final report cards."],
      alerts: ["Marks awaiting review.", "Timetable conflicts or missing subject allocation.", "Students without current class or stream placement."]
    };
  }
  if (title.includes("class teacher")) {
    return {
      routines: ["Review assigned learners.", "Prepare report cards for DOS approval.", "Track timetable and daily academic follow-up."],
      alerts: ["Unprepared report cards.", "Missing marks in assigned class subjects.", "Students needing guardian or portal follow-up."]
    };
  }
  if (title.includes("head teacher")) {
    return {
      routines: ["Scan school-wide dashboard and academic progress.", "Review approvals that need leadership attention.", "Coordinate communications for staff and families."],
      alerts: ["Academic records stuck in review.", "High-priority announcements.", "Budget or risk items awaiting leadership context."]
    };
  }
  if (title.includes("bursar") || title.includes("accounts")) {
    return {
      routines: ["Review fee collection and balances.", "Record payments and expenses.", "Track budgets, payroll, and finance approvals."],
      alerts: ["Overdue invoices and low collection percentage.", "Budget utilization above threshold.", "Payroll or expense approvals waiting."]
    };
  }
  if (title.includes("teacher")) {
    return {
      routines: ["Open timetable and assigned academic work.", "Enter marks for assigned assessments.", "Use staff attendance workflows when needed."],
      alerts: ["Marks entry deadlines.", "Class or subject allocation changes.", "Attendance corrections needing follow-up."]
    };
  }
  return {
    routines: ["Open the sections available to your role.", "Keep assigned workflows up to date.", "Ask an administrator if a section is missing."],
    alerts: ["Permissions determine visible tools.", "Some workflows may require approval.", "Offline changes should be synchronized regularly."]
  };
}

export function personaFor(roles: string[], permissions: string[]): Persona {
  const normalizedRoles = roles.map(normalizeRoleName);
  const hasRole = (...names: string[]) => normalizedRoles.some((role) => names.includes(role));
  const permissionSet = new Set(permissions);

  if (hasRole("administrator")) {
    return {
      kicker: "Full command center",
      title: "School Administrator Console",
      summary: "School-wide oversight, users, governance approvals, finance visibility, risk, sync, and audit."
    };
  }
  if (hasRole("head teacher")) {
    return {
      kicker: "Academic leadership",
      title: "Head Teacher Workspace",
      summary: "Academic supervision, student progress, timetable coordination, approvals, and school communication."
    };
  }
  if (hasRole("bursar", "accountant")) {
    return {
      kicker: "Finance office",
      title: "Bursar & Accounts Workspace",
      summary: "Fees, invoices, payments, expenses, budgets, payroll records, and finance reporting."
    };
  }
  if (hasRole("dos", "dean of studies")) {
    return {
      kicker: "Dean of Studies",
      title: "DOS Academic Control Room",
      summary: "Admissions, class setup, subject allocation, timetables, grading, examinations, and final report-card approval."
    };
  }
  if (hasRole("class teacher")) {
    return {
      kicker: "Class teacher",
      title: "Class Teacher Workspace",
      summary: "Review marks for assigned learners, prepare report cards, and send academic records to the DOS for final publishing."
    };
  }
  if (hasRole("teacher")) {
    return {
      kicker: "Teaching workspace",
      title: "Teacher Workspace",
      summary: "Student lists, marks entry, academic records, timetable, and staff attendance access."
    };
  }
  if (permissionSet.has(PermissionKey.AcademicSetupManage)) {
    return {
      kicker: "Dean of Studies",
      title: "DOS Academic Control Room",
      summary: "Admissions, class setup, subject allocation, timetables, grading, examinations, and final report-card approval."
    };
  }
  if (permissionSet.has(PermissionKey.ReportCardsPrepare)) {
    return {
      kicker: "Class teacher",
      title: "Class Teacher Workspace",
      summary: "Review marks for assigned learners, prepare report cards, and send academic records to the DOS for final publishing."
    };
  }
  if (permissionSet.has(PermissionKey.FinanceManage)) {
    return {
      kicker: "Finance office",
      title: "Bursar & Accounts Workspace",
      summary: "Fees, invoices, payments, expenses, budgets, payroll records, and finance reporting."
    };
  }
  if (permissionSet.has(PermissionKey.MarksEntry)) {
    return {
      kicker: "Teaching workspace",
      title: "Teacher Workspace",
      summary: "Student lists, marks entry, academic records, timetable, and staff attendance access."
    };
  }
  return {
    kicker: "Role workspace",
    title: "Satelite Secondary Workspace",
    summary: "Your available sections are based on the permissions assigned by the school administrator."
  };
}

export function normalizeRoleName(value: string) {
  return value.toLowerCase().replaceAll("_", " ").replace(/\s+/g, " ").trim();
}

export function isFinanceOnly(roles: string[], permissions: string[]) {
  const roleText = roles.join(" ").toLowerCase();
  const permissionSet = new Set(permissions);
  return (roleText.includes("bursar") || roleText.includes("accountant")) &&
    permissionSet.has(PermissionKey.FinanceRead) &&
    !permissionSet.has(PermissionKey.AcademicSetupManage) &&
    !permissionSet.has(PermissionKey.MarksEntry) &&
    !permissionSet.has(PermissionKey.ReportCardsPrepare) &&
    !permissionSet.has(PermissionKey.ReportCardsPublish);
}

export function workspaceIdentityFor(roles: string[], permissions: string[]) {
  const normalizedRoles = roles.map(normalizeRoleName);
  const hasRole = (...names: string[]) => normalizedRoles.some((role) => names.includes(role));
  const permissionSet = new Set(permissions);

  if (hasRole("administrator")) return "Administration";
  if (hasRole("dos", "dean of studies")) return "Academic Office";
  if (hasRole("bursar", "accountant")) return "Finance Office";
  if (hasRole("head teacher")) return "Executive Review";
  if (hasRole("teacher", "class teacher")) return "Teacher Workspace";
  if (permissionSet.has(PermissionKey.UsersManage)) return "Administration";
  if (permissionSet.has(PermissionKey.AcademicSetupManage) || permissionSet.has(PermissionKey.ReportCardsPublish)) return "Academic Office";
  if (permissionSet.has(PermissionKey.FinanceManage)) return "Finance Office";
  if (permissionSet.has(PermissionKey.ApprovalReview)) return "Executive Review";
  if (permissionSet.has(PermissionKey.MarksEntry) || permissionSet.has(PermissionKey.ReportCardsPrepare)) return "Teacher Workspace";
  return "Staff Workspace";
}

export function viewTitle(view: ActiveView) {
  return {
    dashboard: "Administrative Dashboard",
    users: "Users & Roles",
    students: "Student Management",
    academics: "Academic Management",
    timetable: "Timetable",
    finance: "Fees & Finance",
    budgets: "Budget Controls",
    inventory: "Inventory",
    payroll: "Payroll",
    notifications: "Notifications",
    approvals: "Approval Inbox",
    school: "School Configuration",
    attendance: "Teacher Attendance",
    sync: "Synchronization Review",
    risk: "Financial Risk Alerts",
    audit: "Audit Log"
  }[view];
}

export function roleNames(user: UserRecord) {
  return user.roles.map((item) => item.role.name).filter(Boolean);
}

export function permissionsForUser(user: UserRecord, roles: RoleOption[]) {
  const assignedRoleIds = new Set(user.roles.map((item) => item.role.id));
  return Array.from(new Set(roles.filter((role) => assignedRoleIds.has(role.id)).flatMap((role) => role.permissions.map((permission) => permission.permission.key))));
}

export function rolePermissionSummary(role: RoleOption) {
  const keys = role.permissions.map((permission) => permission.permission.key);
  const domains = Array.from(new Set(keys.map((key) => key.split(".")[0]).filter(Boolean)));
  const critical = keys.filter((key) => ["users.manage", "finance.manage", "payroll.manage", "audit.read", "sync.review"].includes(key));
  if (critical.length > 0) return `Includes ${critical.map(humanizePermission).join(", ")}`;
  return domains.length > 0 ? `Access: ${domains.map(formatRoleName).join(", ")}` : "No permissions assigned";
}

export function humanizePermission(value: string) {
  return value.replace(".", " ").replace("-", " ");
}

export function makeTemporaryPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const random = new Uint32Array(12);
  crypto.getRandomValues(random);
  const body = Array.from(random, (value) => alphabet[value % alphabet.length]).join("");
  return `Ae${body}7`;
}

export function formatAuditAction(action: string) {
  const labels: Record<string, string> = {
    LOGIN_SUCCESS: "Signed in successfully",
    LOGIN_FAILURE: "Sign-in attempt failed",
    LOGOUT: "Signed out",
    PASSWORD_CHANGED: "Changed password",
    USER_CREATED: "Created a staff user",
    USER_ROLES_UPDATED: "Updated staff role access",
    USER_PASSWORD_RESET: "Reset a staff password",
    STUDENT_CREATED: "Registered a student",
    STUDENT_UPDATED: "Updated student details",
    PORTAL_CREDENTIAL_RESET: "Reset portal credentials",
    FINANCE_PAYMENT_CREATED: "Recorded a payment",
    FINANCE_EXPENSE_CREATED: "Recorded an expense",
    MARKS_SUBMITTED: "Submitted marks",
    MARKS_APPROVED: "Approved marks",
    REPORT_CARD_PUBLISHED: "Published a report card",
    SYNC_CONFLICT_DECIDED: "Reviewed a sync conflict",
    RISK_ALERT_REVIEWED: "Reviewed a risk alert"
  };
  return labels[action] ?? formatEntityName(action);
}

export function formatEntityName(value: string) {
  return value.toLowerCase().replaceAll("_", " ").replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function financeLabel(value: string | null | undefined) {
  return value ? formatEntityName(value) : "Not Set";
}

export function financeStatusClass(value: string | null | undefined) {
  const status = (value ?? "").toUpperCase();
  if (["PAID", "ACTIVE", "VALID"].includes(status)) return "pill success-pill";
  if (["PARTIALLY_PAID", "PENDING", "SUBMITTED", "ISSUED"].includes(status)) return "pill warning-pill";
  if (["OVERDUE", "REJECTED", "CANCELLED", "APPROVED"].includes(status)) return "pill danger-pill";
  return "pill muted-pill";
}

export function uniqueValues(values: Array<string | null | undefined>) {
  return [...new Set(values.filter((value): value is string => Boolean(value)))].sort((left, right) => left.localeCompare(right));
}

export function paymentReversalStatus(reversals?: Array<{ approvalStatus: string }>) {
  if (!reversals?.length) return "Valid";
  if (reversals.some((item) => item.approvalStatus === "APPROVED")) return "Approved";
  if (reversals.some((item) => item.approvalStatus === "PENDING")) return "Pending";
  if (reversals.some((item) => item.approvalStatus === "REJECTED")) return "Rejected";
  return financeLabel(reversals[0]?.approvalStatus);
}

export function timetableConflictMessage(rows: any[], form: { classId: string; streamId: string; teacherId: string; room: string; dayOfWeek: string; periodNumber: string; startsAt: string; endsAt: string }) {
  if (!form.classId || !form.teacherId || !form.dayOfWeek || !form.periodNumber) return "";
  if (form.startsAt >= form.endsAt) return "Start time must be before end time.";
  const room = form.room.trim().toLowerCase();
  const conflict = rows.find((row) => (
    String(row.dayOfWeek) === form.dayOfWeek &&
    String(row.periodNumber) === form.periodNumber &&
    (
      row.teacherId === form.teacherId ||
      (row.classId === form.classId && (row.streamId ?? "") === (form.streamId || "")) ||
      Boolean(room && String(row.room ?? "").trim().toLowerCase() === room)
    )
  ));
  if (!conflict) return "";
  if (conflict.teacherId === form.teacherId) return "That teacher already has a lesson in this period.";
  if (conflict.classId === form.classId && (conflict.streamId ?? "") === (form.streamId || "")) return "That class or stream already has a lesson in this period.";
  return "That room is already used in this period.";
}

export function defaultFinanceDueDate(config: SchoolConfig | null) {
  const terms = config?.academicYears.flatMap((year) => year.terms) ?? [];
  const currentTerm = terms.find((term) => term.id === config?.school.currentTermId) ?? terms.find((term) => term.isCurrent);
  return currentTerm?.endsAt ? currentTerm.endsAt.slice(0, 10) : new Date().toISOString().slice(0, 10);
}

export function isOfflineCaptureError(error: unknown) {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return message === "offline" || message.includes("failed to fetch") || message.includes("network") || message.includes("load failed");
}

export function weekdayLabel(value: number | string) {
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const index = Number(value) - 1;
  return days[index] ?? `Day ${value}`;
}

export function summarizeRoles(users: UserRecord[]) {
  const counts = new Map<string, number>();
  for (const user of users) {
    for (const role of roleNames(user)) {
      counts.set(role, (counts.get(role) ?? 0) + 1);
    }
  }
  return Array.from(counts, ([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
}

export function formatRoleName(value: string) {
  return value.toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function academicScopeText(scopes: Array<{ band: "LOWER" | "MIDDLE" | "UPPER"; minLevel: number; maxLevel: number }>) {
  return scopes.length ? scopes.map(academicScopeLabel).join(", ") : "No explicit scope assigned";
}

export function academicScopeLabel(scope: { band: "LOWER" | "MIDDLE" | "UPPER"; minLevel: number; maxLevel: number }) {
  const labels = { LOWER: "Lower S1-S2", MIDDLE: "Middle S3-S4", UPPER: "Upper S5-S6" };
  return labels[scope.band] ?? `${scope.minLevel}-${scope.maxLevel}`;
}

export function isAcademicScopeCandidate(user: UserRecord) {
  const text = roleNames(user).join(" ").toLowerCase();
  return text.includes("dean of studies") || text.includes("dos");
}

export function toggleId(values: string[], id: string) {
  return values.includes(id) ? values.filter((value) => value !== id) : [...values, id];
}

export function toggleBand(selected: Array<"LOWER" | "MIDDLE" | "UPPER">, band: "LOWER" | "MIDDLE" | "UPPER") {
  return selected.includes(band) ? selected.filter((value) => value !== band) : [...selected, band];
}


export function stateLabel(state: MetricState) {
  return state === "loading" ? "Loading" : "Unavailable";
}

export function countMetric(value: number | string | null | undefined, state: MetricState) {
  if (state !== "ready") return stateLabel(state);
  return value === null || value === undefined || value === "" ? "No data" : String(value);
}

export function moneyMetric(value: number | string | null | undefined, state: MetricState) {
  if (state !== "ready") return stateLabel(state);
  return value === null || value === undefined || value === "" ? "No amount" : ugx(value);
}

export function percentMetric(value: number | string | null | undefined, state: MetricState) {
  if (state !== "ready") return stateLabel(state);
  return value === null || value === undefined || value === "" ? "No rate" : `${value}%`;
}

export function ugx(value?: number | string | null) {
  if (value === null || value === undefined || value === "") return "-";
  return `UGX ${Math.round(Number(value)).toLocaleString("en-UG")}`;
}

export function printPage() {
  window.print();
}

export function positiveNumber(value: string) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

export function formatTime(value?: string | null) {
  return value ? new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "-";
}

export function dateOnly(value?: string | null) {
  return value ? new Date(value).toLocaleDateString() : "-";
}

export function dateToIso(value: string) {
  return new Date(`${value}T00:00:00.000Z`).toISOString();
}

export function withIsoDates(body: Record<string, unknown>) {
  const next = { ...body };
  for (const key of ["startsAt", "endsAt"]) {
    if (typeof next[key] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(next[key])) {
      next[key] = new Date(`${next[key]}T00:00:00.000Z`).toISOString();
    }
  }
  return next;
}

export function stripEmpty(value: Record<string, string>) {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry));
}

export async function downloadAuthenticatedPdf(apiBaseUrl: string, path: string, accessToken: string, fallbackFilename: string) {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!response.ok) {
    throw new Error(`PDF download failed (${response.status}).`);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fallbackFilename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
