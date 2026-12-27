/** The kind of sound a moment needs. Profiles define sounds per role; moments name a role. */
export type SoundRole =
  | 'tick'
  | 'tap'
  | 'toggle-on'
  | 'toggle-off'
  | 'open'
  | 'close'
  | 'page-turn'
  | 'confirm'
  | 'send'
  | 'progress'
  | 'alert'
  | 'error'
  | 'success-small'
  | 'failure-small'
  | 'success-big'
  | 'failure-big'
  | 'start'
  | 'end'
  | 'speak'
  | 'ambience';

/** Roles a profile fills with a sound definition; `speak` comes from its voice and `ambience` from its bed. */
export type ClipRole = Exclude<SoundRole, 'speak' | 'ambience'>;

export type SoundTier = 'micro' | 'control' | 'confirm' | 'outcome' | 'event' | 'voice' | 'loop';

export interface TierBudget {
  /** Longest length in milliseconds; a loop has none. */
  readonly maxMs: number;
  /** Loudest peak at full volume, before the limiter. */
  readonly maxPeakDb: number;
}

export const TIER_BUDGETS: Readonly<Record<SoundTier, TierBudget>> = {
  micro: { maxMs: 30, maxPeakDb: -30 },
  control: { maxMs: 120, maxPeakDb: -20 },
  confirm: { maxMs: 300, maxPeakDb: -14 },
  outcome: { maxMs: 500, maxPeakDb: -10 },
  event: { maxMs: 1600, maxPeakDb: -8 },
  voice: { maxMs: 1200, maxPeakDb: -12 },
  loop: { maxMs: Infinity, maxPeakDb: -40 },
};

/** One step of a fallback: use `role` instead, with its pitch and level multiplied by these ratios. */
export interface Fallback {
  readonly role: ClipRole;
  readonly pitch: number;
  readonly level: number;
}

export interface RoleInfo {
  readonly tier: SoundTier;
  /** Null for `tap`, which every profile defines, and for `speak` and `ambience`, which stay silent without one. */
  readonly fallback: Fallback | null;
}

const to = (role: ClipRole, pitch = 1, level = 1): Fallback => ({ role, pitch, level });

export const ROLES: Readonly<Record<SoundRole, RoleInfo>> = {
  tick: { tier: 'micro', fallback: to('tap', 1.5, 0.3) },
  tap: { tier: 'control', fallback: null },
  'toggle-on': { tier: 'control', fallback: to('tap', 1.12) },
  'toggle-off': { tier: 'control', fallback: to('tap', 0.89) },
  open: { tier: 'control', fallback: to('tap') },
  close: { tier: 'control', fallback: to('tap', 0.9) },
  'page-turn': { tier: 'control', fallback: to('tap') },
  confirm: { tier: 'confirm', fallback: to('tap', 1.25) },
  send: { tier: 'confirm', fallback: to('confirm') },
  progress: { tier: 'confirm', fallback: to('tick') },
  alert: { tier: 'confirm', fallback: to('confirm') },
  error: { tier: 'confirm', fallback: to('failure-small') },
  'success-small': { tier: 'outcome', fallback: to('confirm', 1.33) },
  'failure-small': { tier: 'outcome', fallback: to('tap', 0.75) },
  'success-big': { tier: 'event', fallback: to('success-small') },
  'failure-big': { tier: 'event', fallback: to('failure-small') },
  start: { tier: 'event', fallback: to('success-big') },
  end: { tier: 'event', fallback: to('alert') },
  speak: { tier: 'voice', fallback: null },
  ambience: { tier: 'loop', fallback: null },
};

export const SOUND_ROLES = Object.keys(ROLES) as readonly SoundRole[];
export const CLIP_ROLES = SOUND_ROLES.filter((role): role is ClipRole => role !== 'speak' && role !== 'ambience');
