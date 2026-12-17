import React, { useEffect, useState } from "react";
import { PermissionKey } from "@aethina/shared-types";
import type { ActiveView, AuditRecord, DashboardSummary, MetricState, Session, TeacherWorkspaceSummary } from "../types.js";
import { asArray, countMetric, dateOnly, isFinanceOnly, isTeachingWorkspace, moneyMetric, percentMetric, stateLabel, weekdayLabel } from "../helpers.js";
import { userMessage } from "../ui.js";
import { DataTable } from "../components/DataTable.js";

export function DashboardView({ api, session, online, pendingCount, lastSync, setMessage, setActiveView }: { api: (path: string, init?: RequestInit) => Promise<any>; session: Session; online: boolean; pendingCount: number; lastSync: string; setMessage: (message: string) => void; setActiveView: (view: ActiveView) => void }) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [teacherWorkspace, setTeacherWorkspace] = useState<TeacherWorkspaceSummary | null>(null);
  const [summaryState, setSummaryState] = useState<MetricState>("loading");
  const [alerts, setAlerts] = useState<Array<{ type: string; title: string; severity?: string; createdAt: string }>>([]);
  const [activity, setActivity] = useState<AuditRecord[]>([]);
  const teachingWorkspace = isTeachingWorkspace(session.user);

  async function load() {
    setSummaryState(summary ? "ready" : "loading");
    try {
      if (teachingWorkspace) {
        const nextWorkspace = await api("/dashboard/teacher-workspace");
        setTeacherWorkspace(nextWorkspace);
        setSummaryState("ready");
        return;
      }
      const [nextSummary, nextAlerts, nextActivity] = await Promise.all([
        api("/dashboard/summary"),
        api("/dashboard/alerts"),
        api("/dashboard/activity")
      ]);
      setSummary(nextSummary);
      setAlerts(nextAlerts);
      setActivity(nextActivity);
      setSummaryState("ready");
    } catch (error) {
      setSummaryState("unavailable");
      setMessage(userMessage(error, "Dashboard unavailable."));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const financeOnly = isFinanceOnly(session.user.roles, session.user.permissions);
  const allCards = [
    ["Active students", countMetric(summary?.activeStudents, summaryState)],
    ["Teachers", countMetric(summary?.teachers, summaryState)],
    ["Expected fees", moneyMetric(summary?.expectedFees, summaryState)],
    ["Fees collected", moneyMetric(summary?.collectedFees, summaryState)],
    ["Outstanding fees", moneyMetric(summary?.outstandingFees, summaryState)],
    ["Collection rate", percentMetric(summary?.collectionPercentage, summaryState)],
    ["Teacher attendance today", countMetric(summary?.attendanceToday, summaryState)],
    ["Budget approvals", countMetric(summary?.pendingBudgetApprovals, summaryState)],
    ["Expense approvals", countMetric(summary?.pendingExpenseApprovals, summaryState)],
    ["Sync conflicts", countMetric(summary?.unresolvedSyncConflicts, summaryState)],
    ["Risk alerts", countMetric(summary?.suspiciousFinancialActivities, summaryState)],
    ["Low stock", countMetric(summary?.lowStockItems, summaryState)],
    ["Marks awaiting approval", countMetric(summary?.marksAwaitingApproval, summaryState)],
    ["Published report cards", countMetric(summary?.publishedReportCards, summaryState)],
    ["Active payroll runs", countMetric(summary?.activePayrollRuns, summaryState)],
    ["Failed notifications", countMetric(summary?.failedNotifications, summaryState)],
    ["Portal logins today", countMetric(summary?.portalLoginsToday, summaryState)]
  ];
  const financeCards = [
    ["Expected fees", moneyMetric(summary?.expectedFees, summaryState)],
    ["Fees collected", moneyMetric(summary?.collectedFees, summaryState)],
    ["Outstanding fees", moneyMetric(summary?.outstandingFees, summaryState)],
    ["Collection rate", percentMetric(summary?.collectionPercentage, summaryState)],
    ["Discounts/Waivers", moneyMetric(summary?.discountsWaivers, summaryState)],
    ["Expenses", moneyMetric(summary?.expenses, summaryState)],
    ["Net cash movement", moneyMetric(summary?.netCashMovement, summaryState)],
    ["Budget approvals", countMetric(summary?.pendingBudgetApprovals, summaryState)],
    ["Active payroll runs", countMetric(summary?.activePayrollRuns, summaryState)]
  ];
  const cards = financeOnly ? financeCards : allCards;

  if (teachingWorkspace) {
    return (
      <TeacherWorkspaceDashboard
        workspace={teacherWorkspace}
        state={summaryState}
        online={online}
        pendingCount={pendingCount}
        lastSync={lastSync}
        setActiveView={setActiveView}
        onRefresh={() => void load()}
      />
    );
  }

  return (
    <section className="dashboard-grid">
      {!online && <div className="notice stale">Offline. Figures are from the last synchronized cache where available. Last sync: {lastSync}. Pending local changes: {pendingCount}.</div>}
      <section className="metric-grid wide-panel">
        {cards.map(([label, value]) => <div className={value === "Unavailable" ? "metric muted-metric" : "metric"} key={label}><span>{label}</span><strong>{value}</strong></div>)}
      </section>
      <section className="operation-panel">
        <div className="section-heading"><h3>Finance Overview</h3><button type="button" onClick={() => void load()}>Refresh</button></div>
        <dl className="finance-dl">
          <dt>Discounts/Waivers</dt><dd>{moneyMetric(summary?.discountsWaivers, summaryState)}</dd>
          <dt>Expenses</dt><dd>{moneyMetric(summary?.expenses, summaryState)}</dd>
          <dt>Net cash movement</dt><dd>{moneyMetric(summary?.netCashMovement, summaryState)}</dd>
          <dt>As of</dt><dd>{summary ? new Date(summary.asOf).toLocaleString() : stateLabel(summaryState)}</dd>
        </dl>
      </section>
      {!financeOnly && <section className="operation-panel">
        <div className="section-heading"><h3>Action Alerts</h3><span className="pill">{alerts.length}</span></div>
        <DataTable label="Action alerts" compact><tbody>
          {alerts.map((alert, index) => <tr key={`${alert.type}-${index}`}><td><span className="pill">{alert.type}</span></td><td>{alert.title}</td><td>{alert.severity ?? ""}</td></tr>)}
          {alerts.length === 0 && <tr><td className="empty">No active alerts.</td></tr>}
        </tbody></DataTable>
      </section>}
      {!financeOnly && <section className="operation-panel wide-panel">
        <div className="section-heading"><h3>Recent Activity</h3></div>
        <DataTable label="Recent audit activity">
          <thead><tr><th>Time</th><th>Action</th><th>Entity</th></tr></thead>
          <tbody>
            {activity.map((item) => <tr key={item.id}><td>{new Date(item.createdAt).toLocaleString()}</td><td>{item.action}</td><td>{item.entityType}</td></tr>)}
            {activity.length === 0 && <tr><td colSpan={3} className="empty">No recent activity yet.</td></tr>}
          </tbody>
        </DataTable>
      </section>}
    </section>
  );
}

export function TeacherWorkspaceDashboard({ workspace, state, online, pendingCount, lastSync, setActiveView, onRefresh }: { workspace: TeacherWorkspaceSummary | null; state: MetricState; online: boolean; pendingCount: number; lastSync: string; setActiveView: (view: ActiveView) => void; onRefresh: () => void }) {
  const today = new Date().getDay() || 7;
  const todayLessons = workspace?.timetable.filter((entry) => entry.dayOfWeek === today) ?? [];
  const hasClassPortal = Boolean((workspace?.classTeacherAssignments ?? []).length);
  const cards = [
    ["Class rooms", countMetric(workspace?.classLearners.length, state)],
    ["Assigned subjects", countMetric(workspace?.subjectAssignments.length, state)],
    ["Open assessments", countMetric(workspace?.openAssessments.length, state)],
    ["Today lessons", countMetric(todayLessons.length, state)],
    ["Staff notices", countMetric(workspace?.announcements.length, state)]
  ];
  return (
    <section className="dashboard-grid teacher-dashboard">
      {!online && <div className="notice stale">Offline. Teacher workspace data is from the last available request. Last sync: {lastSync}. Pending local changes: {pendingCount}.</div>}
      <section className="operation-panel wide-panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">My teaching workspace</p>
            <h3>{workspace?.teacher ? `${workspace.teacher.firstName} ${workspace.teacher.lastName}` : "Teacher workspace"}</h3>
            <p className="panel-copy">{hasClassPortal ? "Class portal, assigned learners, subject load, timetable, report preparation, and staff announcements." : "Assigned subjects, timetable, assessments, and staff announcements."}</p>
          </div>
          <div className="row-actions">
            <button type="button" className="ghost" onClick={() => setActiveView("students")} disabled={state === "loading"}>{hasClassPortal ? "Open Class Portal" : "Open Learners"}</button>
            <button type="button" className="ghost" onClick={() => setActiveView("academics")} disabled={state === "loading"}>Enter Marks</button>
            <button type="button" className="ghost" onClick={() => setActiveView("timetable")} disabled={state === "loading"}>Timetable</button>
            <button type="button" onClick={onRefresh}>Refresh</button>
          </div>
        </div>
        <div className="summary-strip">
          {cards.map(([label, value]) => <span key={label}><strong>{value}</strong>{label}</span>)}
        </div>
      </section>

      {hasClassPortal && <section className="operation-panel wide-panel class-portal-panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Class teacher portal</p>
            <h3>{workspace?.classTeacherAssignments.map((assignment) => assignment.label).join(", ")}</h3>
            <p className="panel-copy">Use this area to review your assigned class, check roster readiness, prepare report cards, and follow up on missing academic records.</p>
          </div>
          <div className="row-actions">
            <button type="button" className="ghost" onClick={() => setActiveView("students")}>Review Class List</button>
            <button type="button" onClick={() => setActiveView("academics")}>Prepare Reports</button>
          </div>
        </div>
        <div className="class-portal-strip">
          {(workspace?.classTeacherAssignments ?? []).map((assignment) => (
            <article key={assignment.id}>
              <strong>{assignment.label}</strong>
              <span>{assignment.academicYear} - {assignment.term}</span>
            </article>
          ))}
        </div>
      </section>}

      <section className="operation-panel">
        <div className="section-heading"><h3>Assigned Classes</h3></div>
        <DataTable label="Assigned class learner counts" compact>
          <thead><tr><th>Class</th><th>Active learners</th></tr></thead>
          <tbody>
            {(workspace?.classLearners ?? []).map((row) => <tr key={`${row.classId}-${row.streamId ?? "all"}`}><td>{row.label}</td><td>{row.activeStudents}</td></tr>)}
            {state === "loading" && <tr><td colSpan={2} className="empty">Loading class assignments...</td></tr>}
            {state !== "loading" && (workspace?.classLearners ?? []).length === 0 && <tr><td colSpan={2} className="empty">No class or subject assignments have been linked to this login.</td></tr>}
          </tbody>
        </DataTable>
      </section>

      <section className="operation-panel">
        <div className="section-heading"><h3>Subject Load</h3></div>
        <div className="pill-stack subject-load">
          {(workspace?.subjectAssignments ?? []).map((assignment) => <span className="pill" key={assignment.id}>{assignment.subject} - {assignment.label}</span>)}
          {state !== "loading" && (workspace?.subjectAssignments ?? []).length === 0 && <span className="muted-text">No assigned subjects yet.</span>}
        </div>
      </section>

      <section className="operation-panel wide-panel">
        <div className="section-heading"><h3>Open Assessments</h3></div>
        <DataTable label="Open teacher assessments">
          <thead><tr><th>Assessment</th><th>Subject</th><th>Exam</th><th>Status</th></tr></thead>
          <tbody>
            {(workspace?.openAssessments ?? []).map((assessment) => <tr key={assessment.id} className="clickable-row" tabIndex={0} onClick={() => setActiveView("academics")} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") setActiveView("academics"); }}><td>{assessment.name}</td><td>{assessment.subject}</td><td>{assessment.examination}</td><td><span className="pill">{assessment.status}</span></td></tr>)}
            {state === "loading" && <tr><td colSpan={4} className="empty">Loading assessments...</td></tr>}
            {state !== "loading" && (workspace?.openAssessments ?? []).length === 0 && <tr><td colSpan={4} className="empty">No open assessments need marks entry right now.</td></tr>}
          </tbody>
        </DataTable>
      </section>

      <section className="operation-panel">
        <div className="section-heading"><h3>Today</h3></div>
        <DataTable label="Today timetable" compact>
          <thead><tr><th>Time</th><th>Lesson</th></tr></thead>
          <tbody>
            {todayLessons.map((entry) => <tr key={entry.id}><td>{entry.startsAt}-{entry.endsAt}</td><td>{entry.subject}<br /><small>{entry.class}{entry.room ? `, ${entry.room}` : ""}</small></td></tr>)}
            {state === "loading" && <tr><td colSpan={2} className="empty">Loading timetable...</td></tr>}
            {state !== "loading" && todayLessons.length === 0 && <tr><td colSpan={2} className="empty">No lessons are scheduled for today.</td></tr>}
          </tbody>
        </DataTable>
      </section>

      <section className="operation-panel">
        <div className="section-heading"><h3>Staff Announcements</h3></div>
        <div className="announcement-stack">
          {(workspace?.announcements ?? []).map((announcement) => (
            <article key={announcement.id} className="announcement-card">
              <span className="pill">{announcement.priority}</span>
              <strong>{announcement.title}</strong>
              <p>{announcement.message}</p>
              <small>{dateOnly(announcement.publishAt)}</small>
            </article>
          ))}
          {state !== "loading" && (workspace?.announcements ?? []).length === 0 && <div className="empty">No current staff announcements.</div>}
        </div>
      </section>
    </section>
  );
}
