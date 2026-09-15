import Link from "next/link";
import { Logo } from "../brand/logo";
import { ThemeToggle } from "../shell/theme-toggle";
import { ButtonLink } from "../ui/button";

const LINKS = [
  { href: "#how-it-works", label: "Como funciona" },
  { href: "#platforms", label: "Plataformas" },
  { href: "#matching", label: "Correspondência" },
  { href: "#faq", label: "Dúvidas" },
];

export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="sticky top-0 z-40 border-b border-transparent bg-background/75 backdrop-blur-md supports-[backdrop-filter]:border-border/60">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" aria-label="Início">
          <Logo />
        </Link>
        <nav aria-label="Principal" className="hidden md:block">
          <ul className="flex items-center gap-6 text-sm text-muted">
            {LINKS.map((link) => (
              <li key={link.href}>
                <a href={link.href} className="transition-colors hover:text-foreground">
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <ThemeToggle />
          {signedIn ? (
            <ButtonLink href="/dashboard" size="sm">
              Abrir painel
            </ButtonLink>
          ) : (
            <>
              <ButtonLink href="/login" variant="ghost" size="sm" className="hidden sm:inline-flex">
                Entrar
              </ButtonLink>
              <ButtonLink href="/login" size="sm">
                Começar
              </ButtonLink>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
