import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/cn";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-7", className)}>
      <rect width="32" height="32" rx="9" className="fill-foreground" />
      <path d="M7.5 21c2.6-5.6 5.4-8.4 8.5-8.4s5.9 2.8 8.5 8.4" fill="none" strokeWidth="2.4" strokeLinecap="round" className="stroke-background" />
      <path d="M12 21v-3.2M16 21v-5.6M20 21v-3.2" strokeWidth="1.6" strokeLinecap="round" className="stroke-background/60" />
      <circle cx="7.5" cy="21.5" r="2.3" className="fill-accent" />
      <circle cx="24.5" cy="21.5" r="2.3" className="fill-accent" />
    </svg>
  );
}

export function Logo({ className, hideText }: { className?: string; hideText?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      {!hideText && <span className="text-[15px] font-semibold tracking-tight">{APP_NAME}</span>}
    </span>
  );
}
