import { Injectable } from "@nestjs/common";

type PdfTextOptions = {
  bold?: boolean;
  size?: number;
  align?: "left" | "right" | "center";
  color?: [number, number, number];
};

export type ReceiptPdfData = {
  schoolName: string;
  schoolAddress?: string | null;
  schoolPhone?: string | null;
  schoolEmail?: string | null;
  receiptNo: string;
  paidAt: string | Date;
  studentName: string;
  admissionNo: string;
  className?: string | null;
  invoiceNo: string;
  paymentMethod: string;
  reference?: string | null;
  amount: number;
  invoiceTotal: number;
  invoicePaid: number;
  invoiceBalance: number;
  receivedBy?: string | null;
  reprintCount?: number;
  notes?: string | null;
};

export type StatementPdfData = {
  schoolName: string;
  schoolAddress?: string | null;
  schoolPhone?: string | null;
  schoolEmail?: string | null;
  studentName: string;
  admissionNo: string;
  className?: string | null;
  generatedAt: string | Date;
  totalExpected: number;
  totalPaid: number;
  outstandingBalance: number;
  invoices: Array<{
    invoiceNo: string;
    termName?: string | null;
    invoiceDate: string | Date;
    dueDate: string | Date;
    status: string;
    amount: number;
    amountPaid: number;
    balance: number;
  }>;
  payments: Array<{
    receiptNo: string;
    paidAt: string | Date;
    method: string;
    reference?: string | null;
    amount: number;
  }>;
};

export type ReportCardPdfData = {
  schoolName: string;
  schoolAddress?: string | null;
  schoolPhone?: string | null;
  schoolEmail?: string | null;
  studentName: string;
  admissionNo: string;
  className?: string | null;
  streamName?: string | null;
  termName: string;
  examinationName?: string | null;
  status: string;
  generatedAt: string | Date;
  totalScore: number;
  averageScore: number;
  grade?: string | null;
  classTeacherComment?: string | null;
  headTeacherComment?: string | null;
  subjects: Array<{
    subjectName: string;
    score: number;
    maxScore: number;
    grade?: string | null;
    remark?: string | null;
  }>;
  gradeBoundaries?: Array<{ grade: string; minScore: number; maxScore: number; remark?: string | null }>;
};

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 44;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;

class SimplePdfBuilder {
  private pages: string[][] = [[]];
  private y = PAGE_HEIGHT - MARGIN;

  private get ops() {
    return this.pages[this.pages.length - 1];
  }

  ensureSpace(requiredHeight: number) {
    if (this.y - requiredHeight < MARGIN + 36) {
      this.pages.push([]);
      this.y = PAGE_HEIGHT - MARGIN;
    }
  }

  moveDown(delta: number) {
    this.y -= delta;
  }

  rect(x: number, yBottom: number, w: number, h: number, fill?: [number, number, number], stroke?: [number, number, number]) {
    const parts: string[] = ["q"];
    if (fill) parts.push(`${fill[0].toFixed(3)} ${fill[1].toFixed(3)} ${fill[2].toFixed(3)} rg`);
    if (stroke) parts.push(`${stroke[0].toFixed(3)} ${stroke[1].toFixed(3)} ${stroke[2].toFixed(3)} RG 0.6 w`);
    parts.push(`${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`);
    parts.push(fill && stroke ? "B" : fill ? "f" : "S");
    parts.push("Q");
    this.ops.push(parts.join(" "));
  }

  line(x1: number, y1: number, x2: number, y2: number, color: [number, number, number] = [0.8, 0.83, 0.85]) {
    this.ops.push(
      `q ${color[0].toFixed(3)} ${color[1].toFixed(3)} ${color[2].toFixed(3)} RG 0.7 w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`
    );
  }

