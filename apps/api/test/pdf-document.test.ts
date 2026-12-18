import { describe, expect, it } from "vitest";
import { PdfDocumentService } from "../src/pdf/pdf-document.service.js";

describe("PdfDocumentService", () => {
  const service = new PdfDocumentService();

  it("renders a valid PDF 1.4 buffer for official fee payment receipts", () => {
    const buffer = service.renderReceiptPdf({
      schoolName: "Satelite Secondary School",
      schoolAddress: "Kampala, Uganda",
      schoolPhone: "+256 700 000 000",
      receiptNo: "RCT-2026-00042",
      paidAt: "2026-09-12T08:30:00.000Z",
      studentName: "Amina Kato (S1)",
      admissionNo: "SAT-S1-001",
      className: "Senior One",
      invoiceNo: "INV-2026-00010",
      paymentMethod: "MOBILE_MONEY",
      reference: "MM-992211",
      amount: 350000,
      invoiceTotal: 500000,
      invoicePaid: 350000,
      invoiceBalance: 150000,
      receivedBy: "Bursar Office",
      reprintCount: 1
    });

    const text = buffer.toString("utf8");
    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(text).toContain("OFFICIAL FEE PAYMENT RECEIPT");
    expect(text).toContain("RCT-2026-00042");
    expect(text).toContain("UGX 350,000");
    expect(text).toContain("COPY #1");
    expect(text).toContain("Amina Kato \\(S1\\)");
  });

  it("renders multi-page student fee statements cleanly", () => {
    const buffer = service.renderStudentStatementPdf({
      schoolName: "Satelite Secondary School",
      studentName: "David Okello",
      admissionNo: "SAT-S2-014",
      className: "Senior Two",
      generatedAt: "2026-09-15T10:00:00.000Z",
      totalExpected: 1500000,
      totalPaid: 1000000,
      outstandingBalance: 500000,
      invoices: Array.from({ length: 18 }, (_, i) => ({
        invoiceNo: `INV-2026-${String(i + 1).padStart(4, "0")}`,
        termName: "Term 2",
        invoiceDate: "2026-06-01",
        dueDate: "2026-07-01",
        status: "PARTIALLY_PAID",
        amount: 100000,
        amountPaid: 50000,
        balance: 50000
      })),
      payments: Array.from({ length: 20 }, (_, i) => ({
        receiptNo: `RCT-2026-${String(i + 1).padStart(4, "0")}`,
        paidAt: "2026-06-15",
        method: "CASH",
        reference: `REF-${i + 1}`,
        amount: 50000
      }))
    });

    const text = buffer.toString("utf8");
    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    expect(text).toContain("STUDENT FEE STATEMENT");
    expect(text).toContain("Page 1 of 2");
    expect(text).toContain("Page 2 of 2");
  });

  it("renders official academic report cards with Uganda grading scale", () => {
    const buffer = service.renderReportCardPdf({
      schoolName: "Satelite Secondary School",
      studentName: "Grace Namono",
      admissionNo: "SAT-S1-003",
      className: "Senior One",
      streamName: "East",
      termName: "Term 2 2026",
      examinationName: "End of Term",
      status: "PUBLISHED",
      generatedAt: "2026-09-20T12:00:00.000Z",
      totalScore: 258,
      averageScore: 86,
      grade: "D1",
      classTeacherComment: "Consistent and disciplined learner.",
      headTeacherComment: "Keep up the excellence.",
      subjects: [
        { subjectName: "Mathematics", score: 88, maxScore: 100, grade: "D1", remark: "Distinction" },
        { subjectName: "English", score: 84, maxScore: 100, grade: "D1", remark: "Distinction" },
        { subjectName: "Biology", score: 86, maxScore: 100, grade: "D1", remark: "Distinction" }
      ],
      gradeBoundaries: [
        { grade: "D1", minScore: 80, maxScore: 100, remark: "Distinction 1" },
        { grade: "D2", minScore: 70, maxScore: 79, remark: "Distinction 2" }
      ]
    });

    const text = buffer.toString("utf8");
    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    expect(text).toContain("OFFICIAL ACADEMIC REPORT CARD");
    expect(text).toContain("Grace Namono");
    expect(text).toContain("86.0%");
    expect(text).toContain("D1: 80-100");
  });
});
