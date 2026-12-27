import type { SoundProfile } from '../sound-profile';

/** Every `profiles/<id>/profile.ts`, so adding a folder adds a profile and no list needs editing. */
const modules = import.meta.glob<SoundProfile>('./*/profile.ts', { eager: true, import: 'default' });

export const DEFAULT_SOUND_PROFILE = 'soft';

const PROFILES: ReadonlyMap<string, SoundProfile> = new Map(
  Object.values(modules).map((profile) => [profile.id, profile]),
);

/** Profile ids, the default first, then by name. */
export const SOUND_PROFILE_IDS: readonly string[] = [...PROFILES.keys()].sort((a, b) =>
  a === DEFAULT_SOUND_PROFILE ? -1 : b === DEFAULT_SOUND_PROFILE ? 1 : a.localeCompare(b),
);

export function hasSoundProfile(id: string): boolean {
  return PROFILES.has(id);
}

/** The profile with `id`, or the default profile when no folder has that id. */
export function soundProfile(id: string): SoundProfile {
  const profile = PROFILES.get(id) ?? PROFILES.get(DEFAULT_SOUND_PROFILE);
  if (!profile) throw new Error(`No sound profile ${DEFAULT_SOUND_PROFILE}`);
  return profile;
}
