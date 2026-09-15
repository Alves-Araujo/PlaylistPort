import { ListMusic, Plug, Workflow } from "lucide-react";
import { Section, SectionHeading } from "./section";

const STEPS = [
  {
    icon: Plug,
    title: "Conecte suas contas",
    body: "Entre em cada plataforma pela página oficial de autorização. Nunca vemos nem guardamos sua senha.",
  },
  {
    icon: ListMusic,
    title: "Escolha uma playlist",
    body: "Defina de onde ela vem e para onde vai — uma playlist nova ou uma que você já tem.",
  },
  {
    icon: Workflow,
    title: "Migre ou mantenha sincronizado",
    body: "As migrações rodam em segundo plano. Ative a sincronização e as mudanças de um lado passam para o outro periodicamente.",
  },
];

export function HowItWorks() {
  return (
    <Section id="how-it-works">
      <SectionHeading eyebrow="Como funciona" title="Três passos. Sem planilhas." description="De duas bibliotecas separadas a uma playlist que está em todo lugar." />
      <ol className="mt-14 grid gap-4 md:grid-cols-3">
        {STEPS.map(({ icon: Icon, title, body }, index) => (
          <li key={title} className="relative rounded-2xl border border-border bg-surface p-6 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
                <Icon aria-hidden className="size-5" />
              </span>
              <span className="font-mono text-xs text-muted">0{index + 1}</span>
            </div>
            <h3 className="mt-5 font-semibold">{title}</h3>
            <p className="mt-2 text-sm text-muted">{body}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}
