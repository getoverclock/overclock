// @vitest-environment happy-dom
import { fakeBrowser } from 'wxt/testing/fake-browser';

import type { CreateNoteEditor } from '@/platforms/codeforces/notes/note-editor-loader';
import { storeNotesKeptForReload } from '@/platforms/codeforces/notes/reload-notes';
import { emitPageEvent, type OpenNotesRequest } from '@/platforms/codeforces/page-events';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { openSideSheet } from '@/platforms/codeforces/ui/side-sheet';
import type { showToast as showToastOnPage } from '@/platforms/codeforces/ui/toast-stack';
import { DEFAULT_SETTINGS, type Settings } from '@/settings/settings';
import { clickFromPageScript, pageScriptEvent } from '@@/tools/test-setup/page-script-event';

import { notesView } from '.';
import type { ProblemFacts } from './note-entries';
import { openNotesView } from './notes-view';

const FACTS: ProblemFacts = { problems: [], contests: {}, progress: [] };

/** An editor of one text area, with the calls the view makes. */
const createEditor: CreateNoteEditor = ({ parent, doc, onChange, onDone, editable = true }) => {
  const area = document.createElement('textarea');
  area.value = doc;
  area.tabIndex = editable ? 0 : -1;
  area.addEventListener('input', () => {
    onChange(area.value);
  });
  area.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') onDone();
  });
  parent.append(area);
  return {
    focus: () => {
      area.focus();
    },
    resume: () => {
      area.focus();
    },
    format: () => undefined,
    color: () => undefined,
    setEditable: (next) => {
      area.tabIndex = next ? 0 : -1;
    },
    setFull: () => undefined,
    insertTable: () => undefined,
    redrawLinks: () => undefined,
    stopVideos: () => undefined,
    toolbar: document.createElement('div'),
  };
};
const showToast = vi.fn<typeof showToastOnPage>();

async function openWith(
  notes: Record<string, string>,
  {
    facts = FACTS,
    settings = {},
    request = null,
  }: { facts?: ProblemFacts; settings?: Partial<Settings>; request?: OpenNotesRequest | null } = {},
): Promise<void> {
  await fakeBrowser.storage.local.set(
    Object.fromEntries(
      Object.entries(notes).map(([key, text], i) => [STORAGE_KEYS.note(key), { text, t: 100 - i, name: `A. ${key}` }]),
    ),
  );
  await openNotesView({
    request,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    openSideSheet,
    loadNoteEditor: () => Promise.resolve(createEditor),
    playSound: () => undefined,
    showToast,
    cachedFacts: () => Promise.resolve(facts),
    loadMissingFacts: () => null,
  });
}

const $ = (selector: string): HTMLElement => document.querySelector<HTMLElement>(selector)!;
const button = (name: string): HTMLButtonElement =>
  [...document.querySelectorAll<HTMLButtonElement>('.oc-sheet[data-oc-sheet] button')].find((candidate) =>
    (candidate.getAttribute('aria-label') ?? candidate.textContent).startsWith(name),
  )!;
const press = (key: string): void => {
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};
const type = (area: HTMLTextAreaElement, text: string): void => {
  area.value = text;
  area.dispatchEvent(new Event('input'));
};
/** Opens the first note for editing and returns its text area. */
async function editFirst(): Promise<HTMLTextAreaElement> {
  button('Edit note').click();
  await vi.waitFor(() => {
    expect(document.activeElement?.tagName).toBe('TEXTAREA');
  });
  return document.activeElement as HTMLTextAreaElement;
}
const saveInOtherTab = (key: string, text: string): Promise<void> =>
  fakeBrowser.storage.local.set({ [STORAGE_KEYS.note(key)]: { text, t: 777, name: `A. ${key}` } });
