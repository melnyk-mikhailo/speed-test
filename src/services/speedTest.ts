import type { SpeedTestResult, TestProgress } from '../types/measurement.ts';
import { activeEndpoint, type SpeedTestEndpoint } from './endpoint.ts';

/** Selectable download payload sizes, in MB. Smaller = less data, noisier result. */
export const TEST_SIZES_MB = [1, 3, 5, 10] as const;
/** Default download payload. Large enough that latency does not dominate. */
export const DEFAULT_DOWNLOAD_SIZE_MB = 5;
/** Upload payload as a fraction of the download payload. Uplinks are slower. */
export const UPLOAD_RATIO = 0.4;
/** Latency samples. Enough to see jitter without making the test feel slow. */
export const LATENCY_SAMPLES = 5;

/** Upload payload paired with a given download size. */
export function uploadSizeFor(downloadSizeMb: number): number {
  return Math.max(0.25, Math.round(downloadSizeMb * UPLOAD_RATIO * 100) / 100);
}

/** Total bytes a single run transfers, for the "data per test" hint in the UI. */
export function totalTransferMb(downloadSizeMb: number): number {
  return Math.round((downloadSizeMb + uploadSizeFor(downloadSizeMb)) * 10) / 10;
}

/** Narrows an arbitrary number to one of the offered sizes. */
export function isTestSize(value: unknown): value is number {
  return typeof value === 'number' && (TEST_SIZES_MB as readonly number[]).includes(value);
}

const MB = 1_000_000;
const REQUEST_TIMEOUT_MS = 45_000;

/**
 * Result of a run. `uploadMbps` is absent when the endpoint could not perform a
 * real upload — we never invent a number for it.
 */
export interface SpeedTestRunResult extends Omit<SpeedTestResult, 'uploadMbps'> {
  uploadMbps?: number;
  uploadError?: string;
}

export class SpeedTestError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'SpeedTestError';
  }
}

type ProgressFn = (progress: TestProgress) => void;

export interface SpeedTestOptions {
  endpoint?: SpeedTestEndpoint;
  onProgress?: ProgressFn;
  signal?: AbortSignal;
  /** Download payload in MB. Upload is derived from it via `uploadSizeFor`. */
  downloadSizeMb?: number;
}

function toMbps(bytes: number, seconds: number): number {
  if (seconds <= 0) return 0;
  return (bytes * 8) / seconds / MB;
}

/** Combines an external abort signal with a timeout. */
function withTimeout(signal: AbortSignal | undefined, ms: number): {
  signal: AbortSignal;
  done: () => void;
} {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Request timed out')), ms);
  const onAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    done: () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    },
  };
}

/**
 * Round-trip latency samples against the endpoint.
 * Returns every sample so the caller can derive ping and jitter.
 */
export async function measureLatency(
  endpoint: SpeedTestEndpoint,
  samples = LATENCY_SAMPLES,
  signal?: AbortSignal,
): Promise<number[]> {
  const latencies: number[] = [];

  // One warm-up request so TLS/connection setup is not counted as latency.
  await safeFetch(endpoint.latencyUrl(), { cache: 'no-store' }, signal).catch(() => undefined);

  for (let i = 0; i < samples; i += 1) {
    const start = performance.now();
    const response = await safeFetch(endpoint.latencyUrl(), { cache: 'no-store' }, signal);
    await response.arrayBuffer();
    latencies.push(performance.now() - start);
  }

  if (latencies.length === 0) {
    throw new SpeedTestError('No latency samples could be collected.');
  }
  return latencies;
}

/** Average of a list of numbers. */
export function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/** Mean absolute difference between consecutive samples. */
export function jitterFrom(latencies: number[]): number {
  if (latencies.length < 2) return 0;
  const deltas: number[] = [];
  for (let i = 1; i < latencies.length; i += 1) {
    deltas.push(Math.abs(latencies[i]! - latencies[i - 1]!));
  }
  return average(deltas);
}

/**
 * Downloads a fixed payload and measures throughput.
 *
 * Timing starts at the first received chunk, so connection setup and server
 * think-time are excluded and the number reflects transfer speed rather than
 * round-trip latency.
 */
