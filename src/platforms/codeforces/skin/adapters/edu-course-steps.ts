import { el } from '@/core/dom/create-element';

import type { SkinAdapter } from './adapter';
import { isComplete, parseStepNumber, parseStepProgress, textNodesOutsideLinks } from './edu-course-progress';

const originals = new WeakMap<HTMLElement, { readonly text: Text; readonly shown: HTMLElement }[]>();

/**
 * Splits a course step ("Step 1: theory, practice: 0 of 3") into marked parts: the step number, the punctuation
 * between the links and the solved count with its state, so the stylesheet can lay the step out as one designed row.
 */
export const eduCourseSteps: SkinAdapter = {
  name: 'edu-course-steps',
  selector: '#pageContent ul._EduCourseContentsStudyFrame_progresses > li',
  reason: 'The step name, the commas and colons and the solved count are bare text nodes, which no selector can reach.',
  looks: 'skinned',
  when: 'parsed',
  adapt(row) {
    const texts = textNodesOutsideLinks(row).filter((text) => text.data.trim() !== '');
    const progress = texts.map((text) => parseStepProgress(text.data)).find((found) => found !== null);
    const isDone = progress ? isComplete(progress) : false;
    const replaced = texts.map((text) => {
      const count = parseStepProgress(text.data);
      const number = parseStepNumber(text.data);
      let shown: HTMLElement;
      if (count) {
        const { solved, all } = count;
        shown = el(
          'span',
          {
            'data-oc-edu-step-progress': isDone ? 'done' : solved > 0 ? 'some' : 'none',
            role: 'img',
            'aria-label': `${solved} of ${all} solved`,
            style: { '--oc-edu-solved': all > 0 ? solved / all : 0 },
          },
          `${solved}/${all}`,
        );
      } else if (number !== null) {
        shown = el(
          'span',
          {
            'data-oc-edu-step-name': isDone ? 'done' : '',
            role: 'img',
            'aria-label': text.data.trim().replace(/\s*:$/, ''),
          },
          isDone ? null : number,
        );
      } else shown = el('span', { 'data-oc-edu-step-punctuation': '' }, text.data);
      text.replaceWith(shown);
      return { text, shown };
    });
    originals.set(row, replaced);
  },
  revert(row) {
    for (const { text, shown } of originals.get(row) ?? []) shown.replaceWith(text);
    originals.delete(row);
  },
};
