import { describe, expect, it } from "vitest";
import { PermissionKey } from "@aethina/shared-types";
import {
  gradeBoundaryOverlaps,
  isOfflineCaptureError,
  marksProgressFor,
  parseRosterRows,
  personaFor,
  positiveNumber,
  sectionsForUser,
  timetableConflictMessage,
  ugx
} from "../src/helpers.js";

describe("desktop pure helpers", () => {
  it("parses CSV roster rows and skips header lines", () => {
    const rows = parseRosterRows([
      "Admission No, First Name, Last Name, Middle Name",
      "SAT-S1-001, Amina, Kato, Grace",
      "SAT-S1-002, David, Okello"
    ].join("\n"));

    expect(rows).toEqual([
      { admissionNo: "SAT-S1-001", firstName: "Amina", lastName: "Kato", middleName: "Grace" },
      { admissionNo: "SAT-S1-002", firstName: "David", lastName: "Okello", middleName: undefined }
    ]);
  });

  it("detects timetable class, teacher, and room conflicts", () => {
    const existing = [
      {
        dayOfWeek: 1,
        periodNumber: 2,
        classId: "cls-1",
        streamId: "str-a",
        teacherId: "tch-1",
        room: "Lab 1"
      }
    ];

    expect(
      timetableConflictMessage(existing, {
        classId: "cls-1",
        streamId: "str-a",
        teacherId: "tch-2",
        room: "Room 2",
        dayOfWeek: "1",
        periodNumber: "2",
        startsAt: "09:00",
        endsAt: "09:40"
      })
    ).toContain("class or stream");

    expect(
      timetableConflictMessage(existing, {
        classId: "cls-2",
        streamId: "",
        teacherId: "tch-1",
        room: "Room 2",
        dayOfWeek: "1",
        periodNumber: "2",
        startsAt: "09:00",
        endsAt: "09:40"
      })
    ).toContain("teacher");

    expect(
      timetableConflictMessage(existing, {
        classId: "cls-2",
        streamId: "",
        teacherId: "tch-2",
        room: "lab 1",
        dayOfWeek: "1",
        periodNumber: "2",
        startsAt: "09:00",
        endsAt: "09:40"
      })
    ).toContain("room");

    expect(
      timetableConflictMessage(existing, {
        classId: "cls-2",
        streamId: "",
        teacherId: "tch-2",
        room: "Room 9",
        dayOfWeek: "1",
        periodNumber: "3",
        startsAt: "09:40",
        endsAt: "10:20"
      })
    ).toBe("");
  });

  it("calculates marks progress and counts invalid/out-of-range scores", () => {
    const students = [{ id: "s1", mark: { score: 84 } }, { id: "s2" }, { id: "s3" }];
    const progress = marksProgressFor(
      students,
      {
        s1: { score: "84", teacherComment: "Strong" },
        s2: { score: "120", teacherComment: "" },
        s3: { score: "", teacherComment: "" }
      },
      100
    );

    expect(progress).toEqual({ total: 3, entered: 2, saved: 1, invalid: 1 });
  });

  it("detects overlapping grade boundaries and duplicate grades", () => {
    const boundaries = [
      { id: "b1", grade: "D1", minScore: "80", maxScore: "100" },
      { id: "b2", grade: "D2", minScore: "70", maxScore: "79" }
    ];

    expect(gradeBoundaryOverlaps(boundaries, 75, 85, "C3")).toBe(true);
    expect(gradeBoundaryOverlaps(boundaries, 60, 69, "D1")).toBe(true);
    expect(gradeBoundaryOverlaps(boundaries, 60, 69, "C3")).toBe(false);
  });

  it("filters navigation sections and resolves personas by role and permissions", () => {
    const bursarSections = sectionsForUser([PermissionKey.DashboardRead, PermissionKey.FinanceRead, PermissionKey.FinanceManage]);
    expect(bursarSections.map((s) => s.id)).toEqual(["dashboard", "finance"]);

    const persona = personaFor(["BURSAR"], [PermissionKey.FinanceManage]);
    expect(persona.title).toBe("Bursar & Accounts Workspace");
  });

  it("formats UGX values, validates positive numbers, and classifies offline capture errors", () => {
    expect(ugx(250000)).toBe("UGX 250,000");
    expect(ugx(null)).toBe("-");
    expect(positiveNumber("1500")).toBe(1500);
    expect(positiveNumber("0")).toBeNull();
    expect(positiveNumber("-5")).toBeNull();
    expect(isOfflineCaptureError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isOfflineCaptureError(new Error("Validation failed"))).toBe(false);
  });
});
