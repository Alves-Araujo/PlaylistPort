import { FlaskConical, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { PlatformMark } from "@/components/platform/platform-mark";
import { buttonStyles } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/cn";
import { getEnv, isGoogleConfigured, isSpotifyConfigured } from "@/lib/env";
import { sanitizeReturnTo } from "@/server/auth/oauth-flow";
import { getCurrentUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  const returnTo = sanitizeReturnTo(next);
  if (await getCurrentUser()) redirect(returnTo);

  const env = getEnv();
  const providers = [
    { platform: "SPOTIFY" as const, slug: "spotify", label: "Continuar com Spotify", ready: isSpotifyConfigured(env) },
    { platform: "YOUTUBE" as const, slug: "youtube", label: "Continuar com Google (YouTube)", ready: isGoogleConfigured(env) },
  ];
  const anyReady = providers.some((p) => p.ready);

  return (
    <main id="main" className="relative grid min-h-dvh place-items-center px-4 py-12">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 [background:radial-gradient(45%_40%_at_50%_0%,var(--accent-soft),transparent_75%)]" />
      <div className="w-full max-w-sm animate-slide-up">
        <Link href="/" className="mx-auto flex w-fit" aria-label="Início">
          <Logo />
        </Link>
        <div className="mt-8 rounded-2xl border border-border bg-surface p-6 shadow-xs sm:p-8">
          <h1 className="text-xl font-semibold tracking-tight">Entrar no {APP_NAME}</h1>
          <p className="mt-1 text-sm text-muted">Conecte uma conta de música para começar. Você pode adicionar a outra depois.</p>

          {error && (
            <Alert tone="danger" className="mt-5">
              {error}
            </Alert>
          )}

          <div className="mt-6 space-y-2.5">
            {providers.map((provider) =>
              provider.ready ? (
                <a
                  key={provider.slug}
                  href={`/api/auth/${provider.slug}/connect?returnTo=${encodeURIComponent(returnTo)}`}
                  className={cn(buttonStyles("outline", "lg"), "w-full justify-start gap-3")}
                >
                  <PlatformMark platform={provider.platform} size="sm" />
                  {provider.label}
                </a>
              ) : (
                <div
                  key={provider.slug}
                  aria-disabled
                  className={cn(buttonStyles("outline", "lg"), "pointer-events-none w-full justify-start gap-3 opacity-50")}
                >
                  <PlatformMark platform={provider.platform} size="sm" />
                  <span className="truncate">{provider.label}</span>
                  <span className="ml-auto text-xs font-normal">não configurado</span>
                </div>
              ),
            )}
          </div>

          {!anyReady && (
            <p className="mt-3 text-xs text-muted">
              O login real ainda não está disponível: faltam as credenciais OAuth no arquivo <code className="font-mono">.env</code>. Veja o{" "}
              <code className="font-mono">README.md</code>.
            </p>
          )}

          {env.SANDBOX_MODE && (
            <>
              <div className="my-6 flex items-center gap-3 text-xs text-muted">
                <span className="h-px flex-1 bg-border" /> ou <span className="h-px flex-1 bg-border" />
              </div>
              <form action="/api/auth/sandbox" method="post">
                <button type="submit" className={cn(buttonStyles("secondary", "lg"), "w-full")}>
                  <FlaskConical /> Testar no sandbox
                </button>
              </form>
              <p className="mt-2 text-center text-xs text-muted">
                Só para desenvolvimento local · contas <strong>simuladas</strong> e músicas fictícias, sem login real.
              </p>
            </>
          )}

          <p className="mt-7 flex items-start gap-2 border-t border-border pt-5 text-xs text-muted">
            <Lock aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            Você autoriza o acesso na própria página da plataforma. O {APP_NAME} nunca vê sua senha.
          </p>
        </div>
        <p className="mt-6 text-center text-xs text-muted">
          Ao continuar, você concorda com nossa{" "}
          <Link href="/privacy" className="underline hover:text-foreground">
            política de privacidade
          </Link>
          .
        </p>
      </div>
    </main>
  );
}
