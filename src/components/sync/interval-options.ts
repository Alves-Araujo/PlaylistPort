import { formatInterval } from "@/lib/format";

const CANDIDATES = [15, 30, 60, 180, 360, 720, 1440];

export function intervalOptions(minMinutes: number): Array<{ value: number; label: string }> {
  return CANDIDATES.filter((m) => m >= minMinutes).map((value) => ({ value, label: formatInterval(value) }));
}
