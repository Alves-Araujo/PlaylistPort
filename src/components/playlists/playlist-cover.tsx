import { ListMusic } from "lucide-react";
import { cn } from "@/lib/cn";

const GRADIENTS = [
  "from-violet-500/30 to-indigo-500/10",
  "from-emerald-500/30 to-teal-500/10",
  "from-rose-500/30 to-orange-500/10",
  "from-sky-500/30 to-cyan-500/10",
  "from-amber-500/30 to-yellow-500/10",
  "from-fuchsia-500/30 to-pink-500/10",
];

function hash(value: string): number {
  let h = 0;
  for (let i = 0; i < value.length; i++) h = (h * 31 + value.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function PlaylistCover({ name, src, className }: { name: string; src?: string | null; className?: string }) {
  return (
    <span className={cn("relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-2", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- cover URLs are short-lived and from several CDNs
        <img src={src} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <span className={cn("grid size-full place-items-center bg-gradient-to-br text-foreground/60", GRADIENTS[hash(name) % GRADIENTS.length])}>
          <ListMusic aria-hidden className="size-5" />
        </span>
      )}
    </span>
  );
}
