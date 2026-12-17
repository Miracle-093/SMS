import React, { useEffect, useState } from "react";
import { PermissionKey } from "@aethina/shared-types";
import type { ApprovalRecord, AttendanceRecord, AuditRecord, RiskAlertRecord, Session, SyncConflictRecord } from "../types.js";
import { asArray, dateOnly, formatAuditAction, formatEntityName, formatTime, stripEmpty, ugx } from "../helpers.js";
import { TeacherAttendanceKiosk } from "../teacher-attendance-kiosk.js";
import { userMessage } from "../ui.js";
import { DataTable, FinanceTable } from "../components/DataTable.js";

export function AttendanceView({ api, setMessage, canReview }: { api: (path: string, init?: RequestInit) => Promise<any>; setMessage: (message: string) => void; canReview: boolean }) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [corrections, setCorrections] = useState<AttendanceRecord[]>([]);

  async function load() {
    const [dayRows, pendingRows] = await Promise.all([
      api(`/teacher-attendance?date=${encodeURIComponent(date)}`),
      canReview ? api("/teacher-attendance/correction-requests") : Promise.resolve([])
    ]);
    setRecords(asArray<AttendanceRecord>(dayRows));
    setCorrections(asArray<AttendanceRecord>(pendingRows));
  }

  useEffect(() => {
    void load().catch((error) => setMessage(userMessage(error, "Could not load attendance.")));
  }, [date]);

  async function review(id: string, action: "approve" | "reject") {
    await api(`/teacher-attendance/${id}/${action}-correction`, { method: "POST", body: JSON.stringify({ reason: "Reviewed by administrator" }) });
    setMessage(`Correction ${action === "approve" ? "approved" : "rejected"}.`);
    await load();
  }

  return (
    <section className="operations-grid">
      <section className="operation-panel">
        <div className="section-heading"><h3>Kiosk</h3><button type="button" onClick={() => void load()}>Refresh</button></div>
        <TeacherAttendanceKiosk />
      </section>
      <section className="operation-panel">
        <div className="section-heading">
          <h3>Daily Register</h3>
          <input className="compact-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </div>
        <AttendanceTable records={records} />
      </section>
      {canReview && <section className="operation-panel wide-panel">
        <div className="section-heading"><h3>Correction Requests</h3><span className="pill">{corrections.length} pending</span></div>
        <DataTable label="Teacher attendance correction requests">
          <thead><tr><th>Teacher</th><th>Reason</th><th>Requested</th><th>Decision</th></tr></thead>
          <tbody>
            {corrections.map((record) => (
              <tr key={record.id}>
                <td>{record.teacher.staffId} {record.teacher.firstName} {record.teacher.lastName}</td>
                <td>{record.correctionReason ?? "-"}</td>
                <td>{formatTime(record.requestedCheckInAt)} / {formatTime(record.requestedCheckOutAt)}</td>
                <td className="row-actions">
                  <button type="button" onClick={() => void review(record.id, "approve")}>Approve</button>
                  <button className="ghost" type="button" onClick={() => void review(record.id, "reject")}>Reject</button>
                </td>
              </tr>
            ))}
            {corrections.length === 0 && <tr><td colSpan={4} className="empty">No correction requests waiting for review.</td></tr>}
          </tbody>
        </DataTable>
      </section>}
    </section>
  );
}

export function AttendanceTable({ records }: { records: AttendanceRecord[] }) {
  return (
    <DataTable label="Teacher attendance daily register">
      <thead><tr><th>Staff</th><th>Teacher</th><th>In</th><th>Out</th><th>Status</th></tr></thead>
      <tbody>
        {records.map((record) => (
          <tr key={record.id}>
            <td>{record.teacher.staffId}</td>
            <td>{record.teacher.firstName} {record.teacher.lastName}</td>
            <td>{formatTime(record.checkInAt)}</td>
            <td>{formatTime(record.checkOutAt)}</td>
            <td><span className="pill">{record.status}</span></td>
          </tr>
        ))}
        {records.length === 0 && <tr><td colSpan={5} className="empty">No teacher attendance recorded for this date.</td></tr>}
      </tbody>
    </DataTable>
  );
}

