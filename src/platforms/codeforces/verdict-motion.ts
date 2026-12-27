import { el } from '@/core/dom/create-element';

/** The colour family of a verdict: green, red, amber or grey. */
export type VerdictTone = 'ok' | 'bad' | 'warn' | 'plain';

/** Accepted is green, wrong answer and runtime error red, limits and compilation errors amber, the rest grey. */
export function verdictTone(verdict: string): VerdictTone {
  if (verdict === 'OK') return 'ok';
  if (verdict === 'WRONG_ANSWER' || verdict === 'RUNTIME_ERROR') return 'bad';
  if (/^(TIME|MEMORY|IDLENESS)_LIMIT_EXCEEDED$|^COMPILATION_ERROR$/.test(verdict)) return 'warn';
  return 'plain';
}

/** The line icon paths of each tone, shared by the pill and the submit box result. */
export const TONE_ICONS: Readonly<Record<VerdictTone, readonly string[]>> = {
  ok: ['m5 12 5 5 9-10'],
  bad: ['M18 6 6 18', 'M6 6l12 12'],
  warn: ['M12 7v5l3 2', 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0'],
  plain: ['M5 12h14'],
};

const OVERCLOCK_LOOKS = new Set(['overclock-dark', 'overclock-light']);

/**
 * Whether the verdict bloom may play on a surface in the current look. Codeforces' own rows bloom only in Overclock
 * Dark and Light; Overclock's own box and pill also bloom in Classic, which keeps Codeforces' blocks native (D17).
 */
export function bloomAllowed(surface: 'own' | 'native', theme: string | undefined, skinned: boolean): boolean {
  if (theme && OVERCLOCK_LOOKS.has(theme)) return true;
  return surface === 'own' && !skinned && !theme;
}

function pageAllows(surface: 'own' | 'native'): boolean {
  const root = document.documentElement;
  return bloomAllowed(surface, root.dataset.ocTheme, root.classList.contains('oc-skin'));
}

/** Longest bloom, Accepted; it also bounds the cleanup when `animationend` never comes. */
const BLOOM_MS = 800;

function removeAfter(node: Element, cleanup: () => void): void {
  let done = false;
  const finish = (): void => {
    if (done) return;
    done = true;
    cleanup();
  };
  node.addEventListener('animationend', finish, { once: true });
  setTimeout(finish, BLOOM_MS + 200);
}

/**
 * The verdict bloom (D95) on Overclock's own box or pill: the surface warms from inside in the verdict colour and
 * settles. A wrong answer's `word` droops a little; an accepted `dot` settles from a small scale.
 */
export function playVerdictBloom(
  host: HTMLElement,
  verdict: string,
  parts: { readonly word?: Element | null; readonly dot?: Element | null } = {},
): void {
  if (!pageAllows('own')) return;
  const tone = verdictTone(verdict);
  host.querySelector(':scope > .oc-bloom')?.remove();
  host.classList.add('oc-bloom-host');
  const bloom = el('span', { class: `oc-bloom is-${tone}`, 'aria-hidden': 'true' });
  host.append(bloom);
  removeAfter(bloom, () => {
    bloom.remove();
    if (!host.querySelector(':scope > .oc-bloom')) host.classList.remove('oc-bloom-host');
  });
  const moving = tone === 'bad' ? parts.word : tone === 'ok' ? parts.dot : null;
  if (!moving) return;
  const name = tone === 'bad' ? 'oc-bloom-droop' : 'oc-bloom-dot';
  moving.classList.remove(name);
  moving.getBoundingClientRect();
  moving.classList.add(name);
  removeAfter(moving, () => {
    moving.classList.remove(name);
  });
}

/** The same bloom on a row of Codeforces' status table, as a background tint of its cells. */
export function playRowBloom(row: HTMLTableRowElement, verdict: string): void {
  if (!pageAllows('native')) return;
  row.setAttribute('data-oc-bloom', verdictTone(verdict));
  const cell = [...row.cells].find(({ style }) => style.display !== 'none');
  if (!cell) return;
  removeAfter(cell, () => {
    row.removeAttribute('data-oc-bloom');
  });
}
