/**
 * Pure money and date rules. No I/O, no database, no framework imports.
 * All money is integer paise and computed with bigint internally so no
 * floating-point value ever participates in a money calculation.
 */

export type Rational = {
  readonly numerator: number;
  readonly denominator: number;
};

export type PolicySnapshot = {
  readonly payDayFractions: Readonly<Record<string, Rational>>;
  readonly billDayFractions: Readonly<Record<string, Rational>>;
};

const ONE: Rational = { numerator: 1, denominator: 1 };
const ZERO: Rational = { numerator: 0, denominator: 1 };
const HALF: Rational = { numerator: 1, denominator: 2 };

const DEFAULT_DAY_FRACTIONS: Readonly<Record<string, Rational>> = {
  PRESENT: ONE,
  WFH: ONE,
  HALF_DAY: HALF,
  ABSENT: ZERO,
  LEAVE: ZERO,
  HOLIDAY: ZERO,
  WEEKLY_OFF: ZERO,
};

export const DEFAULT_POLICY_SNAPSHOT: PolicySnapshot = {
  payDayFractions: DEFAULT_DAY_FRACTIONS,
  billDayFractions: DEFAULT_DAY_FRACTIONS,
};

export const GST_RATE_PERCENT = 18;

/**
 * R-06: advance recovery defaults to this share of gross pay per pay run;
 * a policy version may configure 0-100 instead.
 */
export const DEFAULT_ADVANCE_RECOVERY_CAP_PERCENT = 25;

const BIG_ZERO = BigInt(0);
const BIG_TWO = BigInt(2);
const BIG_HUNDRED = BigInt(100);

const IST_OFFSET_MINUTES = 330;
const IST_OFFSET_MS = IST_OFFSET_MINUTES * 60 * 1000;
const GST_SPLIT_PERCENT = GST_RATE_PERCENT / 2;

function assertSafeInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${name} must be a safe integer, got ${value}`);
  }
}

function assertNonNegativeInteger(value: number, name: string): void {
  assertSafeInteger(value, name);
  if (value < 0) {
    throw new RangeError(`${name} must not be negative, got ${value}`);
  }
}

function toSafeNumber(value: bigint, name: string): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError(`${name} exceeds the safe integer range`);
  }
  return Number(value);
}

function assertRational(fraction: Rational, name: string): void {
  assertNonNegativeInteger(fraction.numerator, `${name}.numerator`);
  assertSafeInteger(fraction.denominator, `${name}.denominator`);
  if (fraction.denominator <= 0) {
    throw new RangeError(`${name}.denominator must be positive`);
  }
}

function fractionFor(
  fractions: Readonly<Record<string, Rational>>,
  status: string,
  policyField: string,
): Rational {
  const fraction = fractions[status];
  if (!fraction) {
    throw new RangeError(`No day fraction for status ${status} in ${policyField}`);
  }
  assertRational(fraction, `${policyField}.${status}`);
  return fraction;
}

function amountTimesFraction(
  amountPaise: number,
  fraction: Rational,
  name: string,
): number {
  assertNonNegativeInteger(amountPaise, name);
  assertRational(fraction, `${name}.fraction`);
  const numerator = BigInt(amountPaise) * BigInt(fraction.numerator);
  const denominator = BigInt(fraction.denominator);
  return toSafeNumber(roundHalfUpRatio(numerator, denominator), name);
}

/**
 * Rounds an exact rational number to the nearest integer, halves away from zero.
 * Uses only bigint arithmetic.
 */
export function roundHalfUpRatio(
  numerator: bigint,
  denominator: bigint,
): bigint {
  if (denominator <= BIG_ZERO) {
    throw new RangeError("denominator must be positive");
  }
  if (numerator < BIG_ZERO) {
    return -roundHalfUpRatio(-numerator, denominator);
  }
  const scaled = numerator * BIG_TWO + denominator;
  return scaled / (denominator * BIG_TWO);
}

export type PayDayInput = {
  readonly status: string;
  readonly isNightShift?: boolean;
  readonly costRatePaise?: number;
  readonly nightAllowancePaise?: number;
  readonly otherAllowancePaise?: number;
};

export type PayInput = {
  readonly costRatePaise: number;
  readonly nightAllowancePaise?: number;
  readonly otherAllowancePaise?: number;
  readonly days: readonly (string | PayDayInput)[];
  readonly nightShift?: boolean;
};

export type PayLine = {
  readonly status: string;
  readonly isNightShift: boolean;
  readonly amountPaise: number;
};

export type PayResult = {
  readonly payGrossPaise: number;
  readonly lines: readonly PayLine[];
};

export function calculatePay(
  input: PayInput,
  policy: PolicySnapshot = DEFAULT_POLICY_SNAPSHOT,
): PayResult {
  assertNonNegativeInteger(input.costRatePaise, "costRatePaise");
  const nightAllowance = input.nightAllowancePaise ?? 0;
  const otherAllowance = input.otherAllowancePaise ?? 0;
  assertNonNegativeInteger(nightAllowance, "nightAllowancePaise");
  assertNonNegativeInteger(otherAllowance, "otherAllowancePaise");

  const lines: PayLine[] = [];
  let gross = BIG_ZERO;

  for (const dayInput of input.days) {
    const day: PayDayInput =
      typeof dayInput === "string" ? { status: dayInput } : dayInput;
    const fraction = fractionFor(
      policy.payDayFractions,
      day.status,
      "payDayFractions",
    );
    const costRate = day.costRatePaise ?? input.costRatePaise;
    const dayNightAllowance = day.nightAllowancePaise ?? nightAllowance;
    const dayOtherAllowance = day.otherAllowancePaise ?? otherAllowance;
    assertNonNegativeInteger(costRate, "day.costRatePaise");
    assertNonNegativeInteger(dayNightAllowance, "day.nightAllowancePaise");
    assertNonNegativeInteger(dayOtherAllowance, "day.otherAllowancePaise");

    const isNightShift = day.isNightShift ?? input.nightShift ?? false;
    // N-01: night allowance applies only to days flagged as night shift.
    const perDayRate =
      costRate +
      (isNightShift ? dayNightAllowance : 0) +
      dayOtherAllowance;
    const amountPaise = amountTimesFraction(
      perDayRate,
      fraction,
      "payLineAmountPaise",
    );
    gross += BigInt(amountPaise);
    lines.push({ status: day.status, isNightShift, amountPaise });
  }

  return {
    payGrossPaise: toSafeNumber(gross, "payGrossPaise"),
    lines,
  };
}

export type InvoiceDayInput = {
  readonly status: string;
  readonly isNightShift?: boolean;
  readonly billRatePaise?: number;
  readonly nightAllowancePaise?: number;
  readonly otherAllowancePaise?: number;
};

export type InvoiceInput = {
  readonly billRatePaise: number;
  readonly nightAllowancePaise?: number;
  readonly otherAllowancePaise?: number;
  readonly days: readonly (string | InvoiceDayInput)[];
  readonly nightShift?: boolean;
  readonly allowancesBillable: boolean;
  readonly intraState: boolean;
};

export type InvoiceLine = {
  readonly status: string;
  readonly amountPaise: number;
};

export type InvoiceResult = {
  readonly invoiceSubtotalPaise: number;
  readonly cgstPaise: number;
  readonly sgstPaise: number;
  readonly igstPaise: number;
  readonly invoiceTotalPaise: number;
  readonly lines: readonly InvoiceLine[];
};

export type InvoiceLineDetail = {
  readonly status: string;
  readonly dayFraction: Rational;
  readonly billRatePaise: number;
  readonly allowancePaise: number;
  readonly amountPaise: number;
};

export type InvoiceDetailedResult = {
  readonly invoiceSubtotalPaise: number;
  readonly cgstPaise: number;
  readonly sgstPaise: number;
  readonly igstPaise: number;
  readonly invoiceTotalPaise: number;
  readonly lines: readonly InvoiceLineDetail[];
};

/**
 * The same totals as calculateInvoice, plus the per-day breakdown an invoice
 * line needs (fraction, rate, allowance). The rate and the allowance always
 * add up to the rate the amount was computed from, so the service can store
 * the line exactly as it was priced.
 */
export function calculateInvoiceDetailed(
  input: InvoiceInput,
  policy: PolicySnapshot = DEFAULT_POLICY_SNAPSHOT,
): InvoiceDetailedResult {
  assertNonNegativeInteger(input.billRatePaise, "billRatePaise");
  const nightAllowance = input.nightAllowancePaise ?? 0;
  const otherAllowance = input.otherAllowancePaise ?? 0;
  assertNonNegativeInteger(nightAllowance, "nightAllowancePaise");
  assertNonNegativeInteger(otherAllowance, "otherAllowancePaise");

  const lines: InvoiceLineDetail[] = [];
  let subtotal = BIG_ZERO;

  for (const dayInput of input.days) {
    const day: InvoiceDayInput =
      typeof dayInput === "string" ? { status: dayInput } : dayInput;
    const fraction = fractionFor(
      policy.billDayFractions,
      day.status,
      "billDayFractions",
    );
    const billRate = day.billRatePaise ?? input.billRatePaise;
    const dayNightAllowance = day.nightAllowancePaise ?? nightAllowance;
    const dayOtherAllowance = day.otherAllowancePaise ?? otherAllowance;
    assertNonNegativeInteger(billRate, "day.billRatePaise");
    assertNonNegativeInteger(dayNightAllowance, "day.nightAllowancePaise");
    assertNonNegativeInteger(dayOtherAllowance, "day.otherAllowancePaise");

    const isNightShift = day.isNightShift ?? input.nightShift ?? false;
    let allowancePaise = 0;
    if (input.allowancesBillable) {
      allowancePaise = dayOtherAllowance + (isNightShift ? dayNightAllowance : 0);
    }
    const lineRate = billRate + allowancePaise;
    assertNonNegativeInteger(lineRate, "invoiceLineRatePaise");
    const amountPaise = amountTimesFraction(
      lineRate,
      fraction,
      "invoiceLineAmountPaise",
    );
    subtotal += BigInt(amountPaise);
    lines.push({
      status: day.status,
      dayFraction: fraction,
      billRatePaise: billRate,
      allowancePaise,
      amountPaise,
    });
  }

  let cgst = BIG_ZERO;
  let sgst = BIG_ZERO;
  let igst = BIG_ZERO;
  if (input.intraState) {
    // CGST and SGST are rounded separately, once each, half-up.
    cgst = roundHalfUpRatio(
      subtotal * BigInt(GST_SPLIT_PERCENT),
      BIG_HUNDRED,
    );
    sgst = roundHalfUpRatio(
      subtotal * BigInt(GST_SPLIT_PERCENT),
      BIG_HUNDRED,
    );
  } else {
    igst = roundHalfUpRatio(subtotal * BigInt(GST_RATE_PERCENT), BIG_HUNDRED);
  }

  const total = subtotal + cgst + sgst + igst;

  return {
    invoiceSubtotalPaise: toSafeNumber(subtotal, "invoiceSubtotalPaise"),
    cgstPaise: toSafeNumber(cgst, "cgstPaise"),
    sgstPaise: toSafeNumber(sgst, "sgstPaise"),
    igstPaise: toSafeNumber(igst, "igstPaise"),
    invoiceTotalPaise: toSafeNumber(total, "invoiceTotalPaise"),
    lines,
  };
}

export function calculateInvoice(
  input: InvoiceInput,
  policy: PolicySnapshot = DEFAULT_POLICY_SNAPSHOT,
): InvoiceResult {
  const detailed = calculateInvoiceDetailed(input, policy);
  return {
    invoiceSubtotalPaise: detailed.invoiceSubtotalPaise,
    cgstPaise: detailed.cgstPaise,
    sgstPaise: detailed.sgstPaise,
    igstPaise: detailed.igstPaise,
    invoiceTotalPaise: detailed.invoiceTotalPaise,
    lines: detailed.lines.map((line) => ({
      status: line.status,
      amountPaise: line.amountPaise,
    })),
  };
}

export type TaxSplitResult = {
  readonly cgstPaise: number;
  readonly sgstPaise: number;
  readonly igstPaise: number;
};

/**
 * GST split of a taxable amount (credit notes and similar documents), using
 * the same intra-state/inter-state rule as calculateInvoiceDetailed: CGST and
 * SGST are rounded separately, once each, half-up; inter-state charges IGST.
 */
export function splitTaxOnTaxable(
  taxablePaise: number,
  intraState: boolean,
): TaxSplitResult {
  assertNonNegativeInteger(taxablePaise, "taxablePaise");
  if (intraState) {
    const gst = roundHalfUpRatio(
      BigInt(taxablePaise) * BigInt(GST_SPLIT_PERCENT),
      BIG_HUNDRED,
    );
    const amount = toSafeNumber(gst, "taxPaise");
    return { cgstPaise: amount, sgstPaise: amount, igstPaise: 0 };
  }
  const igst = roundHalfUpRatio(
    BigInt(taxablePaise) * BigInt(GST_RATE_PERCENT),
    BIG_HUNDRED,
  );
  return {
    cgstPaise: 0,
    sgstPaise: 0,
    igstPaise: toSafeNumber(igst, "taxPaise"),
  };
}

export type AdvanceRecoveryInput = {
  readonly grossPaise: number;
  readonly outstandingPaise: number;
  readonly capPercent: number;
};

export type AdvanceRecoveryResult = {
  readonly recoveryPaise: number;
  readonly netPaise: number;
  readonly outstandingAfterPaise: number;
};

export function calculateAdvanceRecovery(
  input: AdvanceRecoveryInput,
): AdvanceRecoveryResult {
  assertNonNegativeInteger(input.grossPaise, "grossPaise");
  assertNonNegativeInteger(input.outstandingPaise, "outstandingPaise");
  assertNonNegativeInteger(input.capPercent, "capPercent");
  if (input.capPercent > 100) {
    throw new RangeError("capPercent must be between 0 and 100");
  }

  const cap = roundHalfUpRatio(
    BigInt(input.grossPaise) * BigInt(input.capPercent),
    BIG_HUNDRED,
  );
  const gross = BigInt(input.grossPaise);
  const outstanding = BigInt(input.outstandingPaise);
  let recovery = cap;
  if (recovery > outstanding) recovery = outstanding;
  if (recovery > gross) recovery = gross;
  const net = gross - recovery;
  const outstandingAfter = outstanding - recovery;

  return {
    recoveryPaise: toSafeNumber(recovery, "recoveryPaise"),
    netPaise: toSafeNumber(net, "netPaise"),
    outstandingAfterPaise: toSafeNumber(
      outstandingAfter,
      "outstandingAfterPaise",
    ),
  };
}

// ---------------------------------------------------------------------------
// IST work dates and month bounds
// ---------------------------------------------------------------------------

export const IST_TIME_ZONE = "Asia/Kolkata";

function toValidDate(instant: Date | string | number): Date {
  const date = instant instanceof Date ? instant : new Date(instant);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid instant: ${String(instant)}`);
  }
  return date;
}

function formatUtcDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * The IST calendar date of an instant (Asia/Kolkata, fixed UTC+05:30).
 */
export function istWorkDate(instant: Date | string | number): string {
  const ms = toValidDate(instant).getTime();
  return formatUtcDate(ms + IST_OFFSET_MS);
}

export function istToday(now: Date = new Date()): string {
  return istWorkDate(now);
}

type IsoDateParts = { readonly year: number; readonly month: number; readonly day: number };

function parseIsoDate(date: string): IsoDateParts {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) {
    throw new RangeError(`Invalid work date: ${date}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) {
    throw new RangeError(`Invalid work date: ${date}`);
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid work date: ${date}`);
  }
  return { year, month, day };
}

/**
 * UTC instant of 00:00 Asia/Kolkata on the given ISO date.
 */
export function istDateToUtcInstant(date: string): Date {
  const { year, month, day } = parseIsoDate(date);
  return new Date(Date.UTC(year, month - 1, day) - IST_OFFSET_MS);
}

export type IstMonthBounds = {
  readonly month: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly endDateExclusive: string;
  readonly startUtc: Date;
  readonly endUtcExclusive: Date;
};

/**
 * Month bounds in IST. The month starts at 00:00 Asia/Kolkata on the first day
 * (18:30 UTC on the previous calendar day) and ends at 00:00 on the first day
 * of the next month.
 */
