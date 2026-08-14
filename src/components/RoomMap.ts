import type { Measurement, Point } from '../types/measurement.ts';
import { formatMbps } from '../utils/format.ts';
import { buildHeatScale, type HeatScale } from '../utils/heatScale.ts';
import { qualityOf, scoreOf } from '../utils/scoring.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Point radius in CSS pixels, scaled between these bounds by score. */
const MIN_R = 9;
const MAX_R = 17;

interface RoomMapCallbacks {
  onSelect: (point: Point) => void;
  onPointClick: (id: string) => void;
}

interface RoomMapState {
  measurements: Measurement[];
  selected: Point | null;
  bestId: string | null;
  highlightedId: string | null;
  /** Colour scale for the current set. Built once per render by the caller. */
  scale: HeatScale;
}

/**
 * Interactive room map.
 *
 * The SVG user-space is kept identical to the element's CSS pixel box (the
 * viewBox is updated on resize), so normalised 0..1 measurement coordinates map
 * to exactly the same place the user clicked, at any aspect ratio, and circles
 * never end up stretched into ellipses.
 */
export class RoomMap {
  private readonly root: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly gridRect: SVGRectElement;
  private readonly pointsGroup: SVGGElement;
  private readonly marker: SVGGElement;
  private readonly callbacks: RoomMapCallbacks;

  private width = 0;
  private height = 0;
  private readonly legend: HTMLElement;
  private lastState: RoomMapState = {
    measurements: [],
    selected: null,
    bestId: null,
    highlightedId: null,
    scale: buildHeatScale([]),
  };

  constructor(callbacks: RoomMapCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('section');
    this.root.className = 'card room-card';
    this.root.innerHTML = `
      <header class="card-head">
        <h2>Room map</h2>
        <p class="hint">Tap where you are standing, then run a test.</p>
      </header>
      <div class="room-wrap"></div>
      <div class="legend"></div>
    `;
    this.legend = this.root.querySelector('.legend')!;

    this.svg = document.createElementNS(SVG_NS, 'svg');
    this.svg.setAttribute('class', 'room-svg');
    this.svg.setAttribute('preserveAspectRatio', 'none');
    this.svg.setAttribute('role', 'application');
    this.svg.setAttribute('aria-label', 'Room map. Click to choose a measurement position.');

    const defs = document.createElementNS(SVG_NS, 'defs');
    defs.innerHTML = `
      <pattern id="room-grid" width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M 40 0 L 0 0 0 40" fill="none" stroke="currentColor" stroke-width="1" opacity="0.4"/>
      </pattern>`;
    this.svg.appendChild(defs);

    this.gridRect = document.createElementNS(SVG_NS, 'rect');
    this.gridRect.setAttribute('x', '0');
    this.gridRect.setAttribute('y', '0');
    this.gridRect.setAttribute('class', 'room-bg');
    this.gridRect.setAttribute('fill', 'url(#room-grid)');
    this.svg.appendChild(this.gridRect);

    this.pointsGroup = document.createElementNS(SVG_NS, 'g');
    this.svg.appendChild(this.pointsGroup);

    this.marker = document.createElementNS(SVG_NS, 'g');
    this.marker.setAttribute('class', 'selection-marker');
    this.marker.setAttribute('visibility', 'hidden');
    this.marker.innerHTML = `
      <circle r="15" class="selection-ring"/>
      <line x1="-24" y1="0" x2="-8" y2="0" class="selection-cross"/>
      <line x1="8" y1="0" x2="24" y2="0" class="selection-cross"/>
      <line x1="0" y1="-24" x2="0" y2="-8" class="selection-cross"/>
      <line x1="0" y1="8" x2="0" y2="24" class="selection-cross"/>`;
    this.svg.appendChild(this.marker);

    this.svg.addEventListener('pointerdown', (event) => this.handlePointer(event));
    this.root.querySelector('.room-wrap')!.appendChild(this.svg);

    const observer = new ResizeObserver(() => {
      this.measure();
      this.render(this.lastState);
    });
    observer.observe(this.svg);
  }

  get element(): HTMLElement {
    return this.root;
  }

  private measure(): void {
    const rect = this.svg.getBoundingClientRect();
    this.width = rect.width;
    this.height = rect.height;
    if (this.width > 0 && this.height > 0) {
      this.svg.setAttribute('viewBox', `0 0 ${this.width} ${this.height}`);
      this.gridRect.setAttribute('width', String(this.width));
      this.gridRect.setAttribute('height', String(this.height));
    }
  }