  text(value: string, x: number, y: number, options: PdfTextOptions = {}) {
    const font = options.bold ? "/F2" : "/F1";
    const size = options.size ?? 10;
    const color = options.color ?? [0.12, 0.16, 0.2];
    const clean = sanitizePdfText(value);
    const approxWidth = clean.length * size * (options.bold ? 0.54 : 0.5);
    let drawX = x;
    if (options.align === "right") drawX = x - approxWidth;
    if (options.align === "center") drawX = x - approxWidth / 2;

    this.ops.push(
      `q ${color[0].toFixed(3)} ${color[1].toFixed(3)} ${color[2].toFixed(3)} rg BT ${font} ${size} Tf ${drawX.toFixed(2)} ${y.toFixed(2)} Td (${escapePdfString(clean)}) Tj ET Q`
    );
  }

  drawHeader(schoolName: string, subtitle: string, documentTitle: string, badge?: string) {
    const headerHeight = 68;
    const topY = this.y;
    const bottomY = topY - headerHeight;
    this.rect(MARGIN, bottomY, CONTENT_WIDTH, headerHeight, [0.09, 0.27, 0.2]);
    this.text(schoolName.toUpperCase(), MARGIN + 14, topY - 24, { bold: true, size: 14, color: [1, 1, 1] });
    if (subtitle) {
      this.text(subtitle, MARGIN + 14, topY - 40, { size: 8.5, color: [0.85, 0.92, 0.88] });
    }
    this.text(documentTitle, MARGIN + 14, topY - 56, { bold: true, size: 11, color: [0.96, 0.86, 0.52] });
    if (badge) {
      this.text(badge, PAGE_WIDTH - MARGIN - 14, topY - 24, { bold: true, size: 10, align: "right", color: [1, 1, 1] });
    }
    this.y = bottomY - 18;
  }

  drawKeyValueGrid(pairs: Array<[string, string]>) {
    const colWidth = CONTENT_WIDTH / 2;
    for (let i = 0; i < pairs.length; i += 2) {
      this.ensureSpace(22);
      const left = pairs[i];
      const right = pairs[i + 1];
      this.text(`${left[0]}:`, MARGIN, this.y, { bold: true, size: 9, color: [0.35, 0.4, 0.45] });
      this.text(left[1], MARGIN + 96, this.y, { size: 9.5 });
      if (right) {
        this.text(`${right[0]}:`, MARGIN + colWidth, this.y, { bold: true, size: 9, color: [0.35, 0.4, 0.45] });
        this.text(right[1], MARGIN + colWidth + 96, this.y, { size: 9.5 });
      }
      this.y -= 17;
    }
    this.y -= 6;
  }

  drawSectionTitle(title: string) {
    this.ensureSpace(28);
    this.text(title, MARGIN, this.y, { bold: true, size: 11, color: [0.09, 0.27, 0.2] });
    this.y -= 6;
    this.line(MARGIN, this.y, PAGE_WIDTH - MARGIN, this.y, [0.09, 0.27, 0.2]);
    this.y -= 14;
  }

