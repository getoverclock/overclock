import { el } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';

const MESSAGE_TOAST_MS = 4000;
/** A toast with a second line or a button needs time to read and to reach. */
const LONG_TOAST_MS = 10_000;

/** The one stack of toasts at the bottom right of the page, created on first use. */
export function toastStack(): HTMLElement {
  const existing = document.querySelector<HTMLElement>('.oc-toasts');
  if (existing) return existing;
  const stack = el('div', { class: 'oc-toasts' });
  document.body.append(stack);
  return stack;
}

/** Makes a toast leave with its exit transition, then removes it. */
export function dismissToast(toast: HTMLElement): void {
  toast.hidden = true;
  const exitMs = Math.max(
    0,
    ...getComputedStyle(toast)
      .transitionDuration.split(',')
      .map((d) => (parseFloat(d) || 0) * 1000),
  );
  setTimeout(() => {
    toast.remove();
  }, exitMs + 50);
}

/**
 * Makes a toast leave after `ms` of time the pointer is not on it, and draws the time left as a line along its foot.
 * The pointer on the toast stops both the clock and the line.
 */
export function dismissToastAfter(toast: HTMLElement, ms: number): void {
  toast.append(el('span', { class: 'oc-toast__progress', style: { '--oc-toast-life': `${ms}ms` } }, el('i', {})));
  let left = ms;
  let startedAt = Date.now();
  const start = (): ReturnType<typeof setTimeout> =>
    setTimeout(() => {
      dismissToast(toast);
    }, left);
  let timer: ReturnType<typeof setTimeout> | undefined = start();
  toast.addEventListener('pointerenter', () => {
    clearTimeout(timer);
    timer = undefined;
    left -= Date.now() - startedAt;
  });
  toast.addEventListener('pointerleave', () => {
    if (timer !== undefined || toast.hidden) return;
    startedAt = Date.now();
    timer = start();
  });
}

export interface ToastContent {
  readonly title: string;
  /** A second line: the reason, or what to do. */
  readonly text?: string;
  /** Something failed, so the time line is red. */
  readonly failed?: boolean;
  /** A button that runs once and closes the toast, or a link. */
  readonly action?: { readonly label: string } & ({ readonly run: () => void } | { readonly href: string });
}

/** Shows a message that leaves by itself. */
export function showToast({ title, text, failed = false, action }: ToastContent): void {
  const className = 'oc-button oc-button--sm';
  const toast: HTMLElement = el(
    'div',
    { class: `oc oc-toast oc-toast--message${failed ? ' oc-toast--failed' : ''}`, role: 'status' },
    [
      el('div', { class: 'oc-toast__body' }, [
        el('div', { class: 'oc-toast__title' }, title),
        text ? el('div', { class: 'oc-toast__text' }, text) : null,
      ]),
      !action
        ? null
        : 'href' in action
          ? el('a', { class: className, href: action.href }, action.label)
          : el(
              'button',
              {
                class: className,
                type: 'button',
                onclick: byUser(() => {
                  dismissToast(toast);
                  action.run();
                }),
              },
              action.label,
            ),
    ],
  );
  toastStack().append(toast);
  dismissToastAfter(toast, text || action ? LONG_TOAST_MS : MESSAGE_TOAST_MS);
}

/** Shows a one line message that leaves by itself. */
export function showMessageToast(text: string): void {
  showToast({ title: text });
}
