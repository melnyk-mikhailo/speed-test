import type { Measurement } from '../types/measurement.ts';

const STORAGE_KEY = 'speed-room-mapper.measurements.v1';
const SIZE_KEY = 'speed-room-mapper.testSizeMb.v1';

function isMeasurement(value: unknown): value is Measurement {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as Record<string, unknown>;
  return (
    typeof m.id === 'string' &&
    typeof m.x === 'number' &&
    typeof m.y === 'number' &&
    typeof m.downloadMbps === 'number' &&
    typeof m.pingMs === 'number' &&
    typeof m.timestamp === 'number'
  );
}

/** Reads stored measurements. Never throws — corrupt or unavailable storage yields []. */
export function loadMeasurements(): Measurement[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isMeasurement);
  } catch {
    return [];
  }
}

/** Persists measurements. Returns false when storage is unavailable or full. */
export function saveMeasurements(measurements: Measurement[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(measurements));
    return true;
  } catch {
    return false;
  }
}

export function clearMeasurements(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* nothing we can do */
  }
}

/** Reads the saved test size, or null when nothing valid is stored. */
export function loadTestSize(): number | null {
  try {
    const raw = localStorage.getItem(SIZE_KEY);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

export function saveTestSize(sizeMb: number): void {
  try {
    localStorage.setItem(SIZE_KEY, String(sizeMb));
  } catch {
    /* nothing we can do */
  }
}
