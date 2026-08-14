export function formatMbps(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return '--';
  return value >= 100 ? value.toFixed(0) : value.toFixed(1);
}

export function formatMs(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return '--';
  return value >= 100 ? value.toFixed(0) : value.toFixed(1);
}

export function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Short unique id without pulling in a uuid dependency. */
export function createId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
