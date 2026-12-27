const LEAST_ROUNDS = 3;
const MOST_ROUNDS = 12;
/** Under this the result is clear, and more rounds only cost time. */
const CLEAR_GROWTH = 1.4;
/** Code that is slow by seconds is judged by the rounds until then. */
const ENOUGH_MS = 5000;
/** Shorter runs measure the clock and the garbage collector. */
const LEAST_MS = 4;
const TIMES_LONGER = 4;

/**
 * More than this fails. Work in line with the length gives about 1, work with its square about 4, and between them is
 * room for a processor that other jobs share.
 */
export const MOST_GROWTH = 2.2;

/** Processor time: a clock on the wall also counts the time in which other jobs had the processor. */
function busyMs(work: () => void, times: number): number {
  const from = process.cpuUsage();
  for (let run = 0; run < times; run++) work();
  const { user, system } = process.cpuUsage(from);
  return (user + system) / 1000;
}

export interface TimeByLength {
  /** 1 when the time follows the length, 4 when it follows the square. */
  readonly growth: number;
  /** Processor time of the whole length once, the best of all rounds. It shows code that is slow at every length. */
  readonly ms: number;
}

/**
 * How much more time the same amount of text takes in one piece of `length` than in four pieces of a quarter, and how
 * long it takes. Both sides are the best of rounds in turns, so a job that
 * stops one of them changes nothing. `prepare` makes the work for a length and is not timed.
 */
export function timeByLength(length: number, prepare: (length: number) => () => void): TimeByLength {
  const long = prepare(length);
  const short = prepare(length / TIMES_LONGER);
  let times = 1;
  // This also warms up both, because the engine compiles code that runs often.
  while (Math.min(busyMs(short, times * TIMES_LONGER), busyMs(long, times)) < LEAST_MS && times < 1 << 16) times *= 2;
  let [best, bestOfPieces, spent] = [Infinity, Infinity, 0];
  for (let round = 0; round < MOST_ROUNDS; round++) {
    if (round >= LEAST_ROUNDS && (best / bestOfPieces < CLEAR_GROWTH || spent > ENOUGH_MS)) break;
    const ofPieces = busyMs(short, times * TIMES_LONGER);
    const ofLong = busyMs(long, times);
    bestOfPieces = Math.min(bestOfPieces, ofPieces);
    best = Math.min(best, ofLong);
    spent += ofPieces + ofLong;
  }
  return { growth: best / bestOfPieces, ms: best / times };
}
