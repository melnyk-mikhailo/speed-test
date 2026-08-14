import './styles.css';

import { BestLocation } from './components/BestLocation.ts';
import { ConnectionTerminal } from './components/ConnectionTerminal.ts';
import { MeasurementList } from './components/MeasurementList.ts';
import { RoomMap } from './components/RoomMap.ts';
import { SpeedCard } from './components/SpeedCard.ts';
import { collectConnectionInfo } from './services/connectionInfo.ts';
import { activeEndpoint } from './services/endpoint.ts';
import {
  DEFAULT_DOWNLOAD_SIZE_MB,
  isTestSize,
  runSpeedTest,
  SpeedTestError,
} from './services/speedTest.ts';
import {
  clearMeasurements,
  loadMeasurements,
  loadTestSize,
  saveMeasurements,
  saveTestSize,
} from './services/storage.ts';
import type { Measurement, Point, SpeedTestResult, TestPhase } from './types/measurement.ts';
import { createId } from './utils/format.ts';
import { buildHeatScale } from './utils/heatScale.ts';

interface AppState {
  measurements: Measurement[];
  selected: Point | null;
  highlightedId: string | null;
  phase: TestPhase;
  statusMessage: string;
  liveValues: Partial<SpeedTestResult>;
  uploadUnavailable: boolean;
  error: string | null;
  sizeMb: number;
}

const storedSize = loadTestSize();

const state: AppState = {
  measurements: loadMeasurements(),
  selected: null,
  highlightedId: null,
  phase: 'idle',
  statusMessage: 'Pick a spot on the room map to begin.',
  liveValues: {},
  uploadUnavailable: false,
  error: null,
  sizeMb: isTestSize(storedSize) ? storedSize : DEFAULT_DOWNLOAD_SIZE_MB,
};

const speedCard = new SpeedCard({
  onStart: () => void startTest(),
  onSizeChange: (sizeMb) => {
    if (isRunning() || !isTestSize(sizeMb)) return;
    state.sizeMb = sizeMb;
    saveTestSize(sizeMb);
    render();
  },
});

const roomMap = new RoomMap({
  onSelect: (point) => {
    if (isRunning()) return;
    state.selected = point;
    state.highlightedId = null;
    state.error = null;
    if (state.phase !== 'idle') {
      state.phase = 'idle';
      state.liveValues = {};
      state.uploadUnavailable = false;
    }
    state.statusMessage = 'Position selected. Stand here and start the test.';
    render();
  },
  onPointClick: (id) => highlight(id),
});

const bestLocation = new BestLocation();

const measurementList = new MeasurementList({
  onSelect: (id) => highlight(id),
  onClearAll: () => {
    if (state.measurements.length === 0) return;
    const ok = confirm(
      `Delete all ${state.measurements.length} measurement(s)? This cannot be undone.`,
    );
    if (!ok) return;
    state.measurements = [];
    state.highlightedId = null;
    clearMeasurements();
    terminal.clearLog();
    render();
  },
});

const terminal = new ConnectionTerminal({ onRefresh: () => void refreshConnectionInfo() });

function isRunning(): boolean {
  return state.phase === 'latency' || state.phase === 'download' || state.phase === 'upload';
}

async function refreshConnectionInfo(): Promise<void> {
  terminal.setLoading();
  terminal.render(await collectConnectionInfo());
}

function highlight(id: string): void {
  const target = state.measurements.find((m) => m.id === id);
  if (!target) return;
  state.highlightedId = state.highlightedId === id ? null : id;
  if (state.highlightedId) {
    state.liveValues = {
      downloadMbps: target.downloadMbps,
      ...(target.uploadMbps !== undefined ? { uploadMbps: target.uploadMbps } : {}),
      pingMs: target.pingMs,
      ...(target.jitterMs !== undefined ? { jitterMs: target.jitterMs } : {}),
    };
    state.uploadUnavailable = target.uploadMbps === undefined;
    state.phase = 'complete';
    state.statusMessage = 'Showing a saved measurement.';
  }
  render();
}

