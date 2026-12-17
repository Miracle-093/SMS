import React from "react";
import type { InvoiceRecord } from "../types.js";
import { dateOnly, financeLabel, financeStatusClass, ugx } from "../helpers.js";

export function ConfigList({ items }: { items: string[] }) {
  return (
    <ul className="config-list">
      {items.slice(0, 8).map((item) => <li key={item}>{item}</li>)}
      {items.length === 0 && <li>No setup records have been added.</li>}
    </ul>
  );
}

export function DataTable({ label, compact = false, children }: { label: string; compact?: boolean; children: React.ReactNode }) {
  return (
    <div className={compact ? "data-table compact" : "data-table"} role="region" aria-label={label} tabIndex={0}>
      <table>{children}</table>
    </div>
  );
}

export function InvoiceTable({ invoices }: { invoices: InvoiceRecord[] }) {
  return <DataTable label="Student invoices"><thead><tr><th>Invoice</th><th>Student</th><th>Due</th><th>Expected</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead><tbody>{invoices.map((invoice) => <tr key={invoice.id}><td>{invoice.invoiceNo}</td><td>{invoice.student.admissionNo}<br /><small>{invoice.student.firstName} {invoice.student.lastName}</small></td><td>{dateOnly(invoice.dueDate)}</td><td>{ugx(invoice.amount)}</td><td>{ugx(invoice.amountPaid)}</td><td>{ugx(invoice.balance)}</td><td><span className={financeStatusClass(invoice.status)}>{financeLabel(invoice.status)}</span></td></tr>)}{invoices.length === 0 && <tr><td colSpan={7} className="empty">No invoices match this view.</td></tr>}</tbody></DataTable>;
}

export function FinanceTable({ headings, rows, compact = false }: { headings: string[]; rows: Array<Array<React.ReactNode>>; compact?: boolean }) {
  return <DataTable label={headings.join(", ")} compact={compact}><thead><tr>{headings.map((heading) => <th key={heading}>{heading}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}{rows.length === 0 && <tr><td colSpan={headings.length} className="empty">No records to display.</td></tr>}</tbody></DataTable>;
}
