# Internet Speed Room Mapper

A small browser tool for finding the best spot in a room for an LTE router.

Walk around the room, tap where you are standing on the room map, and run a speed test.
Each result is stored as a coloured point, and the app tells you which position scored best.

**Live:** https://melnyk-mikhailo.github.io/speed-test/

## Screenshot

_Screenshot placeholder — drop a capture at `docs/screenshot.png` and reference it here._

## Features

- Real HTTP speed test — download, upload, ping and jitter. No simulated numbers.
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
| Download | 10 MB pulled via a streaming reader; the clock starts at the first received chunk, so connection setup is excluded |
| Upload | 4 MB of `crypto.getRandomValues()` data POSTed; elapsed time minus one round trip |

Sizes live at the top of [`src/services/speedTest.ts`](src/services/speedTest.ts)
(`DOWNLOAD_SIZE_MB`, `UPLOAD_SIZE_MB`, `LATENCY_SAMPLES`).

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
- Each run transfers roughly 14 MB. On a metered plan, that adds up.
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
│   ├── SpeedCard.ts         # metrics + start button
│   ├── RoomMap.ts           # interactive SVG map
│   ├── MeasurementList.ts   # results table
│   └── BestLocation.ts      # winning position
├── services/
│   ├── endpoint.ts          # endpoint adapter (all URLs live here)
│   ├── speedTest.ts         # download / upload / latency measurement
│   └── storage.ts           # localStorage persistence
├── types/
│   └── measurement.ts
├── utils/
│   ├── scoring.ts
│   └── format.ts
├── main.ts
└── styles.css
```
