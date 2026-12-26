/** How long ago a timestamp was. A time ahead of the clock reads as now. */
export function ago(iso: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  const days = Math.floor(minutes / 1440);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

/** At or under 20 %, where phones warn too. */
export const batteryLow = (pct: number) => pct <= 20;

export function formatSize(sizeKb: number): string {
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = sizeKb;
  let unit = 0;
  for (; value >= 1024 && unit < units.length - 1; unit += 1) value /= 1024;
  // One decimal only where it says something: 1.5 MB, but 793 MB.
  return `${value < 10 ? Math.round(value * 10) / 10 : Math.round(value)} ${units[unit]}`;
}

/** The last `count` entries of a log kept oldest first, newest first. */
export const newestFirst = <T>(log: T[], count: number): T[] => log.slice(-count).reverse();
