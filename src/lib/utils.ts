import { cn } from "@/lib/utils";

export function cnUtil(...inputs: (string | undefined | null | false)[]) {
  return inputs.filter(Boolean).join(" ");
}

export { cnUtil as cn };
