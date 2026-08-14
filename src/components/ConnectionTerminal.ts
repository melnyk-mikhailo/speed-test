import type { ConnectionInfo, InfoField } from '../services/connectionInfo.ts';

type LineKind = 'prompt' | 'ok' | 'warn' | 'section' | 'field' | 'plain';

interface Line {
  kind: LineKind;
  text: string;
  /** Rendered dimmed and right of the value. */
  note?: string;
}

interface ConnectionTerminalCallbacks {
  onRefresh: () => void;
}

const KEY_WIDTH = 15;

/**
 * Read-only terminal-style readout of everything the page can learn about the
 * connection. Deliberately styled dark in both themes — it is a log, not a card.
 */
export class ConnectionTerminal {
  private readonly root: HTMLElement;
  private readonly screen: HTMLElement;
  private readonly refreshButton: HTMLButtonElement;
  private readonly copyButton: HTMLButtonElement;
  private readonly callbacks: ConnectionTerminalCallbacks;

  /** Lines appended by test runs, kept across metadata refreshes. */
  private readonly logLines: Line[] = [];
  private infoLines: Line[] = [{ kind: 'plain', text: 'probing connection...' }];

  constructor(callbacks: ConnectionTerminalCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('section');
    this.root.className = 'card terminal-card';
    this.root.innerHTML = `
      <header class="card-head">
        <h2>Connection</h2>
        <div class="terminal-actions">
          <button class="btn btn-ghost btn-copy" type="button">Copy</button>
          <button class="btn btn-ghost btn-refresh" type="button">Refresh</button>
        </div>
      </header>
      <div class="terminal" role="log" aria-live="polite" aria-label="Connection details"></div>
    `;
    this.screen = this.root.querySelector('.terminal')!;
    this.refreshButton = this.root.querySelector('.btn-refresh')!;
    this.copyButton = this.root.querySelector('.btn-copy')!;

    this.refreshButton.addEventListener('click', () => this.callbacks.onRefresh());
    this.copyButton.addEventListener('click', () => void this.copy());

    this.paint();
  }

  get element(): HTMLElement {
    return this.root;
  }

  setLoading(): void {
    this.refreshButton.disabled = true;
    this.infoLines = [
      { kind: 'prompt', text: 'connection --probe' },
      { kind: 'plain', text: 'resolving...' },
    ];
    this.paint();
  }

  render(info: ConnectionInfo): void {
    this.refreshButton.disabled = false;
    const lines: Line[] = [{ kind: 'prompt', text: 'connection --probe' }];

    if (info.networkError) {
      lines.push({ kind: 'warn', text: info.networkError });
    } else {
      lines.push({
        kind: 'ok',
        text: `${info.source ?? 'endpoint'} responded`,
        note: info.probeMs === null ? undefined : `${Math.round(info.probeMs)} ms`,
      });
    }

    if (info.network.length > 0) {
      lines.push({ kind: 'section', text: 'network' });
      lines.push(...info.network.map(toLine));
    }

    lines.push({ kind: 'section', text: 'client' });
    lines.push(...info.client.map(toLine));

    this.infoLines = lines;
    this.paint();
  }

  /** Appends a one-line summary of a finished test run. */
  logTest(entry: {
    index: number;
    downloadMbps: number;
    uploadMbps?: number;
    pingMs: number;
    jitterMs?: number;
    downloadSizeMb: number;
  }): void {
    const up = entry.uploadMbps === undefined ? 'n/a' : `${entry.uploadMbps.toFixed(1)}`;
    this.logLines.push({
      kind: 'ok',
      text:
        `#${entry.index} down ${entry.downloadMbps.toFixed(1)} Mbps  ` +
        `up ${up} Mbps  ping ${entry.pingMs.toFixed(1)} ms  ` +
        `jitter ${entry.jitterMs === undefined ? 'n/a' : entry.jitterMs.toFixed(1)} ms`,
      note: `${entry.downloadSizeMb} MB test`,
    });
    this.paint(true);
  }

  logError(message: string): void {
    this.logLines.push({ kind: 'warn', text: message });
    this.paint(true);
  }

  clearLog(): void {
    this.logLines.length = 0;
    this.paint();
  }

  private allLines(): Line[] {
    if (this.logLines.length === 0) return this.infoLines;
    return [...this.infoLines, { kind: 'prompt' as const, text: 'test --log' }, ...this.logLines];
  }

  /**
   * Repaints the screen. `scrollToEnd` is only set when a line was appended —
   * on a metadata refresh the interesting part is at the top, so scrolling the
   * network section out of view would be exactly wrong.
   */
  private paint(scrollToEnd = false): void {
    this.screen.replaceChildren();
    for (const line of this.allLines()) {
      this.screen.appendChild(renderLine(line));
    }
    if (scrollToEnd) this.screen.scrollTop = this.screen.scrollHeight;
  }

  private async copy(): Promise<void> {
    const text = this.allLines()
      .map((l) => {
        const prefix =
          l.kind === 'prompt' ? 'speedmap:~$ ' : l.kind === 'section' ? `\n[${l.text}]\n` : '';
        if (l.kind === 'section') return prefix.trimEnd();
        return `${prefix}${l.text}${l.note ? `  (${l.note})` : ''}`;
      })
      .join('\n');

    try {
      await navigator.clipboard.writeText(text);
      this.copyButton.textContent = 'Copied';
    } catch {
      this.copyButton.textContent = 'Copy failed';
    }
    setTimeout(() => {
      this.copyButton.textContent = 'Copy';
    }, 1600);
  }
}

function toLine(field: InfoField): Line {
  const line: Line = {
    kind: 'field',
    text: `${field.label.padEnd(KEY_WIDTH)}${field.value ?? 'unavailable'}`,
  };
  if (field.note) line.note = field.note;
  if (field.value === null) line.kind = 'plain';
  return line;
}

function renderLine(line: Line): HTMLElement {
  const el = document.createElement('div');
  el.className = `t-line t-${line.kind}`;

  if (line.kind === 'prompt') {
    const prompt = document.createElement('span');
    prompt.className = 't-prompt-sign';
    prompt.textContent = 'speedmap:~$';
    el.append(prompt, document.createTextNode(` ${line.text}`));
  } else if (line.kind === 'section') {
    el.textContent = `[${line.text}]`;
  } else {
    const marker =
      line.kind === 'ok' ? '✓ ' : line.kind === 'warn' ? '! ' : line.kind === 'field' ? '  ' : '  ';
    el.textContent = `${marker}${line.text}`;
  }

  if (line.note) {
    const note = document.createElement('span');
    note.className = 't-note';
    note.textContent = ` ${line.note}`;
    el.appendChild(note);
  }
  return el;
}
