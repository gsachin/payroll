import { cn } from "@/lib/utils";

type StepHeaderProps = {
  title: string;
  step: number;
  totalSteps?: number;
  className?: string;
  titleClassName?: string;
};

export function StepHeader({
  title,
  step,
  totalSteps = 7,
  className,
  titleClassName,
}: StepHeaderProps) {
  return (
    <div className={cn("flex items-center justify-between gap-3", className)}>
      <h2
        className={cn(
          "text-xl font-semibold uppercase tracking-[0.3em] text-slate-900",
          titleClassName,
        )}
      >
        {title}
      </h2>
      <div className="rounded-3xl bg-slate-50 px-4 py-2 text-sm text-slate-600">
        Step {step} of {totalSteps}
      </div>
    </div>
  );
}
