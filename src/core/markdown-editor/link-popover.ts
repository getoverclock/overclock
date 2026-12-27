import { type EditorState, Prec, StateEffect, StateField } from '@codemirror/state';
import { type Command, EditorView, keymap, showTooltip, type Tooltip, type TooltipView } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';

import { el } from '@/core/dom/create-element';

import { finishedTree } from './finished-tree';
import { linkInsertion, linkMarkdown, linkWords, safeLinkHref, typedAddress } from './link-text';

/** A link in the text: its range, its words ('' for a bare address) and its address. */
export interface NoteLink {
  readonly from: number;
  readonly to: number;
  readonly words: string;
  readonly href: string;
}

interface OpenPopover {
  /** The link that is edited, or null for a new one in place of `from` to `to`. */
  readonly link: NoteLink | null;
  readonly from: number;
  readonly to: number;
  readonly video: boolean;
}

const setPopover = StateEffect.define<OpenPopover | null>();

/** The link at `pos`, its edges included. */
export function linkAt(state: EditorState, pos: number): NoteLink | null {
  for (const side of [1, -1] as const) {
    for (let node: SyntaxNode | null = finishedTree(state).resolveInner(pos, side); node; node = node.parent) {
      const { name, from, to } = node;
      if (name === 'URL' && ['Link', 'Image', 'Autolink'].includes(node.parent?.name ?? '')) continue;
      if (!['URL', 'Autolink', 'Link', 'Image'].includes(name)) continue;
      const url = name === 'URL' ? node : node.getChild('URL');
      const href = url && safeLinkHref(state.sliceDoc(url.from, url.to));
      if (!href) return null;
      const [open, close] = node.getChildren('LinkMark');
      const hasWords = name !== 'URL' && name !== 'Autolink' && open && close;
      return { from, to, href, words: hasWords ? linkWords(state.sliceDoc(open.to, close.from)) : '' };
    }
  }
  return null;
}

function openAt(view: EditorView, popover: OpenPopover): void {
  view.dispatch({ effects: setPopover.of(popover) });
}

/** Opens the popover of the link under a click. The caret stays outside the link, so its syntax stays hidden. */
export function openLinkPopover(view: EditorView, pos: number): boolean {
  const link = linkAt(view.state, pos);
  if (!link) return false;
  view.focus();
  view.dispatch({
    selection: { anchor: link.from },
    effects: setPopover.of({ link, from: link.from, to: link.to, video: false }),
  });
  return true;
}

function askForLink(video: boolean): Command {
  return (view) => {
    const { from, to } = view.state.selection.main;
    const link = linkAt(view.state, from);
    const inLink = link && to <= link.to;
    openAt(view, inLink ? { link, from: link.from, to: link.to, video: false } : { link: null, from, to, video });
    view.dom.querySelector<HTMLElement>('.cm-md-linkpop input[name="address"]')?.focus();
    return true;
  };
}

/** The Link button: edits the link at the caret, or asks for a new one. */
export const askForNewLink = askForLink(false);
export const askForVideo = askForLink(true);

const wantsLinkKey = (state: EditorState): boolean =>
  !state.selection.main.empty || linkAt(state, state.selection.main.head) !== null;

/** The link key, which is also the key of the page's command palette: it is the note's only where it has a link to make. */
export const linkKey: Command = (view) => wantsLinkKey(view.state) && askForNewLink(view);

/** Tells the page that the link key is the note's now, so the palette leaves it alone. */
const claimLinkKey = EditorView.contentAttributes.of((view): Record<string, string> =>
  wantsLinkKey(view.state) ? { 'data-oc-link-key': '' } : {},
);

