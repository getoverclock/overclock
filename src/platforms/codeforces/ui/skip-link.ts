import { el } from '@/core/dom/create-element';

/**
 * Adds a link, shown only on keyboard focus, that moves focus to the first control in `target`. It sits right before
 * the native sidebar, which Codeforces puts ahead of the page content in the tab order.
 */
export function addSkipLink(label: string, target: HTMLElement): void {
  document.querySelector('.oc-skip-link')?.remove();
  const link = el(
    'a',
    {
      class: 'oc oc-skip-link',
      href: '#',
      onclick: (event) => {
        event.preventDefault();
        target.querySelector<HTMLElement>('button:not(:disabled), a[href], input, select, textarea')?.focus();
      },
    },
    label,
  );
  const sidebar = document.querySelector('#sidebar');
  if (sidebar) sidebar.before(link);
  else document.body.prepend(link);
}