export function SyncReviewView({ api, setMessage }: { api: (path: string, init?: RequestInit) => Promise<any>; setMessage: (message: string) => void }) {
  const [conflicts, setConflicts] = useState<SyncConflictRecord[]>([]);

  async function load() {
    setConflicts(asArray<SyncConflictRecord>(await api("/sync/conflicts")));
  }

  useEffect(() => {
    void load().catch((error) => setMessage(userMessage(error, "Could not load sync conflicts.")));
  }, []);

  async function decide(id: string, action: "resolve" | "reject") {
    await api(`/sync/conflicts/${id}/${action}`, { method: "POST", body: "{}" });
    setMessage(`Sync conflict ${action === "resolve" ? "resolved" : "rejected"}.`);
    await load();
  }

  return (
    <section className="operation-panel">
      <div className="section-heading"><h3>Synchronization Conflicts</h3><button type="button" onClick={() => void load()}>Refresh</button></div>
      <DataTable label="Synchronization conflicts">
        <thead><tr><th>Entity</th><th>Versions</th><th>Sensitivity</th><th>Reason</th><th>Decision</th></tr></thead>
        <tbody>
          {conflicts.map((conflict) => (
            <tr key={conflict.id}>
              <td>{conflict.entityType}<br /><small>{conflict.entityId}</small></td>
              <td>{conflict.localVersion} / {conflict.serverVersion}</td>
              <td><span className="pill">{conflict.sensitivity}</span></td>
              <td>{conflict.reason}</td>
              <td className="row-actions">
                <button type="button" onClick={() => void decide(conflict.id, "resolve")}>Resolve</button>
                <button className="ghost" type="button" onClick={() => void decide(conflict.id, "reject")}>Reject</button>
              </td>
            </tr>
          ))}
          {conflicts.length === 0 && <tr><td colSpan={5} className="empty">No open synchronization conflicts.</td></tr>}
        </tbody>
      </DataTable>
    </section>
  );
}

export function AuditView({ api }: { api: (path: string, init?: RequestInit) => Promise<any> }) {
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [records, setRecords] = useState<AuditRecord[]>([]);

  async function load() {
    const query = new URLSearchParams(stripEmpty({ action, entityType, take: "75" }));
    setRecords(asArray<AuditRecord>(await api(`/audit?${query.toString()}`)));
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <section className="operation-panel">
      <div className="filters audit-filters">
        <input placeholder="Filter action" value={action} onChange={(event) => setAction(event.target.value)} />
        <input placeholder="Entity type" value={entityType} onChange={(event) => setEntityType(event.target.value.toUpperCase())} />
        <button type="button" onClick={() => void load()}>Search</button>
      </div>
      <DataTable label="Audit log events">
        <thead><tr><th>Time</th><th>Event</th><th>Module</th><th>Actor</th></tr></thead>
        <tbody>
          {records.map((record) => (
            <tr key={record.id}>
              <td>{new Date(record.createdAt).toLocaleString()}</td>
              <td>
                {formatAuditAction(record.action)}
                <details className="row-details">
                  <summary>Details</summary>
                  <small>Action: {record.action}</small><br />
                  <small>Record: {record.entityId}</small>
                </details>
              </td>
              <td>{formatEntityName(record.entityType)}</td>
              <td>{record.actorId ? "Staff user" : "System"}</td>
            </tr>
          ))}
          {records.length === 0 && <tr><td colSpan={4} className="empty">No audit events match the current filters.</td></tr>}
        </tbody>
      </DataTable>
    </section>
  );
}

