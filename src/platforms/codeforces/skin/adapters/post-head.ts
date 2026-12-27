import type { SkinAdapter } from './adapter';
import { formatExactTime } from './codeforces-time';
import { contestStateWords, type PostContest, readEditorialLink, readPostContest } from './post-contest-state';

/** Attribute on the attached line that says what the post is ("Announcement of ..."), moved under the byline. */
const KIND_ATTRIBUTE = 'data-oc-post-kind';
const KIND_WORDS = /^\s*(?:Announcement|Tutorial) of\b|^\s*(?:Анонс|Разбор)\b/;
const TRANSLATED = /,\s*(?:translation|перевод)\s*,/i;
/** Codeforces' words of the read-on link; a page in another language keeps its own. */
const READ_ON_WORDS = 'Full text and comments';
const REFRESH_MS = 60_000;

interface Changes {
  readonly added: HTMLElement[];
  readonly moved: { readonly line: Element; readonly next: ChildNode | null }[];
  readonly renamed: { readonly link: Element; readonly text: string }[];
  stateWords: HTMLElement | null;
}

const changesOf = new WeakMap<HTMLElement, Changes>();
/** The state words on the page that the clock still changes. */
const ticking = new Map<HTMLElement, PostContest>();
let timer: ReturnType<typeof setInterval> | undefined;

function refreshStates(): void {
  const now = new Date();
  for (const [words, contest] of ticking) {
    if (words.isConnected) words.textContent = contestStateWords(contest, now);
    else ticking.delete(words);
  }
  if (ticking.size > 0) return;
  clearInterval(timer);
  timer = undefined;
}

function keepFresh(words: HTMLElement, contest: PostContest, now: number): void {
  if ((contest.endsAt ?? contest.startsAt) <= now) return;
  ticking.set(words, contest);
  timer ??= setInterval(refreshStates, REFRESH_MS);
}

/** "Translation", and the post's language when it is not the site's; empty for a plain post. */
function languageNote(info: Element): string {
  const flag = /\/flags\/\d+\/(gb|ru)\./.exec(info.querySelector(':scope > img')?.getAttribute('src') ?? '')?.[1];
  const language = flag === 'gb' ? 'en' : flag;
  const isForeign = language !== undefined && language !== info.ownerDocument.documentElement.lang.slice(0, 2);
  const loose = [...info.childNodes].map((node) => (node instanceof Text ? node.data : '')).join('');
  return [
    TRANSLATED.test(loose) ? 'Translation' : '',
    isForeign ? (language === 'ru' ? 'In Russian' : 'In English') : '',
  ]
    .filter(Boolean)
    .join(', ');
}

function stateLine(doc: Document, contest: PostContest, editorial: string | null, now: Date): HTMLElement {
  const line = doc.createElement('div');
  line.className = 'oc-post-state';
  const words = doc.createElement('span');
  words.title = formatExactTime(new Date(contest.startsAt));
  words.textContent = contestStateWords(contest, now);
  line.append(words);
  if (editorial) {
    const link = doc.createElement('a');
    link.href = editorial;
    link.textContent = 'Editorial';
    line.append(link);
  }
  return line;
}

/** Attribute on a post whose foot the parser has not reached: its text is not shown yet. */
const UNFINISHED_ATTRIBUTE = 'data-oc-post-unfinished';
/** Pages whose posts have a foot. The post of the Help page has none. */
const PAGES_WITH_FEET = /^\/(?:index|top)?$|\/blog\/entry\/\d+/;

const finish = (topic: Element): void => {
  topic.removeAttribute(UNFINISHED_ATTRIBUTE);
};

/**
 * Keeps the text of a post unseen while its foot is still to be parsed. The foot adds up to two lines over the text, so
 * a paint in between would show the text and then move it. At the latest the end of the page shows it.
 */
export const postUnfinished: SkinAdapter = {
  name: 'post-unfinished',
  selector: '.topic > .content',
  reason: 'What stands over the text of a post is known only once its foot is parsed.',
  looks: 'skinned',
  adapt(content) {
    const topic = content.parentElement;
    const doc = content.ownerDocument;
    if (!topic || doc.readyState !== 'loading' || !PAGES_WITH_FEET.test(location.pathname)) return;
    if (topic.querySelector(':scope > .meta')) return;
    topic.setAttribute(UNFINISHED_ATTRIBUTE, '');
    doc.addEventListener(
      'DOMContentLoaded',
      () => {
        finish(topic);
      },
      { once: true },
    );
  },
  revert(content) {
    if (content.parentElement) finish(content.parentElement);
  },
};

/**
 * Says at the top of a post what it is: the kind line that Codeforces prints at the foot, the state of the contest the
 * post announces, and in the byline whether it is a translation or in another language. It runs on the foot, which
 * comes last, so all of the post is parsed and nothing moves after the post is drawn. No request.
 */
export const postHead: SkinAdapter = {
  name: 'post-head',
  selector: '.topic > .meta',
  reason:
    'The kind of a post stands at its foot, and the state of its contest is in no text: it follows from the start time and the clock.',
  looks: 'skinned',
  adapt(foot) {
    const topic = foot.parentElement;
    const info = topic?.querySelector(':scope > .info');
    if (topic) finish(topic);
    if (!topic || !info || changesOf.has(foot)) return;
    const doc = foot.ownerDocument;
    const now = new Date();
    const changes: Changes = { added: [], moved: [], renamed: [], stateWords: null };
    changesOf.set(foot, changes);

    const contest = readPostContest(topic, now);
    if (contest) {
      const line = stateLine(doc, contest, readEditorialLink(topic), now);
      info.after(line);
      changes.added.push(line);
      changes.stateWords = line.firstElementChild as HTMLElement;
      keepFresh(changes.stateWords, contest, now.getTime());
    }

    const kind = [...topic.querySelectorAll(':scope > div:not([class])')].find((line) =>
      KIND_WORDS.test(line.textContent),
    );
    if (kind) {
      changes.moved.push({ line: kind, next: kind.nextSibling });
      kind.setAttribute(KIND_ATTRIBUTE, '');
      info.after(kind);
    }

    const note = languageNote(info);
    if (note) {
      const shown = doc.createElement('span');
      shown.className = 'oc-post-language';
      shown.textContent = note;
      info.querySelector(':scope > .format-humantime')?.after(shown);
      changes.added.push(shown);
    }

    // A post that Codeforces can fold has two: one beside "Expand", one for the open post.
    for (const readOn of topic.querySelectorAll(':scope > .content a.topic-read-more')) {
      if (!readOn.textContent.trim().startsWith(READ_ON_WORDS)) continue;
      changes.renamed.push({ link: readOn, text: readOn.textContent });
      readOn.textContent = 'Open post';
    }
  },
  revert(foot) {
    const changes = changesOf.get(foot);
    if (!changes) return;
    changesOf.delete(foot);
    if (changes.stateWords) ticking.delete(changes.stateWords);
    for (const node of changes.added) node.remove();
    for (const { line, next } of changes.moved) {
      line.removeAttribute(KIND_ATTRIBUTE);
      if (next?.parentNode) next.before(line);
      else foot.before(line);
    }
    for (const { link, text } of changes.renamed) link.textContent = text;
  },
};
