import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main id="main" className="grid min-h-dvh place-items-center px-4">
      <div className="text-center">
        <Link href="/" className="mx-auto flex w-fit" aria-label="Início">
          <Logo />
        </Link>
        <p className="mt-10 font-mono text-sm text-muted">404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Esta página não existe</h1>
        <p className="mt-2 text-sm text-muted">Ela pode ter sido removida, ou o link está errado.</p>
        <ButtonLink href="/dashboard" className="mt-6">
          Voltar ao painel
        </ButtonLink>
      </div>
    </main>
  );
}
