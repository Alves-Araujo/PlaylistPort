import type { PlatformDto } from "@/lib/api-types";
import { cn } from "@/lib/cn";
import { PlatformMark } from "../platform/platform-mark";
import { Badge } from "../ui/badge";
import { buttonStyles } from "../ui/button";

export function connectHref(platform: PlatformDto, returnTo: string): string {
  return `/api/auth/${platform.slug}/connect?returnTo=${encodeURIComponent(returnTo)}`;
}

interface CardProps {
  platform: PlatformDto;
  returnTo?: string;
  /** Sandbox users get simulated connections without a login page. */
  sandbox?: boolean;
}

export function PlatformConnectionCard({ platform, returnTo = "/dashboard", sandbox = false }: CardProps) {
  const connection = platform.connection;
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-border bg-surface p-5 shadow-xs">
      <PlatformMark platform={platform.id} size="lg" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{platform.name}</p>
        <p className="truncate text-sm text-muted">
          {connection ? connection.displayName : platform.configured ? "Não conectado" : "Não configurado neste servidor"}
        </p>
      </div>
      {connection?.status === "ACTIVE" ? (
        <Badge tone={connection.isSandbox ? "warning" : "success"} dot>
          {connection.isSandbox ? "Simulado" : "Conectado"}
        </Badge>
      ) : connection ? (
        <a href={connectHref(platform, returnTo)} className={buttonStyles("outline", "sm")}>
          Reconectar
        </a>
      ) : (
        <a
          href={connectHref(platform, returnTo)}
          aria-disabled={!platform.configured}
          className={cn(buttonStyles("primary", "sm"), !platform.configured && "pointer-events-none opacity-40")}
        >
          {sandbox ? "Conectar (simulado)" : "Conectar"}
        </a>
      )}
    </div>
  );
}
