"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Modal from "@/components/common/Modal";

type Props = {
  employeeName: string;
  open: boolean;
  position: { top: number; left: number } | null;
  placement?: "above" | "below";
  onClose: () => void;
  onViewDetails: () => void;
  onAddAdvance: () => void;
  onEditAdvance: () => void;
  onSkipDeduction: () => void;
  onResumeDeduction: () => void;
  onDeleteAdvance: () => void;
};

type ActionProps = {
  label: string;
  description?: string;
  tone?: string;
  onClick: () => void;
  icon: React.ReactNode;
};

function Action({
  label,
  description,
  tone = "text-slate-700",
  onClick,
  icon,
}: ActionProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-start gap-3 px-3 py-2 text-left hover:bg-slate-50 ${tone}`}
    >
      <span className="mt-0.5">{icon}</span>
      <span>
        <span className="block text-xs font-semibold">{label}</span>
        {description ? (
          <span className="block text-[10px] leading-tight text-slate-500">
            {description}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function Icon({ children }: { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className="h-4 w-4 shrink-0"
    >
      {children}
    </svg>
  );
}

export default function AdvanceActionsPopover({
  employeeName,
  open,
  position,
  placement = "above",
  onClose,
  onViewDetails,
  onAddAdvance,
  onEditAdvance,
  onSkipDeduction,
  onResumeDeduction,
  onDeleteAdvance,
}: Props) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleteNotes, setDeleteNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (deleteOpen) return;
      if (
        !(event.target instanceof Node) ||
        !menuRef.current?.contains(event.target)
      )
        onClose();
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [deleteOpen, open, onClose]);

  if (!open || !position) return null;
  const run = (action: () => void) => {
    onClose();
    action();
  };
  const style = {
    position: "fixed" as const,
    top: position.top,
    left: position.left,
    width: 220,
    zIndex: 9999,
    ...(placement === "above" ? { transform: "translateY(-100%)" } : {}),
  };

  return (
    <>
      {createPortal(
        <div
          ref={menuRef}
          style={style}
          className="overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
        >
          <Action
            label="View Details"
            onClick={() => run(onViewDetails)}
            icon={
              <Icon>
                <circle cx="12" cy="12" r="8" />
                <circle cx="12" cy="12" r="2" />
              </Icon>
            }
          />
          <Action
            label="Add Advance"
            onClick={() => run(onAddAdvance)}
            icon={
              <Icon>
                <path d="M12 5v14M5 12h14" />
              </Icon>
            }
          />
          <Action
            label="Edit Advance"
            onClick={() => run(onEditAdvance)}
            icon={
              <Icon>
                <path d="m4 16-1 5 5-1L19 9l-4-4L4 16Z" />
              </Icon>
            }
          />
          <div className="my-1 border-t border-slate-100" />
          <Action
            label="Skip Deduction"
            description="Do not deduct from payments"
            tone="text-orange-600"
            onClick={() => run(onSkipDeduction)}
            icon={
              <Icon>
                <circle cx="12" cy="12" r="8" />
                <path d="M8 12h8" />
              </Icon>
            }
          />
          <Action
            label="Resume Deduction"
            description="Start auto deduction again"
            onClick={() => run(onResumeDeduction)}
            icon={
              <Icon>
                <path d="M12 3v13m0 0 5-5m-5 5-5-5M4 21h16" />
              </Icon>
            }
          />
          <div className="my-1 border-t border-slate-100" />
          <Action
            label="Delete Advance"
            tone="text-red-600"
            onClick={() => setDeleteOpen(true)}
            icon={
              <Icon>
                <path d="M4 7h16m-10 4v6m4-6v6M9 7V4h6v3m-9 0 1 13h10l1-13" />
              </Icon>
            }
          />
        </div>,
        document.body,
      )}
      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete Advance"
        description="Are you sure you want to delete this advance? This action cannot be undone."
        size="md"
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            setDeleteOpen(false);
            onDeleteAdvance();
          }}
        >
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
              <span className="font-semibold text-slate-700">Employee</span>
              <span className="font-semibold text-slate-900">
                {employeeName}
              </span>
              <span className="font-semibold text-slate-700">Advance Date</span>
              <span className="font-semibold text-slate-900">-</span>
              <span className="font-semibold text-slate-700">
                Advance Amount
              </span>
              <span className="font-semibold text-slate-900">-</span>
              <span className="font-semibold text-slate-700">
                Outstanding Amount
              </span>
              <span className="font-semibold text-slate-900">-</span>
            </div>
          </div>
          <div className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 text-sm">
            <p className="font-semibold text-orange-800">
              This advance will be moved to deleted records.
            </p>
            <p className="text-xs text-orange-700">
              It will not be visible in active lists but can be viewed in
              history.
            </p>
          </div>
          <div>
            <label
              htmlFor="deleteReason"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Reason for Deletion <span className="text-red-500">*</span>
            </label>
            <select
              id="deleteReason"
              value={deleteReason}
              onChange={(event) => setDeleteReason(event.target.value)}
              required
              className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700"
            >
              <option value="">Select reason</option>
              <option>Incorrect entry</option>
              <option>Duplicate advance</option>
              <option>Employee request</option>
              <option>Other</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="deleteNotes"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Additional Notes (Optional)
            </label>
            <textarea
              id="deleteNotes"
              value={deleteNotes}
              onChange={(event) => setDeleteNotes(event.target.value)}
              rows={2}
              placeholder="Add any additional notes about this deletion..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700"
            />
          </div>
          <div className="flex gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setDeleteOpen(false)}
              className="h-11 flex-1 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-11 flex-1 rounded-lg bg-red-600 text-sm font-semibold text-white hover:bg-red-700"
            >
              Delete Advance
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
