import type { SkinAdapter } from './adapter';

const marked = new WeakSet<HTMLElement>();

/**
 * Codeforces' own texts that must stay letter for letter: samples, the data of a test, source code and handles. The
 * words of a statement and the messages of a checker are not here, because people translate them.
 */
export const exactText: SkinAdapter = {
  name: 'exact-text',
  selector: [
    '.sample-test pre',
    'pre:is(.input, .output, .answer)',
    'pre:is(.prettyprint, .program-source)',
    '.ttypography pre',
    '.rated-user',
  ].join(', '),
  reason: 'The translator of the browser changes code, test data and handles, and only an attribute keeps it out.',
  looks: 'restyled',
  adapt(element) {
    const isStatementText = element.closest('.problem-statement') && !element.closest('.sample-test');
    if (isStatementText || element.hasAttribute('translate')) return;
    element.setAttribute('translate', 'no');
    marked.add(element);
  },
  revert(element) {
    if (marked.delete(element)) element.removeAttribute('translate');
  },
};
