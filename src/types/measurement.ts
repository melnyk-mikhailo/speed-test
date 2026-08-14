/** A single stored measurement, positioned on the room map. */
export interface Measurement {
  id: string;
  /** Normalised horizontal position on the room map, 0..1. */
  x: number;
  /** Normalised vertical position on the room map, 0..1. */
  y: number;
  downloadMbps: number;
  /** Omitted when the endpoint could not perform an upload test. */
  uploadMbps?: number;
  pingMs: number;
  jitterMs?: number;
  timestamp: number;
  /** Download payload size used for this run, in MB. Absent on older records. */
  downloadSizeMb?: number;
}

/** Raw output of a single speed test run, before it is bound to a position. */
export interface SpeedTestResult {
  downloadMbps: number;
  uploadMbps: number;
  pingMs: number;
  jitterMs: number;
}

/** Normalised point on the room map. */
export interface Point {
  x: number;
  y: number;
}

export type TestPhase =
  | 'idle'
  | 'latency'
  | 'download'
  | 'upload'
  | 'complete'
  | 'error';

export interface TestProgress {
  phase: TestPhase;
  message: string;
  /** Values filled in so far, so the UI can update live. */
  partial: Partial<SpeedTestResult>;
}
