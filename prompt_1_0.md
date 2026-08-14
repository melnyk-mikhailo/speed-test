# MVP: Internet Speed Room Mapper

Build a small web utility for measuring Internet connection quality at different points in a room and visualizing the results.

## Repository

GitHub repository:

`https://github.com/melnyk-mikhailo/speed-test.git`

The project must be deployable as a completely static website to GitHub Pages.

## Goal

The application should help a user find the best location in a room for an LTE router/modem.

The user walks around the room and performs a speed test at different locations. Each measurement is stored as a point on a simple room map.

For the MVP, measure:

* Download speed
* Upload speed
* Latency / ping
* Jitter if reasonably possible

Do NOT try to access LTE modem parameters such as RSRP, RSRQ, SINR, Cell ID, or LTE band in the MVP. Browser APIs generally cannot provide these reliably.

The application should focus on actual Internet performance.

---

## Technology

Use:

* Vite
* TypeScript
* Vanilla TypeScript / HTML / CSS
* No React
* No backend
* No database
* No authentication
* No external UI framework

Keep dependencies minimal.

Use SVG or Canvas for the room map.

Use localStorage for persistence.

The application must work entirely in the browser except for the actual Internet speed-test requests.

---

## UI

Create a clean modern responsive interface.

Main screen:

### Header

Title:

"Internet Speed Room Mapper"

Subtitle:

"Find the best location for your LTE router"

### Current measurement card

Show:

* Download: `-- Mbps`
* Upload: `-- Mbps`
* Ping: `-- ms`
* Jitter: `-- ms`

Large primary button:

`START TEST`

During testing show:

`Testing download...`

then:

`Testing upload...`

then:

`Testing latency...`

then:

`Test complete`

Disable the button while the test is running.

---

## Room map

Create a simple interactive rectangular room map.

The user should be able to click/tap anywhere on the map.

When the user starts a test, the application should use the selected position as the measurement location.

Example:

```text
┌──────────────────────────────────────┐
│                                      │
│       ●                              │
│                    ●                 │
│                                      │
│              ●                       │
│                                      │
│   ●                         ●        │
│                                      │
└──────────────────────────────────────┘
```

Each measurement should be displayed as a circle.

The circle color should represent overall connection quality:

* Green = excellent
* Yellow = acceptable
* Red = poor

Clicking a measurement point should show its detailed values.

---

## Measurement workflow

1. User clicks a location on the room map.
2. Show the selected point.
3. User clicks `START TEST`.
4. Run the speed test.
5. Save the result together with the X/Y position.
6. Add a point to the map.
7. Update the "Best location" information.

Measurement object:

```ts
interface Measurement {
  id: string;
  x: number;
  y: number;
  downloadMbps: number;
  uploadMbps: number;
  pingMs: number;
  jitterMs?: number;
  timestamp: number;
}
```

Use normalized coordinates for the room map:

```text
x: 0..1
y: 0..1
```

This allows the map to remain responsive.

---

## Speed test implementation

Important:

Do NOT pretend that a speed test is possible without transferring real data.

Implement a simple browser-based HTTP speed test.

Create a small abstraction:

```ts
interface SpeedTestResult {
  downloadMbps: number;
  uploadMbps: number;
  pingMs: number;
  jitterMs: number;
}
```

Create a service/module:

```text
src/services/speedTest.ts
```

The implementation should be isolated from the UI.

If a reliable public speed-test endpoint cannot be used directly from a browser because of CORS or bandwidth limitations, create a clearly separated adapter/configuration for the endpoint rather than scattering URLs throughout the application.

The application should clearly display an error if the speed-test endpoint is unavailable.

Do not use fake/random speed values.

---

## Ping / latency

Measure latency using repeated HTTP requests to the test endpoint.

Perform several requests and calculate:

* minimum latency
* average latency

Use a reasonable number of samples, for example 5.

Calculate jitter as the average absolute difference between consecutive latency measurements.

Example:

```text
latencies = [28, 31, 27, 35, 29]

ping = average(latencies)

jitter = average(
  abs(latency[i] - latency[i-1])
)
```

Keep the implementation simple.

---

## Download test

Download a known amount of data from the test endpoint.

Measure the elapsed time using:

```ts
performance.now()
```

Calculate:

```text
Mbps = bytes * 8 / seconds / 1_000_000
```

Do not use a tiny file because the result will be dominated by latency and browser overhead.

Make the download test configurable, for example:

```ts
const DOWNLOAD_SIZE_MB = 10;
```

---

## Upload test

