import { cn } from "@/lib/cn";

interface ProgressProps {
  value: number;
  max?: number;
  label: string;
  className?: string;
  tone?: "accent" | "success" | "warning";
  indeterminate?: boolean;
}

const TONES = { accent: "bg-accent", success: "bg-success", warning: "bg-warning" } as const;

export function Progress({ value, max = 100, label, className, tone = "accent", indeterminate }: ProgressProps) {
  const percent = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={indeterminate ? undefined : value}
      className={cn("relative h-2 w-full overflow-hidden rounded-full bg-surface-2", className)}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-700 ease-out",
          TONES[tone],
          indeterminate && "w-1/3 animate-pulse-soft",
        )}
        style={indeterminate ? undefined : { width: `${percent}%` }}
      />
    </div>
  );
}
