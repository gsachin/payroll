import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import {
  DEFAULT_POLICY_SNAPSHOT,
  assertWorkDateNotFuture,
  calculateAdvanceRecovery,
  calculateInvoice,
  calculatePay,
  isFutureWorkDate,
  istMonthBounds,
  istToday,
  istWorkDate,
  roundHalfUpRatio,
  type PolicySnapshot,
} from "../src/server/domain/policy/rules";

type CanonicalCase = {
  id: string;
  title: string;
  input: Record<string, unknown>;
  expected: Record<string, number>;
};

const fixturePath = path.join(
  process.cwd(),
  "payroll-chat-ui-ux",
  "payroll_handoff",
  "fixtures",
  "canonical.json",
);
const canonical = JSON.parse(readFileSync(fixturePath, "utf8")) as {
  status: string;
  cases: CanonicalCase[];
};

function fixture(id: string): CanonicalCase {
  const found = canonical.cases.find((item) => item.id === id);
  assert.ok(found, `fixture ${id} is missing`);
  return found;
}

function daysOf(caseInput: Record<string, unknown>): string[] {
  const days = caseInput.days;
  assert.ok(Array.isArray(days), "fixture days must be an array");
  return days as string[];
}

test("T11-01 FX-01 to FX-05 match exactly", () => {
  for (const id of ["FX-01", "FX-02", "FX-03", "FX-04"]) {
    const fx = fixture(id);
    const input = fx.input;
    const pay = calculatePay(
      {
        costRatePaise: input.costRatePaise as number,
        nightAllowancePaise: input.nightAllowancePaise as number,
        otherAllowancePaise: input.otherAllowancePaise as number,
        days: daysOf(input),
        nightShift: input.nightShift as boolean,
      },
      DEFAULT_POLICY_SNAPSHOT,
    );
    assert.equal(
      pay.payGrossPaise,
      fx.expected.payGrossPaise,
      `${id} payGrossPaise`,
    );

    const invoice = calculateInvoice(
      {
        billRatePaise: input.billRatePaise as number,
        nightAllowancePaise: input.nightAllowancePaise as number,
        otherAllowancePaise: input.otherAllowancePaise as number,
        days: daysOf(input),
        nightShift: input.nightShift as boolean,
        allowancesBillable: input.allowancesBillable as boolean,
        intraState: input.intraState as boolean,
      },
      DEFAULT_POLICY_SNAPSHOT,
    );
    assert.equal(
      invoice.invoiceSubtotalPaise,
      fx.expected.invoiceSubtotalPaise,
      `${id} invoiceSubtotalPaise`,
    );
    assert.equal(invoice.cgstPaise, fx.expected.cgstPaise, `${id} cgstPaise`);
    assert.equal(invoice.sgstPaise, fx.expected.sgstPaise, `${id} sgstPaise`);
    assert.equal(invoice.igstPaise, 0, `${id} igstPaise`);
    assert.equal(
      invoice.invoiceTotalPaise,
      fx.expected.invoiceTotalPaise,
      `${id} invoiceTotalPaise`,
    );
  }

  const fx05 = fixture("FX-05");
  const recovery = calculateAdvanceRecovery({
    grossPaise: fx05.input.grossPaise as number,
    outstandingPaise: fx05.input.outstandingPaise as number,
    capPercent: fx05.input.capPercent as number,
  });
  assert.equal(recovery.recoveryPaise, fx05.expected.recoveryPaise);
  assert.equal(recovery.netPaise, fx05.expected.netPaise);
  assert.equal(
    recovery.outstandingAfterPaise,
    fx05.expected.outstandingAfterPaise,
  );

  // Night allowance applies only to days flagged as night shift (N-01).
  const mixedPay = calculatePay(
    {
      costRatePaise: 80000,
      nightAllowancePaise: 10000,
      otherAllowancePaise: 0,
      days: [
        { status: "PRESENT", isNightShift: true },
        { status: "PRESENT", isNightShift: false },
      ],
    },
    DEFAULT_POLICY_SNAPSHOT,
  );
  assert.equal(mixedPay.payGrossPaise, 80000 + 10000 + 80000);

  // Fractions come from the supplied policy snapshot, not hard-coded constants.
  const customPolicy: PolicySnapshot = {
    ...DEFAULT_POLICY_SNAPSHOT,
    payDayFractions: {
      ...DEFAULT_POLICY_SNAPSHOT.payDayFractions,
      HALF_DAY: { numerator: 1, denominator: 4 },
    },
  };
  assert.equal(
    calculatePay(
      { costRatePaise: 100001, otherAllowancePaise: 0, days: ["HALF_DAY"] },
      customPolicy,
    ).payGrossPaise,
    25000,
    "100001 * 1/4 = 25000.25 rounds half-up to 25000",
  );
  assert.equal(
    calculatePay(
      { costRatePaise: 100003, otherAllowancePaise: 0, days: ["HALF_DAY"] },
      customPolicy,
    ).payGrossPaise,
    25001,
    "100003 * 1/4 = 25000.75 rounds half-up to 25001",
  );

  // CGST and SGST are rounded separately, not rounded as a combined 18% then halved.
  const splitRounding = calculateInvoice(
    {
      billRatePaise: 100001,
      days: ["PRESENT"],
      allowancesBillable: false,
      intraState: true,
    },
    DEFAULT_POLICY_SNAPSHOT,
  );
  assert.equal(splitRounding.invoiceSubtotalPaise, 100001);
  assert.equal(splitRounding.cgstPaise, 9000, "100001 * 9% = 9000.09");
  assert.equal(splitRounding.sgstPaise, 9000);
  assert.equal(splitRounding.invoiceTotalPaise, 118001);

  const interState = calculateInvoice(
    {
      billRatePaise: 100001,
      days: ["PRESENT"],
      allowancesBillable: false,
      intraState: false,
    },
    DEFAULT_POLICY_SNAPSHOT,
  );
  assert.equal(interState.cgstPaise, 0);
  assert.equal(interState.sgstPaise, 0);
  assert.equal(interState.igstPaise, 18000);
  assert.equal(interState.invoiceTotalPaise, 118001);
});