  private handlePointer(event: PointerEvent): void {
    const target = event.target as Element;
    const pointEl = target.closest('[data-measurement-id]');
    const id = pointEl?.getAttribute('data-measurement-id');
    if (id) {
      this.callbacks.onPointClick(id);
      return;
    }

    const rect = this.svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    this.callbacks.onSelect({ x, y });
  }

  render(state: RoomMapState): void {
    this.lastState = state;
    if (this.width === 0 || this.height === 0) this.measure();
    const w = this.width;
    const h = this.height;

    this.pointsGroup.replaceChildren();

    // Points are numbered by test order, oldest first.
    const ordered = [...state.measurements].sort((a, b) => a.timestamp - b.timestamp);
    ordered.forEach((m, index) => {
      const score = scoreOf(m);
      const position = state.scale.positionOf(m);
      const radius = MIN_R + (MAX_R - MIN_R) * position;

      const group = document.createElementNS(SVG_NS, 'g');
      group.setAttribute('class', 'point-group');
      group.setAttribute('data-measurement-id', m.id);
      group.setAttribute('transform', `translate(${m.x * w} ${m.y * h})`);

      if (m.id === state.bestId) {
        const halo = document.createElementNS(SVG_NS, 'circle');
        halo.setAttribute('r', String(radius + 9));
        halo.setAttribute('class', 'point-best-halo');
        group.appendChild(halo);
      }
      if (m.id === state.highlightedId) {
        const ring = document.createElementNS(SVG_NS, 'circle');
        ring.setAttribute('r', String(radius + 5));
        ring.setAttribute('class', 'point-highlight');
        group.appendChild(ring);
      }

      const circle = document.createElementNS(SVG_NS, 'circle');
      circle.setAttribute('r', String(radius));
      // The class is the absolute-quality fallback; the inline fill is the
      // live scale and takes precedence wherever it resolves.
      circle.setAttribute('class', `point point-${qualityOf(score)}`);
      circle.style.fill = state.scale.colorOf(m);
      group.appendChild(circle);

      const label = document.createElementNS(SVG_NS, 'text');
      label.setAttribute('class', 'point-label');
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('dy', '0.35em');
      label.textContent = String(index + 1);
      group.appendChild(label);

      const title = document.createElementNS(SVG_NS, 'title');
      title.textContent =
        `#${index + 1} - ${formatMbps(m.downloadMbps)} Mbps down, score ${score}/100`;
      group.appendChild(title);

      this.pointsGroup.appendChild(group);
    });

    if (state.selected) {
      this.marker.setAttribute(
        'transform',
        `translate(${state.selected.x * w} ${state.selected.y * h})`,
      );
      this.marker.setAttribute('visibility', 'visible');
    } else {
      this.marker.setAttribute('visibility', 'hidden');
    }

    this.renderLegend(state.scale);
  }

  /**
   * The scale is only readable if its endpoints are stated. Without the actual
   * numbers, a relative ramp makes a 2 Mbps spread look identical to a 200 Mbps
   * one — so the measured range is always spelled out next to the gradient.
   */
  private renderLegend(scale: HeatScale): void {
    if (scale.count === 0) {
      this.legend.innerHTML = '';
      this.legend.hidden = true;
      return;
    }
    this.legend.hidden = false;

    const caption =
      scale.mode === 'relative'
        ? `scaled to your ${scale.count} measurements — ranked by ${scale.rankedBy.join(' + ')}`
        : scale.count < 2
          ? 'absolute scale until there are two readings to compare'
          : 'readings too close to rank — showing absolute quality';

    this.legend.innerHTML = `
      <div class="legend-bar" aria-hidden="true"></div>
      <div class="legend-ends">
        <span class="legend-end">
          <b>${formatMbps(scale.minDownloadMbps)} Mbps</b>
          <i>score ${scale.minScore}</i>
        </span>
        <span class="legend-caption">${caption}</span>
        <span class="legend-end legend-end-max">
          <b>${formatMbps(scale.maxDownloadMbps)} Mbps</b>
          <i>score ${scale.maxScore}</i>
        </span>
      </div>
    `;
  }
}
