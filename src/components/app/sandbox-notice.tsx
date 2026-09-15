import { FlaskConical } from "lucide-react";

/** Explains that sandbox connections are simulated (no login page) and how to use a real account. */
export function SandboxNotice() {
  return (
    <div role="status" className="flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning-soft p-4 text-sm sm:flex-row sm:items-center">
      <FlaskConical aria-hidden className="size-5 shrink-0 text-warning" />
      <div className="flex-1 text-muted">
        <p className="font-medium text-foreground">Você está no modo sandbox</p>
        <p>
          As contas aqui são <strong>simuladas</strong>: conectar não abre a tela de login e nenhuma conta real é usada. Para usar sua conta do Spotify de verdade, saia do
          sandbox e entre com “Continuar com Spotify” (é preciso configurar as credenciais do app no <code className="font-mono">.env</code>).
        </p>
      </div>
      <form action="/api/auth/logout" method="post">
        <button type="submit" className="shrink-0 rounded-lg border border-border bg-surface px-3 py-1.5 text-[13px] font-medium hover:bg-surface-2">
          Sair do sandbox
        </button>
      </form>
    </div>
  );
}
