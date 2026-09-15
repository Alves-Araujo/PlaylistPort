import { ChevronDown } from "lucide-react";
import { Section, SectionHeading } from "./section";

const FAQ = [
  {
    q: "Vocês pedem ou guardam minha senha?",
    a: "Nunca. Você entra pela página oficial de autorização do Spotify ou do Google (OAuth). Recebemos apenas tokens de acesso revogáveis, que ficam criptografados e nunca são enviados ao seu navegador.",
  },
  {
    q: "Por que migrar para o YouTube Music pode levar mais de um dia?",
    a: "O YouTube limita quantas buscas e alterações de playlist cada app pode fazer por dia. O PlaylistPort acompanha essa cota, pausa quando ela acaba e retoma automaticamente quando é renovada. Faixas encontradas antes são reaproveitadas sem novas buscas.",
  },
  {
    q: "Posso migrar qualquer playlist do Spotify?",
    a: "O Spotify só permite que apps leiam as faixas de playlists que você criou ou em que colabora. Para migrar uma playlist que você apenas segue, copie-a antes para uma playlist sua no próprio Spotify.",
  },
  {
    q: "A sincronização é instantânea?",
    a: "Nenhuma das plataformas avisa os apps quando uma playlist muda, então o PlaylistPort verifica na frequência que você escolher (por exemplo, a cada hora). As mudanças costumam aparecer dentro desse intervalo.",
  },
  {
    q: "E se uma música não existir na outra plataforma?",
    a: "A migração continua e a faixa aparece no relatório. Quando há várias opções plausíveis, você escolhe a certa — ou cola um link.",
  },
  {
    q: "Vocês usam IA?",
    a: "A correspondência é determinística. A IA é um desempate opcional para candidatas quase idênticas e fica desativada para qualquer plataforma cujos termos não permitem enviar seus dados a modelos de IA — o que hoje inclui o Spotify.",
  },
  {
    q: "O que acontece quando desconecto uma plataforma?",
    a: "Revogamos o acesso quando a plataforma permite e apagamos os dados obtidos por essa conexão, incluindo as sincronizações e os detalhes de migração relacionados.",
  },
];

export function FaqSection() {
  return (
    <Section id="faq" className="bg-surface-2/40">
      <SectionHeading eyebrow="Dúvidas frequentes" title="Perguntas e respostas." />
      <div className="mx-auto mt-12 max-w-3xl divide-y divide-border rounded-2xl border border-border bg-surface">
        {FAQ.map(({ q, a }) => (
          <details key={q} className="group px-5 py-1 sm:px-6 [&_summary::-webkit-details-marker]:hidden">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium">
              {q}
              <ChevronDown aria-hidden className="size-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180" />
            </summary>
            <p className="pb-5 text-sm text-muted">{a}</p>
          </details>
        ))}
      </div>
    </Section>
  );
}
