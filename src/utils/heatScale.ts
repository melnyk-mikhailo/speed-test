import type { Measurement } from '../types/measurement.ts';
import { qualityOf, scoreOf, WEIGHTS, type Quality } from './scoring.ts';

/**
 * Minimum relative spread in a metric before it counts as a real difference.
 * Below this, stretching near-identical readings across the full red-to-green
 * ramp would invent a difference that is not there.
 */
export const MIN_RELATIVE_SPREAD = 0.03;

export type HeatMode = 'relative' | 'absolute';

export interface HeatScale {
  /**
   * `relative` — colours span the measured range, so the worst spot you found
   * is red and the best is green whatever the absolute speeds are.
   * `absolute` — nothing meaningful to rank, so colours fall back to the fixed
   * quality thresholds.
   */
  mode: HeatMode;
  count: number;
  /** Metrics that actually varied across the set, e.g. `['download', 'ping']`. */
  rankedBy: string[];
  minDownloadMbps: number;
  maxDownloadMbps: number;
  /** Absolute 0..100 score of the lowest- and highest-ranked measurements. */
  minScore: number;
  maxScore: number;
  /** Position of a measurement on the scale, 0 (worst) to 1 (best). */
  positionOf(measurement: Measurement): number;
  /** CSS colour for a measurement, usable directly as `fill`. */
  colorOf(measurement: Measurement): string;
  /** Highest-ranked measurement on this scale, or null when there are none. */
  best(): Measurement | null;
}

const QUALITY_VAR: Record<Quality, string> = {
  excellent: 'var(--good)',
  acceptable: 'var(--ok)',
  poor: 'var(--bad)',
};

let colorMixSupport: boolean | null = null;

/** `color-mix` lets the ramp reuse the theme tokens, so it follows light/dark for free. */
function supportsColorMix(): boolean {
  if (colorMixSupport === null) {
    colorMixSupport =
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('color', 'color-mix(in oklab, red, blue)');
  }
  return colorMixSupport;
}

/** Continuous red → amber → green ramp for `t` in 0..1. */
export function rampColor(t: number): string {
  const clamped = Math.min(1, Math.max(0, t));
  if (!supportsColorMix()) {
    // Nearest bucket, so older browsers still get a meaningful three-step ramp.
    return clamped >= 0.66 ? 'var(--good)' : clamped >= 0.33 ? 'var(--ok)' : 'var(--bad)';
  }
  if (clamped <= 0.5) {
    return `color-mix(in oklab, var(--bad), var(--ok) ${Math.round(clamped * 200)}%)`;
  }
  return `color-mix(in oklab, var(--ok), var(--good) ${Math.round((clamped - 0.5) * 200)}%)`;
}

interface Axis {
  key: string;
  weight: number;
  min: number;
  max: number;
  higherIsBetter: boolean;
  valueOf(m: Measurement): number | undefined;
}

function rangeOf(values: number[]): { min: number; max: number } | null {
  if (values.length === 0) return null;
  return { min: Math.min(...values), max: Math.max(...values) };
}

/** A metric only ranks if it varied by more than noise across the set. */
function varies(min: number, max: number): boolean {
  if (max <= 0) return false;
  return (max - min) / max >= MIN_RELATIVE_SPREAD;
}

/**
 * Builds the colour scale for the current set of measurements.
 *
 * Every spot in one room shares the same uplink, so an absolute scale is the
 * wrong tool twice over: on a slow connection it paints everything red, and on
 * a fast one every reading saturates the score and everything goes green. Both
 * hide exactly the differences this map exists to show. So when a metric varies
 * across the set, the scale spans its measured range instead — and metrics that
 * did not vary are left out of the ranking rather than diluting it.
 */
export function buildHeatScale(measurements: Measurement[]): HeatScale {
  const downloads = measurements.map((m) => m.downloadMbps);
  const uploads = measurements
    .map((m) => m.uploadMbps)
    .filter((v): v is number => v !== undefined);
  const pings = measurements.map((m) => m.pingMs);

  const downloadRange = rangeOf(downloads);
  const uploadRange = rangeOf(uploads);
  const pingRange = rangeOf(pings);

  const axes: Axis[] = [];
  if (downloadRange && varies(downloadRange.min, downloadRange.max)) {
    axes.push({
      key: 'download',
      weight: WEIGHTS.download,
      ...downloadRange,
      higherIsBetter: true,
      valueOf: (m) => m.downloadMbps,
    });
  }
  // Upload only ranks when every measurement has one, otherwise the readings
  // are not comparable on that axis.
  if (uploadRange && uploads.length === measurements.length && varies(uploadRange.min, uploadRange.max)) {
    axes.push({
      key: 'upload',
      weight: WEIGHTS.upload,
      ...uploadRange,
      higherIsBetter: true,
      valueOf: (m) => m.uploadMbps,
    });
  }
  if (pingRange && varies(pingRange.min, pingRange.max)) {
    axes.push({
      key: 'ping',
      weight: WEIGHTS.ping,
      ...pingRange,
      higherIsBetter: false,
      valueOf: (m) => m.pingMs,
    });
  }

  const totalWeight = axes.reduce((sum, a) => sum + a.weight, 0);
  const mode: HeatMode = measurements.length >= 2 && totalWeight > 0 ? 'relative' : 'absolute';

  const relativePosition = (measurement: Measurement): number => {
    let acc = 0;
    for (const axis of axes) {
      const value = axis.valueOf(measurement);
      if (value === undefined) continue;
      const span = axis.max - axis.min;
      const raw = span === 0 ? 1 : (value - axis.min) / span;
      acc += (axis.higherIsBetter ? raw : 1 - raw) * axis.weight;
    }
    return Math.min(1, Math.max(0, acc / totalWeight));
  };

  const positionOf = (measurement: Measurement): number =>
    mode === 'absolute' ? scoreOf(measurement) / 100 : relativePosition(measurement);

  const sorted = [...measurements].sort((a, b) => positionOf(a) - positionOf(b));
  const worst = sorted[0] ?? null;
  const best = sorted[sorted.length - 1] ?? null;

  return {
    mode,
    count: measurements.length,
    rankedBy: axes.map((a) => a.key),
    minDownloadMbps: worst?.downloadMbps ?? 0,
    maxDownloadMbps: best?.downloadMbps ?? 0,
    minScore: worst ? scoreOf(worst) : 0,
    maxScore: best ? scoreOf(best) : 0,
    positionOf,
    colorOf(measurement) {
      if (mode === 'absolute') return QUALITY_VAR[qualityOf(scoreOf(measurement))];
      return rampColor(positionOf(measurement));
    },
    best: () => best,
  };
}
