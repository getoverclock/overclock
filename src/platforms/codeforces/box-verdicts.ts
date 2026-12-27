/** Submissions whose verdict the submit box of this tab shows, so no pill repeats it. */
const shown = new Set<string>();
const listeners = new Set<() => void>();

export const isShownInBox = (id: string | number): boolean => shown.has(String(id));

/** The submit box shows submission `id` from now on, or none. */
export function showInBox(id: string | null): void {
  if (id === null ? !shown.size : shown.has(id)) return;
  shown.clear();
  if (id !== null) shown.add(id);
  for (const listener of listeners) listener();
}

export function onBoxVerdictChanged(listener: () => void): void {
  listeners.add(listener);
}