export function ApprovalsView({ api, setMessage }: { api: (path: string, init?: RequestInit) => Promise<any>; setMessage: (message: string) => void }) {
  const [rows, setRows] = useState<ApprovalRecord[]>([]);
  async function load() { setRows(asArray<ApprovalRecord>(await api("/approvals"))); }
  useEffect(() => { void load().catch((error) => setMessage(userMessage(error, "Approvals unavailable."))); }, []);
  async function decide(id: string, decision: string) {
    await api(`/approvals/${id}/decision`, { method: "POST", body: JSON.stringify({ decision, comment: `Desktop ${decision.toLowerCase()} decision` }) });
    setMessage(`Approval ${decision.toLowerCase().replaceAll("_", " ")}.`);
    await load();
  }
  return <section className="operation-panel"><div className="section-heading"><h3>Approval Inbox</h3><button type="button" onClick={() => void load()}>Refresh</button></div><DataTable label="Approval inbox"><thead><tr><th>Type</th><th>Submitted</th><th>Level</th><th>Status</th><th>Decision</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{row.entityType}<br /><small>{row.entityId}</small></td><td>{new Date(row.createdAt).toLocaleString()}</td><td>{row.approvalLevel}</td><td><span className="pill">{row.status}</span></td><td className="row-actions"><button type="button" onClick={() => void decide(row.id, "APPROVED")}>Approve</button><button className="ghost" type="button" onClick={() => void decide(row.id, "REJECTED")}>Reject</button><button className="ghost" type="button" onClick={() => void decide(row.id, "RETURNED_FOR_CORRECTION")}>Return</button></td></tr>)}{rows.length === 0 && <tr><td colSpan={5} className="empty">No approval items waiting.</td></tr>}</tbody></DataTable></section>;
}

export function RiskAlertsView({ api, setMessage }: { api: (path: string, init?: RequestInit) => Promise<any>; setMessage: (message: string) => void }) {
  const [rows, setRows] = useState<RiskAlertRecord[]>([]);
  async function load() { setRows(asArray<RiskAlertRecord>(await api("/risk-alerts"))); }
  useEffect(() => { void load().catch((error) => setMessage(userMessage(error, "Risk alerts unavailable."))); }, []);
  async function review(id: string, status: string) {
    await api(`/risk-alerts/${id}/review`, { method: "POST", body: JSON.stringify({ status, notes: `Reviewed in desktop as ${status}` }) });
    setMessage(`Risk alert marked ${status.toLowerCase().replaceAll("_", " ")}.`);
    await load();
  }
  return <section className="operation-panel"><div className="section-heading"><h3>Financial Risk Alert Center</h3><button type="button" onClick={() => void load()}>Refresh</button></div><DataTable label="Financial risk alerts"><thead><tr><th>Risk</th><th>Entity</th><th>Amount</th><th>Reason</th><th>Status</th><th>Review</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{row.category}<br /><span className="pill">{row.severity}</span></td><td>{row.entityType}<br /><small>{row.entityId}</small></td><td>{ugx(row.amount)}</td><td>{row.reason}</td><td>{row.status}</td><td className="row-actions"><button type="button" onClick={() => void review(row.id, "UNDER_REVIEW")}>Review</button><button className="ghost" type="button" onClick={() => void review(row.id, "RESOLVED")}>Resolve</button><button className="ghost" type="button" onClick={() => void review(row.id, "FALSE_POSITIVE")}>False Positive</button><button className="ghost" type="button" onClick={() => void review(row.id, "ESCALATED")}>Escalate</button></td></tr>)}{rows.length === 0 && <tr><td colSpan={6} className="empty">No financial risk alerts found.</td></tr>}</tbody></DataTable></section>;
}

export function InventoryAdminView({ api, setMessage }: { api: (path: string, init?: RequestInit) => Promise<any>; setMessage: (message: string) => void }) {
  const [items, setItems] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  async function load() {
    const [nextItems, nextMovements] = await Promise.all([api("/inventory/items"), api("/inventory/movements")]);
    setItems(asArray<any>(nextItems));
    setMovements(asArray<any>(nextMovements));
  }
  useEffect(() => { void load().catch((error) => setMessage(userMessage(error, "Inventory unavailable."))); }, []);
  return <section className="operation-panel wide-panel"><div className="section-heading"><h3>Inventory</h3><button type="button" onClick={() => void load()}>Refresh</button></div><FinanceTable headings={["SKU", "Item", "Category", "Qty", "Reorder"]} rows={items.map((item) => [item.sku, item.name, item.category, item.quantity, item.reorderLevel])} /><FinanceTable headings={["Item", "Type", "Qty", "Status", "Reason"]} rows={movements.slice(0, 30).map((row) => [row.inventoryItem?.name ?? row.inventoryItemId, row.movementType, row.quantity, row.approvalStatus, row.reason])} /></section>;
}

