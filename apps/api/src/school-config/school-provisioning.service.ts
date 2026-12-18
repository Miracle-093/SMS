import { ConflictException, ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { CurrentUser, PermissionKey, UserRole } from "@aethina/shared-types";
import { provisionSchoolSchema } from "@aethina/validation";
import { AuditService } from "../audit/audit.service.js";
import { PasswordService } from "../auth/password.service.js";
import { PrismaService } from "../prisma/prisma.service.js";

const DEFAULT_ROLE_MATRIX: Array<{ name: string; description: string; permissions: PermissionKey[] }> = [
  {
    name: "Administrator",
    description: "Full school administrative control.",
    permissions: Object.values(PermissionKey)
  },
  {
    name: "Head Teacher",
    description: "Executive oversight, approvals, attendance review, and academics visibility.",
    permissions: [
      PermissionKey.AuthLogin,
      PermissionKey.DashboardRead,
      PermissionKey.StudentsRead,
      PermissionKey.AcademicsRead,
      PermissionKey.MarksReview,
      PermissionKey.ResultsApprove,
      PermissionKey.ReportCardsPublish,
      PermissionKey.FinanceRead,
      PermissionKey.ApprovalReview,
      PermissionKey.RiskReview,
      PermissionKey.AttendanceManage,
      PermissionKey.AnnouncementsManage,
      PermissionKey.AuditRead
    ]
  },
  {
    name: "Dean of Studies",
    description: "Academic operations, timetables, marks review, and report card publishing.",
    permissions: [
      PermissionKey.AuthLogin,
      PermissionKey.DashboardRead,
      PermissionKey.StudentsRead,
      PermissionKey.AcademicSetupManage,
      PermissionKey.TeacherSubjectsManage,
      PermissionKey.ClassTeachersManage,
      PermissionKey.AcademicsRead,
      PermissionKey.AcademicsManage,
      PermissionKey.MarksReview,
      PermissionKey.ResultsApprove,
      PermissionKey.ReportCardsPrepare,
      PermissionKey.ReportCardsPublish,
      PermissionKey.TimetableManage
    ]
  },
  {
    name: "Bursar",
    description: "Fees, invoices, receipts, expenses, budgets, and payroll operations.",
    permissions: [
      PermissionKey.AuthLogin,
      PermissionKey.DashboardRead,
      PermissionKey.StudentsRead,
      PermissionKey.FinanceRead,
      PermissionKey.FinanceManage,
      PermissionKey.BudgetManage,
      PermissionKey.PayrollRead,
      PermissionKey.PayrollManage
    ]
  },
  {
    name: "Class Teacher",
    description: "Class roster visibility, marks entry, and report card preparation.",
    permissions: [
      PermissionKey.AuthLogin,
      PermissionKey.DashboardRead,
      PermissionKey.StudentsRead,
      PermissionKey.AcademicsRead,
      PermissionKey.MarksEntry,
      PermissionKey.ReportCardsPrepare
    ]
  },
  {
    name: "Teacher",
    description: "Subject marks entry and timetable visibility.",
    permissions: [
      PermissionKey.AuthLogin,
      PermissionKey.DashboardRead,
      PermissionKey.StudentsRead,
      PermissionKey.AcademicsRead,
      PermissionKey.MarksEntry
    ]
  }
];

const UGANDA_GRADE_BOUNDARIES = [
  { grade: "D1", minScore: 80, maxScore: 100, remark: "Distinction 1" },
  { grade: "D2", minScore: 70, maxScore: 79.99, remark: "Distinction 2" },
  { grade: "C3", minScore: 65, maxScore: 69.99, remark: "Credit 3" },
  { grade: "C4", minScore: 60, maxScore: 64.99, remark: "Credit 4" },
  { grade: "C5", minScore: 55, maxScore: 59.99, remark: "Credit 5" },
  { grade: "C6", minScore: 50, maxScore: 54.99, remark: "Credit 6" },
  { grade: "P7", minScore: 45, maxScore: 49.99, remark: "Pass 7" },
  { grade: "P8", minScore: 40, maxScore: 44.99, remark: "Pass 8" },
  { grade: "F9", minScore: 0, maxScore: 39.99, remark: "Fail 9" }
];

@Injectable()
export class SchoolProvisioningService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PasswordService) private readonly passwords: PasswordService
  ) {}

  assertSuperAdmin(actor: CurrentUser) {
    const normalizedRoles = actor.roles.map((role) => role.toUpperCase().replace(/\s+/g, "_"));
    if (!normalizedRoles.includes(UserRole.SuperAdministrator)) {
      throw new ForbiddenException("Only a Super Administrator can manage multi-school provisioning.");
    }
  }

  async listSchools(actor: CurrentUser) {
    this.assertSuperAdmin(actor);
    return this.prisma.school.findMany({
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { users: true, students: true } } }
    });
  }

  async provisionSchool(actor: CurrentUser, body: unknown) {
    this.assertSuperAdmin(actor);
    const input = provisionSchoolSchema.parse(body);
    const normalizedCode = input.code.trim().toUpperCase();
    const normalizedAdminEmail = input.adminEmail.trim().toLowerCase();
    const prefix = (input.admissionNumberPrefix ?? normalizedCode.slice(0, 6)).toUpperCase();

    const [existingSchool, existingUser] = await Promise.all([
      this.prisma.school.findUnique({ where: { code: normalizedCode } }),
      this.prisma.user.findUnique({ where: { email: normalizedAdminEmail } })
    ]);
    if (existingSchool) {
      throw new ConflictException(`School code '${normalizedCode}' is already registered.`);
    }
    if (existingUser) {
      throw new ConflictException(`Admin email '${normalizedAdminEmail}' is already in use.`);
    }

    const temporaryPassword = input.adminPassword ?? this.passwords.temporaryPassword();
    const passwordHash = this.passwords.hash(temporaryPassword);

    const provisioned = await this.prisma.$transaction(async (tx) => {
      const school = await tx.school.create({
        data: {
          name: input.name.trim(),
          code: normalizedCode,
          address: input.address ?? null,
          phone: input.phone ?? null,
          email: input.email ?? null,
          admissionNumberPrefix: prefix,
          isActive: true
        }
      });

      const permissionIds = new Map<string, string>();
      for (const key of Object.values(PermissionKey)) {
        const permission = await tx.permission.upsert({
          where: { key },
          update: {},
          create: { key, description: key }
        });
        permissionIds.set(key, permission.id);
      }

      let adminRoleId = "";
      for (const roleDef of DEFAULT_ROLE_MATRIX) {
        const role = await tx.role.create({
          data: {
            schoolId: school.id,
            name: roleDef.name,
            description: roleDef.description
          }
        });
        if (roleDef.name === "Administrator") {
          adminRoleId = role.id;
        }
        await tx.rolePermission.createMany({
          data: roleDef.permissions
            .map((key) => permissionIds.get(key))
            .filter((id): id is string => Boolean(id))
            .map((permissionId) => ({ roleId: role.id, permissionId })),
          skipDuplicates: true
        });
      }

      const adminUser = await tx.user.create({
        data: {
          schoolId: school.id,
          email: normalizedAdminEmail,
          displayName: input.adminDisplayName.trim(),
          passwordHash,
          isActive: true,
          mustChangePassword: true
        }
      });

      await tx.userRole.create({
        data: { userId: adminUser.id, roleId: adminRoleId }
      });

      await tx.financialSetting.create({
        data: { schoolId: school.id }
      });

      const yearStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));
      const yearEnd = new Date(Date.UTC(new Date().getUTCFullYear(), 11, 31));
      const academicYear = await tx.academicYear.create({
        data: {
          schoolId: school.id,
          name: input.academicYearName.trim(),
          startsAt: yearStart,
          endsAt: yearEnd,
          isActive: true
        }
      });

      const term = await tx.term.create({
        data: {
          academicYearId: academicYear.id,
          name: input.termName.trim(),
          startsAt: yearStart,
          endsAt: new Date(Date.UTC(new Date().getUTCFullYear(), 3, 30)),
          isCurrent: true
        }
      });

      await tx.school.update({
        where: { id: school.id },
        data: { currentAcademicYearId: academicYear.id, currentTermId: term.id }
      });

      await tx.gradeBoundary.createMany({
        data: UGANDA_GRADE_BOUNDARIES.map((boundary) => ({
          schoolId: school.id,
          ...boundary
        }))
      });

      return { school, adminUser, academicYear, term };
    });

    await this.audit.record({
      schoolId: provisioned.school.id,
      actorId: actor.id,
      action: "SCHOOL_PROVISIONED",
      entityType: "SCHOOL",
      entityId: provisioned.school.id,
      newValue: {
        code: provisioned.school.code,
        name: provisioned.school.name,
        adminEmail: provisioned.adminUser.email
      }
    });

    return {
      school: provisioned.school,
      academicYear: provisioned.academicYear,
      term: provisioned.term,
      initialAdmin: {
        id: provisioned.adminUser.id,
        email: provisioned.adminUser.email,
        displayName: provisioned.adminUser.displayName,
        mustChangePassword: provisioned.adminUser.mustChangePassword,
        ...(input.adminPassword ? {} : { temporaryPassword })
      }
    };
  }
}