function createPopover(view: EditorView, popover: OpenPopover): TooltipView {
  const { link, from, to, video } = popover;
  // The focus goes to the text first: a field that is removed with the focus in it reads as the user leaving the note.
  const close = (): void => {
    view.focus();
    view.dispatch({ effects: setPopover.of(null) });
  };
  const words = el('input', {
    class: 'oc-input',
    name: 'words',
    type: 'text',
    autocomplete: 'off',
    placeholder: video ? 'A name for the video, if you like' : 'The words to show, if you like',
  });
  words.value = link?.words ?? view.state.sliceDoc(from, to).replace(/\s+/g, ' ').trim();
  const address = el('input', {
    class: 'oc-input',
    name: 'address',
    type: 'text',
    inputmode: 'url',
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: video ? 'Paste a YouTube link' : 'Paste a link',
    'aria-describedby': 'oc-link-error',
  });
  address.value = link?.href ?? '';
  const error = el('div', { class: 'cm-md-linkpop-error', id: 'oc-link-error', role: 'alert', hidden: true });
  const save = (): void => {
    const href = typedAddress(address.value);
    if (!href) {
      address.setAttribute('aria-invalid', 'true');
      error.textContent = address.value.trim()
        ? 'This is not a web address. It starts with https://'
        : 'Paste the address of the page here';
      error.hidden = false;
      address.focus();
      return;
    }
    const spec = link
      ? { changes: { from, to, insert: linkMarkdown(href, words.value) }, selection: { anchor: from } }
      : linkInsertion(view.state, from, to, href, words.value);
    view.focus();
    view.dispatch({ ...spec, effects: setPopover.of(null), userEvent: 'input.link' });
  };
  address.addEventListener('input', () => {
    address.removeAttribute('aria-invalid');
    error.hidden = true;
  });
  const quietButton = (label: string, title: string, run: () => void): HTMLButtonElement =>
    el('button', { class: 'oc-button oc-button--ghost oc-button--sm', type: 'button', title, onclick: run }, label);
  const copy = quietButton('Copy', 'Copy the address', () => {
    void navigator.clipboard.writeText(link?.href ?? '').then(() => {
      copy.textContent = 'Copied';
    });
  });
  const dom = el(
    'div',
    {
      class: 'cm-md-linkpop oc-popover',
      role: 'dialog',
      'aria-label': link ? 'Edit link' : video ? 'Add a video' : 'Add a link',
      // Before the note's own Esc, which ends the writing.
      onkeydown: (event) => {
        if (event.key === 'Escape') close();
        else if (event.key === 'Enter' && event.target instanceof HTMLInputElement) save();
        else return;
        event.preventDefault();
        event.stopPropagation();
      },
    },
    [
      el('label', {}, [el('span', {}, video ? 'Name' : 'Text'), words]),
      el('label', {}, [el('span', {}, 'Link'), address]),
      error,
      el('div', { class: 'cm-md-linkpop-foot' }, [
        link
          ? [
              quietButton('Open', 'Open in a new tab', () => {
                window.open(link.href, '_blank', 'noopener,noreferrer');
              }),
              copy,
              quietButton('Remove', link.words ? 'Remove the link and keep the words' : 'Remove the link', () => {
                view.focus();
                view.dispatch({
                  changes: { from, to, insert: link.words },
                  effects: setPopover.of(null),
                  userEvent: 'delete.link',
                });
              }),
            ]
          : null,
        el(
          'button',
          { class: 'oc-button oc-button--primary oc-button--sm', type: 'button', onclick: save },
          link ? 'Save' : video ? 'Add video' : 'Add link',
        ),
      ]),
    ],
  );
  return { dom };
}

const popoverState = StateField.define<{ readonly open: OpenPopover; readonly tooltip: Tooltip } | null>({
  create: () => null,
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (!effect.is(setPopover)) continue;
      const open = effect.value;
      return open && { open, tooltip: { pos: open.from, create: (view) => createPopover(view, open) } };
    }
    // Writing on, or moving the caret, leaves the link.
    return transaction.docChanged || transaction.selection ? null : value;
  },
  provide: (field) => showTooltip.from(field, (value) => value?.tooltip ?? null),
});

const closeOnClickElsewhere = EditorView.domEventHandlers({
  mousedown(event, view) {
    if (view.state.field(popoverState) && !(event.target as Element).closest('.cm-md-linkpop'))
      view.dispatch({ effects: setPopover.of(null) });
    return false;
  },
});

/** The popover with a link's words and address. */
export function linkPopover() {
  return [
    popoverState,
    closeOnClickElsewhere,
    claimLinkKey,
    // Before the note's own Esc, which ends the writing.
    Prec.highest(
      keymap.of([
        {
          key: 'Escape',
          run: (view) => {
            if (!view.state.field(popoverState)) return false;
            view.dispatch({ effects: setPopover.of(null) });
            return true;
          },
        },
      ]),
    ),
  ];
}

/** Closes the popover, for a note that stops being edited. */
export const closeLinkPopover = setPopover.of(null);
