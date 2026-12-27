import { el, svg } from '@/core/dom/create-element';
import { LIGHT_COLORS, titleColor } from '@/platforms/codeforces/promotion/moment-colors';
import type { MomentRank, Tone } from '@/platforms/codeforces/promotion/moment-ranks';
import { type RankLayers, rankLayers } from '@/platforms/codeforces/promotion/rank-layers';

import { EDGE_BAND, edgeLight } from './edge-light';
import type { SceneBeat } from './engine-sound';
import { type Opening, OPENINGS } from './openings';
import { beams, floodLight, roundLight } from './scene-light';

export interface SceneOptions {
  readonly from: MomentRank;
  readonly to: MomentRank;
  readonly was: number;
  readonly now: number;
  readonly isPast: boolean;
  readonly handle: string;
  readonly tone: Tone;
  /** The files of the two symbols, as `readRankFile` gives them. */
  readonly fromFile: string;
  readonly toFile: string;
  /** The buttons under the words, and the one in the corner. */
  readonly buttons: readonly HTMLElement[];
  readonly corner: HTMLElement;
}

export interface Scene {
  readonly root: HTMLElement;
  readonly beat: SceneBeat;
  /** Runs the scene from its start at this time of the document timeline. */
  play(startTime: number): void;
  /** Stands still at this time of the scene, in milliseconds. */
  seek(ms: number): void;
  /** Measures the page again, for the finished scene in a window of another size. */
  layout(): void;
}

type Frame = readonly [ms: number, css: Readonly<Record<string, string | number>>, easing?: string];

const OUT = 'cubic-bezier(.16,1,.3,1)';
const IN_OUT = 'cubic-bezier(.65,0,.35,1)';
/** On paper a letter turns white this fast when the light reaches it, and all words take longer to turn back. */
const SWITCH_MS = 45;
const TURN_BACK_MS = 220;

interface Bezier {
  readonly css: string;
  /** How far the way is done after this share of the time. */
  readonly at: (share: number) => number;
}
const bezier = (x1: number, y1: number, x2: number, y2: number): Bezier => ({
  css: `cubic-bezier(${[x1, y1, x2, y2].join(',')})`,
  at(share) {
    const along = (p1: number, p2: number, t: number): number =>
      3 * p1 * t * (1 - t) ** 2 + 3 * p2 * t ** 2 * (1 - t) + t ** 3;
    let [low, high] = [0, 1];
    for (let i = 0; i < 20; i++) {
      const middle = (low + high) / 2;
      if (along(x1, x2, middle) < share) low = middle;
      else high = middle;
    }
    return along(y1, y2, low);
  },
});
const SWELL = bezier(0.4, 0, 0.6, 1);
const SPRING = bezier(0.2, 1.25, 0.35, 1);
/** The share of its time after which a part on the spring is seen to lock: the rest of the way is too small to see. */
const SPRING_LOCKS_AT = Array.from({ length: 100 }, (_, i) => i / 100).find((share) => SPRING.at(share) >= 0.95) ?? 1;
/** The rating reaches the first point of the new rank. */
const HIT = 2350;
const CLIMB = [1150, HIT - 420] as const;
/** The strikes of the sound follow these parts. */
const LANDING_PARTS = new Set(['stripes', 'crown', 'foot', 'wreath', 'ring']);
/** Where a part of an opening turns and grows from; the others do it from the stone. */
const ORIGINS: Readonly<Record<string, string>> = {
  foot: '64px 97px',
  stripes: '64px 104px',
  wreath: '64px 60px',
  clasp: '64px 113px',
  ring: '64px 62px',
  seal: '64px 120.5px',
};
/** They stand outside the outline of the shield, so they must not be seen before their time. */
const OUTER_PARTS = new Set(['ring', 'wreath', 'crown', 'foot', 'stripes', 'feather', 'clasp', 'seal']);

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));
const fade = (opacity: number): { opacity: number } => ({ opacity });
const move = (transform: string, opacity?: number): Frame[1] =>
  opacity === undefined ? { transform } : { transform, opacity };
const partOf = (node: SVGGraphicsElement): string => node.dataset.part ?? '';

interface Feather {
  readonly node: SVGGraphicsElement;
  readonly rootY: number;
  readonly side: 1 | -1;
  readonly tipX: number;
  readonly tipY: number;
  readonly length: number;
  readonly isLong: boolean;
  /** Its place in its row, from the top. */
  readonly row: number;
}