  drawTable(columns: Array<{ label: string; width: number; align?: "left" | "right" }>, rows: string[][]) {
    const rowHeight = 20;
    const drawTableHeader = () => {
      this.ensureSpace(rowHeight + 10);
      this.rect(MARGIN, this.y - rowHeight + 4, CONTENT_WIDTH, rowHeight, [0.93, 0.95, 0.94], [0.8, 0.84, 0.82]);
      let x = MARGIN + 6;
      for (const col of columns) {
        const textX = col.align === "right" ? x + col.width - 12 : x;
        this.text(col.label, textX, this.y - 10, { bold: true, size: 8.5, align: col.align ?? "left" });
        x += col.width;
      }
      this.y -= rowHeight;
    };

    drawTableHeader();
    if (rows.length === 0) {
      this.ensureSpace(rowHeight);
      this.rect(MARGIN, this.y - rowHeight + 4, CONTENT_WIDTH, rowHeight, undefined, [0.86, 0.88, 0.88]);
      this.text("No records available.", MARGIN + 8, this.y - 10, { size: 8.5, color: [0.45, 0.5, 0.54] });
      this.y -= rowHeight + 8;
      return;
    }

    rows.forEach((row, index) => {
      if (this.y - rowHeight < MARGIN + 36) {
        this.pages.push([]);
        this.y = PAGE_HEIGHT - MARGIN;
        drawTableHeader();
      }
      const fill: [number, number, number] | undefined = index % 2 === 1 ? [0.98, 0.985, 0.98] : undefined;
      this.rect(MARGIN, this.y - rowHeight + 4, CONTENT_WIDTH, rowHeight, fill, [0.88, 0.9, 0.9]);
      let x = MARGIN + 6;
      columns.forEach((col, colIndex) => {
        const raw = row[colIndex] ?? "";
        const maxChars = Math.max(6, Math.floor((col.width - 10) / 4.8));
        const clipped = raw.length > maxChars ? `${raw.slice(0, maxChars - 1)}.` : raw;
        const textX = col.align === "right" ? x + col.width - 12 : x;
        this.text(clipped, textX, this.y - 10, { size: 8.5, align: col.align ?? "left" });
        x += col.width;
      });
      this.y -= rowHeight;
    });
    this.y -= 10;
  }

  drawSummaryBox(items: Array<{ label: string; value: string; highlight?: boolean }>) {
    const boxHeight = items.length * 18 + 16;
    this.ensureSpace(boxHeight + 8);
    const bottomY = this.y - boxHeight;
    this.rect(MARGIN, bottomY, CONTENT_WIDTH, boxHeight, [0.96, 0.975, 0.965], [0.76, 0.82, 0.79]);
    let rowY = this.y - 18;
    for (const item of items) {
      this.text(item.label, MARGIN + 12, rowY, { bold: Boolean(item.highlight), size: item.highlight ? 10 : 9 });
      this.text(item.value, PAGE_WIDTH - MARGIN - 12, rowY, {
        bold: true,
        size: item.highlight ? 10.5 : 9.5,
        align: "right",
        color: item.highlight ? [0.09, 0.27, 0.2] : [0.12, 0.16, 0.2]
      });
      rowY -= 18;
    }
    this.y = bottomY - 14;
  }

  drawSignatureBlock(leftLabel: string, rightLabel: string) {
    this.ensureSpace(48);
    this.y -= 12;
    this.line(MARGIN, this.y, MARGIN + 180, this.y, [0.35, 0.4, 0.45]);
    this.line(PAGE_WIDTH - MARGIN - 180, this.y, PAGE_WIDTH - MARGIN, this.y, [0.35, 0.4, 0.45]);
    this.y -= 13;
    this.text(leftLabel, MARGIN, this.y, { size: 8.5, color: [0.35, 0.4, 0.45] });
    this.text(rightLabel, PAGE_WIDTH - MARGIN - 180, this.y, { size: 8.5, color: [0.35, 0.4, 0.45] });
    this.y -= 16;
  }

