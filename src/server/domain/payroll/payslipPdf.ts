/**
 * A minimal, dependency-free PDF writer for payslips (PAY-05). The repository
 * has no PDF library and none may be added, so this renders a single-page PDF
 * 1.4 document with an uncompressed Helvetica text stream: deterministic
 * bytes, every amount printed as the integer paise it already is (money is
 * never recalculated here — only formatted).
 */

export type PayslipItemDto = {
  readonly kind: string;
  readonly description: string;
  readonly workDate?: string;
  readonly amountPaise: number;
};

export type PayslipInput = {
  readonly name: string;
  readonly employeeId: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly payableDays: number;
  readonly status: string;
  readonly paidAt?: string;
  readonly paymentReference?: string;
  readonly bankLast4?: string;
  readonly grossPaise: number;
  readonly netPaise: number;
  readonly items: readonly PayslipItemDto[];
};

/** Escapes a string for a PDF literal string `(...)` and keeps it ASCII. */
function escapePdfString(value: string): string {
  let out = "";
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (char === "\\") {
      out += "\\\\";
    } else if (char === "(") {
      out += "\\(";
    } else if (char === ")") {
      out += "\\)";
    } else if (code >= 0x20 && code <= 0x7e) {
      out += char;
    } else if (code <= 0xff) {
      out += char;
    } else {
      out += "?";
    }
  }
  return out;
}

function contentLines(input: PayslipInput): string[] {
  const lines: string[] = [
    "Payslip",
    `Employee: ${input.name}`,
    `Employee ID: ${input.employeeId}`,
    `Period: ${input.periodStart} to ${input.periodEnd}`,
    `Payable days: ${input.payableDays}`,
    `Status: ${input.status}`,
    `Paid at: ${input.paidAt ?? "-"}`,
    `Payment reference: ${input.paymentReference ?? "-"}`,
    `Bank account: ${input.bankLast4 ? `****${input.bankLast4}` : "-"}`,
    `Gross pay (paise): ${input.grossPaise}`,
    `Net pay (paise): ${input.netPaise}`,
    "Items:",
  ];
  for (const item of input.items) {
    lines.push(`ITEM ${item.kind} ${item.workDate ?? "-"} ${item.amountPaise}`);
  }
  return lines;
}

/**
 * Renders the payslip as a complete PDF document. Amounts are printed from
 * the snapshot's integer paise values without any arithmetic.
 */
export function renderPayslipPdf(input: PayslipInput): Buffer {
  const streamLines: string[] = [
    "BT",
    "/F1 10 Tf",
    "14 TL",
    "50 792 Td",
  ];
  for (const line of contentLines(input)) {
    streamLines.push(`(${escapePdfString(line)}) Tj T*`);
  }
  streamLines.push("ET");
  const stream = `${streamLines.join("\n")}\n`;

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] " +
      "/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica " +
      "/Encoding /WinAnsiEncoding >>",
    `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}endstream`,
  ];

  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(Buffer.byteLength(body, "latin1"));
    body += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(body, "latin1");
  let xref = `xref\n0 ${objects.length + 1}\n`;
  xref += "0000000000 65535 f \n";
  for (const offset of offsets) {
    xref += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  body += xref;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
  body += `startxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}
