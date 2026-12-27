import { comesWith, detailOf, packContents, pressOf, summarize } from './pack-words';
import type { PackFacts, PackState } from './picture-packs';

const facts = (version: string, files: number, bytes: number): PackFacts => ({
  version,
  files,
  bytes,
  manifestSha256: version,
});
const PACKS = { places: facts('p2', 225, 6_930_345), logos: facts('l1', 463, 1_019_458) };
const ready = (shown: string): PackState => ({ status: 'ready', received: 1, shown });

describe('the words of the picture packs', () => {
  it('offers what is there with its size', () => {
    const summary = summarize(PACKS, {});
    expect(summary).toMatchObject({ status: 'offer', received: 0, canRemove: false });
    expect(detailOf(summary, false)).toBe('7.9 MB, once. Then also offline.');
    expect(detailOf(summary, true)).toContain('Your browser is set to save data.');
    expect(packContents(PACKS)).toBe('225 photos of places and 463 logos');
    expect(comesWith(PACKS)).toBe('With 224 more and 463 logos. 7.9 MB, once.');
  });

  it('counts only the packs that are not here', () => {
    const summary = summarize(PACKS, {
      places: ready('p2'),
      logos: { status: 'loading', received: 500_000, shown: null },
    });
    expect(detailOf(summary, false)).toBe('0.5 of 1.0 MB');
    expect(pressOf(summary)).toEqual({ label: 'Pause', act: 'pause' });
    expect(summary.canRemove).toBe(true);
  });

  it('names each failure, and goes on where it stopped', () => {
    const summary = summarize(PACKS, {
      places: { status: 'failed', fault: 'full', received: 3_000_000, shown: null },
      logos: { status: 'loading', received: 0, shown: null },
    });
    expect(summary.status).toBe('loading');
    const stopped = summarize(PACKS, { places: { status: 'failed', fault: 'full', received: 3_000_000, shown: null } });
    expect(detailOf(stopped, false)).toBe('There is no room left on the disk.');
    expect(pressOf(stopped)?.label).toBe('Continue');
  });

  it('says that newer pictures exist while the old ones stay', () => {
    const summary = summarize(PACKS, { places: ready('p1'), logos: ready('l1') });
    expect(summary.status).toBe('update');
    expect(detailOf(summary, false)).toBe('Newer pictures are here, at most 6.9 MB.');
    expect(summarize(PACKS, { places: ready('p2'), logos: ready('l1') }).status).toBe('ready');
  });
});
