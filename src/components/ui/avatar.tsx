import { cn } from "@/lib/cn";
import { initials } from "@/lib/format";

export function Avatar({ name, src, className }: { name: string; src?: string | null; className?: string }) {
  return (
    <span
      className={cn(
        "inline-grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-accent-soft text-xs font-semibold text-accent",
        className,
      )}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote avatar domains vary by provider
        <img src={src} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
      ) : (
        <span aria-hidden>{initials(name) || "?"}</span>
      )}
    </span>
  );
}
