/** One pose of a part: the time in milliseconds after the hit, the look, and the easing to the next pose. */
type Pose = readonly [ms: number, css: Readonly<Record<string, string | number>>, easing?: string];

/** How a symbol comes together when its news is not its wings. What is not named here keeps the common movement. */
export interface Opening {
  /** The way of a part, by its number when there are several. */
  readonly moves: Readonly<Record<string, (index: number) => readonly Pose[]>>;
  /** When the light comes to the front of a part, and for how long. */
  readonly lights: Readonly<Record<string, (index: number) => readonly [at: number, ms: number]>>;
  /** Light that grows over a part as a shape, in place of a fade. */
  readonly reveals?: Readonly<Record<string, (index: number) => readonly Pose[]>>;
  /** Something heavy arrives: the whole symbol gives way for a moment, and the sound strikes with this weight, 0 to 1. */
  readonly blows: readonly { readonly at: number; readonly push: string; readonly weight: number }[];
  /** When the wings start to open, for a symbol whose news comes before them. */
  readonly wingsAt?: number;
}

const FALL = 'cubic-bezier(.55,0,.85,.4)';
const OUT = 'cubic-bezier(.16,1,.3,1)';
const REST = { transform: 'none' };
const at = (transform: string): { transform: string } => ({ transform });
const press = (ms: number, from: string, length = 300): readonly Pose[] => [
  [ms - length, at(from), FALL],
  [ms, REST],
];
/** It comes towards the person first, and then falls into its place. */
const lift = (top: number, ms: number, near: string): readonly Pose[] => [
  [0, REST, OUT],
  [top, at(near), FALL],
  [ms, REST],
];
const spread = (from: number, to: number, x: number, y: number): readonly Pose[] => [
  [from, { clipPath: `circle(0px at ${String(x)}px ${String(y)}px) view-box` }, OUT],
  [to, { clipPath: `circle(90px at ${String(x)}px ${String(y)}px) view-box` }],
];

/** When the stalk has reached each leaf of one side, from the clasp to the tip. The file has the left side first. */
const LEAF_STARTS = [80, 105, 160, 190, 245, 275, 310];
const leafStart = (i: number): number => LEAF_STARTS[i % LEAF_STARTS.length] ?? 0;
// The shield of the rank before stands there. The laurel comes out from behind its point, grows leaf by leaf on both
// sides at once, and closes with one heavy blow. Only then the wings open and the rest lights up.
const LAUREL: Opening = {
  moves: {
    wreath: () => [
      [0, at('translate(0px,-24px) scale(.8)'), OUT],
      [330, at('translate(0px,-3px) scale(1.12)')],
      [400, at('translate(0px,-3px) scale(1.12)'), FALL],
      [520, REST],
    ],
    stalk: () => [
      [20, { strokeDasharray: '1 1', strokeDashoffset: 1 }, 'cubic-bezier(.3,.2,.6,1)'],
      [310, { strokeDasharray: '1 1', strokeDashoffset: 0 }],
    ],
    leaf: (i) => [
      [leafStart(i), at('scale(0) rotate(40deg)'), OUT],
      [leafStart(i) + 180, REST],
    ],
    clasp: () => press(520, 'translate(0px,-4px) scale(1.35)', 150),
  },
  lights: {
    wreath: () => [0, 1],
    stalk: () => [0, 1],
    leaf: (i) => [leafStart(i) + 20, 90],
    clasp: () => [370, 40],
  },
  blows: [{ at: 520, push: 'scale(.93)', weight: 1 }],
  wingsAt: 500,
};

/** The hoop is one line that starts at the right. This much of it is seen, grown from the top to both sides. */
const hoop = (share: number): Record<string, string | number> => ({
  strokeDasharray: `${String(share)} ${String(1 - share)}`,
  strokeDashoffset: share / 2 - 0.75,
});
// The ring is the news of Legendary. It draws itself round the shield of the rank before, a line of light from the top
// to both sides, sets its small stones on the way, and the seal closes it at the bottom. Then the wings open.
const LEGENDARY: Opening = {
  moves: {
    ring: () => [
      [0, at('scale(.94)'), OUT],
      [560, REST],
    ],
    hoop: () => [
      [30, hoop(0), 'cubic-bezier(.15,.3,.6,1)'],
      [430, hoop(1)],
    ],
    stud: (i) => [
      [i % 3 ? 350 : 290, at('scale(0) rotate(90deg)'), OUT],
      [i % 3 ? 530 : 470, REST],
    ],
    seal: () => press(560, 'scale(1.6)', 150),
  },
  lights: { ring: () => [0, 1], hoop: () => [0, 1], stud: () => [0, 1], seal: () => [410, 40] },
  blows: [{ at: 560, push: 'scale(.93)', weight: 1 }],
  wingsAt: 540,
};

export const OPENINGS: Readonly<Partial<Record<string, Opening>>> = {
  // The blank lifts off and is struck twice: the shield, then the stone. The metal is bright from the first blow.
  newbie: {
    moves: { shield: () => lift(110, 260, 'scale(1.5)'), mark: () => press(480, 'scale(1.6)', 210) },
    lights: { shield: () => [250, 70], mark: () => [475, 90] },
    blows: [
      { at: 260, push: 'scale(.94)', weight: 0.6 },
      { at: 480, push: 'scale(.96)', weight: 0.9 },
    ],
  },
  // The first stripe comes from the front, locks under the shield and throws it up. The light jumps over to the
  // shield and then to the stone.
  pupil: {
    moves: { stripes: () => press(420, 'translate(0px,5px) scale(1.7)', 300), mark: () => [[0, REST]] },
    lights: { stripes: () => [330, 90], shield: () => [420, 170], mark: () => [540, 140] },
    blows: [{ at: 420, push: 'translate(0px,-6px) scale(1.07)', weight: 1 }],
  },
  // The stone comes from the front and is set into the shield. The stripes lock one by one, the second one harder.
  specialist: {
    moves: {
      mark: () => lift(120, 300, 'scale(2.3) rotate(-12deg)'),
      stripes: (i) => press(520 + i * 140, `translate(0px,${String(20 - i * 8)}px)`, 200),
      foot: () => press(800, 'scale(1.15)', 120),
    },
    lights: {
      mark: () => [110, 150],
      shield: () => [0, 1],
      stripes: (i) => [515 + i * 140, 70],
      foot: () => [700, 60],
    },
    reveals: { shield: () => spread(170, 460, 64, 57) },
    blows: [
      { at: 300, push: 'scale(.94)', weight: 0.4 },
      { at: 520, push: 'translate(0px,-1.6px)', weight: 0.25 },
      { at: 660, push: 'translate(0px,-4.4px)', weight: 1 },
      { at: 800, push: 'none', weight: 0.1 },
    ],
  },
  'international-master': LAUREL,
  'international-grandmaster': LAUREL,
  'legendary-grandmaster': LEGENDARY,
};
