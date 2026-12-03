/**
 * Format an ISO 8601 timestamp as a short relative label: "now", "2m ago",
 * "32m ago", "5h ago", "3d ago". Falls back to a calendar date beyond a week.
 */

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

export function relativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const thenMs = then.getTime();
  if (Number.isNaN(thenMs)) {
    return "";
  }

  const diffSeconds = Math.round((now.getTime() - thenMs) / 1000);

  // Future timestamps (clock skew) collapse to "now".
  if (diffSeconds < 45) {
    return "now";
  }
  if (diffSeconds < HOUR) {
    const minutes = Math.round(diffSeconds / MINUTE);
    return `${minutes}m ago`;
  }
  if (diffSeconds < DAY) {
    const hours = Math.round(diffSeconds / HOUR);
    return `${hours}h ago`;
  }
  if (diffSeconds < WEEK) {
    const days = Math.round(diffSeconds / DAY);
    return `${days}d ago`;
  }

  return then.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}
