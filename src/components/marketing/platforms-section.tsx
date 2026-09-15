import { PLATFORMS, PLATFORM_INFO } from "@/domain/platform";
import { PlatformMark } from "../platform/platform-mark";
import { Badge } from "../ui/badge";
import { Section, SectionHeading } from "./section";

export function PlatformsSection() {
  return (
    <Section id="platforms" className="bg-surface-2/40">
      <SectionHeading
        eyebrow="Plataformas suportadas"
        title="Começando com duas. Feito para muitas."
        description="Toda integração usa o mesmo motor, então novas plataformas já chegam com migração, sincronização e correspondência inteligente."
      />
      <ul className="mt-14 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {PLATFORMS.map((platform) => {
          const info = PLATFORM_INFO[platform];
          return (
            <li key={platform} className="flex items-center gap-4 rounded-2xl border border-border bg-surface p-5">
              <PlatformMark platform={platform} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{info.name}</p>
                <p className="truncate text-sm text-muted">{info.available ? "Migração e sincronização" : `Planejado · ${info.roadmap}`}</p>
              </div>
              {info.available ? (
                <Badge tone="success" dot>
                  Disponível
                </Badge>
              ) : (
                <Badge>Em breve</Badge>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mx-auto mt-6 max-w-2xl text-center text-xs text-muted">
        Os nomes das plataformas são marcas de seus respectivos donos. O PlaylistPort é um produto independente, sem afiliação, endosso ou patrocínio delas.
      </p>
    </Section>
  );
}
