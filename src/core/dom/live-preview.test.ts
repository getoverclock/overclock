import { createLivePreview, type PreviewTarget } from './live-preview';

function target(key: string, log: string[]): PreviewTarget {
  return { key, apply: () => log.push(`apply ${key}`), restore: () => log.push(`restore ${key}`) };
}

describe('live preview', () => {
  it('applies each highlighted target once and restores on cancel', () => {
    const log: string[] = [];
    const preview = createLivePreview();
    preview.select(target('a', log));
    preview.select(target('a', log));
    preview.select(target('b', log));
    preview.end();
    expect(log).toEqual(['apply a', 'apply b', 'restore b']);
  });

  it('restores when the highlight moves to a row without a preview', () => {
    const log: string[] = [];
    const preview = createLivePreview();
    preview.select(target('a', log));
    preview.select(null);
    preview.end();
    expect(log).toEqual(['apply a', 'restore a']);
  });

  it('keeps the preview when the target is chosen', () => {
    const log: string[] = [];
    const preview = createLivePreview();
    preview.select(target('a', log));
    preview.commit();
    preview.end();
    expect(log).toEqual(['apply a']);
  });

  it('does nothing when nothing was previewed', () => {
    const log: string[] = [];
    const preview = createLivePreview();
    preview.select(null);
    preview.end();
    expect(log).toEqual([]);
  });
});
