"use client";

import { useEffect, useState } from "react";
import { formatDateTime, formatRelative } from "@/lib/format";

/** Relative timestamp that refreshes every 30 seconds. */
export function RelativeTime({ date, fallback = "Nunca" }: { date: string | null; fallback?: string }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  if (!date) return <span>{fallback}</span>;
  return (
    <time dateTime={date} title={formatDateTime(date)} suppressHydrationWarning>
      {formatRelative(date, now)}
    </time>
  );
}
