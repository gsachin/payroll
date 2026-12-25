"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type AdvanceActionsMenuProps = {
  employeeName: string;
  onViewDetails: () => void;
  onAddAdvance: () => void;
  onEditAdvance: () => void;
  onSkipDeduction: () => void;
  onResumeDeduction: () => void;
  onDeleteAdvance: () => void;
};

type MenuActionProps = {
  label: string;
  description?: string;
  tone?: "default" | "warning" | "danger";
  onClick: () => void;
  children: React.ReactNode;
};

function MenuIcon({ children }: { children: React.ReactNode }) {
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

function MenuAction({
  label,
  description,
  tone = "default",
  onClick,
  children,
}: MenuActionProps) {
  const textClass =
    tone === "danger"
      ? "text-red-600"
      : tone === "warning"
        ? "text-orange-600"
        : "text-slate-700";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-start gap-3 px-3 py-2 text-left hover:bg-slate-50 ${textClass}`}
    >
      <span className="mt-0.5">{children}</span>
      <span>
        <span className="block text-xs font-semibold">{label}</span>
        {description ? (
          <span className="mt-0.5 block text-[10px] leading-tight text-slate-500">
            {description}
          </span>
        ) : null}
      </span>
    </button>
  );
}

export default function AdvanceActionsMenu({
  employeeName,
  onViewDetails,
  onAddAdvance,
  onEditAdvance,
  onSkipDeduction,
  onResumeDeduction,
  onDeleteAdvance,
}: AdvanceActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{
    top: number;
    left: number;
  } | null>(null);

  useEffect(() => {
    function closeOnOutsideClick(event: MouseEvent) {
      if (
        !(event.target instanceof Node) ||
        buttonRef.current?.contains(event.target) ||
        menuRef.current?.contains(event.target)
      )
        return;
      setOpen(false);
    }
    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, []);

  useEffect(() => {
    if (!open || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const menuWidth = 220;
    const menuHeight = 290;
    const top =
      rect.top > menuHeight ? rect.top - menuHeight - 8 : rect.bottom + 8;
    const left = Math.max(
      8,
      Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8),
    );
    setPosition({ top, left });
  }, [open]);

  const runAction = (action: () => void) => {
    setOpen(false);
    action();
  };
  return (
    <div className="relative inline-block">
      <button
        ref={buttonRef}
        type="button"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen((current) => !current);
        }}
        aria-label={`Actions for ${employeeName}`}
        aria-expanded={open}
        className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-lg leading-none text-slate-700 hover:bg-slate-50"
      >
        ⋮
      </button>
      {open && position && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              style={{
                position: "fixed",
                top: position.top,
                left: position.left,
                width: 220,
                zIndex: 9999,
              }}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
            >
              <MenuAction
                label="View Details"
                onClick={() => runAction(onViewDetails)}
              >
                <MenuIcon>
                  <circle cx="12" cy="12" r="8" />
                  <circle cx="12" cy="12" r="2" />
                </MenuIcon>
              </MenuAction>
              <MenuAction
                label="Add Advance"
                onClick={() => runAction(onAddAdvance)}
              >
                <MenuIcon>
                  <path d="M12 5v14M5 12h14" />
                </MenuIcon>
              </MenuAction>
              <MenuAction
                label="Edit Advance"
                onClick={() => runAction(onEditAdvance)}
              >
                <MenuIcon>
                  <path d="m4 16-1 5 5-1L19 9l-4-4L4 16Z" />
                </MenuIcon>
              </MenuAction>
              <div className="my-1 border-t border-slate-100" />
              <MenuAction
                label="Skip Deduction"
                description="Do not deduct from payments"
                tone="warning"
                onClick={() => runAction(onSkipDeduction)}
              >
                <MenuIcon>
                  <circle cx="12" cy="12" r="8" />
                  <path d="M8 12h8" />
                </MenuIcon>
              </MenuAction>
              <MenuAction
                label="Resume Deduction"
                description="Start auto deduction again"
                onClick={() => runAction(onResumeDeduction)}
              >
                <MenuIcon>
                  <path d="M12 3v13m0 0 5-5m-5 5-5-5M4 21h16" />
                </MenuIcon>
              </MenuAction>
              <div className="my-1 border-t border-slate-100" />
              <MenuAction
                label="Delete Advance"
                tone="danger"
                onClick={() => runAction(onDeleteAdvance)}
              >
                <MenuIcon>
                  <path d="M4 7h16m-10 4v6m4-6v6M9 7V4h6v3m-9 0 1 13h10l1-13" />
                </MenuIcon>
              </MenuAction>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
