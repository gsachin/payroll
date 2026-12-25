"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

type ToastItem = {
  id: string;
  message: string;
  duration?: number;
  type?: "success" | "error" | "info";
};

type ToastContextValue = {
  push: (props: Omit<ToastItem, "id">) => string;
  dismiss: (id: string) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const push = useCallback((props: Omit<ToastItem, "id">) => {
    const id = Math.random().toString(36).slice(2, 9);
    const item: ToastItem = { id, ...props };
    setToasts((curr) => [item, ...curr]);
    return id;
  }, []);

  const dismiss = useCallback((id: string) => {
    setToasts((curr) => curr.filter((t) => t.id !== id));
  }, []);

  const value = useMemo(() => ({ push, dismiss }), [push, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="fixed left-1/2 top-0 z-[11000] flex -translate-x-1/2 flex-col-reverse items-center gap-3">
        {toasts.map((t) => (
          <ToastItemView key={t.id} toast={t} onClose={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastItemView({
  toast,
  onClose,
}: {
  toast: ToastItem;
  onClose: (id: string) => void;
}) {
  const { id, message, duration = 2500, type = "info" } = toast;

  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), duration);
    return () => clearTimeout(timer);
  }, [duration]);

  useEffect(() => {
    if (visible) return;
    const t = setTimeout(() => onClose(id), 200);
    return () => clearTimeout(t);
  }, [id, visible, onClose]);

  const base =
    "transform-gpu rounded-md px-4 py-2 text-sm shadow-md text-white will-change-transform";
  const color =
    type === "success"
      ? "bg-emerald-600"
      : type === "error"
        ? "bg-rose-600"
        : "bg-slate-700";

  const animClasses = visible
    ? "opacity-100 translate-y-0"
    : "opacity-0 -translate-y-2";

  return (
    <div
      className={`transition-all duration-200 ease-out ${base} ${color} ${animClasses}`}
      role="status"
      aria-live="polite"
    >
      {message}
    </div>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within a ToastProvider");

  return {
    push: (props: Omit<ToastItem, "id">) => ctx.push(props),
    success: (message: string, duration?: number) =>
      ctx.push({ message, type: "success", duration }),
    error: (message: string, duration?: number) =>
      ctx.push({ message, type: "error", duration }),
    info: (message: string, duration?: number) =>
      ctx.push({ message, type: "info", duration }),
    dismiss: (id: string) => ctx.dismiss(id),
  };
}

export default ToastProvider;
