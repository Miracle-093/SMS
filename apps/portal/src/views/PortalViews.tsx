import React from "react";
import type { PortalHome, StudentIdentity } from "../types.js";
import { dateLabel, dayLabel, groupBy, isoDateTime, paymentReversalStatus, portalStatusClass, printPage, subjectName, timeRange, title, titleCase, ugx } from "../helpers.js";
import { EmptyState, LoadingState } from "../ui.js";
import { DataTable, Metric, paymentStatusLabel, PrintHeader, SectionTitle } from "../components/PortalComponents.js";

export function HomeView({ home }: { home: PortalHome | null }) {
  if (!home) return <LoadingState title="Loading portal dashboard" />;
  const firstTimetable = home.timetable[0];
  const latestStatus = home.latestReport?.status ? titleCase(String(home.latestReport.status)) : "Not published";
  return (
    <>
      <header className="home-hero">
        <div>
          <p className="eyebrow">{home.student.admissionNo}</p>
          <h2>{home.student.firstName} {home.student.lastName}</h2>
          <p>{[home.student.currentClass?.name, home.student.currentStream?.name].filter(Boolean).join(" ") || "Class details not assigned"}</p>
          <div className="student-chips">
            <span>{home.student.currentClass?.name ?? "Class pending"}</span>
            <span>{home.student.currentStream?.name ?? "Stream pending"}</span>
            <span>Student Portal</span>
          </div>
        </div>
        <div className={home.finance.balance > 0 ? "hero-panel owing" : "hero-panel settled"}>
          <span>Fee balance</span>
          <strong>{ugx(home.finance.balance)}</strong>
          <small>{home.finance.balance > 0 ? `${ugx(home.finance.paid)} paid so far` : "Fees currently settled"}</small>
        </div>
      </header>
      <section className="stats">
        <Metric label="Fee balance" value={ugx(home.finance.balance)} danger={home.finance.balance > 0} />
        <Metric label="Amount paid" value={ugx(home.finance.paid)} />
        <Metric label="Latest result" value={home.latestReport ? `${home.latestReport.grade} - ${home.latestReport.averageScore}` : "Pending"} />
      </section>
      <section className="dashboard-grid">
        <article className="panel">
          <p className="eyebrow">Latest report</p>
          <h3>{home.latestReport ? `Grade ${home.latestReport.grade}` : "No report published yet"}</h3>
          <dl className="detail-list">
            <div><dt>Average</dt><dd>{home.latestReport?.averageScore ?? "N/A"}</dd></div>
            <div><dt>Status</dt><dd>{latestStatus}</dd></div>
          </dl>
        </article>
        <article className="panel">
          <p className="eyebrow">Upcoming timetable</p>
          <h3>{firstTimetable ? `${subjectName(firstTimetable)}, Period ${firstTimetable.periodNumber}` : "No timetable published"}</h3>
          <p>{firstTimetable ? `${dayLabel(firstTimetable.dayOfWeek)} at ${timeRange(firstTimetable)}${firstTimetable.room ? ` in ${firstTimetable.room}` : ""}` : "The school has not published timetable entries for this class yet."}</p>
        </article>
      </section>
      <section className="split">
        <FeedView title="Announcements" rows={home.announcements.slice(0, 3)} kind="announcements" compact />
        <FeedView title="Notifications" rows={home.notifications.slice(0, 3)} kind="notifications" compact />
      </section>
    </>
  );
}

