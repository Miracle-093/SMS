import type { PortalIssue } from "./ui.js";
import { PortalApiError } from "./api.js";

export function ugx(value: number | string) {
  return `UGX ${Math.round(Number(value ?? 0)).toLocaleString("en-UG")}`;
}

export function dateLabel(value?: string | Date | null) {
  if (!value) return "N/A";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "N/A";
  return date.toLocaleDateString("en-UG", { year: "numeric", month: "short", day: "numeric" });
}

export function isoDateTime(value?: string | Date | null) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

export function dayLabel(value: number | string) {
  const day = Number(value);
  return Number.isFinite(day) ? `Day ${day}` : "School day";
}

export function subjectName(row: { subject?: { name?: string | null; code?: string | null } | null; subjectId?: string }) {
  return row.subject?.name ?? row.subject?.code ?? "Subject pending";
}

export function paymentReversalStatus(reversals?: Array<{ approvalStatus: string }>) {
  if (!reversals?.length) return "Valid";
  if (reversals.some((item) => item.approvalStatus === "APPROVED")) return "Approved";
  if (reversals.some((item) => item.approvalStatus === "PENDING")) return "Pending";
  if (reversals.some((item) => item.approvalStatus === "REJECTED")) return "Rejected";
  return titleCase(reversals[0]?.approvalStatus ?? "review");
}

export function portalStatusClass(value: string | null | undefined) {
  const status = (value ?? "").toUpperCase();
  if (["PAID", "APPROVED"].includes(status)) return "status-pill settled-status";
  if (["VALID", "ACTIVE"].includes(status)) return "status-pill good-status";
  if (["PARTIALLY PAID", "PARTIALLY_PAID", "PENDING", "ISSUED"].includes(status)) return "status-pill watch-status";
  if (["OVERDUE", "CANCELLED", "REJECTED"].includes(status)) return "status-pill danger-status";
  return "status-pill";
}

export function timeRange(row: { startsAt?: string; endsAt?: string }) {
  return [row.startsAt, row.endsAt].filter(Boolean).join(" - ") || "Time not set";
}

export function groupBy<T>(rows: T[], keyFor: (row: T) => string) {
  return rows.reduce<Record<string, T[]>>((groups, row) => {
    const key = keyFor(row);
    groups[key] = [...(groups[key] ?? []), row];
    return groups;
  }, {});
}

export function titleCase(value: string) {
  return value
    .toLowerCase()
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map(title)
    .join(" ");
}

export function printPage() {
  window.print();
}

export function title(value: string) {
  return value.slice(0, 1).toUpperCase() + value.slice(1);
}

export function readableError(error: unknown): PortalIssue {
  if (error instanceof PortalApiError) return { message: error.message, details: error.details };
  if (error instanceof Error) return { message: "Something went wrong. Please try again.", details: error.message };
  return { message: "Something went wrong. Please try again." };
}

export function isPortalAccessError(error: unknown) {
  return error instanceof PortalApiError && error.accessError;
}

export function readJson<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "") as T;
  } catch {
    return fallback;
  }
}

