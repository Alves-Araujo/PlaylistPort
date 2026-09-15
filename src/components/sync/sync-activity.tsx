import { CircleAlert, CircleMinus, CirclePlus, Link2, TriangleAlert } from "lucide-react";
import { platformName, type Platform } from "@/domain/platform";
import type { SyncEventDto, SyncRunDto } from "@/lib/api-types";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/cn";
import { RelativeTime } from "../app/relative-time";
import { Badge } from "../ui/badge";

function describe(event: SyncEventDto, platforms: { A: Platform; B: Platform }): string {
  const where = event.side ? platformName(platforms[event.side]) : "";
  if (event.status === "PENDING") return `Atualizando o ${where}…`;
  switch (event.type) {
    case "ADD":
      return event.actor === "USER" ? `Você adicionou no ${where}` : `O ${APP_NAME} adicionou no ${where}`;
    case "REMOVE":
      return event.actor === "USER" ? `Você removeu do ${where}` : `O ${APP_NAME} removeu do ${where}`;
    case "LINK":
      return `Já estava no ${where} — vinculada`;
    case "UNMATCHED":
      return `Nenhuma correspondência confiável no ${where}`;
    case "ERROR":
      return `Não foi possível atualizar o ${where}${event.errorMessage ? `: ${event.errorMessage}` : ""}`;
  }
}

const ICONS = { ADD: CirclePlus, REMOVE: CircleMinus, LINK: Link2, UNMATCHED: TriangleAlert, ERROR: CircleAlert } as const;
const TONES = { ADD: "text-success", REMOVE: "text-muted", LINK: "text-accent", UNMATCHED: "text-warning", ERROR: "text-danger" } as const;

export function SyncActivity({ events, platforms }: { events: SyncEventDto[]; platforms: { A: Platform; B: Platform } }) {
  if (events.length === 0) return <p className="px-4 py-8 text-center text-sm text-muted">Nenhuma atividade ainda.</p>;
  return (
    <ul className="divide-y divide-border">
      {events.map((event) => {
        const Icon = ICONS[event.type];
        return (
          <li key={event.id} className="flex items-start gap-3 px-4 py-3">
            <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", TONES[event.type])} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{event.trackLabel ?? "Playlist"}</p>
              <p className="text-xs text-muted">{describe(event, platforms)}</p>
            </div>
            <span className="shrink-0 text-xs text-muted">
              <RelativeTime date={event.createdAt} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const RUN_STATUS = {
  RUNNING: { tone: "accent", label: "em andamento" },
  COMPLETED: { tone: "success", label: "concluída" },
  SKIPPED: { tone: "neutral", label: "sem mudanças" },
  PARTIAL: { tone: "warning", label: "parcial" },
  FAILED: { tone: "danger", label: "falhou" },
} as const;

export function SyncRuns({ runs, platforms }: { runs: SyncRunDto[]; platforms: { A: Platform; B: Platform } }) {
  if (runs.length === 0) return <p className="px-4 py-8 text-center text-sm text-muted">A primeira verificação ainda não rodou.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted">
          <tr className="border-b border-border">
            <th scope="col" className="px-4 py-2 font-medium">
              Verificada
            </th>
            <th scope="col" className="px-4 py-2 font-medium">
              Resultado
            </th>
            <th scope="col" className="px-4 py-2 font-medium">
              → {platformName(platforms.A)}
            </th>
            <th scope="col" className="px-4 py-2 font-medium">
              → {platformName(platforms.B)}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {runs.map((run) => (
            <tr key={run.id}>
              <td className="px-4 py-2.5 whitespace-nowrap text-muted">
                <RelativeTime date={run.startedAt} />
              </td>
              <td className="px-4 py-2.5">
                <Badge tone={RUN_STATUS[run.status].tone}>{RUN_STATUS[run.status].label}</Badge>
                {run.errorMessage && <p className="mt-1 max-w-xs truncate text-xs text-danger">{run.errorMessage}</p>}
              </td>
              <td className="px-4 py-2.5 text-muted tabular-nums">
                +{run.addedToA} / −{run.removedFromA}
              </td>
              <td className="px-4 py-2.5 text-muted tabular-nums">
                +{run.addedToB} / −{run.removedFromB}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
