import { CircleAlert, CircleMinus, CirclePlus, Link2, TriangleAlert } from "lucide-react";
import { platformName, type Platform } from "@/domain/platform";
import type { SyncEventDto, SyncRunDto } from "@/lib/api-types";
import { cn } from "@/lib/cn";
import { APP_NAME } from "@/lib/brand";
import { RelativeTime } from "../app/relative-time";
import { Badge } from "../ui/badge";

function describe(event: SyncEventDto, platforms: { A: Platform; B: Platform }): string {
  const where = event.side ? platformName(platforms[event.side]) : "";
  if (event.status === "PENDING") return `Updating ${where}…`;
  switch (event.type) {
    case "ADD":
      return event.actor === "USER" ? `You added it on ${where}` : `${APP_NAME} added it to ${where}`;
    case "REMOVE":
      return event.actor === "USER" ? `You removed it on ${where}` : `${APP_NAME} removed it from ${where}`;
    case "LINK":
      return `Already on ${where} — linked`;
    case "UNMATCHED":
      return `No confident match on ${where}`;
    case "ERROR":
      return `Couldn't update ${where}${event.errorMessage ? `: ${event.errorMessage}` : ""}`;
  }
}

const ICONS = { ADD: CirclePlus, REMOVE: CircleMinus, LINK: Link2, UNMATCHED: TriangleAlert, ERROR: CircleAlert } as const;
const TONES = { ADD: "text-success", REMOVE: "text-muted", LINK: "text-accent", UNMATCHED: "text-warning", ERROR: "text-danger" } as const;

export function SyncActivity({ events, platforms }: { events: SyncEventDto[]; platforms: { A: Platform; B: Platform } }) {
  if (events.length === 0) return <p className="px-4 py-8 text-center text-sm text-muted">No activity yet.</p>;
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

const RUN_TONE = { RUNNING: "accent", COMPLETED: "success", SKIPPED: "neutral", PARTIAL: "warning", FAILED: "danger" } as const;

export function SyncRuns({ runs, platforms }: { runs: SyncRunDto[]; platforms: { A: Platform; B: Platform } }) {
  if (runs.length === 0) return <p className="px-4 py-8 text-center text-sm text-muted">The first check hasn&apos;t run yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted">
          <tr className="border-b border-border">
            <th scope="col" className="px-4 py-2 font-medium">Checked</th>
            <th scope="col" className="px-4 py-2 font-medium">Result</th>
            <th scope="col" className="px-4 py-2 font-medium">→ {platformName(platforms.A)}</th>
            <th scope="col" className="px-4 py-2 font-medium">→ {platformName(platforms.B)}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {runs.map((run) => (
            <tr key={run.id}>
              <td className="px-4 py-2.5 whitespace-nowrap text-muted">
                <RelativeTime date={run.startedAt} />
              </td>
              <td className="px-4 py-2.5">
                <Badge tone={RUN_TONE[run.status]}>{run.status === "SKIPPED" ? "No changes" : run.status.toLowerCase()}</Badge>
                {run.errorMessage && <p className="mt-1 max-w-xs truncate text-xs text-danger">{run.errorMessage}</p>}
              </td>
              <td className="px-4 py-2.5 tabular-nums text-muted">
                +{run.addedToA} / −{run.removedFromA}
              </td>
              <td className="px-4 py-2.5 tabular-nums text-muted">
                +{run.addedToB} / −{run.removedFromB}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
