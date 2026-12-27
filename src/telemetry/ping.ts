import type { Settings } from '@/settings/settings';
import { findPaletteTheme, USER_THEME_PREFIX } from '@/themes/themes';

import { FLAGS } from './counters';
import { weekOf } from './days';
import type { ErrorReport } from './error-report';
import { type OverTimeFields, overTimeFields } from './over-time';
import {
  type Counts,
  countsBefore,
  firstPingFlags,
  isOneHandles,
  type Look,
  type RatingBand,
  type TelemetryState,
} from './state';

/** The body of the daily request. The server checks the same shape and rejects a field it does not know. */
export interface Ping extends OverTimeFields {
  readonly v: 1;
  readonly ext: string;
  readonly chrome: number;
  readonly look: Look;
  readonly theme: string;
  readonly band: RatingBand;
  readonly iw: string;
  readonly new: 0 | 1;
  readonly fw: 0 | 1;
  readonly fm: 0 | 1;
  readonly c: Counts;
  readonly s: readonly string[];
  readonly e: readonly ErrorReport[];
}

/** The server refuses a longer body. */
const MAX_BODY_BYTES = 4096;

/** What a ping needs beside the stored state. */
export interface PingFacts {
  readonly settings: Settings;
  readonly extensionVersion: string;
  readonly userAgent: string;
  /** The notifications setting is on by default, but does nothing until the browser's permission is given. */
  readonly notificationsAllowed: boolean;
}

/** A user theme's name is the person's own text, so every user theme is `user`. */
function themeName(id: string): string {
  if (id === 'classic' || id === 'auto') return id;
  if (id.startsWith(USER_THEME_PREFIX)) return 'user';
  return findPaletteTheme(id) ? id : 'other';
}

function lookFrom(settings: Settings): Look {
  return settings.theme === 'classic' ? 'classic' : (findPaletteTheme(settings.theme)?.kind ?? 'light');
}

function chromeMajor(userAgent: string): number {
  return Math.min(999, Math.max(100, Number(/Chrome\/(\d+)/.exec(userAgent)?.[1] ?? 0)));
}

/**
 * The body of the report about use of the popup. It has no field that says whose it is, and none that matches it to the
 * ping of the same browser. The server refuses any other field, errors too, so an error of the popup goes with the ping.
 */
interface PopupReport {
  readonly v: 1;
  /** Keeps these reports out of the active users, whom the server counts by their pings. */
  readonly kind: 'popup';
  readonly ext: string;
  readonly c: Counts;
}

export const buildPopupReport = (counts: Counts, extensionVersion: string): PopupReport => ({
  v: 1,
  kind: 'popup',
  ext: extensionVersion,
  c: counts,
});

/** Builds the body of the ping for `day`. The request and the "See what Overclock sends" view both use it. */
export function buildPing(state: TelemetryState, day: string, facts: PingFacts): Ping {
  const { settings } = facts;
  const flags = Object.entries(FLAGS)
    .filter(([, key]) => {
      if (key === 'ratingDisplay') return settings.ratingDisplay === 'hidden';
      return settings[key] && (key !== 'verdictNotifications' || facts.notificationsAllowed);
    })
    .map(([flag]) => flag);
  let ping: Ping = {
    v: 1,
    ext: facts.extensionVersion,
    chrome: chromeMajor(facts.userAgent),
    look: state.facts.look ?? lookFrom(settings),
    theme: themeName(settings.theme),
    band: state.facts.band ?? 'none',
    iw: weekOf(state.installDay),
    ...firstPingFlags(state, day),
    c: countsBefore(state, day)?.counts ?? {},
    s: flags,
    e: state.errors,
    ...(isOneHandles(state, day) ? overTimeFields(state.overTime) : {}),
  };
  // Every field is ASCII, so a character is a byte. Errors that do not fit wait for the next ping.
  while (ping.e.length > 0 && JSON.stringify(ping).length > MAX_BODY_BYTES) ping = { ...ping, e: ping.e.slice(0, -1) };
  return ping;
}