export function istMonthBounds(month: string): IstMonthBounds {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) {
    throw new RangeError(`Invalid month: ${month}`);
  }
  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  if (monthNumber < 1 || monthNumber > 12) {
    throw new RangeError(`Invalid month: ${month}`);
  }

  const startMs = Date.UTC(year, monthNumber - 1, 1);
  const nextYear = monthNumber === 12 ? year + 1 : year;
  const nextMonth = monthNumber === 12 ? 1 : monthNumber + 1;
  const endExclusiveMs = Date.UTC(nextYear, nextMonth - 1, 1);
  const lastDayMs = endExclusiveMs - 24 * 60 * 60 * 1000;

  return {
    month,
    startDate: formatUtcDate(startMs),
    endDate: formatUtcDate(lastDayMs),
    endDateExclusive: formatUtcDate(endExclusiveMs),
    startUtc: new Date(startMs - IST_OFFSET_MS),
    endUtcExclusive: new Date(endExclusiveMs - IST_OFFSET_MS),
  };
}

export function isFutureWorkDate(
  workDate: string,
  now: Date = new Date(),
): boolean {
  parseIsoDate(workDate);
  return workDate > istToday(now);
}

export function assertWorkDateNotFuture(
  workDate: string,
  now: Date = new Date(),
): void {
  const today = istToday(now);
  parseIsoDate(workDate);
  if (workDate > today) {
    throw new RangeError(
      `Work date ${workDate} is in the future; IST today is ${today}`,
    );
  }
}

