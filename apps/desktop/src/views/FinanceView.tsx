import React, { useEffect, useState } from "react";
import { PermissionKey, SyncEntityType } from "@aethina/shared-types";
import { apiBaseUrl } from "../config.js";
import { addPendingChange, readLocalExpenses, readLocalPayments, upsertLocalExpense, upsertLocalPayment } from "../offline-store.js";
import { deviceId, type BudgetRecord, type FeeStructureRecord, type FinanceOverview, type InvoiceRecord, type SchoolConfig, type Session, type Student } from "../types.js";
import { asArray, dateOnly, dateToIso, defaultFinanceDueDate, downloadAuthenticatedPdf, financeLabel, financeStatusClass, formatEntityName, isOfflineCaptureError, paymentReversalStatus, positiveNumber, printPage, ugx, uniqueValues } from "../helpers.js";
import { userMessage } from "../ui.js";
import { DataTable, FinanceTable, InvoiceTable } from "../components/DataTable.js";

export function FinanceView({ api, config, students, session, online, refreshOfflineState, setMessage }: { api: (path: string, init?: RequestInit) => Promise<any>; config: SchoolConfig | null; students: Student[]; session: Session; online: boolean; refreshOfflineState: () => Promise<void>; setMessage: (message: string) => void }) {
  const [tab, setTab] = useState<"overview" | "fees" | "invoices" | "payments" | "expenses" | "reports">("overview");
  const [overview, setOverview] = useState<FinanceOverview | null>(null);
  const [fees, setFees] = useState<FeeStructureRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [budgets, setBudgets] = useState<BudgetRecord[]>([]);
  const [localPayments, setLocalPayments] = useState<any[]>([]);
  const [localExpenses, setLocalExpenses] = useState<any[]>([]);
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [invoiceStatus, setInvoiceStatus] = useState("");
  const [lastReceipt, setLastReceipt] = useState<{ receiptNo: string; student: string; amount: number; balance: number } | null>(null);
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [expenseSubmitting, setExpenseSubmitting] = useState(false);
  const [feeForm, setFeeForm] = useState({ classId: "", category: "Tuition", name: "", amount: "", dueDate: defaultFinanceDueDate(config), isMandatory: true });
  const [paymentForm, setPaymentForm] = useState({ invoiceId: "", amount: "", method: "CASH", reference: "", paidAt: new Date().toISOString().slice(0, 10), notes: "" });
  const [expenseForm, setExpenseForm] = useState({ category: "Stationery", department: "Administration", description: "", amount: "", method: "CASH", payee: "", reference: "", budgetId: "", spentAt: new Date().toISOString().slice(0, 10) });

  async function load() {
    const [nextOverview, nextFees, nextInvoices, nextExpenses, nextBudgets, pendingPayments, pendingExpenses] = await Promise.all([
      api("/finance/overview"),
      api("/finance/fee-structures"),
      api("/finance/invoices"),
      api("/finance/expenses"),
      api("/finance/budgets"),
      readLocalPayments(),
      readLocalExpenses()
    ]);
    setOverview(nextOverview);
    setFees(asArray<FeeStructureRecord>(nextFees));
    setInvoices(asArray<InvoiceRecord>(nextInvoices));
    setExpenses(asArray<any>(nextExpenses));
    setBudgets(asArray<BudgetRecord>(nextBudgets));
    setLocalPayments(asArray<any>(pendingPayments));
    setLocalExpenses(asArray<any>(pendingExpenses));
  }

  useEffect(() => {
    void load().catch((error) => setMessage(userMessage(error, "Finance data unavailable.")));
  }, []);

  useEffect(() => {
    if (config) setFeeForm((current) => ({ ...current, classId: current.classId || config.classes[0]?.id || "", dueDate: current.dueDate || defaultFinanceDueDate(config) }));
  }, [config]);

  async function createFee(event: React.FormEvent) {
    event.preventDefault();
    const amount = positiveNumber(feeForm.amount);
    if (!feeForm.classId || !feeForm.name.trim() || amount === null) {
      setMessage("Choose a class, enter a fee name, and use an amount above zero.");
      return;
    }
    try {
      await api("/finance/fee-structures", {
        method: "POST",
        body: JSON.stringify({
          classId: feeForm.classId,
          academicYearId: config?.school.currentAcademicYearId,
          termId: config?.school.currentTermId,
          category: feeForm.category,
          name: feeForm.name,
          amount,
          dueDate: new Date(feeForm.dueDate).toISOString(),
          isMandatory: feeForm.isMandatory,
          isActive: true
        })
      });
      setMessage("Fee structure created.");
      await load();
    } catch (error) {
      setMessage(userMessage(error, "Fee structure could not be created. Check for duplicates and try again."));
    }
  }

  async function generateInvoices() {
    if (!feeForm.classId || !config?.school.currentTermId) {
      setMessage("Choose a class and current term before generating invoices.");
      return;
    }
    try {
      await api("/finance/invoices/generate", { method: "POST", body: JSON.stringify({ termId: config?.school.currentTermId, classId: feeForm.classId, dueDate: new Date(feeForm.dueDate).toISOString() }) });
      setMessage("Invoices generated without duplicating existing invoices.");
      await load();
    } catch (error) {
      setMessage(userMessage(error, "Invoices could not be generated. Confirm the term, class, and fee structures."));
    }
  }

  async function recordPayment(event: React.FormEvent) {
    event.preventDefault();
    if (paymentSubmitting) return;
    const amount = positiveNumber(paymentForm.amount);
    const invoice = invoices.find((item) => item.id === paymentForm.invoiceId);
    if (!invoice || amount === null) {
      setMessage("Choose an invoice and enter a payment amount above zero.");
      return;
    }
    if (amount > Number(invoice.balance)) {
      setMessage("Payment cannot exceed the selected invoice balance.");
      return;
    }
    const payload = {
      id: crypto.randomUUID(),
      invoiceId: paymentForm.invoiceId,
      amount,
      method: paymentForm.method,
      reference: paymentForm.reference || null,
      paidAt: new Date(paymentForm.paidAt).toISOString(),
      notes: paymentForm.notes || null,
      receivedBy: session.user.displayName,
      createdBy: session.user.id
    };
    setPaymentSubmitting(true);
    try {
      if (!online) throw new Error("Offline");
      const result = await api("/finance/payments", { method: "POST", body: JSON.stringify(payload) });
      setLastReceipt({
        receiptNo: result?.receipt?.receiptNo ?? result?.payment?.receiptNo ?? "Receipt generated",
        student: invoice ? `${invoice.student.firstName} ${invoice.student.lastName}` : "Selected student",
        amount,
        balance: Number(result?.remainingBalance ?? Number(invoice.balance) - amount)
      });
      setPaymentForm((current) => ({ ...current, invoiceId: amount >= Number(invoice.balance) ? "" : current.invoiceId, amount: "", reference: "", notes: "" }));
      setMessage("Payment recorded and receipt generated.");
    } catch (error) {
      if (online && !isOfflineCaptureError(error)) {
        setMessage(userMessage(error, "Payment could not be recorded. Please review the invoice, amount, and reference."));
        return;
      }
      const offlineReceiptNo = `OFF-${deviceId.slice(-4)}-${Date.now()}`;
      await upsertLocalPayment({ ...payload, schoolId: session.user.schoolId, deviceId, receiptNo: offlineReceiptNo, syncStatus: "PENDING" });
      await addPendingChange({ id: crypto.randomUUID(), entityType: SyncEntityType.Payment, entityId: payload.id, operation: "CREATE", payload: { ...payload, receiptNo: offlineReceiptNo }, baseVersion: null, createdAt: new Date().toISOString(), retryCount: 0 }, session.user.schoolId, deviceId);
      setLastReceipt({ receiptNo: offlineReceiptNo, student: `${invoice.student.firstName} ${invoice.student.lastName}`, amount, balance: Number(invoice.balance) - amount });
      setPaymentForm((current) => ({ ...current, invoiceId: amount >= Number(invoice.balance) ? "" : current.invoiceId, amount: "", reference: "", notes: "" }));
      setMessage(`Payment saved offline with provisional receipt ${offlineReceiptNo}.`);
    } finally {
      setPaymentSubmitting(false);
    }
    await refreshOfflineState();
    await load().catch(() => undefined);
  }

  async function recordExpense(event: React.FormEvent) {
    event.preventDefault();
    if (expenseSubmitting) return;
    const amount = positiveNumber(expenseForm.amount);
    if (!expenseForm.category.trim() || !expenseForm.description.trim() || amount === null) {
      setMessage("Enter an expense category, description, and amount above zero.");
      return;
    }
    const payload = { ...expenseForm, amount, spentAt: new Date(expenseForm.spentAt).toISOString(), budgetId: expenseForm.budgetId || null, requestedBy: session.user.id, createdBy: session.user.id };
    setExpenseSubmitting(true);
    try {
      if (!online) throw new Error("Offline");
      await api("/finance/expenses", { method: "POST", body: JSON.stringify(payload) });
      setExpenseForm((current) => ({ ...current, description: "", amount: "", payee: "", reference: "" }));
      setMessage("Expense recorded.");
    } catch (error) {
      if (online && !isOfflineCaptureError(error)) {
        setMessage(userMessage(error, "Expense could not be recorded. Please review the amount, budget, and reference."));
        return;
      }
      const id = crypto.randomUUID();
      await upsertLocalExpense({ id, ...payload, schoolId: session.user.schoolId, deviceId, expenseNo: `OFF-EXP-${Date.now()}`, approvalStatus: "PENDING", syncStatus: "PENDING" });
      await addPendingChange({ id: crypto.randomUUID(), entityType: SyncEntityType.Expense, entityId: id, operation: "CREATE", payload, baseVersion: null, createdAt: new Date().toISOString(), retryCount: 0 }, session.user.schoolId, deviceId);
      setExpenseForm((current) => ({ ...current, description: "", amount: "", payee: "", reference: "" }));
      setMessage("Expense saved offline and queued for synchronization.");
    } finally {
      setExpenseSubmitting(false);
    }
    await refreshOfflineState();
    await load().catch(() => undefined);
  }

  async function reprintReceipt(receiptId: string | undefined) {
    if (!receiptId) {
      setMessage("This payment does not have a synchronized receipt yet.");
      return;
    }
    try {
      await api(`/finance/receipts/${receiptId}/reprint`, { method: "POST", body: JSON.stringify({}) });
      setMessage("Receipt marked for reprint. Use Print Receipts for the browser print copy.");
      await load();
    } catch (error) {
      setMessage(userMessage(error, "Receipt could not be marked for reprint."));
    }
  }

  async function requestPaymentReversal(paymentId: string, existingStatus: string) {
    if (existingStatus === "Pending") {
      setMessage("A reversal request is already pending for this payment.");
      return;
    }
    if (existingStatus === "Approved") {
      setMessage("This payment has already been reversed.");
      return;
    }
    const reason = window.prompt("Reason for reversal request");
    if (!reason) return;
    if (reason.trim().length < 10) {
      setMessage("Reversal reason must be at least 10 characters.");
      return;
    }
    try {
      await api("/finance/reversals", { method: "POST", body: JSON.stringify({ paymentId, reason: reason.trim() }) });
      setMessage("Payment reversal request submitted for approval.");
      await load();
    } catch (error) {
      setMessage(userMessage(error, "Payment reversal request could not be submitted."));
    }
  }

  const selectedPaymentInvoice = invoices.find((invoice) => invoice.id === paymentForm.invoiceId);
  const invoiceQuery = invoiceSearch.trim().toLowerCase();
  const filteredInvoices = invoices.filter((invoice) => {
    const haystack = [invoice.invoiceNo, invoice.student.admissionNo, invoice.student.firstName, invoice.student.lastName, invoice.status].join(" ").toLowerCase();
    return (!invoiceQuery || haystack.includes(invoiceQuery)) && (!invoiceStatus || invoice.status === invoiceStatus);
  });
  const overdueInvoices = invoices.filter((invoice) => Number(invoice.balance) > 0 && invoice.dueDate && new Date(invoice.dueDate) < new Date());
  const partialInvoices = invoices.filter((invoice) => Number(invoice.amountPaid) > 0 && Number(invoice.balance) > 0);
  const todayKey = new Date().toISOString().slice(0, 10);
  const allPayments = invoices.flatMap((invoice) => (invoice.payments ?? []).map((payment) => ({ invoice, payment })));
  const collectedToday = allPayments
    .filter(({ payment }) => new Date(payment.paidAt).toISOString().slice(0, 10) === todayKey)
    .reduce((sum, { payment }) => sum + Number(payment.amount), 0);
  const recentPayments = [...allPayments].sort((left, right) => new Date(right.payment.paidAt).getTime() - new Date(left.payment.paidAt).getTime()).slice(0, 6);
  const reminderQueue = [...overdueInvoices].sort((left, right) => Number(right.balance) - Number(left.balance)).slice(0, 8);
  const approvedExpenses = expenses.filter((expense) => financeLabel(expense.approvalStatus).toLowerCase() === "approved");
  const pendingExpenses = expenses.filter((expense) => financeLabel(expense.approvalStatus).toLowerCase() === "pending");
  const approvedExpenseTotal = approvedExpenses.reduce((sum, expense) => sum + Number(expense.amount), 0);
  const paymentRows = invoices.flatMap((invoice) => (invoice.payments ?? []).map((payment) => {
    const reversalStatus = paymentReversalStatus(payment.reversals);
    const receiptId = payment.receipt?.id;
    return [
      payment.receipt?.receiptNo ?? payment.receiptNo ?? "Pending receipt",
      invoice.invoiceNo,
      `${invoice.student.firstName} ${invoice.student.lastName}`,
      ugx(payment.amount),
      financeLabel(payment.method),
      dateOnly(payment.paidAt),
      <span className={financeStatusClass(reversalStatus)}>{reversalStatus}</span>,
      <div className="row-actions" key={`${payment.id}-actions`}>
        <button type="button" className="ghost" disabled={!receiptId} onClick={() => receiptId && void downloadAuthenticatedPdf(apiBaseUrl, `/finance/receipts/${receiptId}/pdf`, session.accessToken, `${payment.receipt?.receiptNo ?? receiptId}.pdf`).catch((error) => setMessage(userMessage(error, "Could not download receipt PDF.")))}>PDF</button>
        <button type="button" className="ghost" disabled={!receiptId} onClick={() => void reprintReceipt(receiptId)}>Reprint</button>
        <button type="button" className="ghost" disabled={reversalStatus !== "Valid"} onClick={() => void requestPaymentReversal(payment.id, reversalStatus)}>Reverse</button>
      </div>
    ];
  }));
  const expenseRows = expenses.map((expense) => [
    expense.expenseNo ?? "Pending number",
    expense.category,
    expense.department ?? "Unassigned",
    ugx(expense.amount),
    financeLabel(expense.approvalStatus)
  ]);
  const canCreateFee = Boolean(feeForm.classId && feeForm.name.trim() && positiveNumber(feeForm.amount));
  const canRecordPayment = Boolean(!paymentSubmitting && selectedPaymentInvoice && positiveNumber(paymentForm.amount) && Number(paymentForm.amount) <= Number(selectedPaymentInvoice.balance));
  const canRecordExpense = Boolean(!expenseSubmitting && expenseForm.category.trim() && expenseForm.description.trim() && positiveNumber(expenseForm.amount));
  const financeHealth = overview ? [
    { label: "Collected today", value: ugx(collectedToday), tone: "good" },
    { label: "Collection rate", value: `${overview.collectionPercentage ?? 0}%`, tone: Number(overview.collectionPercentage ?? 0) >= 80 ? "good" : "watch" },
    { label: "Overdue invoices", value: String(overdueInvoices.length), tone: overdueInvoices.length ? "watch" : "good" },
    { label: "Offline queue", value: String(localPayments.length + localExpenses.length), tone: localPayments.length + localExpenses.length ? "watch" : "good" }
  ] : [];
  const selectedStudentName = selectedPaymentInvoice ? `${selectedPaymentInvoice.student.firstName} ${selectedPaymentInvoice.student.lastName}` : "";
  const selectedBalance = selectedPaymentInvoice ? Number(selectedPaymentInvoice.balance) : 0;

  return (
    <section className="operations-grid finance-layout">
      <div className="print-only wide-panel">
        <h2>{config?.school.name ?? "Aethina School Management System"} Finance Output</h2>
        <p>Generated {new Date().toLocaleString()} by {session.user.displayName}</p>
      </div>
      <section className="finance-command-panel wide-panel">
        <div>
          <p className="eyebrow">Finance office</p>
          <h3>Bursar Collection Desk</h3>
          <p>Record fees, issue receipts, track outstanding balances, and keep expenses ready for review.</p>
        </div>
        <div className="finance-command-cards">
          <span><strong>{invoices.length}</strong>Total invoices</span>
          <span><strong>{overdueInvoices.length}</strong>Overdue</span>
          <span><strong>{partialInvoices.length}</strong>Partial payments</span>
          {financeHealth.map((item) => <span key={item.label} className={item.tone === "watch" ? "finance-watch" : "finance-good"}><strong>{item.value}</strong>{item.label}</span>)}
        </div>
      </section>
      <div className="tabs wide-panel">
        {["overview", "fees", "invoices", "payments", "expenses", "reports"].map((item) => <button key={item} className={tab === item ? "active" : "ghost"} type="button" onClick={() => setTab(item as typeof tab)}>{formatEntityName(item)}</button>)}
      </div>
      {tab === "overview" && <>
      <section className="metric-grid wide-panel">
        <div className="section-heading print-span"><h3>Essential Financial Summary</h3><button type="button" className="ghost no-print" onClick={printPage}>Print</button></div>
        <div className="metric"><span>Expected</span><strong>{ugx(overview?.expectedFees)}</strong></div>
        <div className="metric"><span>Collected</span><strong>{ugx(overview?.collectedFees)}</strong></div>
        <div className="metric"><span>Collected today</span><strong>{ugx(collectedToday)}</strong></div>
        <div className="metric"><span>Outstanding</span><strong>{ugx(overview?.outstandingFees)}</strong></div>
        <div className="metric"><span>Collection</span><strong>{overview?.collectionPercentage ?? 0}%</strong></div>
        <div className="metric"><span>Discounts</span><strong>{ugx(overview?.discounts)}</strong></div>
        <div className="metric"><span>Expenses</span><strong>{ugx(overview?.expenses)}</strong></div>
        <div className="metric"><span>Net cash movement</span><strong>{ugx(overview?.netCashMovement)}</strong></div>
      </section>
      <section className="finance-ops-grid wide-panel">
        <article className="operation-panel">
          <div className="section-heading"><h3>Bursar Priority Queue</h3><button type="button" className="ghost" onClick={() => setTab("payments")}>Record Payment</button></div>
          <div className="finance-action-list">
            <button type="button" onClick={() => setTab("invoices")}><strong>{overdueInvoices.length}</strong><span>overdue invoices need reminder follow-up.</span></button>
            <button type="button" onClick={() => setTab("payments")}><strong>{partialInvoices.length}</strong><span>part-paid accounts are still carrying balances.</span></button>
            <button type="button" onClick={() => setTab("expenses")}><strong>{pendingExpenses.length}</strong><span>expense records are awaiting approval or review.</span></button>
            <button type="button" onClick={() => setTab("reports")}><strong>{ugx(Math.max((overview?.collectedFees ?? 0) - approvedExpenseTotal, 0))}</strong><span>current approved cash surplus after expenses.</span></button>
          </div>
        </article>
        <article className="operation-panel">
          <div className="section-heading"><h3>Recent Payments</h3><button type="button" className="ghost" onClick={() => setTab("payments")}>Open</button></div>
          <FinanceTable
            compact
            headings={["Receipt", "Student", "Amount", "Paid"]}
            rows={recentPayments.map(({ invoice, payment }) => [
              payment.receipt?.receiptNo ?? payment.receiptNo ?? "Pending receipt",
              `${invoice.student.firstName} ${invoice.student.lastName}`,
              ugx(payment.amount),
              dateOnly(payment.paidAt)
            ])}
          />
        </article>
      </section>
      </>}
      {tab === "fees" && <section className="operation-panel wide-panel">
        <div className="section-heading"><h3>Fee Structures</h3><button type="button" onClick={generateInvoices} disabled={!feeForm.classId}>Generate Invoices</button></div>
        <form className="inline-form" onSubmit={(event) => void createFee(event)}>
          <select value={feeForm.classId} onChange={(event) => setFeeForm({ ...feeForm, classId: event.target.value })}>{config?.classes.map((klass) => <option key={klass.id} value={klass.id}>{klass.name}</option>)}</select>
          <input placeholder="Category" value={feeForm.category} onChange={(event) => setFeeForm({ ...feeForm, category: event.target.value })} />
          <input placeholder="Fee name" value={feeForm.name} onChange={(event) => setFeeForm({ ...feeForm, name: event.target.value })} required />
          <input type="number" min="1" step="1" placeholder="Amount" value={feeForm.amount} onChange={(event) => setFeeForm({ ...feeForm, amount: event.target.value })} required />
          <input type="date" value={feeForm.dueDate} onChange={(event) => setFeeForm({ ...feeForm, dueDate: event.target.value })} />
          <button type="submit" disabled={!canCreateFee}>Add Fee</button>
        </form>
        <FinanceTable rows={fees.map((fee) => [fee.class?.name ?? "-", fee.category, fee.name, ugx(fee.amount), fee.isActive ? "Active" : "Inactive"])} headings={["Class", "Category", "Name", "Amount", "Status"]} />
      </section>}
      {tab === "invoices" && <section className="operation-panel wide-panel">
        <div className="section-heading"><h3>Student Invoices / Fee Statements</h3><button type="button" className="ghost no-print" onClick={printPage}>Print Statement</button></div>
        <div className="finance-filter-bar no-print">
          <label>Search invoice or student<input value={invoiceSearch} onChange={(event) => setInvoiceSearch(event.target.value)} placeholder="Admission, invoice, or name" /></label>
          <label>Status<select value={invoiceStatus} onChange={(event) => setInvoiceStatus(event.target.value)}><option value="">All statuses</option>{uniqueValues(invoices.map((invoice) => invoice.status)).map((status) => <option key={status} value={status}>{financeLabel(status)}</option>)}</select></label>
          <span className="pill">{filteredInvoices.length} shown</span>
        </div>
        <InvoiceTable invoices={filteredInvoices} />
      </section>}
      {tab === "payments" && <section className="operation-panel wide-panel">
        <div className="section-heading"><h3>Record Payment</h3><div className="row-actions"><button type="button" className="ghost no-print" onClick={printPage}>Print Receipts</button><span className="pill">{localPayments.length} offline pending</span></div></div>
        {selectedPaymentInvoice ? (
          <div className="selected-invoice-panel">
            <span><strong>{selectedPaymentInvoice.invoiceNo}</strong>{selectedStudentName}</span>
            <span><strong>{ugx(selectedPaymentInvoice.amount)}</strong>Expected</span>
            <span><strong>{ugx(selectedPaymentInvoice.amountPaid)}</strong>Already paid</span>
            <span><strong>{ugx(selectedPaymentInvoice.balance)}</strong>Outstanding</span>
          </div>
        ) : (
          <p className="panel-copy">Choose an issued or partially paid invoice before recording money received.</p>
        )}
        <form className="inline-form finance-payment-form" onSubmit={(event) => void recordPayment(event)}>
          <label>Invoice<select value={paymentForm.invoiceId} onChange={(event) => setPaymentForm({ ...paymentForm, invoiceId: event.target.value })}><option value="">Select invoice</option>{invoices.filter((invoice) => Number(invoice.balance) > 0).map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.invoiceNo} - {invoice.student.firstName} {invoice.student.lastName} - {ugx(invoice.balance)}</option>)}</select></label>
          <label>Amount<input type="number" min="1" max={selectedPaymentInvoice ? Number(selectedPaymentInvoice.balance) : undefined} step="1" placeholder="Amount received" value={paymentForm.amount} onChange={(event) => setPaymentForm({ ...paymentForm, amount: event.target.value })} required /></label>
          <label>Method<select value={paymentForm.method} onChange={(event) => setPaymentForm({ ...paymentForm, method: event.target.value })}>{["CASH", "MOBILE_MONEY", "BANK_TRANSFER", "BANK_DEPOSIT", "CHEQUE", "ONLINE_PAYMENT", "OTHER"].map((method) => <option key={method} value={method}>{financeLabel(method)}</option>)}</select></label>
          <label>Reference<input placeholder="Receipt, cheque, bank or mobile money ref" value={paymentForm.reference} onChange={(event) => setPaymentForm({ ...paymentForm, reference: event.target.value })} /></label>
          <label>Date received<input type="date" value={paymentForm.paidAt} onChange={(event) => setPaymentForm({ ...paymentForm, paidAt: event.target.value })} /></label>
          <button type="button" className="ghost" disabled={!selectedPaymentInvoice || paymentSubmitting} onClick={() => setPaymentForm({ ...paymentForm, amount: selectedBalance ? String(selectedBalance) : "" })}>Full Balance</button>
          <button type="submit" disabled={!canRecordPayment}>{paymentSubmitting ? "Recording..." : "Record"}</button>
        </form>
        {lastReceipt && <div className="receipt-result"><strong>{lastReceipt.receiptNo}</strong><span>{lastReceipt.student} paid {ugx(lastReceipt.amount)}. Remaining balance: {ugx(lastReceipt.balance)}.</span><button type="button" className="ghost no-print" onClick={printPage}>Print Receipt</button></div>}
        <FinanceTable rows={paymentRows} headings={["Receipt", "Invoice", "Student", "Amount", "Method", "Paid", "Reversal", "Actions"]} />
      </section>}
      {tab === "expenses" && <section className="operation-panel wide-panel">
        <div className="section-heading"><h3>Expenses</h3><span className="pill">{localExpenses.length} offline pending</span></div>
        <form className="inline-form finance-expense-form" onSubmit={(event) => void recordExpense(event)}>
          <label>Category<input placeholder="Category" value={expenseForm.category} onChange={(event) => setExpenseForm({ ...expenseForm, category: event.target.value })} required /></label>
          <label>Department<input placeholder="Department" value={expenseForm.department} onChange={(event) => setExpenseForm({ ...expenseForm, department: event.target.value })} /></label>
          <label>Description<input placeholder="What was paid for?" value={expenseForm.description} onChange={(event) => setExpenseForm({ ...expenseForm, description: event.target.value })} required /></label>
          <label>Amount<input type="number" min="1" step="1" placeholder="UGX amount" value={expenseForm.amount} onChange={(event) => setExpenseForm({ ...expenseForm, amount: event.target.value })} required /></label>
          <label>Budget<select value={expenseForm.budgetId} onChange={(event) => setExpenseForm({ ...expenseForm, budgetId: event.target.value })}><option value="">No budget linked</option>{budgets.map((budget) => <option key={budget.id} value={budget.id}>{budget.name} - {budget.department} ({ugx(Number(budget.amount) - Number(budget.spentAmount))} left)</option>)}</select></label>
          <label>Method<select value={expenseForm.method} onChange={(event) => setExpenseForm({ ...expenseForm, method: event.target.value })}>{["CASH", "MOBILE_MONEY", "BANK_TRANSFER", "BANK_DEPOSIT", "CHEQUE", "ONLINE_PAYMENT", "OTHER"].map((method) => <option key={method} value={method}>{financeLabel(method)}</option>)}</select></label>
          <label>Reference<input placeholder="Voucher, receipt, bank or mobile money ref" value={expenseForm.reference} onChange={(event) => setExpenseForm({ ...expenseForm, reference: event.target.value })} /></label>
          <label>Date spent<input type="date" value={expenseForm.spentAt} onChange={(event) => setExpenseForm({ ...expenseForm, spentAt: event.target.value })} /></label>
          <label>Payee<input placeholder="Supplier or staff member" value={expenseForm.payee} onChange={(event) => setExpenseForm({ ...expenseForm, payee: event.target.value })} /></label>
          <button type="submit" disabled={!canRecordExpense}>{expenseSubmitting ? "Recording..." : "Record"}</button>
        </form>
        <FinanceTable rows={expenseRows} headings={["No.", "Category", "Department", "Amount", "Status"]} />
      </section>}
      {tab === "reports" && <section className="operation-panel wide-panel">
        <div className="section-heading"><h3>Finance Reports</h3><button type="button" className="ghost no-print" onClick={printPage}>Print Summary</button></div>
        <div className="finance-report-grid">
          <div className="metric"><span>Approved expenses</span><strong>{ugx(approvedExpenseTotal)}</strong></div>
          <div className="metric"><span>Pending expenses</span><strong>{String(pendingExpenses.length)}</strong></div>
          <div className="metric"><span>Reminder queue</span><strong>{String(reminderQueue.length)}</strong></div>
          <div className="metric"><span>Offline finance queue</span><strong>{String(localPayments.length + localExpenses.length)}</strong></div>
        </div>
        <div className="section-heading"><h4>Fee Statement</h4><span className="pill">{filteredInvoices.length} invoices</span></div>
        <FinanceTable rows={filteredInvoices.map((invoice) => [invoice.student.admissionNo, `${invoice.student.firstName} ${invoice.student.lastName}`, ugx(invoice.amount), ugx(invoice.amountPaid), ugx(invoice.balance), financeLabel(invoice.status)])} headings={["Admission", "Student", "Expected", "Paid", "Balance", "Status"]} />
        <div className="section-heading"><h4>Reminder Queue</h4><span className="pill">{reminderQueue.length} priority accounts</span></div>
        <FinanceTable rows={reminderQueue.map((invoice) => [
          invoice.student.admissionNo,
          `${invoice.student.firstName} ${invoice.student.lastName}`,
          invoice.student.currentClass?.name ?? "Class not assigned",
          dateOnly(invoice.dueDate),
          ugx(invoice.balance),
          "Send fee reminder / follow up"
        ])} headings={["Admission", "Student", "Class", "Due", "Balance", "Next action"]} />
      </section>}
    </section>
  );
}

