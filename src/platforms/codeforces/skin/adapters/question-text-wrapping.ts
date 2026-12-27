import { parseContestListRoute } from '@/platforms/codeforces/page-routes';

import type { SkinAdapter } from './adapter';

const NON_BREAKING_SPACES = /\u00a0+/g;
const originalTexts = new WeakMap<HTMLElement, [Text, string][]>();

/**
 * A line can wrap after each word, and no space is lost: a run keeps its width, since only its last space becomes a
 * normal one, and the indent of a line stays whole.
 */
function withPlacesToWrap(text: Text): string {
  const startsLine = !text.previousSibling || text.previousSibling instanceof HTMLBRElement;
  return text.data.replace(NON_BREAKING_SPACES, (run, at: number) =>
    startsLine && text.data.slice(0, at).trim() === '' ? run : `${run.slice(1)} `,
  );
}

/** Gives the lines of contest questions and answers places to wrap. */
export const questionTextWrapping: SkinAdapter = {
  name: 'question-text-wrapping',
  selector: 'td.question-requestText-td',
  reason:
    'Codeforces joins every word of a contest question and its answer with non-breaking spaces, so long lines can only wrap inside words.',
  looks: 'skinned',
  when: 'parsed',
  matches: (url) => parseContestListRoute(url.pathname) !== null,
  adapt(element) {
    const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const changed: [Text, string][] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.nodeValue ?? '';
      if (!text.includes('\u00a0')) continue;
      changed.push([node as Text, text]);
      node.nodeValue = withPlacesToWrap(node as Text);
    }
    originalTexts.set(element, changed);
  },
  revert(element) {
    for (const [node, text] of originalTexts.get(element) ?? []) node.nodeValue = text;
    originalTexts.delete(element);
  },
};

const ANSWER_DIVIDER = '*****';
const answerWrappers = new WeakMap<HTMLElement, HTMLSpanElement[]>();

function wrapAnswerText(text: Text, attribute: string): HTMLSpanElement {
  const wrapper = text.ownerDocument.createElement('span');
  wrapper.setAttribute(attribute, '');
  text.replaceWith(wrapper);
  wrapper.append(text);
  return wrapper;
}

/**
 * Splits an answer of the form "Problem F. Name", "*****", answer text into a marked subject line, a marked divider
 * and the answer, so the stylesheet shows the subject as a quiet label and drops the row of asterisks.
 */
export const questionAnswerParts: SkinAdapter = {
  name: 'question-answer-parts',
  selector: 'div.question-response',
  reason:
    'The subject and the "*****" divider of an answer are bare text nodes between line breaks, which no selector can reach.',
  looks: 'skinned',
  when: 'parsed',
  matches: (url) => parseContestListRoute(url.pathname) !== null,
  adapt(element) {
    const texts = [...element.childNodes].filter((node): node is Text => node instanceof Text);
    const divider = texts.find((text) => text.data.trim() === ANSWER_DIVIDER);
    if (!divider) return;
    const wrappers: HTMLSpanElement[] = [];
    for (const text of texts) {
      if (text === divider) break;
      if (text.data.trim() !== '') wrappers.push(wrapAnswerText(text, 'data-oc-question-subject'));
    }
    wrappers.push(wrapAnswerText(divider, 'data-oc-question-divider'));
    element.setAttribute('data-oc-question-split', '');
    answerWrappers.set(element, wrappers);
  },
  revert(element) {
    for (const wrapper of answerWrappers.get(element) ?? []) wrapper.replaceWith(...wrapper.childNodes);
    answerWrappers.delete(element);
    element.removeAttribute('data-oc-question-split');
  },
};
