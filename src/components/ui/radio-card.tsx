"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

interface RadioCardProps {
  name: string;
  value: string;
  checked: boolean;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

/** Card-sized radio option built on a native input, so keyboard navigation works out of the box. */
export function RadioCard({ name, value, checked, onChange, disabled, className, children }: RadioCardProps) {
  return (
    <label
      className={cn(
        "group relative flex cursor-pointer rounded-xl border bg-surface p-4 transition-all duration-150",
        "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/40",
        checked ? "border-accent shadow-[0_0_0_1px_var(--accent)]" : "border-border hover:border-border-strong hover:bg-surface-2/50",
        disabled && "cursor-not-allowed opacity-55 hover:border-border hover:bg-surface",
        className,
      )}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onChange(value)}
        className="sr-only"
      />
      {children}
    </label>
  );
}
