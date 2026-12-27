type Context = CanvasRenderingContext2D;
type Points = readonly (readonly [x: number, y: number])[];

/** Draws a letter from 0, 0 to `width`, `height`. Every line has the weight `stroke`, whatever the height. */
type Glyph = (g: Context, width: number, height: number, stroke: number) => void;

interface PlacedLetter {
  readonly letter: string;
  readonly x: number;
  readonly width: number;
  readonly stroke: number;
}

function fillShape(g: Context, points: Points): void {
  g.beginPath();
  for (const [x, y] of points) g.lineTo(x, y);
  g.closePath();
  g.fill();
}

/** A line through `points` whose corners are round. */
function strokeRound(g: Context, points: Points, radius: number): void {
  g.beginPath();
  points.forEach(([x, y], i) => {
    const next = points[i + 1];
    if (i === 0) g.moveTo(x, y);
    else if (next) g.arcTo(x, y, ...next, radius);
    else g.lineTo(x, y);
  });
  g.stroke();
}

const stem: Glyph = (g, _width, height, stroke) => {
  g.fillRect(0, 0, stroke, height);
};

/** The letters in the names of the ranks, and no others. */
const GLYPHS: Readonly<Partial<Record<string, Glyph>>> = {
  a: (g, width, height, stroke) => {
    const [middle, top, leg] = [width / 2, stroke * 0.78, stroke * 1.02];
    fillShape(g, [
      [0, height],
      [middle - top, 0],
      [middle + top, 0],
      [width, height],
      [width - leg, height],
      [middle, stroke * 0.9],
      [leg, height],
    ]);
    const inset = (middle - top) * 0.3 + leg * 0.5;
    g.fillRect(inset, height * 0.7, width - 2 * inset, stroke * 0.86);
  },
  b: (g, width, height, stroke) => {
    const [half, right, waist] = [stroke / 2, width - stroke / 2, height * 0.485];
    for (const [top, foot] of [
      [half, waist],
      [waist, height - half],
    ] as const)
      strokeRound(
        g,
        [
          [half, top],
          [right, top],
          [right, foot],
          [half, foot],
        ],
        stroke * 0.8,
      );
    stem(g, width, height, stroke);
  },
  c: (g, width, height, stroke) => {
    const [half, right, foot] = [stroke / 2, width - stroke / 2, height - stroke / 2];
    strokeRound(
      g,
      [
        [right, height * 0.36],
        [right, half],
        [half, half],
        [half, foot],
        [right, foot],
        [right, height * 0.64],
      ],
      stroke * 0.85,
    );
  },
  d: (g, width, height, stroke) => {
    const [half, right, foot] = [stroke / 2, width - stroke / 2, height - stroke / 2];
    strokeRound(
      g,
      [
        [0, half],
        [right, half],
        [right, foot],
        [0, foot],
      ],
      stroke * 0.9,
    );
    stem(g, width, height, stroke);
  },
  e: (g, width, height, stroke) => {
    stem(g, width, height, stroke);
    g.fillRect(0, 0, width, stroke);
    g.fillRect(0, height * 0.485 - stroke / 2, width * 0.92, stroke);
    g.fillRect(0, height - stroke, width, stroke);
  },
  g: (g, width, height, stroke) => {
    const [half, right, foot] = [stroke / 2, width - stroke / 2, height - stroke / 2];
    strokeRound(
      g,
      [
        [right, height * 0.34],
        [right, half],
        [half, half],
        [half, foot],
        [right, foot],
        [right, height * 0.5],
      ],
      stroke * 0.85,
    );
    g.fillRect(width * 0.52, height * 0.5 - half, width * 0.48, stroke);
  },
  i: stem,
  l: (g, width, height, stroke) => {
    stem(g, width, height, stroke);
    g.fillRect(0, height - stroke, width, stroke);
  },
  m: (g, width, height, stroke) => {
    const [middle, arm, tip] = [width / 2, stroke * 1.05, height * 0.7];
    stem(g, width, height, stroke);
    g.fillRect(width - stroke, 0, stroke, height);
    fillShape(g, [
      [0, 0],
      [arm, 0],
      [middle, tip - stroke * 1.3],
      [width - arm, 0],
      [width, 0],
      [middle + arm / 2, tip],
      [middle - arm / 2, tip],
    ]);
  },
  n: (g, width, height, stroke) => {
    stem(g, width, height, stroke);
    g.fillRect(width - stroke, 0, stroke, height);
    fillShape(g, [
      [0, 0],
      [stroke * 1.02, 0],
      [width, height],
      [width - stroke * 1.02, height],
    ]);
  },
  o: (g, width, height, stroke) => {
    const [half, middle, right, foot] = [stroke / 2, width / 2, width - stroke / 2, height - stroke / 2];
    strokeRound(
      g,
      [
        [middle, half],
        [right, half],
        [right, foot],
        [half, foot],
        [half, half],
        [middle, half],
      ],
      stroke * 0.85,
    );
  },
  p: (g, width, height, stroke) => {
    const [half, right, waist] = [stroke / 2, width - stroke / 2, height * 0.56];
    strokeRound(
      g,
      [
        [0, half],
        [right, half],
        [right, waist],
        [0, waist],
      ],
      stroke * 0.85,
    );
    stem(g, width, height, stroke);
  },
  r: (g, width, height, stroke) => {
    const [half, right, waist] = [stroke / 2, width - stroke / 2, height * 0.51];
    strokeRound(
      g,
      [
        [0, half],
        [right, half],
        [right, waist],
        [0, waist],
      ],
      stroke * 0.85,
    );
    strokeRound(
      g,
      [
        [stroke, waist],
        [right, waist],
        [right, height],
      ],
      stroke * 0.7,
    );
    stem(g, width, height, stroke);
  },
  s: (g, width, height, stroke) => {
    const [half, middle, right, foot] = [stroke / 2, width / 2, width - stroke / 2, height - stroke / 2];
    const [upper, lower, radius] = [height * 0.33, height * 0.67, stroke * 0.85];
    g.beginPath();
    g.moveTo(right, height * 0.31);
    g.arcTo(right, half, middle, half, radius);
    g.arcTo(half, half, half, upper, radius);
    g.lineTo(half, upper);
    g.bezierCurveTo(half, height / 2, right, height / 2, right, lower);
    g.arcTo(right, foot, middle, foot, radius);
    g.arcTo(half, foot, half, lower, radius);
    g.lineTo(half, height * 0.69);
    g.stroke();
  },
  t: (g, width, height, stroke) => {
    g.fillRect(0, 0, width, stroke);
    g.fillRect((width - stroke) / 2, 0, stroke, height);
  },
  u: (g, width, height, stroke) => {
    const [half, right, foot] = [stroke / 2, width - stroke / 2, height - stroke / 2];
    strokeRound(
      g,
      [
        [half, 0],
        [half, foot],
        [right, foot],
        [right, 0],
      ],
      stroke * 0.9,
    );
  },
  w: (g, width, height, stroke) => {
    const [middle, arm, peak, notch] = [width / 2, stroke * 1.02, height * 0.2, height - stroke * 1.6];
    const [left, right, foot] = [width * 0.27, width * 0.73, arm * 0.55];
    fillShape(g, [
      [0, 0],
      [arm, 0],
      [left, notch],
      [middle - arm / 2, peak],
      [middle + arm / 2, peak],
      [right, notch],
      [width - arm, 0],
      [width, 0],
      [right + foot, height],
      [right - foot, height],
      [middle, peak + stroke * 1.5],
      [left + foot, height],
      [left - foot, height],
    ]);
  },
  x: (g, width, height, stroke) => {
    const arm = stroke * 1.08;
    fillShape(g, [
      [0, 0],
      [arm, 0],
      [width, height],
      [width - arm, height],
    ]);
    fillShape(g, [
      [width, 0],
      [width - arm, 0],
      [0, height],
      [arm, height],
    ]);
  },
  y: (g, width, height, stroke) => {
    const [middle, arm, fork] = [width / 2, stroke * 1.04, height * 0.52];
    fillShape(g, [
      [0, 0],
      [arm, 0],
      [middle, fork - stroke * 1.5],
      [width - arm, 0],
      [width, 0],
      [middle + stroke / 2, fork],
      [middle + stroke / 2, height],
      [middle - stroke / 2, height],
      [middle - stroke / 2, fork],
    ]);
  },
};

