import type { Measurement } from '../types/measurement.ts';

/**
 * Reference values that map to a full sub-score. They are deliberately simple
 * fixed targets rather than a relative ranking, so a score means the same thing
 * across sessions and can be compared between rooms.
 */
export const TARGET_DOWNLOAD_MBPS = 100;
export const TARGET_UPLOAD_MBPS = 25;
/** Ping at or below this is perfect; at or above PING_FLOOR_MS scores zero. */
export const TARGET_PING_MS = 20;
export const PING_FLOOR_MS = 150;

export const WEIGHTS = {
  download: 0.5,
  upload: 0.25,
  ping: 0.25,
} as const;

export type Quality = 'excellent' | 'acceptable' | 'poor';

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Overall quality score, 0..100.
 *
 * When a measurement has no upload figure (endpoint could not upload), the
 * upload weight is redistributed across download and ping so scores stay
 * comparable instead of being unfairly penalised.
 */
export function scoreOf(m: Measurement): number {
  const download = clamp01(m.downloadMbps / TARGET_DOWNLOAD_MBPS);
  const ping = clamp01((PING_FLOOR_MS - m.pingMs) / (PING_FLOOR_MS - TARGET_PING_MS));

  if (m.uploadMbps === undefined) {
    const total = WEIGHTS.download + WEIGHTS.ping;
    return Math.round(
      ((download * WEIGHTS.download + ping * WEIGHTS.ping) / total) * 100,
    );
  }

  const upload = clamp01(m.uploadMbps / TARGET_UPLOAD_MBPS);
  return Math.round(
    (download * WEIGHTS.download + upload * WEIGHTS.upload + ping * WEIGHTS.ping) * 100,
  );
}

export function qualityOf(score: number): Quality {
  if (score >= 70) return 'excellent';
  if (score >= 40) return 'acceptable';
  return 'poor';
}

/** The highest-scoring measurement, or null when there are none. */
export function bestMeasurement(measurements: Measurement[]): Measurement | null {
  if (measurements.length === 0) return null;
  return measurements.reduce((best, m) => (scoreOf(m) > scoreOf(best) ? m : best));
}