const RUPEE_AMOUNT_PATTERN = /^\d+(?:\.\d{1,2})?$/;
const PAISE_PER_RUPEE = BigInt(100);

/**
 * Convert a decimal rupee string to an integer number of paise without
 * floating-point arithmetic. Only whole rupees and up to two decimal places
 * are accepted.
 */
export function rupeesToPaise(rupees: string): number {
  const normalized = rupees.trim().replace(/,/g, "");
  if (!RUPEE_AMOUNT_PATTERN.test(normalized)) {
    throw new RangeError(`Invalid rupee amount: ${rupees}`);
  }
  const [wholePart, fractionPart = ""] = normalized.split(".");
  const paise =
    BigInt(wholePart) * PAISE_PER_RUPEE +
    BigInt(`${fractionPart}00`.slice(0, 2));
  if (paise > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError(`Rupee amount exceeds safe range: ${rupees}`);
  }
  return Number(paise);
}

/**
 * Format an integer number of paise as an INR string with Indian digit
 * grouping.
 */
export function formatPaiseInr(paise: number): string {
  if (!Number.isSafeInteger(paise)) {
    throw new RangeError("Paise amount must be a safe integer.");
  }
  const negative = paise < 0;
  const absolute = BigInt(negative ? -paise : paise);
  const whole = absolute / PAISE_PER_RUPEE;
  const fraction = absolute % PAISE_PER_RUPEE;
  const digits = whole.toString();
  const lastThree = digits.slice(-3);
  const leading = digits.slice(0, -3);
  const groupedLeading = leading.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  const grouped =
    leading.length > 0 ? `${groupedLeading},${lastThree}` : lastThree;
  const fractionText =
    fraction > BigInt(0)
      ? `.${fraction.toString().padStart(2, "0")}`
      : "";
  return `${negative ? "-" : ""}₹${grouped}${fractionText}`;
}

/**
 * Render integer paise as an editable rupee string with two decimal digits.
 */
export function paiseToRupeesInput(paise: number): string {
  if (!Number.isSafeInteger(paise)) {
    throw new RangeError("Paise amount must be a safe integer.");
  }
  const negative = paise < 0;
  const absolute = BigInt(negative ? -paise : paise);
  const whole = absolute / PAISE_PER_RUPEE;
  const fraction = absolute % PAISE_PER_RUPEE;
  return `${negative ? "-" : ""}${whole.toString()}.${fraction
    .toString()
    .padStart(2, "0")}`;
}
