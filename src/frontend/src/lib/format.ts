/** Maximum number of characters shown for a system-generated stitcher name. */
const STITCHER_NAME_MAX = 15;

/**
 * Format a stitcher profile name for user-facing display. System-generated
 * names (the `stitcher_<principal>` defaults the app assigns) longer than 15
 * characters are shortened to their first 15 characters plus an ellipsis.
 * Member-chosen names and short generated names are returned unchanged.
 */
export function formatStitcherName(name: string): string {
  if (!name.startsWith("stitcher_") || name.length <= STITCHER_NAME_MAX) {
    return name;
  }
  return `${name.slice(0, STITCHER_NAME_MAX)}…`;
}

/**
 * Format a nanosecond epoch timestamp (as returned by the backend) into a
 * compact, human-friendly relative time string, e.g. "3h ago" or "2d ago".
 */
export function formatRelativeTime(createdAt: bigint): string {
  const then = Number(createdAt) / 1_000_000;
  const diffMs = Date.now() - then;
  const minutes = Math.floor(diffMs / 60_000);

  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;

  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w ago`;

  return new Date(then).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
