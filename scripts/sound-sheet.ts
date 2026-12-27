/** Draws one pack's sounds as a PNG: per sound, its name and numbers, its waveform and its spectrogram. */
import { crc32, deflateSync } from 'node:zlib';

import { measureSound, spectrum } from '../src/core/sound/sound-metrics';

type Rgb = readonly [number, number, number];

const WIDTH = 1280;
const HEADER = 44;
const ROW = 96;
const LABEL_WIDTH = 200;
const PANEL_WIDTH = 520;
const PANEL_HEIGHT = 80;
const PANEL_GAP = 20;
/** Every row shares one time axis, so lengths compare across rows. */
const AXIS_MS = 650;
const LOWEST_HZ = 40;
const HIGHEST_HZ = 16_000;
const WINDOW = 1024;

const BACKGROUND: Rgb = [18, 19, 23];
const PANEL: Rgb = [30, 32, 38];
const GRID: Rgb = [52, 55, 64];
const WAVE: Rgb = [198, 255, 61];
const TEXT: Rgb = [228, 230, 235];
const MUTED: Rgb = [140, 146, 158];
const LIMIT: Rgb = [255, 92, 92];

/** A 3 by 5 pixel font, enough for sound names and numbers: five rows of three pixels each. */
const GLYPHS: Readonly<Record<string, string>> = {
  a: '.#. #.# ### #.# #.#',
  b: '##. #.# ##. #.# ##.',
  c: '.## #.. #.. #.. .##',
  d: '##. #.# #.# #.# ##.',
  e: '### #.. ##. #.. ###',
  f: '### #.. ##. #.. #..',
  g: '.## #.. #.# #.# .##',
  h: '#.# #.# ### #.# #.#',
  i: '### .#. .#. .#. ###',
  j: '..# ..# ..# #.# .#.',
  k: '#.# #.# ##. #.# #.#',
  l: '#.. #.. #.. #.. ###',
  m: '#.# ### ### #.# #.#',
  n: '##. #.# #.# #.# #.#',
  o: '.#. #.# #.# #.# .#.',
  p: '##. #.# ##. #.. #..',
  q: '.#. #.# #.# ##. .##',
  r: '##. #.# ##. #.# #.#',
  s: '.## #.. .#. ..# ##.',
  t: '### .#. .#. .#. .#.',
  u: '#.# #.# #.# #.# ###',
  v: '#.# #.# #.# #.# .#.',
  w: '#.# #.# ### ### #.#',
  x: '#.# #.# .#. #.# #.#',
  y: '#.# #.# .#. .#. .#.',
  z: '### ..# .#. #.. ###',
  '0': '### #.# #.# #.# ###',
  '1': '.#. ##. .#. .#. ###',
  '2': '##. ..# .#. #.. ###',
  '3': '##. ..# .#. ..# ##.',
  '4': '#.# #.# ### ..# ..#',
  '5': '### #.. ##. ..# ##.',
  '6': '.## #.. ### #.# ###',
  '7': '### ..# .#. .#. .#.',
  '8': '### #.# ### #.# ###',
  '9': '### #.# ### ..# ##.',
  '-': '... ... ### ... ...',
  '.': '... ... ... ... .#.',
  '/': '..# ..# .#. #.. #..',
  ' ': '... ... ... ... ...',
};

function glyphBits(char: string): string {
  return (GLYPHS[char] ?? GLYPHS[' '] ?? '').replaceAll(' ', '');
}

class Canvas {
  readonly pixels: Uint8Array;
  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.pixels = new Uint8Array(width * height * 3);
  }

  set(x: number, y: number, [r, g, b]: Rgb): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const i = (Math.floor(y) * this.width + Math.floor(x)) * 3;
    this.pixels[i] = r;
    this.pixels[i + 1] = g;
    this.pixels[i + 2] = b;
  }

  fill(x: number, y: number, w: number, h: number, color: Rgb): void {
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) this.set(x + dx, y + dy, color);
  }

  text(x: number, y: number, value: string, color: Rgb, scale = 2): void {
    Array.from(value.toLowerCase(), (char) => char).forEach((char, index) => {
      const bits = glyphBits(char);
      for (let row = 0; row < 5; row++) {
        for (let column = 0; column < 3; column++) {
          if (bits[row * 3 + column] === '#') {
            this.fill(x + (index * 4 + column) * scale, y + row * scale, scale, scale, color);
          }
        }
      }
    });
  }

  png(): Buffer {
    const raw = Buffer.alloc((this.width * 3 + 1) * this.height);
    for (let y = 0; y < this.height; y++) {
      raw[y * (this.width * 3 + 1)] = 0;
      raw.set(this.pixels.subarray(y * this.width * 3, (y + 1) * this.width * 3), y * (this.width * 3 + 1) + 1);
    }
    const chunk = (type: string, data: Buffer): Buffer => {
      const length = Buffer.alloc(4);
      length.writeUInt32BE(data.length);
      const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(crc32(body));
      return Buffer.concat([length, body, crc]);
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(this.width, 0);
    header.writeUInt32BE(this.height, 4);
    header.writeUInt8(8, 8);
    header.writeUInt8(2, 9);
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ]);
  }
}

