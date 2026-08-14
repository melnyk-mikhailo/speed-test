import type { Measurement } from '../types/measurement.ts';
import { formatMbps, formatMs } from '../utils/format.ts';
import { qualityOf, scoreOf } from '../utils/scoring.ts';

export class BestLocation {
  private readonly root: HTMLElement;

  constructor() {
    this.root = document.createElement('section');
    this.root.className = 'card best-card';
  }

  get element(): HTMLElement {
    return this.root;
  }

  render(best: Measurement | null): void {
    if (!best) {
      this.root.innerHTML = `
        <header class="card-head"><h2>Best location</h2></header>
        <p class="empty">No measurements yet. Pick a spot on the map and run a test.</p>
      `;
      return;
    }

    const score = scoreOf(best);
    const quality = qualityOf(score);

    this.root.innerHTML = `
      <header class="card-head"><h2>Best location</h2></header>
      <dl class="best-grid">
        <div><dt>Download</dt><dd>${formatMbps(best.downloadMbps)} <span class="unit">Mbps</span></dd></div>
        <div><dt>Upload</dt><dd>${
          best.uploadMbps === undefined
            ? '<span class="unavailable">unavailable</span>'
            : `${formatMbps(best.uploadMbps)} <span class="unit">Mbps</span>`
        }</dd></div>
        <div><dt>Ping</dt><dd>${formatMs(best.pingMs)} <span class="unit">ms</span></dd></div>
      </dl>
      <div class="score score-${quality}">
        <span class="score-label">Score</span>
        <span class="score-value">${score}<span class="score-max">/100</span></span>
      </div>
    `;
  }
}
