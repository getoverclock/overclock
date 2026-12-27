/** One design system: the shape, type, density, borders, elevation and motion of every component. */
export interface DesignSystem {
  /** Lowercase kebab-case, also the `data-oc-ds` value on `<html>` and the stylesheet name `skin/ds-<id>.css`. */
  readonly id: string;
  readonly label: string;
  /** Only for development builds: a system that exists to test the engine. */
  readonly devOnly?: boolean;
}

export const DEFAULT_DESIGN_SYSTEM = 'overclock';

/** Every design system the build ships. Each id has a file in `src/platforms/codeforces/skin/systems/`. */
export const DESIGN_SYSTEMS: readonly DesignSystem[] = [
  { id: 'overclock', label: 'Overclock' },
  { id: 'rail', label: 'Rail (engine test)', devOnly: true },
];

/** Returns `id` when the build offers it, otherwise the default system. */
export function normalizeDesignSystem(id: string | null | undefined): string {
  const known = DESIGN_SYSTEMS.find((system) => system.id === id && (!system.devOnly || import.meta.env.DEV));
  return known ? known.id : DEFAULT_DESIGN_SYSTEM;
}

/** The stylesheet every design system shares, and the one that holds a system's own values. */
export const SKIN_KIT_FILE = 'skin/kit.css';

/** The tokens every design system shares, without the kit's rules: the extension popup loads this one. */
export const SKIN_TOKENS_FILE = 'skin/tokens.css';

export function designSystemFile(id: string): string {
  return `skin/ds-${id}.css`;
}

/** A tab asks the service worker for stylesheets the browser has not injected yet (first run, live switch, dev pin). */
export interface LoadSkinMessage {
  readonly type: 'oc-skin-load';
  readonly files: readonly string[];
}
