import { faded, type RankPalette, WHITE } from './drawing/color';
import { gradient, newCanvas } from './drawing/surface';

type Context = CanvasRenderingContext2D;
type Picture = HTMLCanvasElement;

/** A symbol as a thick piece of metal, with the shadow it throws. Both pictures have the same side. */
export interface Medal {
  readonly image: Picture;
  readonly shadow: Picture;
}

const SIDE = 1200;
/** Room around the symbol for its walls and the nearer side. */
const MARGIN = 50;
const FULL = SIDE + MARGIN * 2;
/** Ten degrees to the side: enough to show a wall, too little to look dropped. */
const TURN = Math.sin((10 * Math.PI) / 180);
const CAMERA = 2.4;
const DEPTH = 28;
/** How far the back lies to the right of and below the front, for each pixel of depth. */
const BACK = [0.8, 0.72] as const;
const SHADOW_SCALE = 1 / 8;

const medals = new WeakMap<Picture, Medal>();

function fill(g: Context, mode: GlobalCompositeOperation, color: string | CanvasGradient, alpha = 1): void {
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = mode;
  g.globalAlpha = alpha;
  g.fillStyle = color;
  g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  g.restore();
}

function put(g: Context, mode: GlobalCompositeOperation, image: Picture, alpha = 1, x = 0, y = 0): void {
  g.save();
  g.globalCompositeOperation = mode;
  g.globalAlpha = alpha;
  g.drawImage(image, x, y);
  g.restore();
}

/** The symbol without its halo, turned a little to the left: its right side is nearer. */
function turned(symbol: Picture): Picture {
  const [flat, f] = newCanvas(SIDE, SIDE);
  f.drawImage(symbol, 0, 0, SIDE, SIDE);
  // Clear pixels go to nothing and solid ones stay when a picture is masked with itself.
  for (let i = 0; i < 3; i++) {
    const [copy, c] = newCanvas(SIDE, SIDE);
    c.drawImage(flat, 0, 0);
    put(f, 'destination-in', copy);
  }
  const [image, g] = newCanvas(FULL, FULL);
  for (let x = 0; x < SIDE; x++) {
    const near = CAMERA / (CAMERA - (x / SIDE - 0.5) * TURN);
    g.drawImage(
      flat,
      x,
      0,
      1,
      SIDE,
      FULL / 2 + (x - SIDE / 2) * near,
      (FULL - SIDE * near) / 2,
      near + 0.6,
      SIDE * near,
    );
  }
  return image;
}

/** Bright where an edge of the drawing looks at the lamp, dark where it looks away, grey where it is flat. */
function relief(front: Picture): Picture {
  const [grey, g] = newCanvas(FULL, FULL);
  fill(g, 'source-over', 'black');
  put(g, 'source-over', front);
  fill(g, 'saturation', 'black');
  const [negative, n] = newCanvas(FULL, FULL);
  put(n, 'source-over', grey);
  fill(n, 'difference', WHITE);
  put(g, 'source-over', negative, 0.5, 3, 4);
  return grey;
}

/** The front in the light of one lamp at the upper left. */
function lit(front: Picture, { at }: RankPalette): Picture {
  const [image, g] = newCanvas(FULL, FULL);
  put(g, 'source-over', front);
  // Multiplied with itself, the flat colours get deep and the white stones stay white.
  put(g, 'multiply', front, 0.28);
  put(g, 'hard-light', relief(front), 0.36);
  const shade = gradient(g, FULL * 0.2, FULL * 0.1, FULL * 0.78, FULL * 0.92, [
    [0, WHITE],
    [0.45, WHITE],
    [1, at(0.55)],
  ]);
  fill(g, 'multiply', shade, 0.8);
  const lamp = g.createRadialGradient(FULL * 0.3, FULL * 0.2, 0, FULL * 0.3, FULL * 0.2, FULL * 0.6);
  lamp.addColorStop(0, faded(at(0.88, 0.5), 0.42));
  lamp.addColorStop(1, faded(at(0.7), 0));
  fill(g, 'screen', lamp);
  // The lamp itself, mirrored in the polished face.
  const mirror = [0, 0.36, 0.375, 0.47, 0.48, 0.53, 0.535, 0.56, 0.565, 1];
  const strength = [0, 0, 0.12, 0.07, 0, 0, 0.08, 0.06, 0, 0];
  const bands = mirror.map((share, i) => [share, faded(WHITE, strength[i] ?? 0)] as const);
  fill(g, 'screen', gradient(g, 0, FULL * 0.3, FULL, FULL * 0.62, bands));
  put(g, 'destination-in', front);
  return image;
}

/** The outline of the front in one run of colours. */
function outline(front: Picture, stops: readonly (readonly [number, string])[]): Picture {
  const [image, g] = newCanvas(FULL, FULL);
  put(g, 'source-over', front);
  fill(g, 'source-in', gradient(g, FULL * 0.1, FULL * 0.2, FULL * 0.9, FULL * 0.5, stops));
  return image;
}

/** What a milled side shows of a dark room with one lamp: runs of light and dark along the edge. */
function drawWalls(g: Context, front: Picture, { at }: RankPalette): void {
  const side = outline(front, [
    [0, at(0.6)],
    [0.18, at(0.34)],
    [0.3, at(0.74, 0.85)],
    [0.4, at(0.42)],
    [0.56, at(0.3)],
    [0.67, at(0.86, 0.5)],
    [0.74, at(0.52)],
    [0.88, at(0.34)],
    [1, at(0.6)],
  ]);
  const edge = outline(front, [
    [0, at(0.95, 0.25)],
    [0.5, at(0.76, 0.8)],
    [0.7, at(0.96, 0.2)],
    [1, at(0.66, 0.9)],
  ]);
  const seam = outline(front, [
    [0, at(0.1, 0.5)],
    [1, at(0.06, 0.4)],
  ]);
  for (let depth = DEPTH; depth > 0; depth -= 2) {
    const wall = depth > DEPTH - 3 || depth === 4 ? seam : depth < 4 ? edge : side;
    put(g, 'source-over', wall, 1, depth * BACK[0], depth * BACK[1]);
  }
}

function shadowOf(image: Picture, color: string): Picture {
  const [shadow, g] = newCanvas(FULL * SHADOW_SCALE, FULL * SHADOW_SCALE);
  g.filter = 'blur(4px)';
  g.drawImage(image, 0, 0, shadow.width, shadow.height);
  g.filter = 'none';
  fill(g, 'source-in', color);
  return shadow;
}

/** Makes the medal of a symbol once; every later card only places the finished pictures. */
export function forged(symbol: Picture, palette: RankPalette): Medal {
  const known = medals.get(symbol);
  if (known) return known;
  const front = turned(symbol);
  const [image, g] = newCanvas(FULL, FULL);
  drawWalls(g, front, palette);
  put(g, 'source-over', lit(front, palette));
  const medal = { image, shadow: shadowOf(image, palette.at(0.08, 0.6)) };
  medals.set(symbol, medal);
  return medal;
}
