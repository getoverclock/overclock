import { el } from '@/core/dom/create-element';

const SMALLEST = 12;
const LARGEST = 24;
/** The size of `--oc-code-font`, which the editor has while the person chose none. */
export const USUAL_CODE_TEXT_SIZE = 13;
const USUAL_LINE_HEIGHT = 20;

/** Codeforces' own `localStorage` keeps the size, so the first frame has it and other tabs hear of a change. */
const STORAGE_KEY = 'oc-code-size';

const isCodeTextSize = (size: number): boolean => Number.isInteger(size) && size >= SMALLEST && size <= LARGEST;

/** The height in px of a line of code. Whole pixels: the text area and its colored copy round a fraction apart. */
export function codeLineHeight(size: number): number {
  return Math.round((size * USUAL_LINE_HEIGHT) / USUAL_CODE_TEXT_SIZE);
}

function readCodeTextSize(): number {
  try {
    const size = Number(localStorage.getItem(STORAGE_KEY));
    return isCodeTextSize(size) ? size : USUAL_CODE_TEXT_SIZE;
  } catch {
    return USUAL_CODE_TEXT_SIZE;
  }
}

function saveCodeTextSize(size: number): void {
  try {
    if (size === USUAL_CODE_TEXT_SIZE) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, String(size));
  } catch {
    // The site may block storage. The size then lasts as long as the page.
  }
}

/**
 * The control "A- 13 A+" for the text size of the code alone. Calls `apply` with the remembered size at once, and again
 * after each press here or in another tab.
 */
export function codeTextSizeControl(apply: (size: number) => void, unmounted?: AbortSignal): HTMLElement {
  let size = readCodeTextSize();
  const button = (text: string, title: string, nextSize: () => number): HTMLButtonElement =>
    el(
      'button',
      {
        class: 'oc-button oc-button--ghost oc-button--sm',
        type: 'button',
        title,
        'aria-label': title,
        onclick: () => {
          const next = nextSize();
          if (!isCodeTextSize(next) || next === size) return;
          saveCodeTextSize(next);
          show(next);
        },
      },
      text,
    );
  const smaller = button('A-', 'Smaller code text', () => size - 1);
  const usual = button('', '', () => USUAL_CODE_TEXT_SIZE);
  const larger = button('A+', 'Larger code text', () => size + 1);
  const spoken = el('span', { class: 'oc-code-size__spoken', role: 'status' });
  const show = (next: number): void => {
    if (next !== size) spoken.textContent = `Code text size ${next}`;
    size = next;
    usual.textContent = String(size);
    usual.title =
      size === USUAL_CODE_TEXT_SIZE
        ? `Code text size: ${size}, the usual size`
        : `Code text size: ${size}. Press for the usual ${USUAL_CODE_TEXT_SIZE}.`;
    usual.setAttribute('aria-label', usual.title);
    // Not `disabled`, which would drop the keyboard focus at the last step.
    smaller.setAttribute('aria-disabled', String(size === SMALLEST));
    larger.setAttribute('aria-disabled', String(size === LARGEST));
    apply(size);
  };
  show(size);
  window.addEventListener(
    'storage',
    ({ key }) => {
      // `null`: the whole storage was emptied.
      if (key === STORAGE_KEY || key === null) show(readCodeTextSize());
    },
    unmounted && { signal: unmounted },
  );
  return el(
    'div',
    {
      class: 'oc-code-size',
      role: 'group',
      'aria-label': 'Code text size',
      // A press leaves the caret in the code, so the person can type on.
      onmousedown: (event: MouseEvent) => {
        event.preventDefault();
      },
    },
    [smaller, usual, larger, spoken],
  );
}
