"use client";

import { LogOut, Plug, Settings } from "lucide-react";
import Link from "next/link";
import type { SessionUserDto } from "@/lib/api-types";
import { Avatar } from "../ui/avatar";
import { Popover } from "../ui/popover";

export function AccountMenu({ user }: { user: SessionUserDto }) {
  return (
    <Popover
      label="Menu da conta"
      triggerClassName="ml-1 rounded-full transition-opacity hover:opacity-80"
      trigger={<Avatar name={user.name} src={user.avatarUrl} />}
      panelClassName="w-64"
    >
      {(close) => (
        <div>
          <div className="px-2.5 py-2">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            {user.email && <p className="truncate text-xs text-muted">{user.email}</p>}
          </div>
          <div className="my-1 h-px bg-border" />
          <Link href="/settings" onClick={close} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-surface-2">
            <Settings aria-hidden className="size-4 text-muted" /> Configurações
          </Link>
          <Link href="/connections" onClick={close} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-surface-2">
            <Plug aria-hidden className="size-4 text-muted" /> Conexões
          </Link>
          <form action="/api/auth/logout" method="post">
            <button type="submit" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-surface-2">
              <LogOut aria-hidden className="size-4 text-muted" /> {user.isSandbox ? "Sair do sandbox" : "Sair"}
            </button>
          </form>
        </div>
      )}
    </Popover>
  );
}
