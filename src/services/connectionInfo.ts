import { activeEndpoint, type SpeedTestEndpoint } from './endpoint.ts';

/** One line in the terminal readout. `value` of `null` renders as "unavailable". */
export interface InfoField {
  label: string;
  value: string | null;
  /** Shown dimmed after the value, e.g. a unit or caveat. */
  note?: string;
}

export interface ConnectionInfo {
  /** What the server sees: public IP, network operator, edge location. */
  network: InfoField[];
  /** What the browser knows about itself and the local link. */
  client: InfoField[];
  /** Set when the endpoint could not be reached; `network` is then empty. */
  networkError: string | null;
  /** How long the metadata request took, in ms. */
  probeMs: number | null;
  /** Which URL actually answered. */
  source: string | null;
}

const PROBE_TIMEOUT_MS = 8_000;

/** Cloudflare's `/meta` response. Every field is optional — treat it as untrusted. */
interface CloudflareMeta {
  hostname?: string;
  clientIp?: string;
  httpProtocol?: string;
  asn?: number | string;
  asOrganization?: string;
  colo?: string;
  country?: string;
  city?: string;
  region?: string;
  postalCode?: string;
  latitude?: string | number;
  longitude?: string | number;
}

function str(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text.length > 0 ? text : null;
}

function joinNonEmpty(parts: (string | null)[], separator = ', '): string | null {
  const kept = parts.filter((p): p is string => Boolean(p));
  return kept.length > 0 ? kept.join(separator) : null;
}

async function fetchWithTimeout(url: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    return await fetch(url, { cache: 'no-store', signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Parses Cloudflare's `key=value`-per-line trace format. */
function parseTrace(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const eq = line.indexOf('=');
    if (eq > 0) out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  return out;
}

function fieldsFromMeta(meta: CloudflareMeta): InfoField[] {
  const asn = str(meta.asn);
  const location = joinNonEmpty([str(meta.city), str(meta.region), str(meta.country)]);
  return [
    { label: 'public ip', value: str(meta.clientIp) },
    {
      label: 'network',
      value: joinNonEmpty([asn ? `AS${asn}` : null, str(meta.asOrganization)], ' '),
    },
    { label: 'location', value: location, note: 'geo-ip estimate' },
    { label: 'edge node', value: str(meta.colo), note: 'cloudflare datacenter' },
    { label: 'protocol', value: str(meta.httpProtocol) },
    { label: 'endpoint host', value: str(meta.hostname) },
  ];
}

function fieldsFromTrace(trace: Record<string, string>): InfoField[] {
  return [
    { label: 'public ip', value: str(trace.ip) },
    { label: 'location', value: str(trace.loc), note: 'geo-ip estimate' },
    { label: 'edge node', value: str(trace.colo), note: 'cloudflare datacenter' },
    { label: 'protocol', value: str(trace.http) },
    { label: 'tls', value: str(trace.tls) },
    { label: 'warp', value: str(trace.warp) },
  ];
}

/** `navigator.connection`, which no TypeScript lib type covers. */
interface NetworkInformationLike {
  effectiveType?: string;
  type?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
}

function clientFields(): InfoField[] {
  const nav = navigator as Navigator & {
    connection?: NetworkInformationLike;
    deviceMemory?: number;
    userAgentData?: { platform?: string; mobile?: boolean };
  };
  const conn = nav.connection;

  const fields: InfoField[] = [
    { label: 'user agent', value: str(nav.userAgent) },
    {
      label: 'platform',
      value: joinNonEmpty(
        [
          str(nav.userAgentData?.platform) ?? str((nav as Navigator & { platform?: string }).platform),
          nav.userAgentData?.mobile === true ? 'mobile' : null,
        ],
        ' ',
      ),
    },
    { label: 'languages', value: joinNonEmpty([...(nav.languages ?? [nav.language])]) },
    { label: 'cpu threads', value: str(nav.hardwareConcurrency) },
    { label: 'device memory', value: nav.deviceMemory ? `${nav.deviceMemory}` : null, note: 'GB, approx' },
    {
      label: 'screen',
      value: `${screen.width}x${screen.height} @${window.devicePixelRatio}x`,
    },
    { label: 'viewport', value: `${window.innerWidth}x${window.innerHeight}` },
    { label: 'timezone', value: str(Intl.DateTimeFormat().resolvedOptions().timeZone) },
    { label: 'online', value: nav.onLine ? 'yes' : 'no' },
    { label: 'page origin', value: str(location.origin) },
  ];

  if (conn) {
    fields.push(
      { label: 'link type', value: str(conn.type) ?? str(conn.effectiveType), note: 'browser estimate' },
      {
        label: 'link downlink',
        value: conn.downlink !== undefined ? String(conn.downlink) : null,
        note: 'Mbps, browser estimate',
      },
      {
        label: 'link rtt',
        value: conn.rtt !== undefined ? String(conn.rtt) : null,
        note: 'ms, browser estimate',
      },
      { label: 'data saver', value: conn.saveData === undefined ? null : conn.saveData ? 'on' : 'off' },
    );
  } else {
    fields.push({
      label: 'link info',
      value: null,
      note: 'Network Information API not supported in this browser',
    });
  }

  return fields;
}

/**
 * Collects everything interesting about the current connection.
 *
 * Browser-local facts are always returned. Server-observed facts (public IP,
 * operator, edge node) need the endpoint, so they degrade to `networkError`
 * rather than taking the whole readout down with them.
 */
export async function collectConnectionInfo(
  endpoint: SpeedTestEndpoint = activeEndpoint,
): Promise<ConnectionInfo> {
  const client = clientFields();
  const started = performance.now();

  const metaUrl = endpoint.metaUrl?.() ?? null;
  if (metaUrl) {
    try {
      const response = await fetchWithTimeout(metaUrl);
      if (response.ok) {
        const meta = (await response.json()) as CloudflareMeta;
        return {
          network: fieldsFromMeta(meta),
          client,
          networkError: null,
          probeMs: performance.now() - started,
          source: new URL(metaUrl).origin + new URL(metaUrl).pathname,
        };
      }
    } catch {
      // fall through to the trace endpoint
    }
  }

  const traceUrl = endpoint.traceUrl?.() ?? null;
  if (traceUrl) {
    try {
      const response = await fetchWithTimeout(traceUrl);
      if (response.ok) {
        return {
          network: fieldsFromTrace(parseTrace(await response.text())),
          client,
          networkError: null,
          probeMs: performance.now() - started,
          source: new URL(traceUrl).origin + new URL(traceUrl).pathname,
        };
      }
    } catch {
      // fall through to the error path
    }
  }

  return {
    network: [],
    client,
    networkError: metaUrl || traceUrl
      ? 'endpoint unreachable — server-side details unavailable'
      : 'endpoint exposes no metadata URL',
    probeMs: null,
    source: null,
  };
}