test("T11-02 IST month boundary at 00:00 Asia/Kolkata", () => {
  // 00:00 Asia/Kolkata on 1 June 2026 is 18:30 UTC on 31 May 2026.
  assert.equal(
    istWorkDate("2026-05-31T18:29:59.999Z"),
    "2026-05-31",
    "one millisecond before IST midnight is still May",
  );
  assert.equal(
    istWorkDate("2026-05-31T18:30:00.000Z"),
    "2026-06-01",
    "exactly IST midnight is June",
  );
  assert.equal(istWorkDate(new Date("2026-06-30T18:29:59.999Z")), "2026-06-30");
  assert.equal(istWorkDate(new Date("2026-06-30T18:30:00.000Z")), "2026-07-01");

  const june = istMonthBounds("2026-06");
  assert.equal(june.startDate, "2026-06-01");
  assert.equal(june.endDate, "2026-06-30");
  assert.equal(june.endDateExclusive, "2026-07-01");
  assert.equal(june.startUtc.toISOString(), "2026-05-31T18:30:00.000Z");
  assert.equal(june.endUtcExclusive.toISOString(), "2026-06-30T18:30:00.000Z");

  const december = istMonthBounds("2026-12");
  assert.equal(december.startDate, "2026-12-01");
  assert.equal(december.endDate, "2026-12-31");
  assert.equal(december.endDateExclusive, "2027-01-01");
  assert.equal(december.startUtc.toISOString(), "2026-11-30T18:30:00.000Z");
  assert.equal(
    december.endUtcExclusive.toISOString(),
    "2026-12-31T18:30:00.000Z",
  );

  const leapFebruary = istMonthBounds("2028-02");
  assert.equal(leapFebruary.endDate, "2028-02-29");
  assert.equal(leapFebruary.endDateExclusive, "2028-03-01");
});

