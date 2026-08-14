/**
 * Speed-test endpoint adapter.
 *
 * All network URLs live here. Swapping to a different provider (or your own
 * server) means writing one more object that satisfies `SpeedTestEndpoint`
 * and exporting it as `activeEndpoint` — nothing else in the app changes.
 */

export interface SpeedTestEndpoint {
  /** Human readable name, shown in the UI footer. */
  readonly name: string;
  /** URL that returns exactly `bytes` bytes of incompressible payload. */
  downloadUrl(bytes: number): string;
  /** URL that accepts a POST body, or `null` when uploads are unsupported. */
  uploadUrl(): string | null;
  /** Tiny (near-zero byte) URL used for round-trip latency probes. */
  latencyUrl(): string;
  /**
   * Optional URL returning JSON about the connection as the server sees it
   * (public IP, ASN, edge location, HTTP protocol). Return `null` if unsupported.
   */
  metaUrl?(): string | null;
  /**
   * Optional URL returning Cloudflare-style `key=value` lines. Used as a
   * fallback when `metaUrl` is unavailable. Return `null` if unsupported.
   */
  traceUrl?(): string | null;
}

/** Cache-buster so intermediate proxies and the browser cache stay out of the way. */
let seq = 0;
function nonce(): string {
  seq += 1;
  return `${Date.now().toString(36)}${seq.toString(36)}`;
}

/**
 * Cloudflare's public speed-test backend — the same one powering
 * https://speed.cloudflare.com. It sends permissive CORS headers, serves an
 * arbitrary number of incompressible bytes, and accepts POST uploads.
 */
export const cloudflareEndpoint: SpeedTestEndpoint = {
  name: 'speed.cloudflare.com',
  downloadUrl(bytes: number) {
    return `https://speed.cloudflare.com/__down?bytes=${bytes}&n=${nonce()}`;
  },
  uploadUrl() {
    return `https://speed.cloudflare.com/__up?n=${nonce()}`;
  },
  latencyUrl() {
    return `https://speed.cloudflare.com/__down?bytes=0&n=${nonce()}`;
  },
  metaUrl() {
    return `https://speed.cloudflare.com/meta?n=${nonce()}`;
  },
  traceUrl() {
    return `https://speed.cloudflare.com/cdn-cgi/trace?n=${nonce()}`;
  },
};

/** The endpoint the application currently uses. */
export const activeEndpoint: SpeedTestEndpoint = cloudflareEndpoint;
