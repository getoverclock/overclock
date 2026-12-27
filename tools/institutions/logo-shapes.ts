import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import shapes from './logo-shapes.json';

/** Wider or higher than this, a logo is under 13 px on its short side in a 20 px tile. */
export const WIDE_ASPECT = 1.6;

/**
 * What `crop-logos.ts` measured on one shipped logo. `cut` says that the logo is only a part of its source image, and is
 * null when no source image was at hand. `reviewed` says that a person looked at this exact file.
 */
export interface LogoShape {
  readonly sha: string;
  readonly aspect: number;
  readonly cut: boolean | null;
  readonly reviewed?: boolean;
}

export const LOGO_SHAPES: Readonly<Record<string, LogoShape>> = shapes;

export function logoSha(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 12);
}

/** Not wide, but a word all the same: "salesforce" in a cloud, "wipro" in a ring of dots. */
const WORD_LOGOS: ReadonlySet<string> = new Set(['057315g56.webp', '001ccf545.webp']);

/** Whether a logo is a word or too wide, so that nobody can read it at 8 px beside three others. */
export const isWordLogo = (file: string): boolean =>
  WORD_LOGOS.has(file) || (LOGO_SHAPES[file]?.aspect ?? 1) > WIDE_ASPECT;

/** A cut can leave one letter of a name, and a wide name is unreadable in a small tile: both need a person's look. */
export function needsReview({ aspect, cut }: LogoShape): boolean {
  return cut !== false || Math.max(aspect, 1 / aspect) > WIDE_ASPECT;
}
