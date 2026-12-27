/** Patches lists of nodes in place, so fresh data moves nothing that did not change. */

interface Drawn {
  readonly signature: string;
  readonly node: HTMLElement;
}

/** Keeps one node per key and draws it again only when its signature changes. */
export class NodeCache {
  private readonly drawn = new Map<string, Drawn>();

  /** The node of `key`. `onNew` runs for a node that has no older version. */
  get(key: string, signature: string, draw: () => HTMLElement, onNew?: (node: HTMLElement) => void): HTMLElement {
    const known = this.drawn.get(key);
    if (known?.signature === signature) return known.node;
    const node = draw();
    this.drawn.set(key, { signature, node });
    if (known) keepFocus(known.node, node);
    else onNew?.(node);
    return node;
  }

  clear(): void {
    this.drawn.clear();
  }
}

/** Puts `next` in the place of `old`, with the focus on the same part when `old` held it. */
function keepFocus(old: HTMLElement, next: HTMLElement): void {
  if (!old.isConnected) return;
  const focused = old.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
  const part = focused?.dataset.focus;
  old.replaceWith(next);
  if (!focused) return;
  const target = part ? next.querySelector<HTMLElement>(`[data-focus="${CSS.escape(part)}"]`) : null;
  (target ?? next.querySelector<HTMLElement>('a, button'))?.focus({ preventScroll: true });
}

/** Makes `nodes` the children of `parent`, moving and adding only what differs. */
export function setChildren(parent: HTMLElement, nodes: readonly HTMLElement[]): void {
  const wanted = new Set<Element>(nodes);
  for (const child of [...parent.children]) if (!wanted.has(child)) child.remove();
  let at = parent.firstElementChild;
  for (const node of nodes) {
    if (node === at) at = at.nextElementSibling;
    else parent.insertBefore(node, at);
  }
}
