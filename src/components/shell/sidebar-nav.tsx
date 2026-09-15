"use client";

import { Clock, LayoutDashboard, ListMusic, Plug, Plus, RefreshCw, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { ButtonLink } from "../ui/button";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Painel", icon: LayoutDashboard },
  { href: "/playlists", label: "Minhas playlists", icon: ListMusic },
  { href: "/connections", label: "Conexões", icon: Plug },
  { href: "/syncs", label: "Sincronizações", icon: RefreshCw },
  { href: "/history", label: "Histórico", icon: Clock, match: ["/migrations"] },
  { href: "/settings", label: "Configurações", icon: Settings },
];

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <div className="flex flex-col gap-4">
      <ButtonLink href="/migrate" onClick={onNavigate} className="w-full justify-start" size="md">
        <Plus /> Nova migração
      </ButtonLink>
      <nav aria-label="Principal">
        <ul className="space-y-0.5">
          {NAV_ITEMS.map(({ href, label, icon: Icon, match }) => {
            const active = [href, ...(match ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`));
            return (
              <li key={href}>
                <Link
                  href={href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
                    active ? "bg-surface-2 text-foreground" : "text-muted hover:bg-surface-2/60 hover:text-foreground",
                  )}
                >
                  <Icon aria-hidden className={cn("size-4", active && "text-accent")} />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