/** Dark blue through magenta and orange to pale yellow, for -100 dB to -10 dB. */
function heat(db: number): Rgb {
  const t = Math.min(1, Math.max(0, (db + 100) / 90));
  const stops: Rgb[] = [
    [14, 15, 30],
    [70, 20, 110],
    [190, 50, 110],
    [250, 140, 40],
    [252, 250, 190],
  ];
  const scaled = t * (stops.length - 1);
  const low = stops[Math.floor(scaled)] ?? BACKGROUND;
  const high = stops[Math.min(stops.length - 1, Math.floor(scaled) + 1)] ?? low;
  const f = scaled - Math.floor(scaled);
  return [0, 1, 2].map((c) => Math.round((low[c] ?? 0) + ((high[c] ?? 0) - (low[c] ?? 0)) * f)) as unknown as Rgb;
}

function drawGrid(canvas: Canvas, x: number, y: number, limitMs: number): void {
  canvas.fill(x, y, PANEL_WIDTH, PANEL_HEIGHT, PANEL);
  for (let ms = 100; ms < AXIS_MS; ms += 100) canvas.fill(x + (ms / AXIS_MS) * PANEL_WIDTH, y, 1, PANEL_HEIGHT, GRID);
  const limitX = x + (limitMs / AXIS_MS) * PANEL_WIDTH;
  for (let dy = 0; dy < PANEL_HEIGHT; dy += 4) canvas.fill(limitX, y + dy, 1, 2, LIMIT);
}

function drawWaveform(canvas: Canvas, x: number, y: number, samples: Float32Array, sampleRate: number): void {
  const middle = y + PANEL_HEIGHT / 2;
  canvas.fill(x, middle, PANEL_WIDTH, 1, GRID);
  const perColumn = (AXIS_MS / 1000) * (sampleRate / PANEL_WIDTH);
  for (let column = 0; column < PANEL_WIDTH; column++) {
    let low = 0;
    let high = 0;
    const start = Math.floor(column * perColumn);
    if (start >= samples.length) break;
    for (let i = start; i < Math.min(samples.length, start + perColumn); i++) {
      low = Math.min(low, samples[i] ?? 0);
      high = Math.max(high, samples[i] ?? 0);
    }
    // Full scale fills the panel, so a sound that nears clipping is easy to see.
    const top = middle - high * (PANEL_HEIGHT / 2);
    const bottom = middle - low * (PANEL_HEIGHT / 2);
    canvas.fill(x + column, top, 1, Math.max(1, bottom - top), WAVE);
  }
}

function drawSpectrogram(canvas: Canvas, x: number, y: number, samples: Float32Array, sampleRate: number): void {
  const hop = ((AXIS_MS / 1000) * sampleRate) / PANEL_WIDTH;
  const binHz = sampleRate / WINDOW;
  for (let column = 0; column < PANEL_WIDTH; column++) {
    const start = Math.floor(column * hop - WINDOW / 2);
    if (start > samples.length) break;
    const slice = new Float32Array(WINDOW);
    for (let i = 0; i < WINDOW; i++) slice[i] = samples[start + i] ?? 0;
    const magnitudes = spectrum(slice, WINDOW);
    for (let row = 0; row < PANEL_HEIGHT; row++) {
      const hz = LOWEST_HZ * Math.pow(HIGHEST_HZ / LOWEST_HZ, 1 - row / (PANEL_HEIGHT - 1));
      const level = (magnitudes[Math.round(hz / binHz)] ?? 0) / (WINDOW / 4);
      canvas.set(x + column, y + row, heat(level > 0 ? 20 * Math.log10(level) : -200));
    }
  }
}

export function drawSoundSheet(
  label: string,
  sounds: readonly (readonly [name: string, samples: Float32Array, maxMs: number])[],
  sampleRate: number,
): Buffer {
  const canvas = new Canvas(WIDTH, HEADER + sounds.length * ROW);
  canvas.fill(0, 0, canvas.width, canvas.height, BACKGROUND);
  canvas.text(16, 12, label, TEXT, 4);
  const waveX = LABEL_WIDTH;
  const spectrumX = LABEL_WIDTH + PANEL_WIDTH + PANEL_GAP;
  canvas.text(waveX, 20, `waveform  full scale  grid 100 ms  red line max length`, MUTED);
  canvas.text(spectrumX, 20, `spectrogram  40 hz to 16 khz log  -100 to -10 db`, MUTED);
  sounds.forEach(([event, samples, limit], index) => {
    const y = HEADER + index * ROW + 6;
    const metrics = measureSound(samples, sampleRate);
    canvas.text(16, y + 4, event, TEXT);
    canvas.text(16, y + 24, `${metrics.durationMs.toFixed(0)} ms`, MUTED);
    canvas.text(16, y + 40, `peak ${metrics.peakDb.toFixed(1)} db`, MUTED);
    canvas.text(16, y + 56, `rms ${metrics.rmsDb.toFixed(1)} db`, MUTED);
    canvas.text(16, y + 72, `${Math.round(metrics.dominantHz)} hz`, MUTED);
    drawGrid(canvas, waveX, y, limit);
    drawWaveform(canvas, waveX, y, samples, sampleRate);
    drawSpectrogram(canvas, spectrumX, y, samples, sampleRate);
  });
  return canvas.png();
}
