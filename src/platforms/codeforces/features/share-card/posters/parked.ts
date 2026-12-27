import type { Poster } from '../card-model';
import { beforeAfter } from './before-after';
import { medal } from './medal';
import { result } from './result';

/** Kinds that are finished but not offered. Only a test loads this file, so they add nothing to the extension. */
export const PARKED_POSTERS: readonly Poster[] = [medal, beforeAfter, result];