test("T11-03 future work date rejected", () => {
  const beforeIstMidnight = new Date("2026-05-31T18:29:59.999Z");
  assert.equal(istToday(beforeIstMidnight), "2026-05-31");
  assert.equal(isFutureWorkDate("2026-06-01", beforeIstMidnight), true);
  assert.equal(isFutureWorkDate("2026-05-31", beforeIstMidnight), false);
  assert.throws(
    () => assertWorkDateNotFuture("2026-06-01", beforeIstMidnight),
    /future/i,
  );
  assert.doesNotThrow(() =>
    assertWorkDateNotFuture("2026-05-31", beforeIstMidnight),
  );

  const atIstMidnight = new Date("2026-05-31T18:30:00.000Z");
  assert.equal(istToday(atIstMidnight), "2026-06-01");
  assert.equal(isFutureWorkDate("2026-06-01", atIstMidnight), false);
  assert.doesNotThrow(() => assertWorkDateNotFuture("2026-06-01", atIstMidnight));

  assert.throws(() => istWorkDate("not-a-date"), /invalid/i);
  assert.throws(() => istMonthBounds("2026-13"), /month/i);
  assert.throws(() => istMonthBounds("2026-00"), /month/i);
  assert.throws(
    () => assertWorkDateNotFuture("2026-02-30", atIstMidnight),
    /invalid/i,
  );
});

test("T11-04 no floating-point rounding drift over 10000 items", () => {
  // 80001 / 2 = 40000.5, which half-up rounds to 40001 per item.
  // Float accumulation would drift (40000.5 * 10000 = 400005000).
  const count = 10000;
  const days = Array.from({ length: count }, () => "HALF_DAY");
  const pay = calculatePay(
    {
      costRatePaise: 80001,
      nightAllowancePaise: 0,
      otherAllowancePaise: 0,
      days,
      nightShift: false,
    },
    DEFAULT_POLICY_SNAPSHOT,
  );
  assert.equal(pay.payGrossPaise, 40001 * count);
  assert.equal(Number.isSafeInteger(pay.payGrossPaise), true);
  assert.equal(Number.isInteger(pay.payGrossPaise), true);
  assert.equal(pay.lines.length, count);

  const invoice = calculateInvoice(
    {
      billRatePaise: 120001,
      nightAllowancePaise: 0,
      otherAllowancePaise: 0,
      days: Array.from({ length: count }, () => "HALF_DAY"),
      nightShift: false,
      allowancesBillable: false,
      intraState: true,
    },
    DEFAULT_POLICY_SNAPSHOT,
  );
  const expectedSubtotal = 60001 * count;
  // GST is charged on the invoice subtotal, each component rounded once.
  const expectedCgst = (expectedSubtotal * 9) / 100;
  const expectedSgst = expectedCgst;
  assert.equal(invoice.invoiceSubtotalPaise, expectedSubtotal);
  assert.equal(invoice.cgstPaise, expectedCgst);
  assert.equal(invoice.sgstPaise, expectedSgst);
  assert.equal(
    invoice.invoiceTotalPaise,
    expectedSubtotal + expectedCgst + expectedSgst,
  );

  assert.equal(roundHalfUpRatio(BigInt(1), BigInt(2)), BigInt(1));
  assert.equal(roundHalfUpRatio(BigInt(3), BigInt(2)), BigInt(2));
  assert.equal(roundHalfUpRatio(BigInt(499), BigInt(1000)), BigInt(0));
  assert.equal(roundHalfUpRatio(BigInt(500), BigInt(1000)), BigInt(1));
  assert.equal(roundHalfUpRatio(BigInt(1500), BigInt(1000)), BigInt(2));
});
