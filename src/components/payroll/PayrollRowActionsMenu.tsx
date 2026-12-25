"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Modal from "@/components/common/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import type { PayrollRow } from "@/components/payroll/Dashboard";

type Props = {
  row: PayrollRow;
  month: string;
  onPaymentRecorded: () => Promise<void>;
};

export default function PayrollRowActionsMenu({ row, month, onPaymentRecorded }: Props) {
  const [open, setOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [isMarking, setIsMarking] = useState(false);
  const toast = useToast();
  const [position, setPosition] = useState<{
    top: number;
    left: number;
    openAbove: boolean;
  } | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const markPayment = async () => {
    if (isMarking) return;
    setIsMarking(true);
    setOpen(false);
    try {
      const response = await fetch("/api/payroll/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId: row.employeeId, month }),
      });
      const result = (await response.json()) as {
        error?: string;
        markedCount?: number;
        alreadyPaidCount?: number;
        throughDate?: string;
      };
      if (!response.ok) throw new Error(result.error || "Unable to mark payment.");

      await onPaymentRecorded();
      toast.success(`Payment status updated of ${row.name}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to mark payment.");
    } finally {
      setIsMarking(false);
    }
  };

  useEffect(() => {
    if (!open) return;

    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;

    const menuWidth = 176;
    const menuHeight = 96;
    const openAbove = window.innerHeight - rect.bottom < menuHeight && rect.top > menuHeight;
    const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
    setPosition({
      top: openAbove ? rect.top - 8 : rect.bottom + 8,
      left,
      openAbove,
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!(event.target instanceof Node)) return;
      if (buttonRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const menu = open && position && typeof document !== "undefined"
    ? createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Payment actions for ${row.name}`}
          style={{
            position: "fixed",
            top: position.top,
            left: position.left,
            width: 176,
            zIndex: 9999,
            ...(position.openAbove ? { transform: "translateY(-100%)" } : {}),
          }}
          className="overflow-hidden rounded-lg border border-slate-200 bg-white p-1 text-sm shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setViewOpen(true);
            }}
            className="block w-full rounded px-3 py-2 text-left text-slate-700 hover:bg-slate-50"
          >
            View Payment
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={isMarking}
            onClick={() => void markPayment()}
            className="block w-full rounded px-3 py-2 text-left text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
          >
            {isMarking ? "Marking Payment…" : "Mark Payment"}
          </button>
        </div>,
        document.body,
      )
    : null;

  return (
    <div className="relative inline-flex items-center gap-2">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-label={`Payment actions for ${row.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-lg leading-none text-slate-600 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600"
        title="Payment actions"
      >
        ⋯
      </button>
      {menu}
      <Modal
        open={viewOpen}
        onClose={() => setViewOpen(false)}
        title="Payment Details"
        description={`${row.name} · ${row.projectName}`}
        size="sm"
      >
        <div className="space-y-3">
          {[
            ["Role", row.role],
            ["Rate per day", `₹${row.rate}`],
            ["Days worked (P / H / A)", row.worked],
            ["Gross earned", `₹${row.gross}`],
            ["Advances", `${row.advances} ${row.advanceDeduction}`],
            ["Expenses", `${row.expenses} ${row.expenseDeduction}`],
            ["Net payable", `₹${row.net}`],
            ["Status", row.status],
          ].map(([label, value]) => (
            <div key={label} className="grid grid-cols-2 gap-3 text-sm">
              <span className="text-slate-500">{label}</span>
              <span className="font-medium text-slate-900">{value}</span>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}