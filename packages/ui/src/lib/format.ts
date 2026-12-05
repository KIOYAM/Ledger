const DAY_FORMAT = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

const TIME_FORMAT = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

export function isValidDate(value: string | undefined): boolean {
  if (!value) return false;
  return !Number.isNaN(new Date(value).getTime());
}

export function formatDateTime(value: string | undefined): string {
  if (!isValidDate(value)) return '—';
  const date = new Date(value!);
  return `${DAY_FORMAT.format(date)}, ${TIME_FORMAT.format(date)}`;
}

const SHORT_DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

/** Date only: "Dec 5". Use for list rows where the time is noise. */
export function formatDate(value: string | undefined): string {
  if (!isValidDate(value)) return '—';
  return SHORT_DAY.format(new Date(value!));
}

export function formatTime(value: string | undefined): string {
  if (!isValidDate(value)) return '—';
  return TIME_FORMAT.format(new Date(value!));
}

export function dayKey(value: string | undefined): string {
  if (!isValidDate(value)) return 'unknown';
  const date = new Date(value!);
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDayHeading(key: string): string {
  if (key === 'unknown') return 'Unknown date';
  const date = new Date(`${key}T00:00:00`);
  if (Number.isNaN(date.getTime())) return key;
  return DAY_FORMAT.format(date);
}

export function formatDuration(startMs: number, endMs: number): string {
  const diff = Math.max(0, endMs - startMs);
  if (diff < 1000) return '<1s';
  const seconds = Math.round(diff / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const restSeconds = seconds % 60;
  if (minutes < 60) return `${minutes}m ${restSeconds}s`;
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  if (hours < 24) return `${hours}h ${restMinutes}m`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

export function relativeFromNow(value: string | undefined): string {
  if (!isValidDate(value)) return '—';
  const diff = Date.now() - new Date(value!).getTime();
  if (diff < 60_000) return 'just now';
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function shortId(id: string): string {
  return id.slice(0, 8);
}

export function trimPath(path: string, max = 46): string {
  if (path.length <= max) return path;
  return `…${path.slice(path.length - max + 1)}`;
}
