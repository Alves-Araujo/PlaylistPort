import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <nav aria-label="Progresso">
      <p className="text-sm text-muted sm:hidden">
        Passo {current + 1} de {steps.length} · <span className="font-medium text-foreground">{steps[current]}</span>
      </p>
      <ol className="hidden items-center gap-2 sm:flex">
        {steps.map((step, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <li key={step} className="flex flex-1 items-center gap-2" aria-current={active ? "step" : undefined}>
              <span
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold transition-colors",
                  done && "bg-accent text-accent-foreground",
                  active && "bg-foreground text-background",
                  !done && !active && "bg-surface-2 text-muted",
                )}
              >
                {done ? <Check aria-hidden className="size-3.5" /> : index + 1}
              </span>
              <span className={cn("truncate text-[13px]", active ? "font-medium text-foreground" : "text-muted")}>{step}</span>
              {index < steps.length - 1 && <span aria-hidden className={cn("h-px flex-1", done ? "bg-accent" : "bg-border")} />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
