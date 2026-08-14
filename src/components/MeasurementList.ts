import type { Measurement } from '../types/measurement.ts';
import { formatMbps, formatMs, formatTime } from '../utils/format.ts';
import type { HeatScale } from '../utils/heatScale.ts';
import { qualityOf, scoreOf } from '../utils/scoring.ts';

interface MeasurementListCallbacks {
  onSelect: (id: string) => void;
  onClearAll: () => void;
}

interface MeasurementListState {
  measurements: Measurement[];
  highlightedId: string | null;
  bestId: string | null;
  /** Shared with the map so a row's dot matches its point exactly. */
  scale: HeatScale;
}

export class MeasurementList {
  private readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly clearButton: HTMLButtonElement;

  private readonly callbacks: MeasurementListCallbacks;

  constructor(callbacks: MeasurementListCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('section');
    this.root.className = 'card list-card';
    this.root.innerHTML = `
      <header class="card-head">
        <h2>Measurements</h2>
        <button class="btn btn-ghost btn-clear" type="button">Clear measurements</button>
      </header>
      <div class="list-body"></div>
    `;
    this.body = this.root.querySelector('.list-body')!;
    this.clearButton = this.root.querySelector('.btn-clear')!;
    this.clearButton.addEventListener('click', () => this.callbacks.onClearAll());
    this.body.addEventListener('click', (event) => {
      const row = (event.target as Element).closest('[data-id]');
      const id = row?.getAttribute('data-id');
      if (id) this.callbacks.onSelect(id);
    });
  }

  get element(): HTMLElement {
    return this.root;
  }

  render(state: MeasurementListState): void {
    this.clearButton.disabled = state.measurements.length === 0;

    if (state.measurements.length === 0) {
      this.body.innerHTML = `<p class="empty">Measurements you record will appear here.</p>`;
      return;
    }

    // Index by test order, then display newest first.
    const chronological = [...state.measurements].sort((a, b) => a.timestamp - b.timestamp);
    const numbers = new Map(chronological.map((m, i) => [m.id, i + 1]));
    const newestFirst = [...chronological].reverse();

    this.body.innerHTML = `
      <ul class="measurements">
        ${newestFirst
          .map((m) => {
            const score = scoreOf(m);
            const quality = qualityOf(score);
            const classes = [
              'measurement-row',
              m.id === state.highlightedId ? 'is-highlighted' : '',
              m.id === state.bestId ? 'is-best' : '',
            ]
              .filter(Boolean)
              .join(' ');
            return `
            <li>
              <button class="${classes}" type="button" data-id="${m.id}">
                <span class="row-dot dot-${quality}" style="background:${state.scale.colorOf(m)}" aria-hidden="true"></span>
                <span class="row-index">#${numbers.get(m.id)}</span>
                <span class="row-metric">${formatMbps(m.downloadMbps)}<i>Mbps</i></span>
                <span class="row-metric">${
                  m.uploadMbps === undefined ? '--' : formatMbps(m.uploadMbps)
                }<i>Mbps</i></span>
                <span class="row-metric">${formatMs(m.pingMs)}<i>ms</i></span>
                <span class="row-score">${score}</span>
                <span class="row-time">${formatTime(m.timestamp)}</span>
              </button>
            </li>`;
          })
          .join('')}
      </ul>
    `;
  }
}