export async function measureDownload(
  endpoint: SpeedTestEndpoint,
  sizeMb = DEFAULT_DOWNLOAD_SIZE_MB,
  pingMs = 0,
  signal?: AbortSignal,
): Promise<number> {
  const bytes = Math.round(sizeMb * MB);
  const requestStart = performance.now();
  const response = await safeFetch(endpoint.downloadUrl(bytes), { cache: 'no-store' }, signal);

  const body = response.body;
  if (!body) {
    // No streaming support: fall back to whole-response timing.
    const buffer = await response.arrayBuffer();
    const elapsed = Math.max((performance.now() - requestStart - pingMs) / 1000, 0.001);
    return toMbps(buffer.byteLength, elapsed);
  }

  const reader = body.getReader();
  let received = 0;
  let chunks = 0;
  let firstChunkAt = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (firstChunkAt === 0) firstChunkAt = performance.now();
      chunks += 1;
      received += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  if (received === 0) {
    throw new SpeedTestError('Download test returned no data.');
  }

  const end = performance.now();
  // Normally the clock runs from the first chunk, which excludes connection
  // setup and server think-time. If the whole payload arrived in one chunk that
  // window is meaningless, so fall back to latency-corrected total elapsed time.
  const seconds =
    chunks > 1
      ? (end - firstChunkAt) / 1000
      : Math.max((end - requestStart - pingMs) / 1000, 0.001);

  return toMbps(received, seconds);
}

/** Incompressible payload, so intermediaries cannot cheat the measurement. */
function randomPayload(bytes: number): Uint8Array {
  const data = new Uint8Array(bytes);
  const CHUNK = 65_536; // crypto.getRandomValues() per-call limit
  for (let offset = 0; offset < bytes; offset += CHUNK) {
    crypto.getRandomValues(data.subarray(offset, Math.min(offset + CHUNK, bytes)));
  }
  return data;
}

/**
 * Uploads a fixed payload and measures throughput.
 *
 * The browser gives no visibility into upload progress with `fetch`, so total
 * elapsed time is used, minus one round trip to compensate for latency.
 */
export async function measureUpload(
  endpoint: SpeedTestEndpoint,
  sizeMb = uploadSizeFor(DEFAULT_DOWNLOAD_SIZE_MB),
  pingMs = 0,
  signal?: AbortSignal,
): Promise<number> {
  const url = endpoint.uploadUrl();
  if (!url) {
    throw new SpeedTestError('This endpoint does not support upload tests.');
  }

  const bytes = Math.round(sizeMb * MB);
  const payload = randomPayload(bytes);
  const body = payload.buffer as ArrayBuffer;

  const start = performance.now();
  const response = await safeFetch(
    url,
    {
      method: 'POST',
      body,
      cache: 'no-store',
      headers: { 'Content-Type': 'application/octet-stream' },
    },
    signal,
  );
  await response.arrayBuffer();

  const seconds = Math.max((performance.now() - start - pingMs) / 1000, 0.001);
  return toMbps(bytes, seconds);
}

async function safeFetch(
  url: string,
  init: RequestInit,
  signal?: AbortSignal,
): Promise<Response> {
  const { signal: combined, done } = withTimeout(signal, REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...init, signal: combined });
    if (!response.ok) {
      throw new SpeedTestError(`Endpoint responded with HTTP ${response.status}.`);
    }
    return response;
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof SpeedTestError) throw error;
    throw new SpeedTestError(
      'Could not reach the speed-test endpoint. Check your connection or try again.',
      error,
    );
  } finally {
    done();
  }
}

/**
 * Runs the full test: latency → download → upload.
 * Latency runs first so the download and upload numbers can be latency-corrected.
 */
export async function runSpeedTest(options: SpeedTestOptions = {}): Promise<SpeedTestRunResult> {
  const endpoint = options.endpoint ?? activeEndpoint;
  const { onProgress, signal } = options;
  const downloadSizeMb = options.downloadSizeMb ?? DEFAULT_DOWNLOAD_SIZE_MB;
  const partial: Partial<SpeedTestResult> = {};

  const report = (phase: TestProgress['phase'], message: string) => {
    onProgress?.({ phase, message, partial: { ...partial } });
  };

  report('latency', 'Testing latency...');
  const latencies = await measureLatency(endpoint, LATENCY_SAMPLES, signal);
  partial.pingMs = average(latencies);
  partial.jitterMs = jitterFrom(latencies);

  report('download', 'Testing download...');
  partial.downloadMbps = await measureDownload(endpoint, downloadSizeMb, partial.pingMs, signal);

  report('upload', 'Testing upload...');
  let uploadMbps: number | undefined;
  let uploadError: string | undefined;
  try {
    uploadMbps = await measureUpload(endpoint, uploadSizeFor(downloadSizeMb), partial.pingMs, signal);
    partial.uploadMbps = uploadMbps;
  } catch (error) {
    if (signal?.aborted) throw error;
    uploadError =
      error instanceof SpeedTestError ? error.message : 'Upload test unavailable';
  }

  report('complete', 'Test complete');

  return {
    downloadMbps: partial.downloadMbps,
    pingMs: partial.pingMs,
    jitterMs: partial.jitterMs,
    ...(uploadMbps !== undefined ? { uploadMbps } : {}),
    ...(uploadError !== undefined ? { uploadError } : {}),
  };
}
