import type { QuotaUsageDto } from "@/lib/api-types";
import { formatDateTime } from "@/lib/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Progress } from "../ui/progress";

const LABELS: Record<string, string> = { default: "API units (reads & writes)", search: "Track searches" };

export function QuotaCard({ usage }: { usage: QuotaUsageDto[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>YouTube API quota today</CardTitle>
        <CardDescription>
          Shared by everyone using this server. Resets at midnight Pacific Time
          {usage[0] && ` (${formatDateTime(usage[0].resetsAt)})`}.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 sm:grid-cols-2">
        {usage.map((bucket) => {
          const ratio = bucket.limit ? bucket.used / bucket.limit : 0;
          return (
            <div key={bucket.bucket}>
              <div className="flex items-baseline justify-between text-sm">
                <span className="text-muted">{LABELS[bucket.bucket] ?? bucket.bucket}</span>
                <span className="font-medium tabular-nums">
                  {bucket.used.toLocaleString("en-US")} / {bucket.limit.toLocaleString("en-US")}
                </span>
              </div>
              <Progress
                value={bucket.used}
                max={bucket.limit}
                label={LABELS[bucket.bucket] ?? bucket.bucket}
                tone={ratio > 0.9 ? "warning" : "accent"}
                className="mt-2"
              />
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