async function startTest(): Promise<void> {
  if (isRunning()) return;
  const position = state.selected;
  if (!position) {
    state.error = 'Choose a position on the room map first.';
    render();
    return;
  }

  const sizeMb = state.sizeMb;

  state.error = null;
  state.liveValues = {};
  state.uploadUnavailable = false;
  state.highlightedId = null;
  state.phase = 'latency';
  state.statusMessage = 'Testing latency...';
  render();

  try {
    const result = await runSpeedTest({
      downloadSizeMb: sizeMb,
      onProgress: ({ phase, message, partial }) => {
        state.phase = phase;
        state.statusMessage = message;
        state.liveValues = partial;
        render();
      },
    });

    const measurement: Measurement = {
      id: createId(),
      x: position.x,
      y: position.y,
      downloadMbps: result.downloadMbps,
      ...(result.uploadMbps !== undefined ? { uploadMbps: result.uploadMbps } : {}),
      pingMs: result.pingMs,
      jitterMs: result.jitterMs,
      timestamp: Date.now(),
      downloadSizeMb: sizeMb,
    };

    state.measurements = [...state.measurements, measurement];
    state.liveValues = {
      downloadMbps: result.downloadMbps,
      ...(result.uploadMbps !== undefined ? { uploadMbps: result.uploadMbps } : {}),
      pingMs: result.pingMs,
      jitterMs: result.jitterMs,
    };
    state.uploadUnavailable = result.uploadMbps === undefined;
    state.phase = 'complete';
    state.statusMessage = result.uploadError
      ? `Test complete — upload test unavailable (${result.uploadError})`
      : 'Test complete';
    state.selected = null;

    terminal.logTest({
      index: state.measurements.length,
      downloadMbps: result.downloadMbps,
      ...(result.uploadMbps !== undefined ? { uploadMbps: result.uploadMbps } : {}),
      pingMs: result.pingMs,
      jitterMs: result.jitterMs,
      downloadSizeMb: sizeMb,
    });

    if (!saveMeasurements(state.measurements)) {
      state.error = 'Measurement recorded, but it could not be saved to local storage.';
    }
  } catch (error) {
    state.phase = 'error';
    state.statusMessage = 'Test failed';
    state.error =
      error instanceof SpeedTestError
        ? error.message
        : 'The speed-test endpoint is unavailable. Check your connection and try again.';
    terminal.logError(state.error);
  }

  render();
}

function render(): void {
  // The scale ranks by the metrics themselves, so it picks a real winner even
  // when several measurements saturate the absolute 0..100 score.
  const scale = buildHeatScale(state.measurements);
  const best = scale.best();

  speedCard.render({
    values: state.liveValues,
    phase: state.phase,
    statusMessage: state.statusMessage,
    uploadUnavailable: state.uploadUnavailable,
    canStart: state.selected !== null,
    error: state.error,
    sizeMb: state.sizeMb,
  });

  roomMap.render({
    measurements: state.measurements,
    selected: state.selected,
    bestId: best?.id ?? null,
    highlightedId: state.highlightedId,
    scale,
  });

  bestLocation.render(best);

  measurementList.render({
    measurements: state.measurements,
    highlightedId: state.highlightedId,
    bestId: best?.id ?? null,
    scale,
  });
}

function mount(): void {
  const app = document.querySelector<HTMLDivElement>('#app');
  if (!app) throw new Error('#app container is missing from index.html');

  const header = document.createElement('header');
  header.className = 'app-header';
  header.innerHTML = `
    <h1>Internet Speed Room Mapper</h1>
    <p class="subtitle">Find the best location for your LTE router</p>
  `;

  const top = document.createElement('div');
  top.className = 'grid-top';
  top.append(speedCard.element, bestLocation.element);

  const footer = document.createElement('footer');
  footer.className = 'app-footer';
  footer.innerHTML = `<span>Endpoint: <code>${activeEndpoint.name}</code></span>`;

  app.append(
    header,
    top,
    roomMap.element,
    measurementList.element,
    terminal.element,
    footer,
  );
  render();
  void refreshConnectionInfo();
}

mount();
