import { beforeEach, describe, expect, it, vi } from "vitest";
import { SyncEntityType, SyncStatus } from "@aethina/shared-types";
import {
  addPendingChange,
  clearLocalStudents,
  clearSyncedLocalRecords,
  getLastSync,
  getOrCreateDeviceId,
  readLocalExpenses,
  readLocalPayments,
  readLocalStudents,
  readPendingChanges,
  setLastSync,
  upsertLocalExpense,
  upsertLocalPayment,
  upsertLocalStudent,
  writePendingChanges
} from "../src/offline-store.js";
import { LocalSyncClient } from "../src/local-sync.js";

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    }
  };
  Object.defineProperty(globalThis, "localStorage", { value: mockStorage, configurable: true, writable: true });
  return mockStorage;
}

describe("desktop offline-store (browser/localStorage fallback)", () => {
  beforeEach(() => {
    installMemoryLocalStorage();
  });

  it("queues, deduplicates by id, and overwrites pending changes", async () => {
    expect(await readPendingChanges()).toEqual([]);

    await addPendingChange(
      {
        id: "chg-1",
        entityType: SyncEntityType.Payment,
        entityId: "pay-1",
        operation: "CREATE",
        payload: { amount: 50000 },
        baseVersion: null,
        createdAt: "2026-09-01T10:00:00.000Z",
        retryCount: 0
      },
      "school-1",
      "device-1"
    );

    await addPendingChange(
      {
        id: "chg-1",
        entityType: SyncEntityType.Payment,
        entityId: "pay-1",
        operation: "CREATE",
        payload: { amount: 65000 },
        baseVersion: null,
        createdAt: "2026-09-01T10:01:00.000Z",
        retryCount: 1
      },
      "school-1",
      "device-1"
    );

    const pending = await readPendingChanges();
    expect(pending).toHaveLength(1);
    expect(pending[0].payload).toEqual({ amount: 65000 });
    expect(pending[0].retryCount).toBe(1);

    await writePendingChanges([]);
    expect(await readPendingChanges()).toEqual([]);
  });

  it("persists and clears local offline students without duplicating ids", async () => {
    await upsertLocalStudent(
      {
        id: "stu-1",
        admissionNo: "SAT-S1-999",
        firstName: "Amina",
        lastName: "Kato",
        gender: "FEMALE",
        dateOfBirth: "2012-03-10",
        admissionDate: "2026-02-01",
        status: "ACTIVE"
      },
      {}
    );
    await upsertLocalStudent(
      {
        id: "stu-1",
        admissionNo: "SAT-S1-999",
        firstName: "Amina",
        lastName: "Kato-Updated",
        gender: "FEMALE",
        dateOfBirth: "2012-03-10",
        admissionDate: "2026-02-01",
        status: "ACTIVE"
      },
      {}
    );

    const students = await readLocalStudents();
    expect(students).toHaveLength(1);
    expect(students[0].lastName).toBe("Kato-Updated");

    await clearLocalStudents();
    expect(await readLocalStudents()).toEqual([]);
  });

  it("persists local offline payments and expenses", async () => {
    await upsertLocalPayment({
      id: "pay-1",
      schoolId: "school-1",
      deviceId: "device-1",
      invoiceId: "inv-1",
      receiptNo: "OFF-0001-TEST",
      amount: 150000,
      method: "CASH",
      paidAt: "2026-09-01T10:00:00.000Z",
      syncStatus: SyncStatus.Pending
    });

    await upsertLocalExpense({
      id: "exp-1",
      schoolId: "school-1",
      deviceId: "device-1",
      expenseNo: "EXP-OFF-1",
      category: "Supplies",
      description: "Chalk and markers",
      amount: 45000,
      spentAt: "2026-09-01T11:00:00.000Z",
      approvalStatus: "PENDING",
      syncStatus: SyncStatus.Pending
    });

    expect(await readLocalPayments()).toHaveLength(1);
    expect((await readLocalPayments())[0].receiptNo).toBe("OFF-0001-TEST");
    expect(await readLocalExpenses()).toHaveLength(1);
    expect((await readLocalExpenses())[0].expenseNo).toBe("EXP-OFF-1");
  });

  it("tracks lastSync timestamp with 'Never' default", async () => {
    expect(await getLastSync()).toBe("Never");
    await setLastSync("2026-09-01T12:00:00.000Z");
    expect(await getLastSync()).toBe("2026-09-01T12:00:00.000Z");
  });

  it("generates and persists a valid per-installation UUID deviceId", () => {
    const first = getOrCreateDeviceId();
    const second = getOrCreateDeviceId();
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(second).toBe(first);
  });

  it("selectively clears only synced students, payments, and expenses while preserving unsynced items", async () => {
    await upsertLocalStudent({ id: "stu-synced", admissionNo: "A1", firstName: "A", lastName: "B", gender: "FEMALE", dateOfBirth: "2012-01-01", admissionDate: "2026-01-01", status: "ACTIVE" }, {});
    await upsertLocalStudent({ id: "stu-pending", admissionNo: "A2", firstName: "C", lastName: "D", gender: "MALE", dateOfBirth: "2012-01-01", admissionDate: "2026-01-01", status: "ACTIVE" }, {});
    await upsertLocalPayment({ id: "pay-synced", schoolId: "s1", deviceId: "d1", invoiceId: "i1", receiptNo: "OFF-1", amount: 1000, method: "CASH", paidAt: "2026-09-01T00:00:00.000Z", syncStatus: SyncStatus.Pending });
    await upsertLocalPayment({ id: "pay-pending", schoolId: "s1", deviceId: "d1", invoiceId: "i2", receiptNo: "OFF-2", amount: 2000, method: "CASH", paidAt: "2026-09-01T00:00:00.000Z", syncStatus: SyncStatus.Pending });
    await upsertLocalExpense({ id: "exp-synced", schoolId: "s1", deviceId: "d1", expenseNo: "EXP-1", category: "Supplies", description: "Paper", amount: 500, spentAt: "2026-09-01T00:00:00.000Z", approvalStatus: "PENDING", syncStatus: SyncStatus.Pending });
    await upsertLocalExpense({ id: "exp-pending", schoolId: "s1", deviceId: "d1", expenseNo: "EXP-2", category: "Utilities", description: "Power", amount: 900, spentAt: "2026-09-01T00:00:00.000Z", approvalStatus: "PENDING", syncStatus: SyncStatus.Pending });

    await clearSyncedLocalRecords([
      { entityType: SyncEntityType.Student, entityId: "stu-synced" },
      { entityType: SyncEntityType.Payment, entityId: "pay-synced" },
      { entityType: SyncEntityType.Expense, entityId: "exp-synced" }
    ]);

    expect((await readLocalStudents()).map((s) => s.id)).toEqual(["stu-pending"]);
    expect((await readLocalPayments()).map((p) => p.id)).toEqual(["pay-pending"]);
    expect((await readLocalExpenses()).map((e) => e.id)).toEqual(["exp-pending"]);
  });
});

