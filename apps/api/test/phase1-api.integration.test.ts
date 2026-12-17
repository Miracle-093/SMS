import "reflect-metadata";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module.js";
import { PrismaService } from "../src/prisma/prisma.service.js";
import { loadRootEnv } from "../scripts/env.js";

loadRootEnv();

describe.skipIf(!process.env.DATABASE_URL)("Phase 1 core integration", () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let token: string;
  let dosToken: string;
  let bursarToken: string;
  let classTeacherToken: string;
  let attendanceReviewerToken: string;
  let schoolId: string;
  let classOneId: string;
  let classTwoId: string;
  let streamId: string;
  let academicYearId: string;

  beforeAll(async () => {
    app = await NestFactory.create(AppModule, { logger: false });
    await app.listen(0);
    baseUrl = await app.getUrl();
    prisma = app.get(PrismaService);

    const login = await post("/auth/login", { email: "admin@aethina.test", password: "AdminPass123", deviceId: "00000000-0000-4000-8000-000000000001" });
    token = login.accessToken;
    schoolId = login.user.schoolId;
    const dosLogin = await post("/auth/login", { email: "dos@satelitesecondary.test", password: "DosPass123", deviceId: "00000000-0000-4000-8000-000000000001" });
    dosToken = dosLogin.accessToken;
    const bursarLogin = await post("/auth/login", { email: "bursar@aethina.test", password: "BursarPass123", deviceId: "00000000-0000-4000-8000-000000000001" });
    bursarToken = bursarLogin.accessToken;
    const classTeacherLogin = await post("/auth/login", { email: "grace.otieno@aethina.test", password: "TeacherPass123", deviceId: "00000000-0000-4000-8000-000000000001" });
    classTeacherToken = classTeacherLogin.accessToken;

    const roles = await authGet("/users/roles");
    const headTeacherRole = roles.find((role: { name: string }) => role.name === "Head Teacher");
    expect(headTeacherRole).toBeTruthy();
    const attendanceReviewerPassword = `AeAttendance${Date.now()}!`;
    const attendanceReviewer = await authPost("/users", {
      displayName: "Integration Attendance Reviewer",
      email: `attendance-reviewer-${Date.now()}@example.test`,
      temporaryPassword: attendanceReviewerPassword,
      roleIds: [headTeacherRole.id]
    });
    const attendanceReviewerLogin = await post("/auth/login", { email: attendanceReviewer.email, password: attendanceReviewerPassword, deviceId: "00000000-0000-4000-8000-000000000001" });
    attendanceReviewerToken = attendanceReviewerLogin.accessToken;

    const config = await authGet("/school-config");
    academicYearId = config.school.currentAcademicYearId ?? config.academicYears[0].id;
    classOneId = config.classes.find((item: { name: string }) => item.name === "Senior One").id;
    classTwoId = config.classes.find((item: { name: string }) => item.name === "Senior Two").id;
    streamId = config.classes.find((item: { id: string }) => item.id === classOneId).streams[0].id;
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  it("logs in with permissions and creates a student with portal credentials", async () => {
    const admissionNo = `TST-${Date.now()}`;
    const registration = registrationBody(admissionNo);
    const blockedAdminCreate = await rawPost("/students", registration, token);
    expect(blockedAdminCreate.status).toBe(403);

    const created = await authPostAs(dosToken, "/students", registration);

    expect(created.student.admissionNo).toBe(admissionNo);
    expect(created.portal.username).toBe(admissionNo.toLowerCase());
    expect(created.portalTemporaryPassword).toMatch(/^Ae-/);
    expect(created.portal.passwordHash).toBeUndefined();

    const duplicate = await rawPost("/students", registration, dosToken);
    expect(duplicate.status).toBe(409);

    const reset = await authPostAs(dosToken, `/students/${created.student.id}/reset-portal-credentials`, {});
    expect(reset.temporaryPassword).toMatch(/^Ae-/);
    expect(reset.portal.username).toBe(admissionNo.toLowerCase());

    const promotion = await authPostAs(dosToken, "/students/promotions", {
      studentId: created.student.id,
      previousAcademicYearId: academicYearId,
      previousClassId: classOneId,
      newAcademicYearId: academicYearId,
      newClassId: classTwoId,
      promotionDate: new Date().toISOString(),
      notes: "Integration promotion"
    });
    expect(promotion.newClassId).toBe(classTwoId);

    const auditCount = await prisma.auditLog.count({
      where: { schoolId, entityId: created.student.id, action: { in: ["STUDENT_CREATED", "PORTAL_CREDENTIAL_RESET", "STUDENT_PROMOTED"] } }
    });
    expect(auditCount).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it("lets administrators assign persisted DOS academic scopes", async () => {
    const stamp = Date.now();
    const roles = await authGet("/users/roles");
    const dosRole = roles.find((role: { name: string }) => role.name === "Dean of Studies");
    expect(dosRole).toBeTruthy();
    const scopedPassword = `AeLower${stamp}!`;
    const scopedDos = await authPost("/users", {
      displayName: "Lower School Scope Test",
      email: `lower-dos-${stamp}@example.test`,
      temporaryPassword: scopedPassword,
      roleIds: [dosRole.id]
    });

    const assigned = await authPost(`/users/${scopedDos.id}/academic-scopes`, { bands: ["LOWER"] });
    expect(assigned).toHaveLength(1);
    expect(assigned[0].band).toBe("LOWER");
    expect(assigned[0].minLevel).toBe(1);
    expect(assigned[0].maxLevel).toBe(2);

    const allScopes = await authGet("/users/academic-scopes");
    expect(allScopes.some((scope: { userId: string; band: string }) => scope.userId === scopedDos.id && scope.band === "LOWER")).toBe(true);

    const scopedLogin = await post("/auth/login", { email: `lower-dos-${stamp}@example.test`, password: scopedPassword, deviceId: "00000000-0000-4000-8000-000000000001" });
    const scopedStudents = await authGetAs(scopedLogin.accessToken, "/students");
    expect(scopedStudents.length).toBeGreaterThan(0);
    expect(scopedStudents.every((student: { currentClass?: { level: number } }) => (student.currentClass?.level ?? 99) <= 2)).toBe(true);

    const allUsers = await authGet("/users");
    const bursar = allUsers.find((user: { email: string }) => user.email === "bursar@aethina.test");
    expect(bursar).toBeTruthy();
    const rejected = await rawPost(`/users/${bursar.id}/academic-scopes`, { bands: ["LOWER"] }, token);
    expect(rejected.status).toBe(400);
  }, 60_000);

  it("scopes teacher workspace data and previews roster imports without creating students", async () => {
    const workspace = await authGetAs(classTeacherToken, "/dashboard/teacher-workspace");
    expect(workspace.teacher.staffId).toBe("TCH-001");
    expect(workspace.classLearners.some((row: { classId: string; streamId?: string | null }) => row.classId === classOneId && row.streamId === streamId)).toBe(true);

    const beforeCount = await prisma.student.count({ where: { schoolId } });
    const preview = await authPostAs(classTeacherToken, "/students/roster-import/preview", {
      classId: classOneId,
      streamId,
      rows: [
        { admissionNo: "SAT-S1-001", firstName: "Existing", lastName: "Learner" },
        { admissionNo: "TCH-PREVIEW-001", firstName: "Preview", lastName: "Learner" },
        { admissionNo: "TCH-PREVIEW-001", firstName: "Duplicate", lastName: "Learner" },
        { admissionNo: "TCH-PREVIEW-002", firstName: "", lastName: "Missing" }
      ]
    });
    expect(preview.mode).toBe("PREVIEW_ONLY");
    expect(preview.validRows.length).toBe(2);
    expect(preview.errors.length).toBe(2);
    expect(preview.existingMatches.some((match: { student: { admissionNo: string } }) => match.student.admissionNo === "SAT-S1-001")).toBe(true);
    await expect(prisma.student.count({ where: { schoolId } })).resolves.toBe(beforeCount);

    const outsideScope = await rawPost("/students/roster-import/preview", {
      classId: classTwoId,
      streamId: null,
      rows: [{ admissionNo: "TCH-PREVIEW-003", firstName: "Outside", lastName: "Learner" }]
    }, classTeacherToken);
    expect(outsideScope.status).toBe(400);

    const bursarPreview = await rawPost("/students/roster-import/preview", {
      classId: classOneId,
      streamId,
      rows: [{ admissionNo: "BUR-PREVIEW-001", firstName: "Bursar", lastName: "Learner" }]
    }, bursarToken);
    expect(bursarPreview.status).toBe(400);

    const portalLogin = await post("/auth/portal-login", {
      username: "sat-s1-001",
      password: "StudentPass123",
      deviceId: "00000000-0000-4000-8000-000000000001"
    });
    const portalPreview = await rawPost("/students/roster-import/preview", {
      classId: classOneId,
      streamId,
      rows: [{ admissionNo: "POR-PREVIEW-001", firstName: "Portal", lastName: "Learner" }]
    }, portalLogin.accessToken);
    expect(portalPreview.status).toBe(403);
  }, 60_000);

  it("supports attendance review, correction approval, sync conflict review and audit browsing", async () => {
    const teacher = await prisma.teacher.findUniqueOrThrow({ where: { staffId: "TCH-001" } });
    const attendanceDate = new Date("2026-08-11T00:00:00.000Z");
    const attendanceDayEnd = new Date("2026-08-13T23:59:59.999Z");
    await prisma.teacherAttendance.deleteMany({ where: { teacherId: teacher.id, attendanceDate: { gte: attendanceDate, lte: attendanceDayEnd } } });

    const checkIn = await post("/teacher-attendance/check-in", {
      staffId: "TCH-001",
      pin: "1234",
      deviceId: "00000000-0000-4000-8000-000000000001",
      occurredAt: "2026-08-12T08:25:00.000Z"
    });
    expect(checkIn.status).toBe("LATE");

    const checkOut = await post("/teacher-attendance/check-out", {
      staffId: "TCH-001",
      pin: "1234",
      deviceId: "00000000-0000-4000-8000-000000000001",
      occurredAt: "2026-08-12T16:30:00.000Z"
    });
    expect(checkOut.status).toBe("CHECKED_OUT");

    const dayRows = await authGetAs(attendanceReviewerToken, "/teacher-attendance?date=2026-08-12");
    expect(dayRows.some((row: { id: string }) => row.id === checkIn.id)).toBe(true);

    await post(`/teacher-attendance/${checkIn.id}/correction-request`, {
      staffId: "TCH-001",
      pin: "1234",
      reason: "Missed morning assembly duty confirmation.",
      requestedCheckInAt: "2026-08-12T07:50:00.000Z",
      requestedCheckOutAt: null
    });
    const correctionRows = await authGetAs(attendanceReviewerToken, "/teacher-attendance/correction-requests");
    expect(correctionRows.some((row: { id: string }) => row.id === checkIn.id)).toBe(true);

    const administratorApproval = await rawPost(`/teacher-attendance/${checkIn.id}/approve-correction`, {}, token);
    const teacherApproval = await rawPost(`/teacher-attendance/${checkIn.id}/approve-correction`, {}, classTeacherToken);
    expect(administratorApproval.status).toBe(403);
    expect(teacherApproval.status).toBe(403);
    const approved = await authPostAs(attendanceReviewerToken, `/teacher-attendance/${checkIn.id}/approve-correction`, {});
    expect(approved.approvalStatus).toBe("APPROVED");
    expect(new Date(approved.checkInAt).toISOString()).toBe("2026-08-12T07:50:00.000Z");

    const conflict = await prisma.synchronizationConflict.create({
      data: {
        schoolId,
        deviceId: "00000000-0000-4000-8000-000000000001",
        entityType: "PAYMENT",
        entityId: crypto.randomUUID(),
        localVersion: 1,
        serverVersion: 2,
        localPayload: { amount: 100 },
        serverPayload: { amount: 120 },
        sensitivity: "SENSITIVE",
        reason: "Integration conflict"
      }
    });

    const conflicts = await authGet("/sync/conflicts");
    expect(conflicts.some((row: { id: string }) => row.id === conflict.id)).toBe(true);
    const resolved = await authPost(`/sync/conflicts/${conflict.id}/resolve`, {});
    expect(resolved.status).toBe("RESOLVED");

    const audit = await authGet("/audit?action=TEACHER_ATTENDANCE");
    expect(audit.some((row: { action: string }) => row.action === "TEACHER_ATTENDANCE_CORRECTION_APPROVED")).toBe(true);
  }, 60_000);

  it("supports finance, approvals, dashboard aggregates and risk review", async () => {
    const config = await authGet("/school-config");
    const termId = config.school.currentTermId;
    const feeName = `Integration Tuition ${Date.now()}`;
    const fee = await authPostAs(bursarToken, "/finance/fee-structures", {
      academicYearId,
      termId,
      classId: classOneId,
      category: "Tuition",
      name: feeName,
      amount: 123000,
      dueDate: new Date("2026-03-01").toISOString(),
      isMandatory: true,
      isActive: true
    });
    expect(fee.name).toBe(feeName);

    const duplicate = await rawPost("/finance/fee-structures", {
      academicYearId,
      termId,
      classId: classOneId,
      category: "Tuition",
      name: feeName,
      amount: 123000,
      dueDate: new Date("2026-03-01").toISOString(),
      isMandatory: true,
      isActive: true
    }, bursarToken);
    expect(duplicate.status).toBe(409);

    const generated = await authPostAs(bursarToken, "/finance/invoices/generate", {
      academicYearId,
      termId,
      classId: classOneId,
      dueDate: new Date("2026-03-01").toISOString()
    });
    expect(generated.created).toBeGreaterThan(0);

    const invoices = await authGet("/finance/invoices");
    const invoice = invoices.find((row: { invoiceNo: string; balance: string }) => row.invoiceNo !== "INV-2026-001" && Number(row.balance) >= 1000);
    expect(invoice).toBeTruthy();

    const paymentReference = `INT-PAY-${Date.now()}`;
    const payment = await authPostAs(bursarToken, "/finance/payments", {
      invoiceId: invoice.id,
      amount: 1000,
      method: "CASH",
      reference: paymentReference,
      paidAt: new Date().toISOString(),
      notes: "Integration partial payment"
    });
    expect(payment.receipt.receiptNo).toMatch(/^RCT-/);
    expect(Number(payment.remainingBalance)).toBeLessThan(Number(invoice.balance));

    const duplicatePayment = await rawPost("/finance/payments", {
      invoiceId: invoice.id,
      amount: 100,
      method: "CASH",
      reference: paymentReference,
      paidAt: new Date().toISOString()
    }, bursarToken);
    expect(duplicatePayment.status).toBe(409);

    const overpayment = await rawPost("/finance/payments", {
      invoiceId: invoice.id,
      amount: 999999999,
      method: "CASH",
      reference: `INT-OVER-${Date.now()}`,
      paidAt: new Date().toISOString()
    }, bursarToken);
    expect(overpayment.status).toBe(400);

    const budget = await authPost("/finance/budgets", {
      academicYearId,
      termId,
      name: `Integration Budget ${Date.now()}`,
      department: "Academics",
      category: "Stationery",
      amount: 1500000,
      warningThreshold: 80,
      hardCap: true,
      period: "Term 1",
      year: 2026
    });
    const request = await authPost("/finance/budget-requests", {
      budgetId: budget.id,
      amount: 200000,
      reason: "Integration teaching resources request"
    });
    expect(request.approvalStatus).toBe("PENDING");

    const inbox = await authGet("/approvals");
    const workflow = inbox.find((row: { entityId: string }) => row.entityId === request.id);
    expect(workflow).toBeTruthy();
    const selfApproval = await rawPost(`/approvals/${workflow.id}/decision`, { decision: "APPROVED", comment: "Self approval attempt" }, token);
    expect(selfApproval.status).toBe(400);

    const dashboard = await authGet("/dashboard/summary");
    expect(dashboard.activeStudents).toBeGreaterThanOrEqual(10);
    expect(dashboard.expectedFees).toBeGreaterThan(0);

    const risks = await authGet("/risk-alerts");
    if (risks.length > 0) {
      const reviewed = await authPost(`/risk-alerts/${risks[0].id}/review`, { status: "UNDER_REVIEW", notes: "Integration review" });
      expect(reviewed.status).toBe("UNDER_REVIEW");
    }
  }, 60_000);

  it("requires class teacher preparation and DOS final report-card publishing", async () => {
    const prepared = await authPostAs(classTeacherToken, "/academics/report-cards/generate", { termId: await currentTermId() });
    expect(prepared.createdOrUpdated).toBeGreaterThan(0);

    const scopedCards = await authGetAs(classTeacherToken, "/academics/report-cards?status=PREPARED");
    expect(scopedCards.length).toBeGreaterThan(0);

    const blockedAdminPublish = await rawPost(`/academics/report-cards/${scopedCards[0].id}/publish`, {}, token);
    expect(blockedAdminPublish.status).toBe(403);

    const published = await authPostAs(dosToken, `/academics/report-cards/${scopedCards[0].id}/publish`, {});
    expect(published.status).toBe("PUBLISHED");
    expect(published.finalApprovedBy).toBeTruthy();
  }, 60_000);

  it("supports portal login while blocking portal users from staff endpoints", async () => {
    const portalLogin = await post("/auth/portal-login", {
      username: "sat-s1-001",
      password: "StudentPass123",
      deviceId: "00000000-0000-4000-8000-000000000001"
    });
    expect(portalLogin.user.roles).toContain("PORTAL_USER");

    const home = await rawGet("/portal/home", portalLogin.accessToken);
    expect(home.status).toBe(200);
    const portalHome = await home.json();
    expect(portalHome.student.admissionNo).toBe("SAT-S1-001");

    const staffOnly = await rawGet("/students", portalLogin.accessToken);
    expect(staffOnly.status).toBe(403);
  }, 60_000);

  it("requires staff authentication for offline sync and ignores forged school ids", async () => {
    const forgedSchoolId = "00000000-0000-4000-8000-999999999999";
    const deviceId = "00000000-0000-4000-8000-000000000001";
    const unauthenticated = await rawPost("/sync/pull", { deviceId, schoolId: forgedSchoolId, since: null });
    expect(unauthenticated.status).toBe(403);

    const portalLogin = await post("/auth/portal-login", {
      username: "sat-s1-001",
      password: "StudentPass123",
      deviceId
    });
    const portalSync = await rawPost("/sync/pull", { deviceId, schoolId, since: null }, portalLogin.accessToken);
    expect(portalSync.status).toBe(403);

    const staffSync = await rawPost("/sync/pull", { deviceId, schoolId: forgedSchoolId, since: null }, token);
    expect(staffSync.status).toBe(200);
    const body = await staffSync.json();
    expect(body.records.students.length).toBeGreaterThan(0);
    expect(body.records.students.every((student: { schoolId: string }) => student.schoolId === schoolId)).toBe(true);
  }, 60_000);

  it("exposes a lightweight health endpoint", async () => {
    const response = await rawGet("/health");
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.status).toBe("ok");
    expect(body.database).toBe("ok");
  }, 60_000);

  async function authGet(path: string) {
    return authGetAs(token, path);
  }

  async function authGetAs(accessToken: string, path: string) {
    const response = await fetch(`${baseUrl}${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!response.ok) {
      throw new Error(`${path} failed with ${response.status}: ${await response.text()}`);
    }
    return response.json();
  }

  async function authPost(path: string, body: unknown) {
    return authPostAs(token, path, body);
  }

  async function authPostAs(accessToken: string, path: string, body: unknown) {
    const response = await rawPost(path, body, accessToken);
    if (!response.ok) {
      throw new Error(`${path} failed with ${response.status}: ${await response.text()}`);
    }
    return response.json();
  }

  async function currentTermId() {
    const config = await authGet("/school-config");
    return config.school.currentTermId;
  }

  async function post(path: string, body: unknown) {
    const response = await rawPost(path, body);
    expect(response.ok).toBe(true);
    return response.json();
  }

  function rawPost(path: string, body: unknown, accessToken?: string) {
    return fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify(body)
    });
  }

  function rawGet(path: string, accessToken?: string) {
    return fetch(`${baseUrl}${path}`, {
      headers: {
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      }
    });
  }

  function registrationBody(admissionNo: string) {
    return {
      schoolId,
      admissionNo,
      firstName: "Test",
      middleName: "Phase",
      lastName: "Student",
      gender: "OTHER",
      dateOfBirth: new Date("2018-03-10").toISOString(),
      currentClassId: classOneId,
      currentStreamId: streamId,
      currentAcademicYearId: academicYearId,
      admissionDate: new Date("2026-01-15").toISOString(),
      previousSchool: null,
      status: "ACTIVE",
      guardianFullName: "Phase Guardian",
      guardianRelationship: "Guardian",
      guardianPhone: "+254722123456",
      guardianEmail: "phase.guardian@example.test",
      guardianAddress: "Integration Estate",
      emergencyContact: "+254733123456",
      medicalNotes: "None",
      photoUrl: null,
      supportingDocuments: [],
      notes: "Integration test student"
    };
  }
});
