"use client";

import { cn } from "@/lib/utils";

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
  hint?: string;
  containerClassName?: string;
  variant?: "default" | "filter";
};

export function Input({
  label,
  error,
  hint,
  containerClassName,
  className,
  id,
  variant = "default",
  ...props
}: InputProps) {
  const inputId = id ?? props.name;

  if (variant === "filter") {
    return (
      <div className={cn("relative", containerClassName)}>
        {label && (
          <label
            htmlFor={inputId}
            className="absolute left-4 top-0 z-10 -translate-y-1/2 bg-white px-1 text-[13px] font-medium leading-none text-slate-500"
          >
            {label}
          </label>
        )}
        <input
          id={inputId}
          className={cn(
            "h-[50px] w-full rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-900 outline-none transition-all shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-slate-300 focus:border-slate-300 focus:ring-2 focus:ring-slate-100",
            className,
          )}
          {...props}
        />
        {error ? (
          <p className="mt-1 text-xs text-red-600">{error}</p>
        ) : hint ? (
          <p className="mt-1 text-xs text-slate-500">{hint}</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className={cn("space-y-1.5", containerClassName)}>
      {label && (
        <label
          htmlFor={inputId}
          className="block text-sm font-medium text-slate-700"
        >
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={cn(
          "w-full rounded-lg border bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-2",
          error
            ? "border-red-300 focus:border-red-500 focus:ring-red-100"
            : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-100",
          className,
        )}
        {...props}
      />
      {error ? (
        <p className="text-xs text-red-600">{error}</p>
      ) : hint ? (
        <p className="text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}