describe("LocalSyncClient", () => {
  it("marks changes as FAILED when push returns a non-OK response", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    vi.stubGlobal("fetch", fetchMock);

    const client = new LocalSyncClient("http://localhost:4000");
    const result = await client.pushPendingChanges(
      [
        {
          id: "chg-1",
          entityType: SyncEntityType.Payment,
          entityId: "pay-1",
          operation: "CREATE",
          payload: { amount: 20000 },
          baseVersion: null,
          createdAt: "2026-09-01T10:00:00.000Z",
          retryCount: 0
        }
      ],
      "device-1",
      "school-1"
    );

    expect(result).toEqual([expect.objectContaining({ id: "chg-1", syncStatus: SyncStatus.Failed })]);
    vi.unstubAllGlobals();
  });

  it("returns parsed JSON on successful pull and throws on HTTP error", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ pulledAt: "2026-09-01T12:00:00.000Z", records: {} }) })
      .mockResolvedValueOnce({ ok: false, status: 500 });
    vi.stubGlobal("fetch", fetchMock);

    const client = new LocalSyncClient("http://localhost:4000");
    const pulled = await client.pullServerChanges({ deviceId: "device-1", schoolId: "school-1", since: null });
    expect(pulled.pulledAt).toBe("2026-09-01T12:00:00.000Z");

    await expect(client.pullServerChanges({ deviceId: "device-1", schoolId: "school-1", since: null })).rejects.toThrow("Pull failed with status 500");
    vi.unstubAllGlobals();
  });
});
