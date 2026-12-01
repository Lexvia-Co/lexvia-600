import type { ComponentProps } from "react";
import { cn } from "cn";

// Use the platform's picker arrow, keyboard search and mobile selection sheet.
export function NativeSelect({ className, ...props }: ComponentProps<"select">) {
  return <select data-slot="native-select" className={cn(
    "min-h-12 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-base text-foreground shadow-xs",
    "focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    "disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive", className,
  )} {...props} />;
}