const manyNotes = (count: number): Record<string, string> =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [`${String(100 + i)}A`, `Idea ${String(i)}`]));
const done = (): void => {
  $('.oc-notes__result-actions .oc-button').click();
};
const nextTask = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve));
const stored = async (key: string): Promise<unknown> => (await fakeBrowser.storage.local.get(key))[key];

describe('notes view', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    document.body.replaceChildren();
    showToast.mockReset();
    // Chrome 130 lists keys; the fake browser does not.
    Object.assign(fakeBrowser.storage.local, {
      getKeys: async () => Object.keys(await fakeBrowser.storage.local.get(null)),
    });
  });
  afterEach(() => {
    document.querySelector<HTMLElement>('.oc-sheet[data-oc-sheet] [aria-label="Close"]')?.click();
  });

  it.each([
    ['shown', '1400', false],
    ['color', '', true],
    ['hidden', 'Hidden', false],
  ] as const)('shows the rating of a problem in the %s mode', async (ratingDisplay, text, chip) => {
    const problems = [
      { key: '1932C', contestId: 1932, index: 'C', name: 'LR', rating: 1400, tags: [], solvedCount: 1 },
    ] as unknown as ProblemFacts['problems'];
    await openWith({ '1932C': 'text' }, { settings: { ratingDisplay }, facts: { ...FACTS, problems } });
    const rating = [...document.querySelectorAll('.oc-notes__head .oc-facts__item')].find((item) =>
      item.textContent.startsWith('Rating'),
    )!;
    expect(rating.textContent).toBe(`Rating${text}`);
    expect(rating.querySelector('.oc-rating-level')?.getAttribute('aria-label')).toBe(
      chip ? 'Specialist level' : undefined,
    );
    if (chip) expect($('.oc-notes__head').outerHTML).not.toContain('1400');
  });

  it('says where notes are written when there is none', async () => {
    await openWith({});
    expect($('.oc-notes__list').textContent).toContain('Open a problem and press Note');
    expect($('.oc-notes__toolbar').hidden).toBe(true);
  });

  it('opens on the note it is asked for, or in the list when that note is gone', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    await openWith({ '4A': 'Even', '1932C': 'Go backwards' }, { request: { key: '1932C' } });
    expect(document.activeElement?.textContent).toContain('1932C');
    expect(scroll).toHaveBeenCalledOnce();
    document.body.replaceChildren();
    await openWith({ '4A': 'Even' }, { request: { key: '99Z' } });
    expect(document.activeElement?.tagName).toBe('INPUT');
  });

  it('starts Revise when it is asked to', async () => {
    await openWith({ '4A': 'Even' }, { request: { mode: 'revise' } });
    expect($('.oc-notes__card').textContent).toContain('4A');
    expect($('.oc-notes').hidden).toBe(true);
  });

  it('counts the notes and the ones a search shows', async () => {
    await openWith({ '4A': 'Even', '1932C': 'Go backwards' });
    expect($('.oc-notes__count').textContent).toBe('2 notes');
    const search = $('.oc-notes__search') as HTMLInputElement;
    search.value = 'backwards';
    search.dispatchEvent(new Event('input'));
    expect($('.oc-notes__count').textContent).toBe('1 of 2 notes');
    expect(document.querySelectorAll('.oc-notes__row')).toHaveLength(1);
  });

  it('deletes a note and brings it back with its edit time', async () => {
    await openWith({ '4A': 'Even' });
    button('Delete note').click();
    await vi.waitFor(async () => {
      expect(await stored('note:4A')).toBeUndefined();
    });
    button('Undo').click();
    await vi.waitFor(async () => {
      expect(await stored('note:4A')).toEqual({ text: 'Even', t: 100, name: 'A. 4A' });
    });
  });

  it('stays closed when a page script sends the event that opens it', async () => {
    window.ocOpenNotesView = vi.fn(() => Promise.resolve());
    await notesView.start(new URL('https://codeforces.com/'));
    window.dispatchEvent(new CustomEvent('oc-open-notes'));
    document.dispatchEvent(new CustomEvent('oc-open-notes', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(window.ocOpenNotesView).not.toHaveBeenCalled();
    emitPageEvent('oc-open-notes');
    await vi.waitFor(() => {
      expect(window.ocOpenNotesView).toHaveBeenCalledOnce();
    });
    delete window.ocOpenNotesView;
  });

  it('deletes, restores and edits nothing for a page script', async () => {
    await openWith({ '4A': 'Even', '5A': 'Odd' });
    clickFromPageScript(button('Delete note'));
    clickFromPageScript(button('Edit note'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await stored('note:4A')).toBeDefined();
    expect(document.querySelector('.oc-sheet[data-oc-sheet] textarea')).toBeNull();
    button('Delete note').click();
    await vi.waitFor(async () => {
      expect(await stored('note:4A')).toBeUndefined();
    });
    clickFromPageScript(button('Undo'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await stored('note:4A')).toBeUndefined();
  });

  it('keeps the review times when a page script presses the Revise keys', async () => {
    await openWith({ '4A': 'Even' });
    button('Revise').click();
    for (const key of [' ', 'Enter', 'ArrowRight'])
      $('.oc-sheet[data-oc-sheet]').dispatchEvent(
        pageScriptEvent(new KeyboardEvent('keydown', { key, bubbles: true })),
      );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await stored(STORAGE_KEYS.noteReviews)).toBeUndefined();
  });

  it('leaves Space to a focused task checkbox while revising', async () => {
    await openWith({ '4A': 'Even' });
    button('Revise').click();
    const box = document.createElement('input');
    box.type = 'checkbox';
    $('.oc-notes__recall').append(box);
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    box.dispatchEvent(space);
    expect(space.defaultPrevented).toBe(false);
  });

  it('ends editing on Escape with the text saved, and closes only on the next one', async () => {
    await openWith({ '4A': 'Even' });
    button('Edit note').click();
    await vi.waitFor(() => {
      expect(document.activeElement?.tagName).toBe('TEXTAREA');
    });
    const area = document.activeElement as HTMLTextAreaElement;
    area.value = 'Even and over 2';
    area.dispatchEvent(new Event('input'));
    press('Escape');
    expect(document.querySelector('.oc-sheet[data-oc-sheet]')).not.toBeNull();
    await vi.waitFor(async () => {
      expect(await stored('note:4A')).toMatchObject({ text: 'Even and over 2', name: 'A. 4A' });
    });
    press('Escape');
    expect(document.querySelector('.oc-sheet[data-oc-sheet]')).toBeNull();
  });

  it('keeps a text typed after an update for the reload, and shows it after the edit', async () => {
    await openWith({ '4A': 'Even' });
    const area = await editFirst();
    // The view is a script of its own, which nobody tells that the extension has left.
    const { id } = fakeBrowser.runtime;
    Object.assign(fakeBrowser.runtime, { id: undefined });
    type(area, 'Even and over 2');
    press('Escape');
    expect($('.oc-note__status').textContent).toBe('Reload the page to save this. The text will be here.');
    expect(document.querySelector<HTMLTextAreaElement>('.oc-notes__row textarea')?.value).toBe('Even and over 2');
    expect(await stored('note:4A')).toMatchObject({ text: 'Even' });
    Object.assign(fakeBrowser.runtime, { id });
    await storeNotesKeptForReload();
    expect(await stored('note:4A')).toMatchObject({ text: 'Even and over 2', name: 'A. 4A' });
  });

  it('keeps a rendered note out of the Tab order and unsaved until it is edited', async () => {
    await openWith({ '4A': 'Even' });
    const area = await editFirst();
    expect(area.tabIndex).toBe(0);
    press('Escape');
    expect(area.tabIndex).toBe(-1);
    expect(await stored('note:4A')).toEqual({ text: 'Even', t: 100, name: 'A. 4A' });
  });

  it('brings back the text from before the edit when a note was cleared in steps', async () => {
    await openWith({ '4A': 'Even and over 2' });
    const area = await editFirst();
    for (const text of ['Even and', 'Ev', '']) {
      type(area, text);
      await new Promise((resolve) => setTimeout(resolve, 380));
    }
    press('Escape');
    expect(await stored('note:4A')).toBeUndefined();
    button('Undo').click();
    await vi.waitFor(async () => {
      expect(await stored('note:4A')).toMatchObject({ text: 'Even and over 2' });
    });
  });

  it('offers Undo after the sheet closes, and spares a note written since', async () => {
    await openWith({ '4A': 'Even', '1932C': 'Go backwards' });
    button('Delete note').click();
    button('Delete note').click();
    button('Close').click();
    expect(showToast).toHaveBeenCalledOnce();
    const { title, action } = showToast.mock.calls[0]![0];
    expect(title).toBe('2 notes deleted');
    await vi.waitFor(async () => {
      expect(await stored('note:1932C')).toBeUndefined();
    });
    await saveInOtherTab('4A', 'Newer');
    if (action && 'run' in action) action.run();
    await vi.waitFor(async () => {
      expect(await stored('note:1932C')).toMatchObject({ text: 'Go backwards', t: 99 });
    });
    expect(await stored('note:4A')).toMatchObject({ text: 'Newer' });
  });

  it('names the problem of a deleted note', async () => {
    await openWith({ '4A': 'Even' });
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.note('5B')]: { text: 'x', t: 1, name: 'B. Center' } });
    button('Delete note').click();
    button('Delete note').click();
    expect($('.oc-notes__list').textContent).toContain('Note on 5B Center deleted.');
  });

  it('offers no order by rating while ratings are hidden', async () => {
    await openWith({ '4A': 'Even' }, { settings: { ratingDisplay: 'hidden' } });
    expect($('.oc-notes__select').textContent).not.toContain('rating');
  });

  it('clears the search with its own button', async () => {
    await openWith({ '4A': 'Even', '1932C': 'Go backwards' });
    const search = $('.oc-notes__search') as HTMLInputElement;
    expect(button('Clear the search').hidden).toBe(true);
    search.value = 'zzz';
    search.dispatchEvent(new Event('input'));
    button('Clear the search').click();
    expect(search.value).toBe('');
    expect(document.activeElement).toBe(search);
    expect(document.querySelectorAll('.oc-notes__row')).toHaveLength(2);
  });

  it('shows text another tab saved during Revise, in Revise and in the list', async () => {
    await openWith({ '4A': 'Even', '1932C': 'Go backwards' });
    button('Revise').click();
    await saveInOtherTab('1932C', 'Newer idea');
    button('Show note').click();
    await vi.waitFor(() => {
      expect($('.oc-notes__card').querySelector('textarea')?.value).toBe('Newer idea');
    });
    button('All notes').click();
    button('Edit note').click();
    await vi.waitFor(async () => {
      button('Edit note').click();
      await Promise.resolve();
      expect(document.querySelectorAll('.oc-notes__row textarea').length).toBeGreaterThan(0);
    });
    expect($('.oc-notes__list').textContent).not.toContain('Go backwards');
  });

  it('keeps both texts when another tab saves the note that is being edited here', async () => {
    await openWith({ '4A': 'Even' });
    const area = await editFirst();
    type(area, 'Even, over 2');
    await saveInOtherTab('4A', 'Parity');
    press('Escape');
    await vi.waitFor(async () => {
      expect(await stored('note:4A')).toMatchObject({ text: 'Even, over 2\n\n---\n\nParity' });
    });
    expect($('.oc-notes__list').textContent).toContain('Parity');
  });

  it('asks without the tags and the rating, whatever the settings show', async () => {
    const problem = { key: '4A', contestId: 4, index: 'A', name: 'Watermelon', rating: 800, tags: ['parity'] };
    await openWith({ '4A': 'Even' }, { facts: { ...FACTS, problems: [{ ...problem, solvedCount: 1 }] } });
    expect($('.oc-notes__list').textContent).toContain('parity');
    button('Revise').click();
    const card = $('.oc-notes__card');
    expect(card.textContent).toContain('Not reviewed yet');
    expect(card.textContent).not.toContain('parity');
    expect(card.textContent).not.toContain('800');
    expect(card.querySelector('a')?.target).toBe('_blank');
    button('Show note').click();
    expect(card.textContent).toContain('parity');
    expect(card.textContent).not.toContain('Not reviewed yet');
  });

  it('asks a forgotten note again at the end of the session and first in the next one', async () => {
    await openWith({ '4A': 'Even', '1932C': 'Go backwards' });
    const card = (): string => $('.oc-notes__card').textContent;
    button('Revise').click();
    expect(card()).toContain('1932C');
    button('Show note').click();
    await nextTask();
    button('Forgot').click();
    await nextTask();
    expect(card()).toContain('4A');
    button('Show note').click();
    await nextTask();
    press('2');
    await nextTask();
    expect(card()).toContain('1932C');
    button('Show note').click();
    await nextTask();
    button('Got it').click();
    expect(card()).toContain('2 notes reviewed');
    expect(card()).toContain('1 forgotten');
    await vi.waitFor(async () => {
      expect(await stored(STORAGE_KEYS.noteReviews)).toEqual({
        '4A': expect.any(Number) as number,
        '1932C': { at: expect.any(Number) as number, forgot: true },
      });
    });
    done();
    button('Revise').click();
    expect(card()).toContain('1932C');
  });

  it('stores no answer that a page script gives', async () => {
    await openWith({ '4A': 'Even' });
    button('Revise').click();
    button('Show note').click();
    clickFromPageScript(button('Forgot'));
    await nextTask();
    expect(await stored(STORAGE_KEYS.noteReviews)).toEqual({ '4A': expect.any(Number) as number });
    expect(button('Forgot').isConnected).toBe(true);
  });

  it('ends a session after 10 notes and offers the next ones', async () => {
    await openWith(manyNotes(14));
    button('Revise').click();
    const card = (): string => $('.oc-notes__card').textContent;
    expect($('.oc-notes__place').textContent).toBe('1 of 10');
    for (let i = 0; i < 10; i++) {
      button('Show note').click();
      button('Got it').click();
    }
    expect(card()).toContain('10 notes reviewed');
    expect(card()).toContain('4 notes left.');
    button('4 more').click();
    expect($('.oc-notes__place').textContent).toBe('1 of 4');
    for (let i = 0; i < 4; i++) press('ArrowRight');
    expect(card()).toContain('0 notes reviewed');
    done();
    expect($('.oc-notes').hidden).toBe(false);
  });

  it('asks one note at a time, hidden until shown, and stores when it was reviewed', async () => {
    await fakeBrowser.storage.local.set({ [STORAGE_KEYS.noteReviews]: { '4A': 5 } });
    await openWith({ '4A': 'Even', '1932C': 'Go backwards' });
    button('Revise').click();
    const card = $('.oc-notes__card');
    expect(card.textContent).toContain('1932C');
    expect(card.textContent).not.toContain('Go backwards');
    expect(await stored(STORAGE_KEYS.noteReviews)).toEqual({ '4A': 5 });

    button('Show note').click();
    await vi.waitFor(() => {
      expect(card.querySelector('textarea')?.value).toBe('Go backwards');
    });
    await vi.waitFor(async () => {
      expect(await stored(STORAGE_KEYS.noteReviews)).toEqual({ '4A': 5, '1932C': expect.any(Number) as number });
    });

    press('ArrowRight');
    expect(card.textContent).toContain('4A');
    expect(card.textContent).not.toContain('Even');
    press('ArrowLeft');
    expect(card.textContent).toContain('1932C');
  });
});
