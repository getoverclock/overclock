/**
 * Sets the native select and fires `change`, which runs Codeforces' own handler: it opens the filtered page. A trimmed
 * select gets the chosen option back first, since the handler reads the select's value.
 */
export function submitNative(select: HTMLSelectElement, value: string): void {
  if (![...select.options].some((option) => option.value === value))
    select.add(Object.assign(document.createElement('option'), { value }));
  select.value = value;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

export interface NativeOptions {
  /**
   * Keeps only the first option ("any") and the chosen one in a hidden native select whose list a picker now holds.
   * Removes options from the end while `hasTime()` holds; true once the select is trimmed.
   */
  readonly trim: (select: HTMLSelectElement, hasTime?: () => boolean) => boolean;
  /** Puts every trimmed option back in its place, for a switch to Classic. */
  readonly restore: () => void;
}

/**
 * Overclock looks hide the native form behind the pickers, so its 22,072 organization options only cost time: Chrome's
 * autofill reads every option of the page's forms at each text field focus, 2 to 3 ms of every picker open.
 */
export function nativeOptions(): NativeOptions {
  const trimmed = new Map<HTMLSelectElement, HTMLOptionElement[]>();
  return {
    trim: (select, hasTime = () => true) => {
      if (!trimmed.has(select)) trimmed.set(select, [...select.options]);
      const keep = new Set<Node | null>([select.options[0] ?? null, select.selectedOptions[0] ?? null]);
      let last = select.lastChild;
      while (last && hasTime())
        for (let run = 0; last && run < 200; run++) {
          const before: ChildNode | null = last.previousSibling;
          if (!keep.has(last)) last.remove();
          last = before;
        }
      return !last;
    },
    restore: () => {
      for (const [select, all] of trimmed) {
        const chosen = select.value;
        select.replaceChildren(...all);
        select.value = chosen;
      }
      trimmed.clear();
    },
  };
}
