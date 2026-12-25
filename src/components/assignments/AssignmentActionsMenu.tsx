"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";

type Props = {
  assignmentId: string;
  projectId: string;
};

export default function AssignmentActionsMenu({
  assignmentId,
  projectId,
}: Props) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    function handleDocClick(event: MouseEvent) {
      if (!(event.target instanceof Node)) return;

      const clickedInsideButton = buttonRef.current?.contains(event.target);
      const clickedInsideMenu = menuRef.current?.contains(event.target);
      if (!clickedInsideButton && !clickedInsideMenu) {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleDocClick);
    return () => document.removeEventListener("mousedown", handleDocClick);
  }, []);

  useEffect(() => {
    if (!open || !buttonRef.current) return;

    const rect = buttonRef.current.getBoundingClientRect();
    const menuWidth = 208;
    const spaceAbove = rect.top;
    const spaceBelow = window.innerHeight - rect.bottom;
    const shouldOpenAbove = spaceAbove > 220 || spaceAbove > spaceBelow;

    const top = shouldOpenAbove ? rect.top - 8 : rect.bottom + 8;
    let left = rect.right - menuWidth;
    if (left < 8) left = 8;
    if (left + menuWidth > window.innerWidth - 8)
      left = window.innerWidth - menuWidth - 8;

    setPos({ top, left });
  }, [open]);

  return (
    <div className="relative inline-block">
      <button
        type="button"
        ref={buttonRef}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen((current) => !current);
        }}
        aria-expanded={open}
        className="rounded-md bg-white p-2 text-slate-500 hover:bg-slate-50"
        title="Actions"
      >
        ⋯
      </button>

      {open && pos && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              style={{
                position: "fixed",
                top: pos.top,
                left: pos.left,
                width: 208,
                zIndex: 9999,
              }}
              className="rounded-xl border border-slate-200 bg-white shadow-lg"
            >
              <div className="py-2">
                <Link
                  href={`/dashboard/projects/${projectId}/assignments/add?assignmentId=${assignmentId}`}
                  className="block w-full px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  onClick={() => setOpen(false)}
                >
                  Edit Assignment
                </Link>
                <Link
                  href={`/dashboard/projects/${projectId}/assignments`}
                  className="block w-full px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  onClick={() => setOpen(false)}
                >
                  View Assignments
                </Link>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
