import React from "react";
import type { StudentIdentity, TableColumn } from "../types.js";
import { dateLabel, paymentReversalStatus, portalStatusClass } from "../helpers.js";
import { EmptyState } from "../ui.js";

export function DataTable<T extends { id: string }>({ caption, columns, empty, rows }: { caption: string; columns: TableColumn<T>[]; empty: string; rows: T[] }) {
  return (
    <div className="table-wrap">
      <table className="data-table">
        <caption>{caption}</caption>
        <thead>
          <tr>{columns.map((column) => <th key={column.heading} scope="col" className={column.align === "right" ? "numeric" : undefined}>{column.heading}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td className="empty-cell" colSpan={columns.length}><EmptyState title={empty} helper="Please check back after the school publishes this information." /></td></tr>
          ) : rows.map((row) => (
            <tr key={row.id}>
              {columns.map((column) => <td key={column.heading} className={column.align === "right" ? "numeric" : undefined}>{column.render(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PrintHeader({ title, student }: { title: string; student?: StudentIdentity }) {
  const className = [student?.currentClass?.name, student?.currentStream?.name].filter(Boolean).join(" ");
  return (
    <div className="print-only print-header">
      <p className="eyebrow">Satelite Secondary School</p>
      <h2>{title}</h2>
      <dl>
        <div><dt>Student</dt><dd>{student ? `${student.firstName} ${student.lastName}` : "Portal student"}</dd></div>
        <div><dt>Admission no.</dt><dd>{student?.admissionNo ?? "N/A"}</dd></div>
        <div><dt>Class</dt><dd>{className || "N/A"}</dd></div>
        <div><dt>Generated</dt><dd>{new Date().toLocaleString()}</dd></div>
      </dl>
    </div>
  );
}

export function SectionTitle({ eyebrow, title, helper, action }: { eyebrow: string; title: string; helper?: string; action?: React.ReactNode }) {
  return <header className="section-title"><div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2>{helper && <p>{helper}</p>}</div>{action}</header>;
}

export function Metric({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return <article className={danger ? "metric danger" : "metric"}><span>{label}</span><strong>{value}</strong></article>;
}

export function paymentStatusLabel(reversals?: Array<{ approvalStatus: string }>) {
  const status = paymentReversalStatus(reversals);
  return <span className={portalStatusClass(status)}>{status === "Valid" ? "Received" : `${status} reversal`}</span>;
}
