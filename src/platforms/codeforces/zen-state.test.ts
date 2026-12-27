// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';

import {
  applyZenToRoot,
  cacheZen,
  isZenPage,
  pasteBelongsToStrip,
  readCachedZen,
  ZEN_CACHE_KEY,
  zenRootValue,
} from '@/platforms/codeforces/zen-state';
import { DEFAULT_SETTINGS } from '@/settings/settings';

const items = DEFAULT_SETTINGS.zenItems;

describe('Zen state', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-oc-zen');
  });

  it('applies on problem pages only', () => {
    expect(isZenPage('/problemset/problem/4/A')).toBe(true);
    expect(isZenPage('/contest/2294/problem/A')).toBe(true);
    expect(isZenPage('/gym/106905/problem/A')).toBe(true);
    expect(isZenPage('/group/abc/contest/1/problem/B')).toBe(true);
    expect(isZenPage('/problemset')).toBe(false);
    expect(isZenPage('/contest/2294/standings')).toBe(false);
    expect(isZenPage('/problemset/submit')).toBe(false);
  });

  it('names every item that is on in the root value, so a stylesheet tests one with ~=', () => {
    expect(zenRootValue(items)).toBe('on letters timer strip autohide');
    expect(zenRootValue({ ...items, submitStrip: false, ratingAndTags: true, timerWhileReading: true })).toBe(
      'on letters timer timer-reading facts autohide',
    );
  });

  it('keeps the choice in the page storage for the next first paint, and forgets it when Zen turns off', () => {
    expect(readCachedZen()).toBeNull();
    cacheZen({ ...items, ratingAndTags: true });
    expect(readCachedZen()).toEqual({ ...items, ratingAndTags: true });
    cacheZen(null);
    expect(localStorage.getItem(ZEN_CACHE_KEY)).toBeNull();
    expect(readCachedZen()).toBeNull();
  });

  it('fills items missing from an older saved copy and survives a broken one', () => {
    localStorage.setItem(ZEN_CACHE_KEY, JSON.stringify({ submitStrip: false }));
    expect(readCachedZen()).toEqual({ ...items, submitStrip: false });
    localStorage.setItem(ZEN_CACHE_KEY, '{broken');
    expect(readCachedZen()).toBeNull();
  });

  it('sets and removes data-oc-zen on the root and reports a change only once', () => {
    const root = document.documentElement;
    expect(applyZenToRoot(items)).toBe(true);
    expect(root.getAttribute('data-oc-zen')).toBe('on letters timer strip autohide');
    expect(applyZenToRoot(items)).toBe(false);
    expect(applyZenToRoot(null)).toBe(true);
    expect(root.hasAttribute('data-oc-zen')).toBe(false);
  });
});

describe('paste routing to the submit strip', () => {
  const root = document.documentElement;
  const field = (tag: string): HTMLElement => {
    const element = document.createElement(tag);
    document.body.append(element);
    return element;
  };

  beforeEach(() => {
    document.body.replaceChildren();
    root.removeAttribute('data-oc-zen');
  });

  it('takes a paste when Zen shows the strip and no field has the focus', () => {
    applyZenToRoot(items);
    expect(pasteBelongsToStrip(root, null)).toBe(true);
    expect(pasteBelongsToStrip(root, document.body)).toBe(true);
    expect(pasteBelongsToStrip(root, field('button'))).toBe(true);
  });

  it('takes a paste after a Copy button left the focus in a read-only text area', () => {
    applyZenToRoot(items);
    const copied = document.createElement('textarea');
    copied.readOnly = true;
    document.body.append(copied);
    expect(pasteBelongsToStrip(root, copied)).toBe(true);
  });

  it('leaves a paste to the field that has the focus', () => {
    applyZenToRoot(items);
    for (const tag of ['input', 'textarea', 'select']) expect(pasteBelongsToStrip(root, field(tag))).toBe(false);
  });

  it('leaves a paste on a tool of an open note alone, so it cannot replace the solution', () => {
    applyZenToRoot(items);
    const note = field('div');
    note.className = 'oc-note';
    const bold = document.createElement('button');
    note.append(bold);
    expect(pasteBelongsToStrip(root, bold)).toBe(false);
    note.classList.add('oc-note--glance');
    expect(pasteBelongsToStrip(root, bold)).toBe(true);
  });

  it('never takes a paste outside Zen or when the strip is switched off', () => {
    expect(pasteBelongsToStrip(root, null)).toBe(false);
    applyZenToRoot({ ...items, submitStrip: false });
    expect(pasteBelongsToStrip(root, null)).toBe(false);
  });
});
