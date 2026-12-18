import { describe, expect, it, vi } from "vitest";
import { api, PortalApiError } from "../src/api.js";
import {
  dateLabel,
  dayLabel,
  groupBy,
  isPortalAccessError,
  isoDateTime,
  paymentReversalStatus,
  portalStatusClass,
  readableError,
  subjectName,
  timeRange,
  titleCase,
  ugx
} from "../src/helpers.js";

describe("portal helpers", () => {
  it("formats UGX values and dates safely", () => {
    expect(ugx(125000)).toBe("UGX 125,000");
    expect(ugx("45000.6")).toBe("UGX 45,001");
    expect(dateLabel(null)).toBe("N/A");
    expect(dateLabel("not-a-date")).toBe("N/A");
    expect(isoDateTime("2026-09-01T10:00:00.000Z")).toBe("2026-09-01T10:00:00.000Z");
    expect(isoDateTime("bad-date")).toBe("");
  });

  it("formats timetable labels, subjects, and groupings", () => {
    expect(dayLabel(2)).toBe("Day 2");
    expect(dayLabel("invalid")).toBe("School day");
    expect(subjectName({ subject: { name: "Mathematics", code: "MTH" } })).toBe("Mathematics");
    expect(subjectName({ subject: { code: "PHY" } })).toBe("PHY");
    expect(subjectName({ subjectId: "sub-1" })).toBe("Subject pending");
    expect(timeRange({ startsAt: "08:00", endsAt: "08:40" })).toBe("08:00 - 08:40");
    expect(timeRange({})).toBe("Time not set");
    expect(titleCase("PARTIALLY_PAID")).toBe("Partially Paid");

    const grouped = groupBy(
      [
        { day: "Mon", subject: "Math" },
        { day: "Mon", subject: "Physics" },
        { day: "Tue", subject: "English" }
      ],
      (row) => row.day
    );
    expect(Object.keys(grouped)).toEqual(["Mon", "Tue"]);
    expect(grouped.Mon).toHaveLength(2);
  });

  it("resolves payment reversal states and portal status classes", () => {
    expect(paymentReversalStatus([{ approvalStatus: "APPROVED" }])).toBe("Approved");
    expect(paymentReversalStatus([{ approvalStatus: "PENDING" }])).toBe("Pending");
    expect(paymentReversalStatus([{ approvalStatus: "REJECTED" }])).toBe("Rejected");
    expect(paymentReversalStatus([])).toBe("Valid");

    expect(portalStatusClass("PAID")).toBe("status-pill settled-status");
    expect(portalStatusClass("VALID")).toBe("status-pill good-status");
    expect(portalStatusClass("PARTIALLY_PAID")).toBe("status-pill watch-status");
    expect(portalStatusClass("OVERDUE")).toBe("status-pill danger-status");
  });

  it("classifies portal access errors and formats readable issues", () => {
    const accessErr = new PortalApiError("Session expired", undefined, true);
    expect(isPortalAccessError(accessErr)).toBe(true);
    expect(readableError(accessErr)).toEqual({ message: "Session expired", details: undefined });

    const genericErr = new Error("Something broke");
    expect(isPortalAccessError(genericErr)).toBe(false);
    expect(readableError(genericErr).message).toBe("Something went wrong. Please try again.");
  });
});

describe("portal api client", () => {
  it("flags 401/403 on protected /portal/ endpoints as access errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 401, text: async () => "Unauthorized" }));
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      await api("/portal/home", "expired-token");
      expect.unreachable("Expected api() to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(PortalApiError);
      expect(isPortalAccessError(error)).toBe(true);
    } finally {
      consoleSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("returns JSON payload on successful requests", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: "ok" }) }));
    const result = await api<{ status: string }>("/portal/home", "valid-token");
    expect(result).toEqual({ status: "ok" });
    vi.unstubAllGlobals();
  });
});