/** The feathers of a symbol with where each is fixed and where its tip is, read from the drawing. */
function readFeathers(layers: RankLayers): Feather[] {
  const measured = layers.all('feather').map((node) => {
    const [rootX = 0, rootY = 0] = (node.dataset.root ?? '').split(' ').map(Number);
    const box = node.getBBox();
    const side: 1 | -1 = rootX > 64 ? 1 : -1;
    const tipX = side > 0 ? 128 - box.x - box.width : box.x;
    const bottom = box.y + box.height;
    const tipY = Math.abs(box.y - rootY) > Math.abs(bottom - rootY) ? box.y : bottom;
    return { node, rootY, side, tipX, tipY, length: Math.hypot(46 - tipX, tipY - rootY) };
  });
  const longest = Math.max(...measured.map(({ length }) => length));
  // The two sides differ by a hair, so a feather and its twin on the other side are measured together: one of them
  // counted as long and the other as short would open the wings unevenly.
  const sorted = measured.map((feather) => {
    const { side, rootY, length } = feather;
    const twin = measured.find(
      (other) => other.side !== side && Math.abs(other.rootY - rootY) < 0.5 && Math.abs(other.length - length) < 1.5,
    );
    return { ...feather, isLong: (length + (twin?.length ?? length)) / 2 > longest * 0.62 };
  });
  const isLit = (node: Element): boolean => node.closest('.on') !== null;
  return sorted.map((feather) => ({
    ...feather,
    row: sorted.filter(
      (other) =>
        isLit(other.node) === isLit(feather.node) &&
        other.side === feather.side &&
        other.isLong === feather.isLong &&
        other.rootY < feather.rootY,
    ).length,
  }));
}

