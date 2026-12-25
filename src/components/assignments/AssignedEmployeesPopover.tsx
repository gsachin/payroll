"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Props = {
  employees: Array<{ id: string; name: string | null }>;
};

type PopoverPosition = {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  openAbove: boolean;
};

export default function AssignedEmployeesPopover({ employees }: Props) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<PopoverPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const popoverId = useId();

  const cancelClose = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  };

  const scheduleClose = () => {
    cancelClose();
    closeTimerRef.current = setTimeout(() => setOpen(false), 140);
  };

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;

      const rect = trigger.getBoundingClientRect();
      const width = Math.min(288, window.innerWidth - 16);
      const preferredHeight = Math.min(256, window.innerHeight - 16);
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const openAbove = spaceBelow < Math.min(180, preferredHeight) && spaceAbove > spaceBelow;
      const availableHeight = Math.max(96, openAbove ? spaceAbove : spaceBelow);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));

      setPosition({
        top: openAbove ? rect.top - 8 : rect.bottom + 8,
        left,
        width,
        maxHeight: Math.min(preferredHeight, availableHeight),
        openAbove,
      });
    };

    updatePosition();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (triggerRef.current?.contains(event.target) || popoverRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [open]);

  useEffect(() => () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  }, []);

  const popover = open && position && typeof document !== "undefined"
    ? createPortal(
        <div
          id={popoverId}
          ref={popoverRef}
          role="region"
          aria-label="Assigned employees"
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
          style={{
            position: "fixed",
            top: position.top,
            left: position.left,
            width: position.width,
            maxHeight: position.maxHeight,
            transform: position.openAbove ? "translateY(-100%)" : undefined,
            zIndex: 9999,
          }}
          className="overflow-y-auto overscroll-contain rounded-lg border border-slate-200 bg-white shadow-xl"
        >
          <div className="sticky top-0 border-b border-slate-100 bg-white px-3 py-2">
            <p className="text-xs font-semibold text-slate-800">Assigned Employees</p>
            <p className="text-[11px] text-slate-500">{employees.length} {employees.length === 1 ? "employee" : "employees"}</p>
          </div>
          {employees.length ? (
            <ul className="divide-y divide-slate-100">
              {employees.map((employee, index) => (
                <li key={employee.id} className="px-3 py-2 text-sm text-slate-700">
                  <span className="mr-2 text-xs text-slate-400">{index + 1}.</span>
                  {employee.name || "Unnamed employee"}
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-4 text-sm text-slate-500">No employees assigned.</p>
          )}
        </div>,
        document.body,
      )
    : null;

  return (
    <div
      className="inline-flex items-center gap-2"
      onMouseEnter={() => {
        cancelClose();
        setOpen(true);
      }}
      onMouseLeave={scheduleClose}
    >
      <span className="font-medium text-slate-800">{employees.length}</span>
      {employees.length ? (
        <button
          ref={triggerRef}
          type="button"
          aria-expanded={open}
          aria-controls={popoverId}
          aria-label={`View ${employees.length} assigned ${employees.length === 1 ? "employee" : "employees"}`}
          onFocus={() => setOpen(true)}
          onBlur={(event) => {
            if (event.relatedTarget instanceof Node && popoverRef.current?.contains(event.relatedTarget)) return;
            if (!popoverRef.current?.matches(":hover")) setOpen(false);
          }}
          onClick={() => setOpen((current) => !current)}
          className="text-xs font-semibold text-blue-700 underline decoration-blue-300 underline-offset-2 hover:text-blue-900 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          View
        </button>
      ) : (
        <span className="text-xs text-slate-400">No employees</span>
      )}
      {popover}
    </div>
  );
}