const STROKE = 0.36;
const GAP = 0.13;
const HEAVIEST = 0.2;
/** The widths of the letters that are not one unit wide. */
const WIDTHS: Readonly<Partial<Record<string, number>>> = {
  m: 1.42,
  w: 1.5,
  n: 1.06,
  a: 1.08,
  x: 1.08,
  y: 1.06,
  l: 0.86,
  t: 0.94,
  e: 0.88,
};

function placeLetters(word: string, width: number, height: number): readonly PlacedLetter[] {
  const letters = Array.from(word.toLowerCase());
  const place = (stroke: number): readonly PlacedLetter[] => {
    const units = letters.map((letter) => (letter === 'i' ? stroke : (WIDTHS[letter] ?? 1)));
    const unit = width / (units.reduce((sum, own) => sum + own, 0) + GAP * (letters.length - 1));
    let x = 0;
    return letters.map((letter, i) => {
      const own = (units[i] ?? 1) * unit;
      const placed = { letter, x, width: own, stroke: stroke * unit };
      x += own + GAP * unit;
      return placed;
    });
  };
  const usual = place(STROKE);
  const stroke = usual[0]?.stroke ?? 0;
  // In low letters a line of the usual weight would close the openings.
  return stroke > height * HEAVIEST ? place((STROKE * height * HEAVIEST) / stroke) : usual;
}

/** Writes the name of a rank in capitals that fill the whole box, in the fill colour of `g`. */
export function writeBlock(g: Context, word: string, x: number, y: number, width: number, height: number): void {
  for (const placed of placeLetters(word, width, height)) {
    g.save();
    g.translate(x + placed.x, y);
    g.strokeStyle = g.fillStyle;
    g.lineWidth = placed.stroke;
    GLYPHS[placed.letter]?.(g, placed.width, height, placed.stroke);
    g.restore();
  }
}
