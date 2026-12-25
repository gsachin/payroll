import { cn } from "@/lib/utils";

type DatePickerProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
};

export function DatePicker({
  id,
  label,
  value,
  onChange,
  className,
}: DatePickerProps) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-0.5 block text-[10px] font-medium leading-none text-slate-500">
        {label}
      </label>
      <input
        id={id}
        name={id}
        type="month"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "h-8 w-full min-w-0 rounded-md border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 outline-none hover:border-slate-300 focus:border-blue-400 focus:ring-2 focus:ring-blue-100",
          className,
        )}
      />
    </div>
  );
}