Upload generated data to the test endpoint if the endpoint supports it.

Use:

```ts
crypto.getRandomValues()
```

or another appropriate browser API to generate non-compressible data.

Do not report upload speed if the endpoint cannot actually perform an upload test.

Instead show:

`Upload test unavailable`

rather than generating fake data.

---

## Best location

Calculate an overall score for every measurement.

Use a simple normalized scoring system.

For MVP:

* download contributes 50%
* upload contributes 25%
* ping contributes 25%

Higher download/upload is better.

Lower ping is better.

Do not make the scoring overly complicated.

Show:

```text
BEST LOCATION

Download   82.4 Mbps
Upload     18.7 Mbps
Ping       28 ms

Score      91/100
```

Highlight the best measurement on the map.

---

## Measurements list

Below the map show all measurements.

Example:

```text
Measurements

#5   82.4 Mbps   18.7 Mbps   28 ms
#4   71.2 Mbps   15.3 Mbps   31 ms
#3   45.8 Mbps   11.2 Mbps   42 ms
#2   29.1 Mbps    8.7 Mbps   55 ms
#1   12.4 Mbps    4.1 Mbps   81 ms
```

Sort by newest first.

Clicking a measurement should highlight its point on the map.

---

## Persistence

Store measurements in localStorage.

The application should restore measurements after page reload.

Provide:

`Clear measurements`

button.

Ask for confirmation before deleting all measurements.

---

## Heatmap

For the MVP, do not implement a complex interpolation algorithm.

Instead:

* render measurement points
* use their quality color
* optionally increase the circle radius based on score

The architecture should make it possible to add a real interpolated heatmap later.

---

## Room map controls

Provide:

* Add measurement by clicking map
* Reset selected position
* Clear all measurements

Do not implement room drawing, walls, furniture, GPS, or automatic positioning in MVP.

The user manually chooses the point on the room map.

---

## Responsive design

The application must work well on:

* desktop
* laptop
* mobile phone

On mobile:

* room map should remain square-ish
* buttons should be easy to tap
* measurement cards should stack vertically

---

## Visual style

Use a clean technical dashboard style.

Prefer:

* dark/light neutral UI
* high contrast
* large numeric measurements
* subtle borders
* rounded cards
* simple animations

Avoid:

* excessive gradients
* unnecessary animations
* huge navigation menus
* login screens
* unnecessary pages

The application should feel like a small engineering tool.

---

## Project structure

Prefer something similar to:

```text
src/
├── components/
│   ├── SpeedCard.ts
│   ├── RoomMap.ts
│   ├── MeasurementList.ts
│   └── BestLocation.ts
│
├── services/
│   ├── speedTest.ts
│   └── storage.ts
│
├── types/
│   └── measurement.ts
│
├── utils/
│   └── scoring.ts
│
├── main.ts
└── styles.css
```

Keep modules small and understandable.

Do not over-engineer.

---

## GitHub Pages

Configure Vite correctly for the repository:

```text
speed-test
```

The GitHub Pages base path should be:

```text
/speed-test/
```

Configure:

```ts
base: '/speed-test/'
```

in `vite.config.ts`.

Add a GitHub Actions workflow:

```text
.github/workflows/deploy.yml
```

It should:

1. checkout repository
2. install dependencies
3. build the Vite project
4. deploy the `dist` directory to GitHub Pages

The final application must be accessible at:

```text
https://melnyk-mikhailo.github.io/speed-test/
```

---

## README

Create a concise README containing:

* project description
* screenshot placeholder
* features
* technology stack
* local development instructions
* build instructions
* GitHub Pages deployment
* known limitations

Mention explicitly that browser-based applications generally cannot read LTE modem parameters such as RSRP/RSRQ/SINR directly.

---

## Important constraints

This is an MVP.

Do NOT add:

* React
* Next.js
* backend
* database
* authentication
* accounts
* cloud infrastructure
* Docker
* Redux
* complex state management
* unnecessary dependencies

Keep the implementation small and understandable.

Do not generate fake speed-test results.

If the selected speed-test infrastructure cannot support a particular measurement, expose that limitation clearly in the UI.

---

## Development process

First inspect the existing repository.

Then:

1. initialize/configure the Vite + TypeScript application if necessary
2. implement the UI
3. implement the room map
4. implement measurement persistence
5. implement the speed-test service
6. implement scoring
7. add GitHub Pages deployment
8. add README
9. run the production build
10. fix all TypeScript/build errors

At the end, provide a short summary of:

* files created/changed
* how to run locally
* how to deploy
* known limitations