export function AcademicsView({ data, student }: { data: any; student?: StudentIdentity }) {
  const marks = data?.marks ?? [];
  const cards = data?.reportCards ?? [];
  const marksByAssessment = groupBy(marks, (mark: any) => mark.assessment?.examination?.name ?? mark.assessment?.name ?? "Published marks");
  if (!data) return <LoadingState title="Loading academics" />;
  return (
    <>
      <SectionTitle eyebrow="Uganda grading" title="Academics" helper="Published marks and report cards use D1-F9 grade boundaries." action={<button type="button" className="ghost no-print" onClick={printPage}>Print</button>} />
      <PrintHeader title="Academic Results / Report Card" student={student} />
      <section className="panel grading-panel">
        <h3>Grading guide</h3>
        <p>Uganda grades run from D1 as the strongest performance through F9. A higher score usually maps to a lower grade number.</p>
        <div className="grade-scale" aria-label="Uganda grading scale">
          {["D1", "D2", "C3", "C4", "C5", "C6", "P7", "P8", "F9"].map((grade) => <span key={grade}>{grade}</span>)}
        </div>
      </section>
      <section className="stack">
        <SectionTitle eyebrow="Marks" title="Published marks" helper="Grouped by assessment so each result is easier to scan." />
        {marks.length === 0 ? <EmptyState title="No published marks yet" helper="Marks will appear here after teachers publish them to the portal." /> : Object.entries(marksByAssessment).map(([assessment, rows]) => (
          <article className="panel" key={assessment}>
            <h3>{assessment}</h3>
            <DataTable
              caption={assessment}
              columns={[
                { heading: "Subject", render: (mark: any) => mark.subject?.name ?? "Subject" },
                { heading: "Score", align: "right", render: (mark: any) => mark.score },
                { heading: "Grade", render: (mark: any) => mark.grade ?? "N/A" }
              ]}
              empty="No published marks yet."
              rows={rows as any[]}
            />
          </article>
        ))}
      </section>
      <section className="stack">
        <SectionTitle eyebrow="Reports" title="Report cards" helper="Official published summaries for printing or review." />
        {cards.length === 0 ? <EmptyState title="No report cards published yet" helper="Published report cards will appear here when the school releases them." /> : (
          <div className="card-grid">
            {cards.map((card: any) => (
              <article className="result-card" key={card.id}>
                <span>{dateLabel(card.generatedAt)}</span>
                <strong>Grade {card.grade ?? "N/A"}</strong>
                <p>Average {Number(card.averageScore ?? 0).toFixed(0)}</p>
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

export function FinanceView({ data, student }: { data: any; student?: StudentIdentity }) {
  if (!data) return <LoadingState title="Loading finance" />;
  const summary = data.summary ?? { expected: 0, paid: 0, balance: 0 };
  const invoices = data.invoices ?? [];
  const payments = invoices.flatMap((invoice: any) => (invoice.payments ?? []).map((payment: any) => ({ ...payment, invoiceNo: invoice.invoiceNo })));
  const latestInvoice = invoices[0];
  return (
    <>
      <SectionTitle eyebrow="Term billing" title="Finance" helper="Track issued invoices, payments received, and outstanding balances." action={<button type="button" className="ghost no-print" onClick={printPage}>Print</button>} />
      <PrintHeader title="Student Invoice / Fee Statement" student={student} />
      <section className="stats">
        <Metric label="Expected" value={ugx(summary.expected)} />
        <Metric label="Paid" value={ugx(summary.paid)} />
        <Metric label="Balance" value={ugx(summary.balance)} danger={summary.balance > 0} />
      </section>
      <section className="finance-overview">
        <article className="panel">
          <p className="eyebrow">Statement summary</p>
          <h3>{summary.balance > 0 ? "Outstanding balance" : "No outstanding balance"}</h3>
          <p>{summary.balance > 0 ? `${ugx(summary.balance)} remains after ${ugx(summary.paid)} in payments.` : `${ugx(summary.paid)} has been recorded against issued invoices.`}</p>
        </article>
        <article className="panel">
          <p className="eyebrow">Latest invoice</p>
          <h3>{latestInvoice ? latestInvoice.invoiceNo : "No invoice issued"}</h3>
          <p>{latestInvoice ? `${titleCase(String(latestInvoice.status ?? "issued"))}: ${ugx(latestInvoice.balance)} balance due by ${dateLabel(latestInvoice.dueDate)}.` : "Invoices will appear here after the bursar posts term fees."}</p>
        </article>
        <article className="panel">
          <p className="eyebrow">Payment history</p>
          <h3>{payments.length ? `${payments.length} recorded payment${payments.length === 1 ? "" : "s"}` : "No payments recorded"}</h3>
          <p>{payments[0] ? `Latest receipt ${payments[0].receiptNo ?? payments[0].receipt?.receiptNo ?? "N/A"} for ${ugx(payments[0].amount)}.` : "Payments will appear here after the bursar posts them."}</p>
        </article>
      </section>
      <DataTable
        caption="Fee statement"
        columns={[
          { heading: "Invoice", render: (invoice: any) => invoice.invoiceNo },
          { heading: "Issued", render: (invoice: any) => dateLabel(invoice.invoiceDate) },
          { heading: "Due", render: (invoice: any) => dateLabel(invoice.dueDate) },
          { heading: "Status", render: (invoice: any) => <span className={portalStatusClass(invoice.status)}>{title(String(invoice.status ?? "pending").toLowerCase())}</span> },
          { heading: "Expected", align: "right", render: (invoice: any) => ugx(invoice.amount) },
          { heading: "Paid", align: "right", render: (invoice: any) => ugx(invoice.amountPaid) },
          { heading: "Balance", align: "right", render: (invoice: any) => ugx(invoice.balance) }
        ]}
        empty="No invoices have been issued yet."
        rows={invoices}
      />
      <DataTable
        caption="Payment history"
        columns={[
          { heading: "Receipt", render: (payment: any) => payment.receiptNo ?? payment.receipt?.receiptNo ?? "Receipt" },
          { heading: "Invoice", render: (payment: any) => payment.invoiceNo ?? "N/A" },
          { heading: "Date", render: (payment: any) => dateLabel(payment.paidAt) },
          { heading: "Method", render: (payment: any) => titleCase(String(payment.method ?? "payment")) },
          { heading: "Status", render: (payment: any) => paymentStatusLabel(payment.reversals) },
          { heading: "Amount", align: "right", render: (payment: any) => ugx(payment.amount) }
        ]}
        empty="No payments have been recorded yet."
        rows={payments}
      />
    </>
  );
}

export function TimetableView({ rows }: { rows: any[] }) {
  const grouped = groupBy(rows, (row) => dayLabel(row.dayOfWeek));
  return (
    <section>
      <SectionTitle eyebrow="Class schedule" title="Timetable" helper="Periods are grouped by school day for quicker scanning." />
      {rows.length === 0 ? <EmptyState title="No timetable published yet" helper="The timetable will appear here once the school publishes class periods." /> : (
        <div className="timetable-grid">
          {Object.entries(grouped).map(([day, dayRows]) => (
            <article className="panel timetable-day" key={day}>
              <h3>{day}</h3>
              <ol>
                {(dayRows as any[]).map((row) => (
                  <li key={row.id}>
                    <span>Period {row.periodNumber}</span>
                    <strong>{subjectName(row)}</strong>
                    <small>{timeRange(row)}</small>
                    {row.teacher && <small>{row.teacher.firstName} {row.teacher.lastName}</small>}
                    {row.room && <small>{row.room}</small>}
                  </li>
                ))}
              </ol>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export function MoreView({ setActive, logout, unread }: { setActive: (view: string) => void; logout: () => void; unread: number }) {
  return (
    <section>
      <h2>More</h2>
      <div className="more-grid">
        <button type="button" onClick={() => setActive("announcements")}>Announcements</button>
        <button type="button" onClick={() => setActive("notifications")}>Notifications{unread ? ` (${unread})` : ""}</button>
        <button type="button" onClick={logout}>Logout</button>
      </div>
    </section>
  );
}

export function ListView({ title, rows }: { title: string; rows: any[] }) {
  return (
    <section>
      <SectionTitle eyebrow="Satelite Secondary" title={title} />
      <div className="list">
        {rows.length === 0 && <EmptyState />}
        {rows.map((row) => <article key={row.id}><strong>{row.title}</strong><p>{row.message ?? row.body}</p></article>)}
      </div>
    </section>
  );
}

export function FeedView({ title, rows, kind, compact, onMarkRead }: { title: string; rows: any[]; kind: "announcements" | "notifications"; compact?: boolean; onMarkRead?: (id: string) => void }) {
  const emptyTitle = kind === "announcements" ? "No announcements published" : "No notifications yet";
  const emptyHelper = kind === "announcements" ? "School announcements will appear here when they are published for portal users." : "Personal and school notifications will appear here when available.";
  return (
    <section className={compact ? "feed-section compact" : "feed-section"}>
      <SectionTitle eyebrow={kind === "announcements" ? "School updates" : "Portal inbox"} title={title} />
      <div className="feed-list">
        {rows.length === 0 && <EmptyState title={emptyTitle} helper={emptyHelper} />}
        {rows.map((row) => (
          <article key={row.id} className={kind === "notifications" && !row.readAt ? "unread" : undefined}>
            <div>
              <span>{kind === "announcements" ? titleCase(row.priority ?? "normal") : row.readAt ? "Read" : "Unread"}</span>
              <time dateTime={isoDateTime(row.publishAt ?? row.createdAt)}>{dateLabel(row.publishAt ?? row.createdAt)}</time>
            </div>
            <strong>{row.title}</strong>
            <p>{row.message ?? row.body}</p>
            {kind === "notifications" && row.canMarkRead !== false && !row.readAt && onMarkRead && <button type="button" className="ghost mark-read" onClick={() => onMarkRead(row.id)}>Mark as read</button>}
          </article>
        ))}
      </div>
    </section>
  );
}
