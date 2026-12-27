import type { Poster } from '../card-model';
import { climb } from './climb';
import { cover } from './cover';
import { stadium } from './stadium';
import { winterNight } from './winter-night';

/**
 * The kinds of card in the order of the window. The first that fits a person is the one the window opens with. One that
 * waits for the rating history stands last, so no other one moves when the history does not come.
 */
export const POSTERS: readonly Poster[] = [winterNight, stadium, cover, climb];
