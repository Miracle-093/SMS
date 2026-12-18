import { describe, expect, it, vi } from "vitest";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import { CurrentUser, PermissionKey, UserRole } from "@aethina/shared-types";
import { PasswordService } from "../src/auth/password.service.js";
import { SchoolProvisioningService } from "../src/school-config/school-provisioning.service.js";

const superAdmin: CurrentUser = {
  id: "super-1",
  schoolId: "platform-school",
  email: "super@aethina.test",
  displayName: "Platform Super Admin",
  roles: [UserRole.SuperAdministrator],
  permissions: [PermissionKey.SchoolConfigManage],
  mustChangePassword: false
};

const schoolAdmin: CurrentUser = {
  id: "admin-1",
  schoolId: "school-a",
  email: "admin@schoola.test",
  displayName: "School A Admin",
  roles: [UserRole.Administrator],
  permissions: [PermissionKey.SchoolConfigManage],
  mustChangePassword: false
};

function createMocks() {
  const tx = {
    school: {
      create: vi.fn().mockResolvedValue({ id: "school-b", name: "Kampala High School", code: "KHS", isActive: true }),
      update: vi.fn().mockResolvedValue({})
    },
    permission: {
      upsert: vi.fn().mockImplementation(({ where }) => Promise.resolve({ id: `perm-${where.key}`, key: where.key }))
    },
    role: {
      create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: `role-${data.name}`, ...data }))
    },
    rolePermission: {
      createMany: vi.fn().mockResolvedValue({ count: 1 })
    },
    user: {
      create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: "user-admin-b", ...data }))
    },
    userRole: {
      create: vi.fn().mockResolvedValue({})
    },
    financialSetting: {
      create: vi.fn().mockResolvedValue({})
    },
    academicYear: {
      create: vi.fn().mockResolvedValue({ id: "year-2026", name: "2026" })
    },
    term: {
      create: vi.fn().mockResolvedValue({ id: "term-1", name: "Term 1" })
    },
    gradeBoundary: {
      createMany: vi.fn().mockResolvedValue({ count: 9 })
    }
  };

  const prisma = {
    school: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(null)
    },
    user: {
      findUnique: vi.fn().mockResolvedValue(null)
    },
    $transaction: vi.fn(async (cb: (client: typeof tx) => unknown) => cb(tx))
  };
  const audit = { record: vi.fn().mockResolvedValue({}) };
  const passwords = new PasswordService();
  const service = new SchoolProvisioningService(prisma as never, audit as never, passwords);
  return { tx, prisma, audit, service };
}

describe("SchoolProvisioningService (multi-school onboarding)", () => {
  it("blocks regular school administrators from listing or provisioning other schools", async () => {
    const { service } = createMocks();
    await expect(service.listSchools(schoolAdmin)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.provisionSchool(schoolAdmin, {
        name: "Kampala High School",
        code: "KHS",
        adminDisplayName: "Principal",
        adminEmail: "principal@khs.ug"
      })
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("rejects duplicate school codes and duplicate admin emails", async () => {
    const { prisma, service } = createMocks();
    prisma.school.findUnique.mockResolvedValueOnce({ id: "existing-school", code: "KHS" });

    await expect(
      service.provisionSchool(superAdmin, {
        name: "Kampala High School",
        code: "khs",
        adminDisplayName: "Principal",
        adminEmail: "principal@khs.ug"
      })
    ).rejects.toBeInstanceOf(ConflictException);

    prisma.school.findUnique.mockResolvedValueOnce(null);
    prisma.user.findUnique.mockResolvedValueOnce({ id: "existing-user", email: "principal@khs.ug" });

    await expect(
      service.provisionSchool(superAdmin, {
        name: "Kampala High School",
        code: "KHS",
        adminDisplayName: "Principal",
        adminEmail: "principal@khs.ug"
      })
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it("atomically provisions a new school with RBAC roles, initial admin, financial settings, and Uganda D1-F9 grade boundaries", async () => {
    const { tx, audit, service } = createMocks();

    const result = await service.provisionSchool(superAdmin, {
      name: "Kampala High School",
      code: "khs",
      address: "Kampala, Uganda",
      adminDisplayName: "Sarah Namukasa",
      adminEmail: "admin@khs.ug"
    });

    expect(result.school.code).toBe("KHS");
    expect(result.initialAdmin.email).toBe("admin@khs.ug");
    expect(result.initialAdmin.mustChangePassword).toBe(true);
    expect(result.initialAdmin.temporaryPassword).toMatch(/^Ae-/);

    expect(tx.role.create).toHaveBeenCalledTimes(6);
    expect(tx.userRole.create).toHaveBeenCalledWith({
      data: { userId: "user-admin-b", roleId: "role-Administrator" }
    });
    expect(tx.financialSetting.create).toHaveBeenCalledWith({ data: { schoolId: "school-b" } });
    expect(tx.gradeBoundary.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({ schoolId: "school-b", grade: "D1", minScore: 80, maxScore: 100 }),
          expect.objectContaining({ schoolId: "school-b", grade: "F9", minScore: 0, maxScore: 39.99 })
        ])
      })
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        schoolId: "school-b",
        action: "SCHOOL_PROVISIONED",
        entityType: "SCHOOL"
      })
    );
  });
});
