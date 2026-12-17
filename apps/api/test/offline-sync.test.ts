import { describe, expect, it, vi } from "vitest";
import { ForbiddenException } from "@nestjs/common";
import { ConflictSensitivity, CurrentUser, PermissionKey, SyncEntityType, SyncStatus, UserRole } from "@aethina/shared-types";
import { SyncService } from "../src/sync/sync.service.js";

const schoolId = "11111111-1111-4111-8111-111111111111";
const otherSchoolId = "22222222-2222-4222-8222-222222222222";
const deviceId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const otherDeviceId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const adminUser: CurrentUser = {
  id: "admin-1",
  schoolId,
  email: "admin@aethina.test",
  displayName: "Admin",
  roles: [UserRole.Administrator],
  permissions: [PermissionKey.SyncReview],
  mustChangePassword: false
};

const bursarUser: CurrentUser = {
  id: "bursar-1",
  schoolId,
  email: "bursar@aethina.test",
  displayName: "Bursar",
  roles: [UserRole.Bursar],
  permissions: [PermissionKey.FinanceRead, PermissionKey.FinanceManage],
  mustChangePassword: false
};

const teacherUser: CurrentUser = {
  id: "teacher-1",
  schoolId,
  email: "teacher@aethina.test",
  displayName: "Teacher",
  roles: [UserRole.Teacher],
  permissions: [PermissionKey.AcademicsRead, PermissionKey.MarksEntry],
  mustChangePassword: false
};

function createMocks() {
  const prisma = {
    synchronizationRecord: {
      findUnique: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ ...data, status: SyncStatus.Pending })),
      update: vi.fn().mockResolvedValue({})
    },
    synchronizationConflict: {
      create: vi.fn().mockResolvedValue({}),
      findMany: vi.fn().mockResolvedValue([]),
      findUniqueOrThrow: vi.fn(),
      update: vi.fn().mockResolvedValue({})
    },
    user: {
      findFirst: vi.fn().mockResolvedValue({ id: bursarUser.id, email: bursarUser.email, displayName: bursarUser.displayName })
    },
    payment: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn() },
    expense: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn() },
    student: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn() },
    guardian: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn() },
    teacherAttendance: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn() },
    inventoryItem: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn() },
    stockMovement: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn() },
    payrollRecord: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn() },
    budgetRequest: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn() },
    mark: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn() },
    paymentReversal: { findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn() }
  };
  const students = {
    createRegistration: vi.fn().mockResolvedValue({}),
    update: vi.fn().mockResolvedValue({})
  };
  const finance = {
    recordPayment: vi.fn().mockResolvedValue({}),
    createExpense: vi.fn().mockResolvedValue({})
  };
  const service = new SyncService(prisma as never, students as never, finance as never);
  return { prisma, students, finance, service };
}

