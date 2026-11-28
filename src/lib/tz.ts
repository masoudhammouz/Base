/** The store's wall-clock time zone (same as formatDate / reports). */
export const STORE_TZ = "Asia/Hebron";

/** Milliseconds the zone is ahead of UTC at `date` (DST-aware). */
function offsetMs(date: Date, tz = STORE_TZ) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const m = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return Date.UTC(+m.year, +m.month - 1, +m.day, +m.hour, +m.minute, +m.second) - Math.floor(date.getTime() / 1000) * 1000;
}

/** "2026-12-01T10:00" typed by the admin (store time) → the real instant. */
export function fromLocalInput(value: string, tz = STORE_TZ): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value.trim());
  if (!m) return null;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let d = new Date(wall - offsetMs(new Date(wall), tz));
  d = new Date(wall - offsetMs(d, tz)); // second pass settles DST edges
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Instant → "YYYY-MM-DDTHH:mm" in store time, for <input type="datetime-local">. */
export function toLocalInput(d: Date | string | null | undefined, tz = STORE_TZ): string {
  if (!d) return "";
  const date = new Date(d);
  return new Date(date.getTime() + offsetMs(date, tz)).toISOString().slice(0, 16);
}
