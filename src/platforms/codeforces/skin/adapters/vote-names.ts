import type { SkinAdapter } from './adapter';

const OWN_NAME_ATTRIBUTE = 'data-oc-vote-name';

/** The two arrows of a vote keep the words of the picture that the kit draws anew. */
export const voteNames: SkinAdapter = {
  name: 'vote-names',
  selector: 'a.vote-for-comment, a[class^="topic-vote-"]',
  reason:
    'The words of a vote ("Vote: I like it") are the tooltip of a hidden picture, and a stylesheet cannot copy them.',
  looks: 'skinned',
  when: 'parsed',
  adapt(link) {
    const words = link.querySelector('img')?.title;
    if (!words || link.title) return;
    link.title = words;
    link.setAttribute('aria-label', words);
    link.setAttribute(OWN_NAME_ATTRIBUTE, '');
  },
  revert(link) {
    if (!link.hasAttribute(OWN_NAME_ATTRIBUTE)) return;
    for (const name of ['title', 'aria-label', OWN_NAME_ATTRIBUTE]) link.removeAttribute(name);
  },
};
