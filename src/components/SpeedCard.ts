import { TEST_SIZES_MB, totalTransferMb } from '../services/speedTest.ts';
import type { SpeedTestResult, TestPhase } from '../types/measurement.ts';
import { formatMbps, formatMs } from '../utils/format.ts';

interface SpeedCardCallbacks {
  onStart: () => void;
  onSizeChange: (sizeMb: number) => void;
}

interface SpeedCardState {
  values: Partial<SpeedTestResult>;
  phase: TestPhase;
  statusMessage: string;
  /** Set when the endpoint could not run an upload test. */
  uploadUnavailable: boolean;
  /** Blocks the start button until a position is chosen. */
  canStart: boolean;
  error: string | null;
  /** Currently selected download payload size, in MB. */
  sizeMb: number;
}

const METRICS = [
  { key: 'downloadMbps', label: 'Download', unit: 'Mbps' },
  { key: 'uploadMbps', label: 'Upload', unit: 'Mbps' },
  { key: 'pingMs', label: 'Ping', unit: 'ms' },
  { key: 'jitterMs', label: 'Jitter', unit: 'ms' },
] as const;

export class SpeedCard {
  private readonly root: HTMLElement;
  private readonly valueEls = new Map<string, HTMLElement>();
  private readonly button: HTMLButtonElement;
  private readonly status: HTMLElement;
  private readonly error: HTMLElement;
  private readonly sizeOptions: HTMLButtonElement[];
  private readonly sizeTotal: HTMLElement;

  private readonly callbacks: SpeedCardCallbacks;

  constructor(callbacks: SpeedCardCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('section');
    this.root.className = 'card speed-card';
    this.root.innerHTML = `
      <div class="metrics">
        ${METRICS.map(
          (m) => `
          <div class="metric" data-metric="${m.key}">
            <span class="metric-label">${m.label}</span>
            <span class="metric-value"><span class="num" data-value="${m.key}">--</span><span class="unit">${m.unit}</span></span>
          </div>`,
        ).join('')}
      </div>
      <div class="size-picker" role="group" aria-label="Download size per test">
        <span class="size-label">Test size</span>
        <div class="size-options">
          ${TEST_SIZES_MB.map(
            (size) =>
              `<button class="size-option" type="button" data-size="${size}">${size} MB</button>`,
          ).join('')}
        </div>
        <span class="size-total" aria-live="polite"></span>
      </div>
      <button class="btn btn-primary btn-start" type="button">START TEST</button>
      <p class="status" role="status" aria-live="polite"></p>
      <p class="error" role="alert" hidden></p>
    `;

    for (const m of METRICS) {
      const el = this.root.querySelector<HTMLElement>(`[data-value="${m.key}"]`);
      if (el) this.valueEls.set(m.key, el);
    }

    this.button = this.root.querySelector('.btn-start')!;
    this.status = this.root.querySelector('.status')!;
    this.error = this.root.querySelector('.error')!;
    this.button.addEventListener('click', () => this.callbacks.onStart());

    this.sizeOptions = [...this.root.querySelectorAll<HTMLButtonElement>('.size-option')];
    this.sizeTotal = this.root.querySelector('.size-total')!;
    for (const option of this.sizeOptions) {
      option.addEventListener('click', () => {
        const size = Number(option.dataset.size);
        if (Number.isFinite(size)) this.callbacks.onSizeChange(size);
      });
    }
  }

  get element(): HTMLElement {
    return this.root;
  }

  render(state: SpeedCardState): void {
    for (const m of METRICS) {
      const el = this.valueEls.get(m.key);
      if (!el) continue;
      const raw = state.values[m.key];
      const text =
        m.unit === 'Mbps' ? formatMbps(raw as number | undefined) : formatMs(raw as number | undefined);
      el.textContent = text;
    }

    const uploadMetric = this.root.querySelector<HTMLElement>('[data-metric="uploadMbps"]');
    if (uploadMetric) {
      uploadMetric.classList.toggle('metric-unavailable', state.uploadUnavailable);
      const valueEl = this.valueEls.get('uploadMbps');
      if (state.uploadUnavailable && valueEl) valueEl.textContent = 'n/a';
      uploadMetric.title = state.uploadUnavailable ? 'Upload test unavailable' : '';
    }

    for (const option of this.sizeOptions) {
      const selected = Number(option.dataset.size) === state.sizeMb;
      option.classList.toggle('is-selected', selected);
      option.setAttribute('aria-pressed', String(selected));
    }
    this.sizeTotal.textContent = `~${totalTransferMb(state.sizeMb)} MB per run`;

    const running = state.phase !== 'idle' && state.phase !== 'complete' && state.phase !== 'error';
    for (const option of this.sizeOptions) option.disabled = running;
    this.button.disabled = running || !state.canStart;
    this.button.textContent = running ? 'TESTING...' : 'START TEST';
    this.root.classList.toggle('is-running', running);

    this.status.textContent = state.statusMessage;

    if (state.error) {
      this.error.textContent = state.error;
      this.error.hidden = false;
    } else {
      this.error.hidden = true;
      this.error.textContent = '';
    }
  }
}