  toBuffer(): Buffer {
    const totalPages = this.pages.length;
    this.pages.forEach((ops, index) => {
      const footer = `Generated by Aethina SMS  |  Page ${index + 1} of ${totalPages}`;
      ops.push(
        `q 0.5 0.54 0.58 rg BT /F1 8 Tf ${MARGIN} 22 Td (${escapePdfString(footer)}) Tj ET Q`
      );
    });

    // Objects:
    // 1: Catalog, 2: Pages, 3: Helvetica (/F1), 4: Helvetica-Bold (/F2), then per page: Page + Content stream
    const objects: string[] = [];
    const pageObjIds: number[] = [];

    objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
    objects.push(""); // Placeholder for Pages (2 0 obj)
    objects.push("3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n");
    objects.push("4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n");

    for (const ops of this.pages) {
      const content = ops.join("\n");
      const contentLength = Buffer.byteLength(content, "utf8");
      const pageId = objects.length + 1;
      const contentId = pageId + 1;
      pageObjIds.push(pageId);
      objects.push(
        `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
      );
      objects.push(
        `${contentId} 0 obj\n<< /Length ${contentLength} >>\nstream\n${content}\nendstream\nendobj\n`
      );
    }

    objects[1] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageObjIds.length} >>\nendobj\n`;

    let output = "%PDF-1.4\n";
    const offsets: number[] = [0];
    for (const obj of objects) {
      offsets.push(Buffer.byteLength(output, "utf8"));
      output += obj;
    }

    const xrefStart = Buffer.byteLength(output, "utf8");
    output += `xref\n0 ${objects.length + 1}\n`;
    output += "0000000000 65535 f \n";
    for (let i = 1; i <= objects.length; i++) {
      output += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
    }
    output += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
    return Buffer.from(output, "utf8");
  }
}

@Injectable()
export class PdfDocumentService {
  renderReceiptPdf(data: ReceiptPdfData): Buffer {
    const pdf = new SimplePdfBuilder();
    const contactLine = [data.schoolAddress, data.schoolPhone, data.schoolEmail].filter(Boolean).join("  |  ");
    const badge = data.reprintCount && data.reprintCount > 0 ? `COPY #${data.reprintCount}` : "ORIGINAL";
    pdf.drawHeader(data.schoolName, contactLine, "OFFICIAL FEE PAYMENT RECEIPT", badge);

    pdf.drawKeyValueGrid([
      ["Receipt No", data.receiptNo],
      ["Payment Date", formatDate(data.paidAt)],
      ["Student", data.studentName],
      ["Admission No", data.admissionNo],
      ["Class", data.className ?? "-"],
      ["Invoice No", data.invoiceNo],
      ["Method", formatLabel(data.paymentMethod)],
      ["Reference", data.reference ?? "-"],
      ["Received By", data.receivedBy ?? "Bursar Office"],
      ["Status", "RECORDED"]
    ]);

    pdf.drawSummaryBox([
      { label: "Amount Received", value: formatUgx(data.amount), highlight: true },
      { label: "Invoice Expected Total", value: formatUgx(data.invoiceTotal) },
      { label: "Total Paid To Date", value: formatUgx(data.invoicePaid) },
      { label: "Remaining Invoice Balance", value: formatUgx(data.invoiceBalance), highlight: true }
    ]);

    if (data.notes) {
      pdf.drawSectionTitle("Notes");
      pdf.ensureSpace(20);
      pdf.text(data.notes, MARGIN, pdf["y"], { size: 9 });
      pdf.moveDown(18);
    }

    pdf.drawSignatureBlock("Bursar / Accounts Officer Signature", "Official School Stamp");
    return pdf.toBuffer();
  }

  renderStudentStatementPdf(data: StatementPdfData): Buffer {
    const pdf = new SimplePdfBuilder();
    const contactLine = [data.schoolAddress, data.schoolPhone, data.schoolEmail].filter(Boolean).join("  |  ");
    pdf.drawHeader(data.schoolName, contactLine, "STUDENT FEE STATEMENT", formatDate(data.generatedAt));

    pdf.drawKeyValueGrid([
      ["Student", data.studentName],
      ["Admission No", data.admissionNo],
      ["Class", data.className ?? "-"],
      ["Statement Date", formatDate(data.generatedAt)]
    ]);

    pdf.drawSummaryBox([
      { label: "Total Expected Fees", value: formatUgx(data.totalExpected) },
      { label: "Total Paid", value: formatUgx(data.totalPaid) },
      { label: "Outstanding Balance", value: formatUgx(data.outstandingBalance), highlight: true }
    ]);

    pdf.drawSectionTitle("Invoices");
    pdf.drawTable(
      [
        { label: "Invoice No", width: 92 },
        { label: "Term", width: 72 },
        { label: "Due Date", width: 72 },
        { label: "Status", width: 76 },
        { label: "Expected", width: 65, align: "right" },
        { label: "Paid", width: 65, align: "right" },
        { label: "Balance", width: 65, align: "right" }
      ],
      data.invoices.map((inv) => [
        inv.invoiceNo,
        inv.termName ?? "-",
        formatDate(inv.dueDate),
        formatLabel(inv.status),
        formatUgx(inv.amount),
        formatUgx(inv.amountPaid),
        formatUgx(inv.balance)
      ])
    );

    pdf.drawSectionTitle("Recorded Payments");
    pdf.drawTable(
      [
        { label: "Receipt No", width: 120 },
        { label: "Date", width: 88 },
        { label: "Method", width: 100 },
        { label: "Reference", width: 109 },
        { label: "Amount", width: 90, align: "right" }
      ],
      data.payments.map((pay) => [
        pay.receiptNo,
        formatDate(pay.paidAt),
        formatLabel(pay.method),
        pay.reference ?? "-",
        formatUgx(pay.amount)
      ])
    );

    pdf.drawSignatureBlock("Prepared By (Bursar Office)", "School Stamp");
    return pdf.toBuffer();
  }

  renderReportCardPdf(data: ReportCardPdfData): Buffer {
    const pdf = new SimplePdfBuilder();
    const contactLine = [data.schoolAddress, data.schoolPhone, data.schoolEmail].filter(Boolean).join("  |  ");
    pdf.drawHeader(data.schoolName, contactLine, "OFFICIAL ACADEMIC REPORT CARD", formatLabel(data.status));

    pdf.drawKeyValueGrid([
      ["Student", data.studentName],
      ["Admission No", data.admissionNo],
      ["Class / Stream", [data.className, data.streamName].filter(Boolean).join(" - ") || "-"],
      ["Term", data.termName],
      ["Examination", data.examinationName ?? "Term Summary"],
      ["Date Issued", formatDate(data.generatedAt)]
    ]);

    pdf.drawSectionTitle("Subject Performance");
    pdf.drawTable(
      [
        { label: "Subject", width: 195 },
        { label: "Score", width: 70, align: "right" },
        { label: "Out Of", width: 62, align: "right" },
        { label: "Grade", width: 55, align: "right" },
        { label: "Remark", width: 125 }
      ],
      data.subjects.map((sub) => [
        sub.subjectName,
        sub.score.toFixed(1),
        sub.maxScore.toFixed(0),
        sub.grade ?? "-",
        sub.remark ?? "-"
      ])
    );

    pdf.drawSummaryBox([
      { label: "Total Score", value: data.totalScore.toFixed(1) },
      { label: "Average Score", value: `${data.averageScore.toFixed(1)}%`, highlight: true },
      { label: "Overall Grade", value: data.grade ?? "-", highlight: true }
    ]);

    pdf.drawSectionTitle("Remarks");
    pdf.drawKeyValueGrid([
      ["Class Teacher", data.classTeacherComment ?? "No comment recorded."],
      ["Head Teacher", data.headTeacherComment ?? "No comment recorded."]
    ]);

    if (data.gradeBoundaries && data.gradeBoundaries.length > 0) {
      pdf.drawSectionTitle("Grading Scale");
      const scaleText = data.gradeBoundaries
        .map((b) => `${b.grade}: ${b.minScore}-${b.maxScore}`)
        .join("  |  ");
      pdf.ensureSpace(20);
      pdf.text(scaleText, MARGIN, pdf["y"], { size: 8, color: [0.35, 0.4, 0.45] });
      pdf.moveDown(16);
    }

    pdf.drawSignatureBlock("Class Teacher Signature", "Head Teacher / DOS Signature");
    return pdf.toBuffer();
  }
}

function sanitizePdfText(value: string): string {
  return String(value ?? "").replace(/[^\x20-\x7E]/g, " ");
}

function escapePdfString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function formatUgx(amount: number): string {
  return `UGX ${Math.round(Number(amount || 0)).toLocaleString("en-US")}`;
}

function formatDate(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value ?? "-");
  return date.toISOString().slice(0, 10);
}

function formatLabel(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}
