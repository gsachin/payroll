"use client";

import { cn } from "@/lib/utils";

type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
  error?: string;
  hint?: string;
  variant?: "default" | "filter";
  options: {
    value: string;
    label: string;
    description?: string;
  }[];
};

export function Select({
  label,
  error,
  hint,
  variant = "default",
  options,
  className,
  id,
  value,
  ...props
}: SelectProps) {
  const selectId = id ?? props.name;

  /* -----------------------------------------
     FILTER VARIANT
     ----------------------------------------- */
  if (variant === "filter") {
    return (
      <div className="relative">
        {/* Floating label */}
        {label && (
          <label
            htmlFor={selectId}
            className="absolute left-4 top-0 z-10 -translate-y-1/2 bg-white px-1 text-[13px] font-medium leading-none text-slate-500"
          >
            {label}
          </label>
        )}

        {/* Select */}
        <select
          id={selectId}
          value={value ?? ""}
          className={cn(
            "h-[50px] w-full",
            "appearance-none",
            "rounded-lg",
            "border border-slate-200",
            "bg-white",
            "px-4 pr-12 pt-3",
            "text-sm font-semibold text-slate-900",
            "outline-none",
            "transition-all",
            "shadow-[0_1px_3px_rgba(15,23,42,0.04)]",
            "hover:border-slate-300",
            "focus:border-slate-300",
            "focus:ring-2 focus:ring-slate-100",
            "cursor-pointer",
            error && "border-red-300 focus:border-red-300",
            className,
          )}
          {...props}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        {/* Chevron */}
        <svg
          className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#0B2A63]"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>

        {error ? (
          <p className="mt-1 text-xs text-red-600">{error}</p>
        ) : hint ? (
          <p className="mt-1 text-xs text-slate-500">{hint}</p>
        ) : null}
      </div>
    );
  }

  /* -----------------------------------------
     DEFAULT VARIANT
     Existing form select
     ----------------------------------------- */
  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={selectId}
          className="block text-sm font-medium text-slate-700"
        >
          {label}
        </label>
      )}

      <div className="relative">
        <select
          id={selectId}
          value={value ?? ""}
          className={cn(
            "w-full appearance-none rounded-lg border bg-white px-3 py-2.5 pr-10 text-sm text-slate-900 outline-none transition focus:ring-2",
            error
              ? "border-red-300 focus:border-red-500 focus:ring-red-100"
              : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-100",
            className,
          )}
          {...props}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        <svg
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>

      {error ? (
        <p className="text-xs text-red-600">{error}</p>
      ) : hint ? (
        <p className="text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}