export function BudgetsView({ api, config, session, online, refreshOfflineState, setMessage }: { api: (path: string, init?: RequestInit) => Promise<any>; config: SchoolConfig | null; session: Session; online: boolean; refreshOfflineState: () => Promise<void>; setMessage: (message: string) => void }) {
  const [budgets, setBudgets] = useState<BudgetRecord[]>([]);
  const [form, setForm] = useState({ name: "", department: "Administration", category: "Operations", amount: "", warningThreshold: "80", hardCap: true, year: "2026" });
  const [request, setRequest] = useState({ budgetId: "", amount: "", reason: "" });
  async function load() {
    const rows = await api("/finance/budgets");
    const nextRows = asArray<BudgetRecord>(rows);
    setBudgets(nextRows);
    setRequest((current) => ({ ...current, budgetId: current.budgetId || nextRows[0]?.id || "" }));
  }
  useEffect(() => { void load().catch((error) => setMessage(userMessage(error, "Budgets unavailable."))); }, []);
  async function createBudget(event: React.FormEvent) {
    event.preventDefault();
    const amount = positiveNumber(form.amount);
    const warningThreshold = Number(form.warningThreshold);
    const year = Number(form.year);
    if (!form.name.trim() || !form.department.trim() || !form.category.trim() || amount === null || !Number.isInteger(warningThreshold) || warningThreshold < 1 || warningThreshold > 100 || !Number.isInteger(year)) {
      setMessage("Complete the budget name, department, category, amount, year, and warning threshold.");
      return;
    }
    await api("/finance/budgets", { method: "POST", body: JSON.stringify({ ...form, amount, warningThreshold, year, academicYearId: config?.school.currentAcademicYearId, termId: config?.school.currentTermId }) });
    setMessage("Budget created.");
    await load();
  }
  async function submitRequest(event: React.FormEvent) {
    event.preventDefault();
    const amount = positiveNumber(request.amount);
    if (!request.budgetId || amount === null || request.reason.trim().length < 10) {
      setMessage("Choose a budget, enter an amount above zero, and give a reason of at least 10 characters.");
      return;
    }
    const payload = { budgetId: request.budgetId, amount, reason: request.reason, requestedBy: session.user.id };
    if (!online) {
      await addPendingChange({ id: crypto.randomUUID(), entityType: SyncEntityType.BudgetRequest, entityId: crypto.randomUUID(), operation: "CREATE", payload, baseVersion: null, createdAt: new Date().toISOString(), retryCount: 0 }, session.user.schoolId, deviceId);
      await refreshOfflineState();
      setMessage("Budget request saved offline and queued.");
      return;
    }
    await api("/finance/budget-requests", { method: "POST", body: JSON.stringify(payload) });
    setMessage("Budget request submitted.");
    await load();
  }
  const canCreateBudget = Boolean(form.name.trim() && form.department.trim() && form.category.trim() && positiveNumber(form.amount));
  const canSubmitBudgetRequest = Boolean(request.budgetId && positiveNumber(request.amount) && request.reason.trim().length >= 10);

  return (
    <section className="operations-grid">
      <section className="operation-panel wide-panel">
        <div className="section-heading"><h3>Budget Utilization</h3><button type="button" onClick={() => void load()}>Refresh</button></div>
        <FinanceTable rows={budgets.map((budget) => {
          const amount = Number(budget.amount);
          const spent = Number(budget.spentAmount);
          return [budget.name, budget.department, budget.category, ugx(amount), ugx(spent), ugx(amount - spent), amount ? `${Math.round((spent / amount) * 100)}%` : "0%", budget.approvalStatus];
        })} headings={["Budget", "Department", "Category", "Allocated", "Spent", "Remaining", "Used", "Status"]} />
      </section>
      <form className="operation-panel panel-form" onSubmit={(event) => void createBudget(event)}>
        <div className="section-heading"><h3>Create Budget</h3><button type="submit" disabled={!canCreateBudget}>Save</button></div>
        <input placeholder="Budget name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
        <input placeholder="Department" value={form.department} onChange={(event) => setForm({ ...form, department: event.target.value })} required />
        <input placeholder="Category" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} required />
        <input type="number" min="1" step="1" placeholder="Amount" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} required />
      </form>
      <form className="operation-panel panel-form" onSubmit={(event) => void submitRequest(event)}>
        <div className="section-heading"><h3>Budget Request</h3><button type="submit" disabled={!canSubmitBudgetRequest}>Submit</button></div>
        <select value={request.budgetId} onChange={(event) => setRequest({ ...request, budgetId: event.target.value })}>{budgets.map((budget) => <option key={budget.id} value={budget.id}>{budget.name}</option>)}</select>
        <input type="number" min="1" step="1" placeholder="Amount" value={request.amount} onChange={(event) => setRequest({ ...request, amount: event.target.value })} required />
        <textarea placeholder="Reason" value={request.reason} onChange={(event) => setRequest({ ...request, reason: event.target.value })} required />
      </form>
    </section>
  );
}