describe("offline synchronization service", () => {
  it("keeps student attendance out of Phase 1 sync entities", () => {
    expect(Object.values(SyncEntityType)).not.toContain("STUDENT_ATTENDANCE");
  });

  it("handles duplicate change UUIDs idempotently for the same school and device", async () => {
    const { prisma, finance, service } = createMocks();
    prisma.synchronizationRecord.findUnique.mockResolvedValueOnce({
      id: "chg-1",
      schoolId,
      deviceId,
      entityType: SyncEntityType.Payment,
      entityId: "pay-1",
      status: SyncStatus.Synced
    });

    const response = await service.push(bursarUser, {
      deviceId,
      schoolId,
      changes: [
        {
          id: "chg-1",
          entityType: SyncEntityType.Payment,
          entityId: "pay-1",
          operation: "CREATE",
          payload: { amount: 50000 },
          baseVersion: null,
          createdAt: "2026-09-01T10:00:00.000Z",
          retryCount: 0
        }
      ]
    });

    expect(response.accepted).toBe(1);
    expect(response.results[0]).toMatchObject({ id: "chg-1", status: SyncStatus.Synced, duplicate: true });
    expect(prisma.synchronizationRecord.create).not.toHaveBeenCalled();
    expect(finance.recordPayment).not.toHaveBeenCalled();
  });

  it("rejects duplicate change UUIDs replayed from a different school or device", async () => {
    const { prisma, service } = createMocks();
    prisma.synchronizationRecord.findUnique.mockResolvedValueOnce({
      id: "chg-1",
      schoolId,
      deviceId: otherDeviceId,
      entityType: SyncEntityType.Payment,
      entityId: "pay-1",
      status: SyncStatus.Synced
    });

    await expect(service.push(bursarUser, {
      deviceId,
      schoolId,
      changes: [
        {
          id: "chg-1",
          entityType: SyncEntityType.Payment,
          entityId: "pay-1",
          operation: "CREATE",
          payload: { amount: 50000 },
          baseVersion: null,
          createdAt: "2026-09-01T10:00:00.000Z",
          retryCount: 0
        }
      ]
    })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("routes offline payment creations through FinanceService with offline receipt metadata", async () => {
    const { prisma, finance, service } = createMocks();

    const response = await service.push(bursarUser, {
      deviceId,
      schoolId,
      changes: [
        {
          id: "chg-pay-1",
          entityType: SyncEntityType.Payment,
          entityId: "pay-1",
          operation: "CREATE",
          payload: { invoiceId: "inv-1", amount: 120000, receiptNo: "OFF-0001-ABCD", createdBy: bursarUser.id },
          baseVersion: null,
          createdAt: "2026-09-01T10:00:00.000Z",
          retryCount: 0
        }
      ]
    });

    expect(response.accepted).toBe(1);
    expect(finance.recordPayment).toHaveBeenCalledWith(
      expect.objectContaining({ id: bursarUser.id, schoolId }),
      expect.objectContaining({ id: "pay-1", deviceId, offlineReceiptNo: "OFF-0001-ABCD" }),
      deviceId
    );
    expect(prisma.synchronizationRecord.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "chg-pay-1" },
        data: expect.objectContaining({ status: SyncStatus.Synced })
      })
    );
  });

  it("syncs offline expense creations through FinanceService for authorized finance users", async () => {
    const { prisma, finance, service } = createMocks();

    const response = await service.push(bursarUser, {
      deviceId,
      schoolId,
      changes: [
        {
          id: "chg-exp-1",
          entityType: SyncEntityType.Expense,
          entityId: "exp-1",
          operation: "CREATE",
          payload: { category: "Utilities", description: "Water bill", amount: 80000, createdBy: bursarUser.id },
          baseVersion: null,
          createdAt: "2026-09-01T10:05:00.000Z",
          retryCount: 0
        }
      ]
    });

    expect(response.accepted).toBe(1);
    expect(finance.createExpense).toHaveBeenCalledWith(
      expect.objectContaining({ id: bursarUser.id, schoolId }),
      expect.objectContaining({ id: "exp-1", deviceId, category: "Utilities", amount: 80000 })
    );
    expect(prisma.synchronizationRecord.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "chg-exp-1" },
        data: expect.objectContaining({ status: SyncStatus.Synced })
      })
    );
  });

  it("routes stale version conflicts on sensitive records to administrator review instead of overwriting", async () => {
    const { prisma, service } = createMocks();
    prisma.payment.findUnique.mockResolvedValueOnce({
      id: "pay-1",
      schoolId,
      version: 3,
      amount: 100000
    });

    const response = await service.push(bursarUser, {
      deviceId,
      schoolId,
      changes: [
        {
          id: "chg-conflict-1",
          entityType: SyncEntityType.Payment,
          entityId: "pay-1",
          operation: "UPDATE",
          payload: { amount: 95000 },
          baseVersion: 2,
          createdAt: "2026-09-01T10:10:00.000Z",
          retryCount: 0
        }
      ]
    });

    expect(response.accepted).toBe(0);
    expect(response.results[0]).toMatchObject({
      status: SyncStatus.Conflict,
      sensitivity: ConflictSensitivity.Sensitive
    });
    expect(prisma.synchronizationConflict.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          schoolId,
          entityType: SyncEntityType.Payment,
          localVersion: 2,
          serverVersion: 3,
          sensitivity: ConflictSensitivity.Sensitive
        })
      })
    );
    expect(prisma.payment.update).not.toHaveBeenCalled();
  });

  it("creates NORMAL conflicts for non-sensitive entities with stale baseVersion", async () => {
    const { prisma, service } = createMocks();
    prisma.student.findUnique.mockResolvedValueOnce({
      id: "stu-1",
      schoolId,
      version: 4,
      firstName: "Grace"
    });

    const response = await service.push(adminUser, {
      deviceId,
      schoolId,
      changes: [
        {
          id: "chg-conflict-2",
          entityType: SyncEntityType.Student,
          entityId: "stu-1",
          operation: "UPDATE",
          payload: { firstName: "Grace-Edited" },
          baseVersion: 2,
          createdAt: "2026-09-01T10:12:00.000Z",
          retryCount: 0
        }
      ]
    });

    expect(response.accepted).toBe(0);
    expect(response.results[0]).toMatchObject({
      status: SyncStatus.Conflict,
      sensitivity: ConflictSensitivity.Normal
    });
    expect(prisma.student.update).not.toHaveBeenCalled();
  });

  it("fails safely when a synchronized entity belongs to another school", async () => {
    const { prisma, service } = createMocks();
    prisma.payment.findUnique.mockResolvedValueOnce({
      id: "pay-foreign",
      schoolId: otherSchoolId,
      version: 1
    });

    const response = await service.push(bursarUser, {
      deviceId,
      schoolId,
      changes: [
        {
          id: "chg-cross-tenant",
          entityType: SyncEntityType.Payment,
          entityId: "pay-foreign",
          operation: "UPDATE",
          payload: { amount: 1 },
          baseVersion: 1,
          createdAt: "2026-09-01T10:15:00.000Z",
          retryCount: 0
        }
      ]
    });

    expect(response.accepted).toBe(0);
    expect(response.results[0]).toMatchObject({
      status: SyncStatus.Failed,
      error: "Synchronized entity does not belong to this school."
    });
    expect(prisma.payment.update).not.toHaveBeenCalled();
  });

  it("blocks unauthorized users from pushing entities outside their permissions", async () => {
    const { service } = createMocks();

    await expect(service.push(teacherUser, {
      deviceId,
      schoolId,
      changes: [
        {
          id: "chg-unauth",
          entityType: SyncEntityType.Payment,
          entityId: "pay-1",
          operation: "CREATE",
          payload: { amount: 5000 },
          baseVersion: null,
          createdAt: "2026-09-01T10:20:00.000Z",
          retryCount: 0
        }
      ]
    })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("scopes pull queries strictly to entity types the user can read", async () => {
    const { prisma, service } = createMocks();
    prisma.mark.findMany.mockResolvedValueOnce([{ id: "m-1" }]);

    const result = await service.pull(teacherUser, { deviceId, schoolId, since: null });

    expect(result.records.marks).toEqual([{ id: "m-1" }]);
    expect(result.records.payments).toEqual([]);
    expect(result.records.payrollRecords).toEqual([]);
    expect(prisma.mark.findMany).toHaveBeenCalledOnce();
    expect(prisma.payment.findMany).not.toHaveBeenCalled();
    expect(prisma.payrollRecord.findMany).not.toHaveBeenCalled();
  });

  it("restricts retryFailed to sync administrators", async () => {
    const { service } = createMocks();
    await expect(service.retryFailed(bursarUser, deviceId)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("throws ForbiddenException when resolving or rejecting a conflict from another school", async () => {
    const { prisma, service } = createMocks();
    prisma.synchronizationConflict.findUniqueOrThrow.mockResolvedValue({
      id: "conflict-foreign",
      schoolId: otherSchoolId
    });

    await expect(service.resolveConflict(adminUser, "conflict-foreign")).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.rejectConflict(adminUser, "conflict-foreign")).rejects.toBeInstanceOf(ForbiddenException);
  });
});
