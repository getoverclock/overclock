import { type Children, el } from '@/core/dom/create-element';

import { editorIcon } from './icons';

export interface MessageAction {
  readonly label: string;
  readonly run: () => void;
  /** The step that is safe and most likely right; one per message. */
  readonly isMain?: boolean;
  /** The key that does the same, shown on the button. */
  readonly key?: string;
}

export interface Message {
  readonly kind: 'info' | 'ok' | 'warn' | 'bad';
  /** The first words, drawn strong. */
  readonly lead?: string;
  readonly text: string;
  readonly actions?: readonly MessageAction[];
}

const ICON_OF = { info: 'info', ok: 'done', warn: 'warn', bad: 'warn' } as const;

export const messageText = ({ lead, text }: Message): string => [lead, text].filter(Boolean).join(' ');

/** One line of what the editor has to say, with its buttons. */
export function messageRow(message: Message): HTMLElement {
  const { kind, lead, text, actions = [] } = message;
  const words: Children = [lead && el('strong', {}, lead), lead ? ' ' : null, text];
  return el('div', { class: `oc-comment-editor__say oc-comment-editor__say--${kind}` }, [
    editorIcon(ICON_OF[kind]),
    el('div', { class: 'oc-comment-editor__say-text' }, words),
    actions.length > 0 &&
      el(
        'span',
        { class: 'oc-comment-editor__say-actions' },
        actions.map(({ label, run, isMain, key }) =>
          el(
            'button',
            { type: 'button', class: `oc-button oc-button--sm${isMain ? ' oc-button--primary' : ''}`, onclick: run },
            [label, key && el('kbd', { class: 'oc-kbd' }, key)],
          ),
        ),
      ),
  ]);
}
