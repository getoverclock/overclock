import type { Shape } from '../card-model';
import { WINTER_NIGHT } from './drawing/color';

export type Box = readonly [x: number, y: number, width: number, height: number];

/** Where the words stand. A title of one word leaves more room, so it has its own cut of the painting. */
interface Arrangement {
  /** The part of the painting that fills the card, in pixels of the painting. */
  readonly cut: Box;
  /** The baseline of the first line of the title. */
  readonly title: number;
  readonly name: readonly [belowTitle: number, size: number];
  readonly count: readonly [belowName: number, size: number];
}

interface WinterShape {
  readonly isCentred: boolean;
  readonly x: number;
  readonly widestName: number;
  /** The baseline of the first credit line. */
  readonly credit: number;
  readonly creditInk: string;
  /** The sky above the painting is added in every other shape. */
  readonly isOnlyCropped: boolean;
  readonly oneLine: Arrangement;
  readonly twoLines: Arrangement;
  /** The size of the title, then the box of the symbol. */
  readonly ranks: Readonly<Record<string, readonly [titleSize: number, ...box: Box]>>;
}

/** How much of the height of its file each symbol fills; the rest is clear. */
export const SOLID_HEIGHT: Readonly<Record<string, number>> = {
  newbie: 0.8801,
  pupil: 0.88,
  specialist: 0.882,
  expert: 0.8793,
  'candidate-master': 0.8756,
  master: 0.8789,
  'international-master': 0.8785,
  grandmaster: 0.8785,
  'international-grandmaster': 0.8778,
  'legendary-grandmaster': 0.8775,
  tourist: 0.8765,
};

/** The approved picture in numbers. Each was placed by eye, so none follows from another. */
export const WINTER_SHAPES: Readonly<Record<Shape, WinterShape>> = {
  post: {
    isCentred: true,
    x: 540,
    widestName: 920,
    credit: 1240,
    creditInk: WINTER_NIGHT.credit,
    isOnlyCropped: false,
    oneLine: { cut: [157, 334, 2160, 2700], title: 236, name: [120, 60], count: [56, 40] },
    twoLines: { cut: [0, 0, 2427, 3034], title: 236, name: [120, 60], count: [56, 40] },
    ranks: {
      newbie: [214, 429, 894, 222, 304],
      pupil: [214, 435, 863, 210, 337],
      specialist: [214, 441, 843, 198, 359],
      expert: [214, 362, 865, 356, 335],
      'candidate-master': [214, 356, 831, 368, 371],
      master: [214, 350, 830, 380, 373],
      'international-master': [174, 340, 823, 399, 380],
      grandmaster: [176, 349, 823, 382, 380],
      'international-grandmaster': [174, 341, 817, 398, 386],
      'legendary-grandmaster': [176, 345, 812, 390, 392],
      tourist: [214, 346, 801, 388, 404],
    },
  },
  tall: {
    isCentred: true,
    x: 540,
    widestName: 920,
    credit: 1330,
    creditInk: WINTER_NIGHT.credit,
    isOnlyCropped: false,
    oneLine: { cut: [225, 334, 2025, 2700], title: 236, name: [120, 60], count: [56, 40] },
    twoLines: { cut: [76, 0, 2275, 3034], title: 236, name: [120, 60], count: [56, 40] },
    ranks: {
      newbie: [214, 424, 972, 231, 317],
      pupil: [214, 431, 941, 218, 350],
      specialist: [214, 437, 919, 206, 373],
      expert: [214, 355, 943, 370, 348],
      'candidate-master': [214, 348, 908, 383, 386],
      master: [214, 342, 906, 395, 388],
      'international-master': [174, 332, 899, 415, 395],
      grandmaster: [176, 342, 899, 397, 395],
      'international-grandmaster': [174, 333, 893, 414, 401],
      'legendary-grandmaster': [176, 338, 887, 405, 408],
      tourist: [214, 338, 875, 403, 421],
    },
  },
  square: {
    isCentred: true,
    x: 540,
    widestName: 920,
    credit: 990,
    creditInk: WINTER_NIGHT.credit,
    isOnlyCropped: false,
    oneLine: { cut: [0, 607, 2427, 2427], title: 200, name: [105, 53], count: [49, 35] },
    twoLines: { cut: [0, 380, 2427, 2427], title: 170, name: [96, 48], count: [45, 32] },
    ranks: {
      newbie: [188, 454, 706, 173, 238],
      pupil: [188, 458, 683, 164, 263],
      specialist: [188, 463, 667, 154, 280],
      expert: [188, 402, 685, 277, 261],
      'candidate-master': [171, 415, 695, 250, 252],
      master: [188, 392, 657, 296, 291],
      'international-master': [171, 404, 690, 271, 258],
      grandmaster: [176, 391, 652, 298, 296],
      'international-grandmaster': [171, 404, 686, 271, 262],
      'legendary-grandmaster': [171, 408, 681, 265, 267],
      tourist: [188, 389, 633, 302, 316],
    },
  },
  story: {
    isCentred: true,
    x: 540,
    widestName: 920,
    credit: 1476,
    creditInk: WINTER_NIGHT.credit,
    isOnlyCropped: false,
    oneLine: { cut: [509, 446, 1456, 2588], title: 452, name: [138, 69], count: [64, 46] },
    twoLines: { cut: [446, 223, 1581, 2811], title: 440, name: [120, 60], count: [56, 40] },
    ranks: {
      newbie: [246, 436, 1147, 209, 286],
      pupil: [246, 442, 1118, 197, 317],
      specialist: [246, 447, 1099, 186, 337],
      expert: [246, 373, 1120, 334, 315],
      'candidate-master': [214, 396, 1145, 287, 289],
      master: [246, 362, 1086, 357, 351],
      'international-master': [174, 384, 1138, 311, 296],
      grandmaster: [176, 360, 1081, 359, 357],
      'international-grandmaster': [174, 385, 1133, 310, 301],
      'legendary-grandmaster': [176, 388, 1129, 304, 306],
      tourist: [246, 358, 1059, 364, 380],
    },
  },
  wide: {
    isCentred: false,
    x: 96,
    widestName: 1440,
    credit: 806,
    creditInk: WINTER_NIGHT.creditOnSnow,
    isOnlyCropped: true,
    oneLine: { cut: [0, 904, 2427, 1365], title: 204, name: [105, 53], count: [49, 35] },
    twoLines: { cut: [0, 904, 2427, 1365], title: 150, name: [77, 48], count: [45, 32] },
    ranks: {
      newbie: [188, 1251, 73, 178, 244],
      pupil: [188, 1256, 60, 168, 270],
      specialist: [188, 1261, 51, 158, 287],
      expert: [188, 1198, 61, 284, 268],
      'candidate-master': [120, 1208, 61, 265, 267],
      master: [188, 1188, 46, 304, 298],
      'international-master': [120, 1196, 58, 287, 273],
      grandmaster: [188, 1187, 43, 306, 304],
      'international-grandmaster': [120, 1196, 56, 287, 278],
      'legendary-grandmaster': [120, 1200, 54, 280, 282],
      tourist: [188, 1185, 33, 310, 324],
    },
  },
};
