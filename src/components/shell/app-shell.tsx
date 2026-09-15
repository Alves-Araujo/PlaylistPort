"use client";

import { FlaskConical, Menu, X } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { SessionUserDto } from "@/lib/api-types";
import { Logo } from "../brand/logo";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { AccountMenu } from "./account-menu";
import { NotificationsMenu } from "./notifications-menu";
import { SidebarNav } from "./sidebar-nav";
import { ThemeToggle } from "./theme-toggle";

function SandboxNote() {
  return (
    <div className="rounded-xl border border-warning/25 bg-warning-soft p-3 text-xs text-muted">
      <p className="flex items-center gap-1.5 font-medium text-foreground">
        <FlaskConical aria-hidden className="size-3.5 text-warning" /> Modo sandbox
      </p>
      <p className="mt-1">Contas simuladas com músicas fictícias. Nenhuma plataforma real é acessada.</p>
      <form action="/api/auth/logout" method="post" className="mt-2">
        <button type="submit" className="font-medium text-foreground underline underline-offset-2">
          Sair do sandbox
        </button>
      </form>
    </div>
  );
}

export function AppShell({ user, children }: { user: SessionUserDto; children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-foreground px-3 py-2 text-sm text-background focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Pular para o conteúdo
      </a>

      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r border-border bg-surface/50 px-3 py-5 lg:flex">
        <Link href="/dashboard" className="px-2">
          <Logo />
        </Link>
        <SidebarNav />
        {user.isSandbox && (
          <div className="mt-auto">
            <SandboxNote />
          </div>
        )}
      </aside>

      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navegação">
          <button type="button" aria-label="Fechar menu" className="absolute inset-0 animate-fade-in bg-black/40" onClick={() => setMenuOpen(false)} />
          <aside className="relative flex h-full w-72 max-w-[85%] animate-slide-up flex-col gap-6 border-r border-border bg-surface px-3 py-4">
            <div className="flex items-center justify-between px-2">
              <Logo />
              <Button variant="ghost" size="icon" aria-label="Fechar menu" onClick={() => setMenuOpen(false)}>
                <X />
              </Button>
            </div>
            <SidebarNav onNavigate={() => setMenuOpen(false)} />
            {user.isSandbox && (
              <div className="mt-auto">
                <SandboxNote />
              </div>
            )}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-border bg-background/80 px-4 backdrop-blur-md sm:px-6 lg:px-10">
          <Button variant="ghost" size="icon" className="-ml-2 lg:hidden" aria-label="Abrir menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
            <Menu />
          </Button>
          <Link href="/dashboard" className="lg:hidden">
            <Logo hideText />
          </Link>
          <div className="ml-auto flex items-center gap-1">
            {user.isSandbox && (
              <Badge tone="warning" className="mr-1 hidden sm:inline-flex">
                Sandbox
              </Badge>
            )}
            <ThemeToggle />
            <NotificationsMenu />
            <AccountMenu user={user} />
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 animate-fade-in px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
          {children}
        </main>
      </div>
    </div>
  );
}
