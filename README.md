# Internet Speed Room Mapper

A small browser tool for finding the best spot in a room for an LTE router.

Walk around the room, tap where you are standing on the room map, and run a speed test.
Each result is stored as a coloured point, and the app tells you which position scored best.

**Live:** https://melnyk-mikhailo.github.io/speed-test/

## Screenshot

_Screenshot placeholder — drop a capture at `docs/screenshot.png` and reference it here._

## Features

- Real HTTP speed test — download, upload, ping and jitter. No simulated numbers.
- Selectable payload size — 1 / 3 / 5 / 10 MB — so a slow or metered link is not forced
  to move 10 MB per reading. The choice is remembered and stored with each measurement.
- Terminal-style connection readout: public IP, network operator (ASN), Cloudflare edge
  node, HTTP protocol, plus the browser's own view of the link. Copyable in one click.
- Interactive room map; measurements stored as normalised `0..1` coordinates so the map stays responsive.
- Points coloured by quality (green / yellow / red) and sized by score.
- Weighted score: download 50%, upload 25%, ping 25%.
- "Best location" card highlighting the winning spot on the map.
- Measurement list, newest first; click a row to highlight its point (and vice versa).
- Results persist in `localStorage` and survive a reload. Clearing asks for confirmation.
- Works on desktop, laptop and phone. Dark and light themes follow the OS setting.

## Technology

- [Vite](https://vite.dev/) + TypeScript
- Vanilla DOM and SVG — no framework, no backend, no database, no authentication
- `localStorage` for persistence
- Zero runtime dependencies

## How the measurement works

All network code lives behind one adapter, [`src/services/endpoint.ts`](src/services/endpoint.ts).
The default adapter targets Cloudflare's public speed-test backend
(`speed.cloudflare.com`), which sends permissive CORS headers, serves an arbitrary
number of incompressible bytes, and accepts POST uploads.

| Metric | Method |
| --- | --- |
| Ping | 5 round trips to a zero-byte endpoint after one warm-up request; reported as the mean |
| Jitter | Mean absolute difference between consecutive ping samples |
| Download | The selected payload pulled via a streaming reader; the clock starts at the first received chunk, so connection setup is excluded |
| Upload | 40% of the download size, filled with `crypto.getRandomValues()` and POSTed; elapsed time minus one round trip |

### Test size

The **Test size** control picks the download payload; upload is always 40% of it,
so one switch controls the whole data budget:

| Test size | Upload | Total per run |
| --- | --- | --- |
| 1 MB | 0.4 MB | ~1.4 MB |
| 3 MB | 1.2 MB | ~4.2 MB |
| 5 MB (default) | 2 MB | ~7 MB |
| 10 MB | 4 MB | ~14 MB |

Smaller payloads mean less data but a noisier reading, because latency and browser
overhead make up a larger share of the elapsed time. On a fast link prefer 10 MB;
on a slow or metered one, 1 MB is enough to rank positions against each other.
The size used is stored on every measurement, so old readings stay interpretable.

Constants live at the top of [`src/services/speedTest.ts`](src/services/speedTest.ts)
(`TEST_SIZES_MB`, `DEFAULT_DOWNLOAD_SIZE_MB`, `UPLOAD_RATIO`, `LATENCY_SAMPLES`).

### Connection readout

The terminal panel at the bottom of the page shows what both ends can see:

- **Server-side**, from the endpoint's `/meta` (falling back to `/cdn-cgi/trace`):
  public IP, ASN and operator, geo-IP location, Cloudflare edge node, HTTP protocol, TLS version.
- **Client-side**, from the browser: user agent, platform, languages, CPU threads,
  device memory, screen and viewport, timezone, and the Network Information API's
  link type / downlink / RTT / data-saver flag where supported.

Browser-reported link figures are the browser's own coarse estimate, not a measurement —
they are labelled as such. If the endpoint is unreachable the panel says so and still
shows everything the browser knows locally.

To use a different provider or your own server, write another object satisfying
`SpeedTestEndpoint` and export it as `activeEndpoint`. Nothing else changes.
If the endpoint cannot perform uploads, the app shows `Upload test unavailable`
and scores the measurement on download and ping alone — it never fabricates a figure.

## Local development

```bash
npm install
npm run dev
```

## Build

```bash
npm run build     # type-check + production build into dist/
npm run preview   # serve the production build locally
```

## Deployment

Pushing to `main` triggers [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml),
which builds the project and publishes `dist/` to GitHub Pages.

**One-time setup, required before the first run can succeed:**
**Settings → Pages → Build and deployment → Source: GitHub Actions.**
Until Pages is enabled this way, the deploy job fails with `Not Found` from the
Pages API. Enabling it cannot be automated from the workflow — `GITHUB_TOKEN`
lacks the permission, and `configure-pages`' `enablement` input needs a personal
access token.

`vite.config.ts` sets `base: '/speed-test/'` to match the repository name. If you
fork or rename the repository, update that value.

## Known limitations

- **No LTE modem parameters.** Browsers cannot read RSRP, RSRQ, SINR, Cell ID or
  LTE band — no web API exposes them. This tool measures the resulting Internet
  performance instead, which is what actually matters when choosing a router spot.
- Throughput is capped by whatever is slowest in the path: the LTE link, the
  Wi-Fi hop between your phone and the router, the endpoint, or the browser itself.
  Compare positions against each other rather than against your plan's headline speed.
- Each run transfers between ~1.4 MB and ~14 MB depending on the selected test size.
  On a metered plan, that adds up — drop to 1 MB if data is scarce.
- Geo-IP location and the reported network operator describe the exit point of your
  traffic, which on a mobile network is often a different city from where you are.
- Positions are chosen by hand. There is no GPS or automatic indoor positioning,
  and no room drawing, walls or furniture.
- The heatmap is a point plot, not an interpolated surface. Interpolation can be
  added later without changing the stored data model.
- `localStorage` is per-browser and per-origin, so measurements do not sync
  between devices.

## Project structure

```text
src/
├── components/
│   ├── SpeedCard.ts           # metrics, test size picker, start button
│   ├── RoomMap.ts             # interactive SVG map
│   ├── MeasurementList.ts     # results table
│   ├── BestLocation.ts        # winning position
│   └── ConnectionTerminal.ts  # terminal-style connection readout
├── services/
│   ├── endpoint.ts          # endpoint adapter (all URLs live here)
│   ├── speedTest.ts         # download / upload / latency measurement
│   ├── connectionInfo.ts    # server- and client-side connection metadata
│   └── storage.ts           # localStorage persistence
├── types/
│   └── measurement.ts
├── utils/
│   ├── scoring.ts
│   └── format.ts
├── main.ts
└── styles.css
```
