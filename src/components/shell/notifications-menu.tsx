"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useApi } from "@/hooks/use-api";
import { apiFetch } from "@/lib/api-client";
import type { NotificationDto } from "@/lib/api-types";
import { cn } from "@/lib/cn";
import { formatRelative } from "@/lib/format";
import { buttonStyles } from "../ui/button";
import { Popover } from "../ui/popover";

export function NotificationsMenu() {
  const { data, reload } = useApi<{ items: NotificationDto[]; unread: number }>("/api/notifications", { refreshInterval: 30_000 });
  const unread = data?.unread ?? 0;

  const markAllRead = async () => {
    await apiFetch("/api/notifications", { method: "POST", json: {} }).catch(() => undefined);
    await reload();
  };

  return (
    <Popover
      label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
      triggerClassName={cn(buttonStyles("ghost", "icon"), "relative")}
      panelClassName="w-80"
      trigger={
        <>
          <Bell />
          {unread > 0 && <span aria-hidden className="absolute top-2 right-2 size-2 rounded-full bg-accent ring-2 ring-background" />}
        </>
      }
    >
      {(close) => (
        <div>
          <div className="flex items-center justify-between px-2.5 py-2">
            <p className="text-sm font-semibold">Notifications</p>
            {unread > 0 && (
              <button type="button" onClick={markAllRead} className="text-xs font-medium text-muted hover:text-foreground">
                Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {(data?.items ?? []).length === 0 && <li className="px-2.5 py-6 text-center text-sm text-muted">You&apos;re all caught up.</li>}
            {(data?.items ?? []).map((n) => (
              <li key={n.id}>
                <Link
                  href={n.href ?? "/dashboard"}
                  onClick={close}
                  className="flex gap-2.5 rounded-lg px-2.5 py-2.5 hover:bg-surface-2"
                >
                  <span aria-hidden className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-accent")} />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{n.title}</span>
                    <span className="line-clamp-2 block text-xs text-muted">{n.body}</span>
                    <span className="mt-1 block text-[11px] text-muted/80">{formatRelative(n.createdAt)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Popover>
  );
}
