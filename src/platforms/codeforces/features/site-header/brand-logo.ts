import { el } from '@/core/dom/create-element';

/**
 * The name and the sponsor line of the mark Original with its sponsor line as the first row of the More menu, for a bar too
 * narrow to hold the line (`skin/kit/topbar-logo.css` shows it there). The store build replaces this file with a
 * function that returns null (tools/build/store-logo.ts).
 */
export function brandRow(): HTMLElement | null {
  return el('div', { class: 'oc-brand__row', role: 'presentation' }, [
    el('span', { class: 'oc-brand__row-name' }, ['Code', el('span', { class: 'oc-brand__forces' }, 'Forces')]),
    el('span', { class: 'oc-brand__row-sub' }, 'Sponsored by Telegram'),
  ]);
}
