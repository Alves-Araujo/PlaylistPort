/** YouTube Data API quotas reset at midnight Pacific Time. */
export const QUOTA_TIME_ZONE = "America/Los_Angeles";

function zonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

/** Offset (in ms) of the time zone relative to UTC at the given instant. */
function timeZoneOffsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Calendar day key (YYYY-MM-DD) in the quota time zone. */
export function quotaDayKey(date: Date = new Date(), timeZone = QUOTA_TIME_ZONE): string {
  const p = zonedParts(date, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** The next midnight in the quota time zone, as a UTC instant. DST-safe. */
export function nextQuotaReset(date: Date = new Date(), timeZone = QUOTA_TIME_ZONE): Date {
  const p = zonedParts(date, timeZone);
  const tomorrowUtcGuess = Date.UTC(p.year, p.month - 1, p.day + 1, 0, 0, 0);
  let result = tomorrowUtcGuess - timeZoneOffsetMs(new Date(tomorrowUtcGuess), timeZone);
  // Re-evaluate once: the offset may differ at the target instant around DST transitions.
  result = tomorrowUtcGuess - timeZoneOffsetMs(new Date(result), timeZone);
  return new Date(result);
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };
