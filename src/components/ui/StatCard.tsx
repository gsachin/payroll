"use client";

import { cn } from "@/lib/utils";

type StatCardProps = {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  iconClassName?: string;
  iconBgClassName?: string;
};

export function StatCard({
  title,
  value,
  subtitle,
  icon,
  iconClassName,
  iconBgClassName,
}: StatCardProps) {
  return (
    <div className="flex items-center rounded-lg border border-slate-100 bg-white px-4 py-4 shadow-card">
      {/* Icon */}
      <div
        className={cn(
          "flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-full",
          iconBgClassName,
        )}
      >
        <div className={cn("h-8 w-8", iconClassName)}>{icon}</div>
      </div>

      {/* Content */}
      <div className="ml-6">
        <div className="text-lg font-medium">{title}</div>

        <div className="mt-6 text-[30px] font-bold leading-none tracking-tigh">
          {value}
        </div>
        {subtitle && <div className="text-xm text-slate-400">{subtitle}</div>}
      </div>
    </div>
  );
}