export function PayrollAdminView({ api, setMessage }: { api: (path: string, init?: RequestInit) => Promise<any>; setMessage: (message: string) => void }) {
  const [runs, setRuns] = useState<any[]>([]);
  const [records, setRecords] = useState<any[]>([]);
  async function load() {
    const [nextRuns, nextRecords] = await Promise.all([api("/payroll/runs"), api("/payroll/records")]);
    setRuns(asArray<any>(nextRuns));
    setRecords(asArray<any>(nextRecords));
  }
  useEffect(() => { void load().catch((error) => setMessage(userMessage(error, "Payroll unavailable."))); }, []);
  return <section className="operation-panel wide-panel"><div className="section-heading"><h3>Payroll</h3><button type="button" onClick={() => void load()}>Refresh</button></div><FinanceTable headings={["Period", "Status", "Gross", "Deductions", "Net"]} rows={runs.map((run) => [run.period, run.status, ugx(run.grossTotal), ugx(run.deductionTotal), ugx(run.netTotal)])} /><FinanceTable headings={["Teacher", "Period", "Gross", "Deductions", "Net", "Status"]} rows={records.slice(0, 30).map((row) => [row.teacherId, row.period, ugx(row.grossPay), ugx(row.deductions), ugx(row.netPay), row.status])} /></section>;
}

export function NotificationsAdminView({ api, session, setMessage }: { api: (path: string, init?: RequestInit) => Promise<any>; session: Session; setMessage: (message: string) => void }) {
  const [notifications, setNotifications] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const canManageCommunications = session.user.permissions.includes(PermissionKey.NotificationsManage) || session.user.permissions.includes(PermissionKey.AnnouncementsManage);
  async function load() {
    if (canManageCommunications) {
      const [nextNotifications, nextAnnouncements] = await Promise.all([api("/notifications"), api("/announcements?all=true")]);
      setNotifications(asArray<any>(nextNotifications));
      setAnnouncements(asArray<any>(nextAnnouncements));
      return;
    }
    const workspace = await api("/dashboard/teacher-workspace");
    setNotifications([]);
    setAnnouncements(asArray<any>(workspace?.announcements));
  }
  useEffect(() => { void load().catch((error) => setMessage(userMessage(error, "Notifications unavailable."))); }, []);
  if (!canManageCommunications) {
    return <section className="operation-panel wide-panel"><div className="section-heading"><div><h3>Staff Announcements</h3><p className="panel-copy">Read current notices for your teaching workspace.</p></div><button type="button" onClick={() => void load()}>Refresh</button></div><div className="announcement-stack">{announcements.map((row) => <article key={row.id} className="announcement-card"><span className="pill">{row.priority}</span><strong>{row.title}</strong><p>{row.message}</p><small>{dateOnly(row.publishAt)}</small></article>)}{announcements.length === 0 && <div className="empty">No current staff announcements.</div>}</div></section>;
  }
  return <section className="operation-panel wide-panel"><div className="section-heading"><h3>Notifications & Announcements</h3><button type="button" onClick={() => void load()}>Refresh</button></div><FinanceTable headings={["Title", "Recipient", "Channel", "Status"]} rows={notifications.slice(0, 30).map((row) => [row.title, `${row.recipientType}${row.recipientId ? `:${row.recipientId}` : ""}`, row.channel, row.status])} /><FinanceTable headings={["Announcement", "Audience", "Priority", "Published"]} rows={announcements.map((row) => [row.title, row.audience, row.priority, dateOnly(row.publishAt)])} /></section>;
}
