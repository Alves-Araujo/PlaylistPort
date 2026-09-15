"use client";

import { useMemo, useState } from "react";
import type { Platform } from "@/domain/platform";
import type { MigrationDetailDto, MigrationItemDto, MigrationItemStatusDto } from "@/lib/api-types";
import { cn } from "@/lib/cn";
import { Button } from "../ui/button";
import { ReviewPanel } from "./review-panel";
import { ScoreBadge, TrackStatusIcon, trackStatusLabel } from "./track-status";

type Filter = "all" | "review" | "missing" | "added" | "failed";

const FILTERS: Array<{ id: Filter; label: string; statuses: MigrationItemStatusDto[] | null }> = [
  { id: "all", label: "All", statuses: null },
  { id: "review", label: "Needs review", statuses: ["NEEDS_REVIEW"] },
  { id: "missing", label: "Not found", statuses: ["NOT_FOUND"] },
  { id: "added", label: "Added", statuses: ["ADDED", "ALREADY_PRESENT"] },
  { id: "failed", label: "Failed", statuses: ["FAILED", "SKIPPED"] },
];

const RESOLVABLE = new Set<MigrationItemStatusDto>(["NEEDS_REVIEW", "NOT_FOUND", "FAILED", "SKIPPED"]);

interface ReportProps {
  detail: MigrationDetailDto;
  targetPlatform: Platform;
  onResolved: (detail: MigrationDetailDto) => void;
  initialFilter?: Filter;
}

export function MigrationReport({ detail, targetPlatform, onResolved, initialFilter = "all" }: ReportProps) {
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [openItem, setOpenItem] = useState<string | null>(null);

  const counts = useMemo(() => {
    const result = {} as Record<Filter, number>;
    for (const f of FILTERS) result[f.id] = f.statuses ? detail.items.filter((i) => f.statuses!.includes(i.status)).length : detail.items.length;
    return result;
  }, [detail.items]);

  const visible = useMemo(() => {
    const statuses = FILTERS.find((f) => f.id === filter)!.statuses;
    return statuses ? detail.items.filter((i) => statuses.includes(i.status)) : detail.items;
  }, [detail.items, filter]);

  return (
    <section id="report" aria-labelledby="report-heading" className="scroll-mt-20 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 id="report-heading" className="text-sm font-semibold">
          Tracks
        </h2>
        <div role="tablist" aria-label="Filter tracks" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                filter === f.id ? "border-foreground bg-foreground text-background" : "border-border text-muted hover:text-foreground",
              )}
            >
              {f.label} <span className="tabular-nums opacity-70">{counts[f.id]}</span>
            </button>
          ))}
        </div>
      </div>

      <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
        {visible.length === 0 && <li className="px-4 py-10 text-center text-sm text-muted">Nothing here.</li>}
        {visible.map((item) => (
          <TrackRow
            key={item.id}
            item={item}
            open={openItem === item.id}
            onToggle={() => setOpenItem((current) => (current === item.id ? null : item.id))}
          >
            {openItem === item.id && (
              <ReviewPanel
                jobId={detail.job.id}
                item={item}
                targetPlatform={targetPlatform}
                onResolved={(next) => {
                  setOpenItem(null);
                  onResolved(next);
                }}
              />
            )}
          </TrackRow>
        ))}
      </ul>
    </section>
  );
}

function TrackRow({ item, open, onToggle, children }: { item: MigrationItemDto; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  const resolvable = RESOLVABLE.has(item.status);
  return (
    <li className="px-4 py-3 [contain-intrinsic-size:auto_64px] [content-visibility:auto]">
      <div className="flex items-center gap-3">
        <TrackStatusIcon status={item.status} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm">
            <span className="font-medium">{item.source.title}</span>
            <span className="text-muted"> — {item.source.artists.join(", ")}</span>
          </p>
          <p className="truncate text-xs text-muted">
            {item.target && (item.status === "ADDED" || item.status === "ALREADY_PRESENT" || item.status === "MATCHED")
              ? `→ ${item.target.title}${item.target.artists.length ? ` — ${item.target.artists.join(", ")}` : ""}${item.matchMethod === "USER" ? " · chosen by you" : ""}`
              : item.errorMessage ?? trackStatusLabel(item.status)}
          </p>
        </div>
        {item.matchScore !== null && item.status !== "NOT_FOUND" && <ScoreBadge score={item.matchScore} />}
        {resolvable && (
          <Button size="sm" variant={item.status === "NEEDS_REVIEW" ? "outline" : "ghost"} onClick={onToggle} aria-expanded={open}>
            {open ? "Close" : item.status === "NEEDS_REVIEW" ? "Review" : "Find"}
          </Button>
        )}
      </div>
      {children}
    </li>
  );
}