/** Builds the moment in `host` as one timeline that can play or stand at any millisecond. */
export function createScene(host: ShadowRoot, options: SceneOptions): Scene {
  const { from, to, was, now, isPast, handle, tone, buttons, corner } = options;
  const { level } = to;
  const isPaper = tone === 'light';
  const isFirst = from.id === 'unrated';
  /** Nothing is above it, so it has an event of its own: its black stone puts the light out before it opens. */
  const isSummit = to.id === 'tourist';
  const color = LIGHT_COLORS[tone][to.hue];
  const part = (name: string, background?: string): HTMLElement => el('div', { class: name, style: { background } });

  const veil = part('fill veil');
  const ground = part('fill ground');
  const oldBack = part('back', roundLight(tone, 'back', LIGHT_COLORS[tone][from.hue]));
  const back = part('back', roundLight(tone, 'back', color));
  const core = part('core', roundLight(tone, 'core', color));
  const rays = part('rays', beams(level, color));
  const line = part('line');
  const wave = part('wave', floodLight(color, isSummit));
  const floor = part('floor', roundLight(tone, 'floor', color));
  const heart = part('heart', roundLight(tone, 'heart', color));
  const eclipse = part('eclipse');
  const old = rankLayers(options.fromFile, from, tone);
  const opening = OPENINGS[to.id];
  const fresh = rankLayers(options.toFile, to, tone);
  const oldBox = el('div', { class: 'sym' }, old.drawing);
  const freshBox = el('div', { class: 'sym' }, fresh.drawing);
  const edges = part('edges');
  const band = el('div', { class: 'band' }, edges);
  const sheen = el('div', { class: 'sheen' }, band);
  const art = el('div', { class: 'art', 'aria-hidden': 'true' }, [
    ...[oldBack, back, rays, line, core, eclipse, wave, floor],
    ...[oldBox, freshBox, heart, sheen],
  ]);
  void edgeLight(options.toFile).then(
    (light) => {
      edges.append(light);
    },
    // Without the light on its edges the symbol is still whole.
    () => undefined,
  );

  // Codeforces draws the first letter of the two highest titles in the colour of the text.
  const hasInkLetter = to.id === 'legendary-grandmaster' || to.id === 'tourist';
  const letters: HTMLElement[] = [];
  const titleWords = to.title.split(' ').map((word) =>
    el(
      'span',
      { class: 'w' },
      Array.from(word, (letter) => {
        const node = el('i', { class: hasInkLetter && !letters.length ? 'l1' : null }, letter);
        letters.push(node);
        return node;
      }),
    ),
  );
  // The letters move one by one and the numbers stand alone, but a screen reader reads one sentence.
  const became = isPast ? 'You became' : 'You are now';
  const sentence = isFirst
    ? `Your first rank is ${to.title}. Rating ${String(now)}.`
    : `${became} ${to.title}. Rating ${String(was)} to ${String(now)}, plus ${String(now - was)}.`;
  const name = el(
    'div',
    { class: 'name', role: 'heading', 'aria-level': 2, 'aria-label': sentence },
    el(
      'span',
      { 'aria-hidden': 'true' },
      titleWords.flatMap((word, i) => (i ? [' ', word] : [word])),
    ),
  );
  const nameWords = name.firstElementChild as HTMLElement;
  const eyebrow = el('div', { class: 'eyebrow', 'aria-hidden': 'true' }, isFirst ? 'Your first rank' : became);
  const rating = el('span', { class: 'is' }, now);
  const score = el(
    'div',
    { class: 'score', 'aria-hidden': 'true' },
    isFirst
      ? rating
      : [
          el('span', { class: 'was' }, was),
          svg(
            'svg',
            { viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'aria-hidden': 'true' },
            svg('path', { d: 'M2.5 8h11M9 3.5 13.5 8 9 12.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
          ),
          rating,
          el('span', { class: 'plus' }, `+${String(now - was)}`),
        ],
  );
  const say = el('div', { class: 'say' }, [
    'Congratulations, ',
    el('b', null, handle),
    to.min ? `. You crossed ${String(to.min)}.` : '. It starts here.',
  ]);
  const count = el('div', { class: 'count', 'aria-hidden': 'true' }, isFirst ? 0 : was);
  const oldTitle = el('div', { class: 'was-rank', 'aria-hidden': 'true' }, from.title);
  const acts = el('div', { class: 'acts' }, buttons);
  const words = el('div', { class: 'words' }, [eyebrow, name, score, say, acts, count, oldTitle]);
  // On paper the light covers the page for a while, and the words stand white in it. A white copy lies on the light,
  // and each letter of it comes as the edge of the light passes.
  const twins = new Map<Element, Element>();
  const inLight = words.cloneNode(true) as HTMLElement;
  const litCount = inLight.querySelector('.count');
  if (isPaper) {
    const copies = inLight.querySelectorAll('*');
    words.querySelectorAll('*').forEach((node, i) => {
      const copy = copies[i];
      if (copy) twins.set(node, copy);
    });
    inLight.classList.add('in-light');
    inLight.setAttribute('aria-hidden', 'true');
    inLight.querySelector('.acts')?.remove();
    words.append(inLight);
  }
  const picture = el('div', { class: 'move' }, [art, words]);
  const stage = el('div', { class: 'stage' }, picture);
  corner.classList.add('corner');
  const root = el(
    'div',
    {
      class: `oc-moment ${tone}`,
      style: {
        '--h': color,
        '--type': titleColor(to, tone),
        '--reach': 1.9 + level * 0.13,
        '--chip': isPaper ? '18%' : '42%',
      },
    },
    [veil, ground, stage, corner],
  );
  host.append(root);

  const layout = (): void => {
    const { clientWidth: width, clientHeight: height } = root;
    const foot = height * 0.018;
    const side = width * 0.08;
    const w = width - side * 2;
    // The buttons have the size of a laptop screen; on a big one they would be specks under the title.
    root.style.setProperty('--big', String(clamp(Math.min(width, height) / 900, 1, 2.2)));
    // In a narrow window the wings would reach the button in the corner, so the picture starts below it.
    const head = width < height ? corner.getBoundingClientRect().bottom : 0;
    stage.style.padding = `${String(head)}px ${String(side)}px ${String(foot)}px`;
    const h = height - foot - head;
    const unit = Math.min(h, w * 1.5);
    const set = (property: string, value: number): void => {
      root.style.setProperty(property, `${String(value)}px`);
    };
    root.classList.toggle('low', height < 430);
    const isTwoWords = to.title.includes(' ') && w < h * 1.15;
    let symbol = clamp(unit * (isTwoWords ? 0.93 : 1) * (level > 9 ? 0.425 : 0.445), 150, 1000);
    // An upright window has height to spare. The first three ranks have no wings and fill less of their square.
    if (width < height) symbol *= level < 3 ? 1.62 : 1.34;
    set('--s', symbol);
    set('--gap', unit * (level < 3 ? 0.034 : 0.03));
    set('--gap2', unit * 0.04);
    set('--t1', clamp(unit * 0.036, 18, 80));
    set('--t2', clamp(unit * 0.029, 17, 64));
    const title = clamp(unit * 0.165, 40, 360);
    set('--count', title * 1.02);
    for (const node of [name, twins.get(name)]) node?.classList.toggle('two', isTwoWords);
    const size = isTwoWords ? title * 0.74 : title;
    set('--name', size);
    const widest = Math.max(
      ...(isTwoWords ? titleWords : [nameWords]).map((node) => node.scrollWidth || node.offsetWidth),
    );
    if (widest > w) set('--name', (size * w) / widest);
    // The symbol gives way when the words need the height, so nothing is cut at the lower edge.
    for (let i = 0; i < 16 && picture.offsetHeight > h; i++) set('--s', (symbol *= 0.96));
  };
  layout();

  /** Higher ranks open with more weight. */
  const slow = 1 + Math.max(0, level - 3) * 0.045;
  const after = (ms: number): number => HIT + ms * slow;
  const end = Math.round(after(isPaper ? 2750 : 2500));
  const titleAt = after(900);
  const animations: Animation[] = [];

  // Half of the light on paper is full colour, so it must be larger than the page to cover it.
  const cover = (Math.hypot(root.clientWidth, root.clientHeight) * 2.7) / 100;
  const lightAt = { x: art.getBoundingClientRect().left + art.offsetWidth / 2, y: 0 };
  lightAt.y = art.getBoundingClientRect().top + art.offsetHeight * 0.47;
  // It swells out of the symbol, slowly both ways: a white page that turns to colour and back within a second is a flash
  // in a dark room. At the end it pales evenly under all words, so that they turn to their colours together.
  const paling = titleAt + 800;
  const pale = titleAt + 1560;
  /** When the edge of the light reaches the middle of `node`. The light is 50 px wide. */
  const reaches = (node: Element): number => {
    const box = node.getBoundingClientRect();
    const size = Math.hypot(box.left + box.width / 2 - lightAt.x, box.top + box.height / 2 - lightAt.y) / 35;
    const times = Array.from({ length: 100 }, (_, i) => HIT + 10 * i);
    return times.find((ms) => cover * SWELL.at((ms - HIT + 60) / 1060) >= size) ?? HIT + 1000;
  };
  /** The way of the white copy: the same as that of the word under the light, but seen only inside the light. */
  const inLightOnly = (node: Element, frames: readonly Frame[]): Frame[] => {
    const comes = reaches(node);
    const early = frames.filter(([ms]) => ms <= comes);
    const late = frames.filter(([ms]) => ms > comes);
    const before = early.at(-1)?.[1];
    const last = late.at(-1) ?? frames.at(-1);
    const goes = (paling + pale - TURN_BACK_MS) / 2;
    return [
      ...early.map(([ms, css, easing]): Frame => [ms, { ...css, opacity: 0 }, easing]),
      ...(before && frames.length > early.length && before.opacity === 1
        ? ([
            [comes, { ...before, opacity: 0 }],
            [comes + SWITCH_MS, before],
          ] as const)
        : []),
      ...late,
      ...(last
        ? ([
            [goes, last[1]],
            [goes + TURN_BACK_MS, { ...last[1], opacity: 0 }],
          ] as const)
        : []),
    ];
  };
  const run = (node: Element, frames: readonly Frame[]): void => {
    const [first] = frames;
    const last = frames.at(-1);
    if (!first || !last) return;
    // Each one lasts only as long as its own movement: Chrome computes a running animation in every frame, also while
    // nothing changes, and there are up to 200 of them.
    const from = Math.min(first[0], end - 1);
    const duration = Math.max(1, Math.min(last[0], end) - from);
    const animation = node.animate(
      frames.map(([ms, css, easing = 'linear']) => ({
        ...css,
        offset: Math.min(1, Math.max(0, (ms - from) / duration)),
        easing,
      })),
      { delay: from, duration, fill: 'both' },
    );
    animation.pause();
    animations.push(animation);
  };
  const track = (node: Element, frames: readonly Frame[]): void => {
    const copy = twins.get(node);
    if (copy?.isConnected) run(copy, inLightOnly(node, frames));
    run(node, frames);
  };

  track(veil, [
    [0, fade(0), IN_OUT],
    [620, fade(1)],
    [1150, fade(1)],
    [1160, fade(0)],
  ]);
  track(ground, [
    [180, fade(0), IN_OUT],
    [1100, fade(1)],
  ]);

  const scale = art.clientWidth / 128;
  /** Puts the shield of a symbol on one fixed place and size, so that one shield turns into the other. */
  const aligned = (layers: RankLayers): string => {
    const holder = layers.lit('shield')[0]?.parentNode as SVGGraphicsElement;
    const m = (layers.drawing.getScreenCTM() ?? new DOMMatrix()).inverse().multiply(holder.getScreenCTM() ?? undefined);
    const x = 64 - ((m.e + 64 * m.a) * 1.04) / m.a;
    const y = 60 - ((m.f + 60 * m.a) * 1.04) / m.a;
    return `translate(${String(x * scale)}px,${String(y * scale)}px) scale(${String(1.04 / m.a)})`;
  };
  const REST = 'translate(0px,0px) scale(1)';
  /** The higher the rank, the nearer its symbol comes before it settles. */
  // A ring reaches down to the large number, so it gets less room to come nearer.
  const arrival = fresh.all('ring').length ? 1.05 : 1.02 + level * 0.011;
  const near = `translate(${String(64 * scale * (1 - arrival))}px,${String(36 * scale * (1 - arrival))}px) scale(${String(arrival)})`;
  const oldPlace = aligned(old);
  // The stone is not at the same height in every rank, and it moves with its shield.
  const oldStone = old.lit('mark')[0]?.getBoundingClientRect();
  const [frameBox, heartBox] = [art.getBoundingClientRect(), heart.getBoundingClientRect()];
  const inStone = (way: DOMMatrix): string => {
    if (!oldStone) return '';
    const at = way.transformPoint({
      x: oldStone.left + oldStone.width / 2 - frameBox.left,
      y: oldStone.top + oldStone.height / 2 - frameBox.top,
    });
    const x = at.x - (heartBox.left + heartBox.width / 2 - frameBox.left);
    return `translate(${String(x)}px,${String(at.y - (heartBox.top + heartBox.height / 2 - frameBox.top))}px) `;
  };
  track(oldBox, [
    [420, move(`translate(0px,${String(5 * scale)}px) scale(1)`, 0), OUT],
    [1150, move(REST, 1)],
    [HIT - 520, move(REST, 1), IN_OUT],
    [HIT, move(oldPlace, 1)],
    [HIT + 40, move(oldPlace, 1)],
    [HIT + 130, move(oldPlace, 0)],
  ]);
  track(freshBox, [
    [HIT, move(aligned(fresh), 0)],
    [HIT + 50, move(aligned(fresh), 1)],
    // It stays until the old shield has gone, or two shields would be seen.
    [HIT + 130, move(aligned(fresh), 1), OUT],
    ...(level < 3 ? [] : [[after(560), move(near, 1), IN_OUT] as const]),
    [after(1250), move(REST, 1)],
  ]);

  // The light from behind. It starts in the stone of the old symbol.
  track(heart, [
    [1500, move(`${inStone(new DOMMatrix())}scale(.15)`, 0), IN_OUT],
    [HIT - 60, move(`${inStone(new DOMMatrix(oldPlace))}scale(.8)`, 0.95), OUT],
    [HIT + (opening ? 60 : 130), move('scale(2.3)', 1), OUT],
    [HIT + (opening ? 240 : 560), move('scale(3)', 0)],
  ]);
  track(oldBack, [
    [600, move('scale(.55)', 0), OUT],
    [1300, move('scale(.7)', isPaper ? 0.9 : 0.32)],
    [HIT - 60, move('scale(.95)', isPaper ? 1 : 0.75)],
    [HIT + 260, move('scale(1)', 0)],
  ]);
  // The light behind the symbol swells with the hardest blow.
  const hardest = opening?.blows.reduce((a, b) => (b.weight > a.weight ? b : a));
  const isDarkSummit = isSummit && !isPaper;
  track(core, [
    [1150, move('scale(.3)', 0), IN_OUT],
    [HIT - 80, move('scale(.86)', 0.62), OUT],
    [HIT + 160, move('scale(1.2)', 1), OUT],
    ...(isDarkSummit
      ? ([
          [after(260), move('scale(.5)', 0)],
          [after(520), move('scale(.5)', 0), OUT],
        ] as const)
      : []),
    ...(hardest
      ? ([
          [HIT + hardest.at, move('scale(1.12)', 0.95), OUT],
          [HIT + hardest.at + 120, move('scale(1.55)', 1), IN_OUT],
        ] as const)
      : []),
    [after(hardest ? 1050 : 700), move('scale(1.12)', 0.95), IN_OUT],
    [after(1500), move('scale(.9)', 0)],
  ]);
  // The light reaches further with every rank.
  const reach = 1.06 + level * 0.035;
  track(back, [
    [HIT - 60, move('scale(.5)', 0), OUT],
    ...(isDarkSummit
      ? ([
          [HIT + 140, move(`scale(${String(reach * 0.9)})`, 1), IN_OUT],
          [after(290), move(`scale(${String(reach * 0.96)})`, 0.1)],
          [after(520), move(`scale(${String(reach * 0.96)})`, 0.1), OUT],
          [after(740), move(`scale(${String(reach * 1.06)})`, 1)],
        ] as const)
      : ([[HIT + 340, move(`scale(${String(reach * 1.02)})`, 1)]] as const)),
    [after(900), move(`scale(${String(reach)})`, 1), IN_OUT],
    [end, move('scale(1)', isPaper ? 1 : to.hue === 'red' ? 0.6 : 0.58 + level * 0.03)],
  ]);
  track(rays, [
    [HIT, move('scale(.6) rotate(-10deg)', 0), OUT],
    [after(620), move('scale(1) rotate(0deg)', isPaper ? 0 : 0.5), IN_OUT],
    [after(isPaper ? 1500 : 1300), move('scale(1.04) rotate(4deg)', isPaper ? 0.2 : 0.42), IN_OUT],
    [end, move('scale(1.08) rotate(8deg)', isPaper ? 0 : 0.16)],
  ]);
  // The black disc grows out of the stone while the light behind it goes out, until only a thin ring of light is
  // left. Then the light bursts back past it.
  if (isDarkSummit)
    track(eclipse, [
      [HIT + 60, move('scale(.2)', 0), IN_OUT],
      [after(280), move('scale(1)', 1)],
      [after(520), move('scale(1.03)', 1), 'ease-in'],
      [after(760), move('scale(1.45)', 0)],
    ]);
  track(line, [
    [HIT - 500, move('scaleX(0)', 0), IN_OUT],
    [HIT - 40, move('scaleX(.3)', 0.8), OUT],
    [HIT + 330, move('scaleX(1)', 1)],
    [after(800), move('scaleX(1)', 0.9), IN_OUT],
    [after(1700), move('scaleX(.8)', 0)],
  ]);
  track(wave, [
    [HIT - 60, move('scale(0)', 1), SWELL.css],
    [HIT + 1000, move(`scale(${String(cover)})`, 1)],
    [paling, move(`scale(${String(cover)})`, 1), SWELL.css],
    [pale, move(`scale(${String(cover * 0.6)})`, 0)],
  ]);
  track(floor, [
    [500, move('scaleX(.5)', 0), OUT],
    [1200, move('scaleX(.6)', isPaper ? 0.9 : 0)],
    [HIT - 300, move('scaleX(.6)', isPaper ? 0.9 : 0)],
    [HIT, move('scaleX(.5)', 0)],
    [after(1100), move('scaleX(.7)', 0), OUT],
    [end, move('scaleX(1)', 0.9)],
  ]);

  // The parts of the two symbols: the old one folds behind its shield, the new one unfolds from it.
  const motions = new Map<SVGGraphicsElement, readonly Frame[]>();
  /** When each lit part of the new symbol lights up, and for how long. */
  const lights = new Map<SVGGraphicsElement, readonly [at: number, ms: number]>();
  /** In the dark of the highest rank the metal waits until the light is back. */
  const wait = isDarkSummit ? 180 : 0;
  const feathers: SceneBeat['feathers'][number][] = [];
  const foldWings = (layers: RankLayers, isOpening: boolean): void => {
    for (const { node, rootY, side, tipX, tipY, isLong, row } of readFeathers(layers)) {
      const angle = (Math.atan2(tipY - rootY, tipX - 46) * 180) / Math.PI;
      const turn = (72 - (angle < 0 ? angle + 360 : angle)) * -side;
      node.style.transformOrigin = `${side > 0 ? '82' : '46'}px ${String(rootY)}px`;
      const shut = { transform: `rotate(${String(turn)}deg) scale(${isLong ? '.4' : '.5'})` };
      const open = { transform: 'rotate(0deg) scale(1)' };
      const order = (isLong ? 0 : 1.5) + row;
      const start = opening?.wingsAt ? HIT + opening.wingsAt + order * 40 : after(60) + order * 62 * slow;
      if (!isOpening) {
        motions.set(node, [
          [HIT - 480 + order * 18, open, IN_OUT],
          [HIT - 40, shut],
        ]);
        continue;
      }
      motions.set(node, [
        [start, shut, SPRING.css],
        [start + 780 * slow, open],
      ]);
      if (node.closest('.on'))
        lights.set(node, [
          after(isPaper ? (isLong ? 620 : 700) + row * 35 : (isLong ? 800 : 640) + wait + row * 40),
          420,
        ]);
      else feathers.push({ at: Math.round(start), side, isLong });
    }
  };
  const slide = (
    layers: RankLayers,
    isOpening: boolean,
    name: string,
    away: string,
    at: number,
    ms: number,
    origin: string,
  ): void => {
    for (const node of layers.all(name)) {
      node.style.transformOrigin = origin;
      motions.set(
        node,
        isOpening
          ? [
              [after(at), { transform: away }, SPRING.css],
              [after(at + ms), { transform: 'none' }],
            ]
          : [
              [HIT - 420, { transform: 'none' }, IN_OUT],
              [HIT - 60, { transform: away }],
            ],
      );
    }
  };
  // Dark: the light comes round to the front, from the shield outwards. Paper: colour runs in, from the tips inwards.
  for (const [name, dark, paper, ms] of [
    ['shield', 540, 780, 420],
    ['plate', 580, 760, 400],
    ['crown', 840, 720, 420],
    ['foot', 880, 740, 420],
    ['stripes', 780, 720, 420],
    ['wreath', 880, 700, 420],
    ['ring', 940, 640, 500],
    ['mark', 760, 900, 360],
  ] as const)
    for (const node of fresh.lit(name)) lights.set(node, [after(isPaper ? paper : dark + wait), ms]);

  const openOwnWay = ({ moves, lights: own, reveals = {}, blows }: Opening): void => {
    const isLit = (node: Element): boolean => node.closest('.on') !== null;
    const timed = (poses: ReturnType<Opening['moves'][string]>): Frame[] =>
      poses.map(([ms, css, easing]) => (easing ? [HIT + ms, css, easing] : [HIT + ms, css]));
    for (const name of new Set([moves, own, reveals].flatMap(Object.keys)))
      for (const side of [false, true])
        fresh
          .all(name)
          .filter((node) => isLit(node) === side)
          .forEach((node, i) => {
            node.style.transformOrigin =
              node.dataset.root?.replace(/(\S+) (\S+)/, '$1px $2px') ?? ORIGINS[name] ?? '64px 57px';
            const way = moves[name]?.(i);
            if (way) motions.set(node, timed(way));
            const light = own[name]?.(i);
            if (side && light) lights.set(node, [HIT + light[0], light[1]]);
            const reveal = reveals[name]?.(i);
            if (side && reveal) track(node, timed(reveal));
          });
    const jolts: Frame[] = [];
    blows.forEach(({ at, push }, i) => {
      const next = blows[i + 1]?.at ?? Infinity;
      // The drawing is 128 units wide, and a share of its own width needs no measuring.
      const pushed = push.replace(/(-?[\d.]+)px/g, (_, units: string) => `${String(Number(units) / 1.28)}%`);
      jolts.push(
        [HIT + at, { transform: 'none' }, 'cubic-bezier(.1,.7,.4,1)'],
        [HIT + at + 45, { transform: pushed }, OUT],
      );
      jolts.push([HIT + Math.min(at + 420, next - 1), { transform: 'none' }]);
    });
    track(fresh.drawing, jolts);
  };

  for (const [layers, isOpening] of [
    [old, false],
    [fresh, true],
  ] as const) {
    foldWings(layers, isOpening);
    slide(layers, isOpening, 'stripes', 'translate(0px,-34px) scale(.9)', 180, 620, '64px 80px');
    slide(layers, isOpening, 'crown', 'translate(0px,26px) scale(.8)', 380, 620, '64px 24px');
    slide(layers, isOpening, 'foot', 'translate(0px,-22px) scale(.6)', 420, 600, '64px 90px');
    slide(layers, isOpening, 'plate', 'scale(.9)', 120, 500, '64px 60px');
    slide(layers, isOpening, 'wreath', 'translate(0px,-12px) scale(.55)', 420, 760, '64px 92px');
    slide(layers, isOpening, 'ring', 'scale(.55)', 300, 950, '64px 62px');
    if (isOpening)
      slide(layers, true, 'mark', level < 3 ? 'scale(.7)' : 'rotate(-45deg) scale(.5)', 560, 640, '64px 58px');
    if (isOpening && opening) openOwnWay(opening);
    for (const node of layers.all('shade'))
      motions.set(
        node,
        isOpening
          ? [
              [after(isPaper ? 1450 : 900), fade(0), IN_OUT],
              [after(isPaper ? 1800 : 1250), fade(1)],
            ]
          : [
              [HIT - 480, fade(1)],
              [HIT - 400, fade(0)],
            ],
      );
    const goingDark = new Set(isOpening ? [] : layers.lit());
    for (const node of layers.all()) {
      const frames = motions.get(node);
      const light = lights.get(node);
      const name = partOf(node);
      if (goingDark.has(node)) {
        // Everything goes dark except the stone in the middle: the new light starts in it.
        const [darkFrom, darkTo] = name === 'mark' ? [HIT - 40, HIT + 60] : [1150, HIT - 420];
        if (name !== 'shade' && frames) track(node, frames);
        track(node, [
          [darkFrom, fade(1), IN_OUT],
          [darkTo, fade(0)],
        ]);
      } else if (light) {
        if (name !== 'shade' && frames) track(node, frames);
        track(node, [
          [light[0], fade(0), IN_OUT],
          [light[0] + light[1], fade(1)],
        ]);
      } else if (frames) {
        track(node, frames);
        const [first, last] = [frames[0]?.[0] ?? 0, frames.at(-1)?.[0] ?? 0];
        if (isOpening && (OUTER_PARTS.has(name) || name === 'mark'))
          track(node, [
            [first, fade(0)],
            [first + 20, fade(1)],
          ]);
        else if (!isOpening && OUTER_PARTS.has(name))
          track(node, [
            [last - 120, fade(1)],
            [last, fade(0)],
          ]);
      }
    }
  }

  // Light runs once along the edges of the finished metal: the window moves, and the lines in it stand still.
  const symbolWidth = art.offsetWidth;
  const runFrom = -symbolWidth * (EDGE_BAND.width * (1 + EDGE_BAND.lean) + 0.1);
  const runTo = symbolWidth * 1.1;
  const across = (x: number): string => `translate(${String(x)}px,0px)`;
  track(band, [
    [after(1380), move(across(runFrom)), IN_OUT],
    [after(2260), move(across(runTo))],
  ]);
  track(edges, [
    [after(1380), move(across(-runFrom)), IN_OUT],
    [after(2260), move(across(-runTo))],
  ]);

  // The words. The large number flies to its place in the line of ratings.
  const [target, start] = [rating.getBoundingClientRect(), count.getBoundingClientRect()];
  const flight =
    `translate(${String(target.left + target.width / 2 - start.left - start.width / 2)}px,` +
    `${String(target.top + target.height / 2 - start.top - start.height / 2)}px) scale(${String(target.height / start.height)})`;
  oldTitle.style.top = `${String(start.height * 1.06)}px`;
  const shown = move('translateY(0px)', 1);
  /** The large number makes room for the part that comes from below: a stripe, the laurel, the ring. */
  const aside = move(`translateY(${String(9 * scale)}px)`, 1);
  track(count, [
    [700, move('translateY(18px)', 0), OUT],
    [1250, shown],
    ...(opening
      ? ([
          [HIT - 60, shown, IN_OUT],
          [HIT + 220, aside],
          [after(480), aside, IN_OUT],
        ] as const)
      : [[after(480), shown, IN_OUT] as const]),
    [after(940), move(flight, 0)],
  ]);
  track(oldTitle, [
    [850, fade(0), OUT],
    [1350, fade(1)],
    [HIT - 450, fade(1), IN_OUT],
    [HIT - 100, fade(0)],
  ]);
  const letterStep = Math.min(38, 420 / letters.length);
  letters.forEach((letter, i) => {
    const at = titleAt + i * letterStep;
    track(letter, [
      [at, move('translateY(.42em) scale(.96)', 0), OUT],
      [at + 620, shown],
    ]);
  });
  track(eyebrow, [
    [titleAt + 180, move('translateY(10px)', 0), OUT],
    [titleAt + 700, shown],
  ]);
  track(score, [
    [titleAt + 480, fade(0), IN_OUT],
    [titleAt + 720, fade(1)],
  ]);
  track(say, [
    [titleAt + 520, move('translateY(10px)', 0), OUT],
    [titleAt + 1060, shown],
  ]);
  const buttonsAt = Math.max(titleAt + 900, after(isPaper ? 2250 : 1960));
  track(corner, [
    [buttonsAt, fade(0), OUT],
    [end, fade(1)],
  ]);
  track(acts, [
    [buttonsAt, move('translateY(10px)', 0), OUT],
    [end, shown],
  ]);
  // The picture stands lower while it holds less, and rises with the wings.
  track(picture, [
    [HIT, move(`translate(0px,${String(root.clientHeight * 0.085)}px)`), 'cubic-bezier(.4,0,.15,1)'],
    [after(1150), move('translate(0px,0px)')],
  ]);

  const [climbFrom, climbTo] = CLIMB;
  const threshold = Math.max(to.min, was);
  const ratingAt = (ms: number): number => {
    if (ms >= HIT) return Math.round(threshold + (now - threshold) * (1 - (1 - clamp((ms - HIT) / 480, 0, 1)) ** 3));
    const share = clamp((ms - climbFrom) / (climbTo - climbFrom), 0, 1);
    return Math.round(was + (threshold - was) * (share < 0.5 ? 4 * share ** 3 : 1 - (-2 * share + 2) ** 3 / 2));
  };
  const paintRating = (ms: number): void => {
    const text = String(ratingAt(ms));
    if (count.textContent === text) return;
    count.textContent = text;
    if (litCount) litCount.textContent = text;
  };

  let frame = 0;
  return {
    root,
    layout,
    beat: {
      ...{ level, isPaper, slow, end, feathers },
      hit: HIT,
      climb: CLIMB,
      strikes: [
        ...(opening?.blows.map(({ at, weight }) => ({ at: HIT + at - 150, weight })) ?? []),
        ...fresh
          .all()
          .filter((node) => LANDING_PARTS.has(partOf(node)) && !node.closest('.on') && !opening?.moves[partOf(node)])
          .map((node) => {
            const frames = motions.get(node) ?? [];
            const [first, last] = [frames[0]?.[0] ?? 0, frames.at(-1)?.[0] ?? 0];
            return { at: Math.round(first + (last - first) * SPRING_LOCKS_AT) - 150 };
          }),
      ],
    },
    seek(ms) {
      cancelAnimationFrame(frame);
      for (const animation of animations) {
        animation.pause();
        animation.currentTime = ms;
      }
      paintRating(ms);
    },
    play(startTime) {
      cancelAnimationFrame(frame);
      for (const animation of animations) {
        animation.currentTime = 0;
        animation.play();
        animation.startTime = startTime;
      }
      const tick = (): void => {
        const ms = Number(document.timeline.currentTime) - startTime;
        paintRating(ms);
        if (ms < end) frame = requestAnimationFrame(tick);
      };
      tick();
    },
  };
}
