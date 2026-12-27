import { el } from '@/core/dom/create-element';
import { renderUserHandle } from '@/platforms/codeforces/components/user-handle/user-handle';
import { readSubmissionData, SubmissionReadLimitError } from '@/platforms/codeforces/submission-source';
import { count } from '@/telemetry/count';

import { highlightSource } from './highlighter';
import { checkIcon, chevronIcon, copyIcon, crossIcon } from './icons';
import type { SolutionItem } from './solution-format';

let openViewer: HTMLDialogElement | null = null;
let returnFocusTo: Element | null = null;

/**
 * Shows the code of `items[index]` in a modal dialog with syntax highlighting, copy, and arrow keys to step through
 * the list. Opening another solution replaces the dialog but keeps where focus returns on close.
 */
export async function openSolutionViewer(
  basePath: string,
  items: readonly SolutionItem[],
  index: number,
): Promise<void> {
  const item = items[index];
  if (!item) return;
  const replacing = openViewer;
  const returnFocus = replacing ? returnFocusTo : document.activeElement;
  returnFocusTo = returnFocus;
  const codeBlock = el(
    'pre',
    { class: 'oc-solview__code oc-syntax' },
    el('div', { class: 'oc-skeleton oc-solview__skeleton' }),
  );
  const link = item.id ? `${basePath}/submission/${item.id}` : '#';
  const copyButton = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--ghost oc-button--sm',
      disabled: true,
      'data-oc-works-alone': 'copy-solution',
    },
    [copyIcon(), 'Copy'],
  );
  const step = (offset: number): void => {
    const next = index + offset;
    if (next >= 0 && next < items.length && items[next]?.id) void openSolutionViewer(basePath, items, next);
  };
  const closeButton = el(
    'button',
    {
      type: 'button',
      class: 'oc-button oc-button--ghost oc-button--icon oc-button--sm',
      title: 'Close (Esc)',
      'aria-label': 'Close',
      'data-oc-works-alone': 'close-solution',
      onclick: () => {
        dialog.close();
      },
    },
    crossIcon(),
  );

  const dialog: HTMLDialogElement = el(
    'dialog',
    {
      class: 'oc oc-dialog oc-solview',
      'aria-label': `Solution by ${item.handle}`,
      onclick: (event) => {
        if (event.target === dialog) dialog.close();
      },
      onkeydown: (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        step(event.key === 'ArrowLeft' ? -1 : 1);
      },
      onclose: () => {
        if (openViewer !== dialog) return;
        openViewer = null;
        document.documentElement.classList.remove('oc-noscroll');
        if (returnFocus instanceof HTMLElement || returnFocus instanceof SVGElement) returnFocus.focus();
        returnFocusTo = null;
        void Promise.all(dialog.getAnimations({ subtree: true }).map((animation) => animation.finished)).then(() => {
          dialog.remove();
        });
      },
    },
    [
      el('div', { class: 'oc-solview__head' }, [
        el('div', { class: 'oc-solview__who' }, [
          el('i', { class: 'oc-sol-dot ' + (item.verdict === 'OK' ? 'is-ok' : 'is-bad') }),
          Object.assign(
            renderUserHandle(
              { handle: item.handle, rankClass: item.userClass },
              { className: 'oc-solview__handle', hoverCard: false },
            ),
            { target: '_blank' },
          ),
          el('span', { class: 'oc-solview__meta' }, [
            item.lang ?? '',
            item.ms !== undefined ? ` · ${item.ms} ms · ${item.kb ?? ''} KB` : '',
          ]),
        ]),
        el('div', { class: 'oc-solview__actions' }, [
          el(
            'button',
            {
              type: 'button',
              class: 'oc-button oc-button--ghost oc-button--icon oc-button--sm',
              title: 'Previous (←)',
              'aria-label': 'Previous solution',
              disabled: index === 0 ? true : null,
              onclick: () => {
                step(-1);
              },
            },
            chevronIcon('left'),
          ),
          el('span', { class: 'oc-solview__count' }, `${index + 1} / ${items.length}`),
          el(
            'button',
            {
              type: 'button',
              class: 'oc-button oc-button--ghost oc-button--icon oc-button--sm',
              title: 'Next (→)',
              'aria-label': 'Next solution',
              disabled: index >= items.length - 1 ? true : null,
              onclick: () => {
                step(1);
              },
            },
            chevronIcon('right'),
          ),
          copyButton,
          el('a', { class: 'oc-button oc-button--sm', href: link, target: '_blank' }, 'Open'),
          closeButton,
        ]),
      ]),
      codeBlock,
    ],
  );

  openViewer = dialog;
  replacing?.remove();
  document.body.append(dialog);
  dialog.showModal();
  document.documentElement.classList.add('oc-noscroll');
  closeButton.focus();

  try {
    const data = await readSubmissionData(String(item.id));
    const source = (data.source ?? '').replace(/\r\n/g, '\n');
    codeBlock.replaceChildren(...highlightSource(source, item.lang));
    copyButton.disabled = false;
    copyButton.onclick = async () => {
      await navigator.clipboard.writeText(source);
      count('copy.use');
      copyButton.replaceChildren(checkIcon(), 'Copied');
      setTimeout(() => {
        copyButton.replaceChildren(copyIcon(), 'Copy');
      }, 1400);
    };
  } catch (error) {
    codeBlock.replaceChildren(
      el(
        'div',
        { class: 'oc-empty' },
        error instanceof SubmissionReadLimitError
          ? error.message
          : 'Codeforces did not return the code. Open the submission instead.',
      ),
    );
  }
}
