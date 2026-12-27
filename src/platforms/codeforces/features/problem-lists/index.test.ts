import { problemLists } from '.';
import { startProblemsetPage } from './problemset-page';

vi.mock('./problemset-page', () => ({ startProblemsetPage: vi.fn(), syncDuplicateTagsWithLook: vi.fn() }));

const waits = (): boolean => document.documentElement.hasAttribute('data-oc-problemset-bar-waits');
const start = async (path: string): Promise<void> => {
  await problemLists.start(new URL(path, 'https://codeforces.com'));
};

describe('the place of the problemset toolbar', () => {
  beforeEach(() => {
    document.body.innerHTML = '<table class="problems"></table>';
  });

  it('is free from the start and until the toolbar is in the page', async () => {
    let seen = false;
    vi.mocked(startProblemsetPage).mockImplementationOnce(() => {
      seen = waits();
      return Promise.resolve();
    });
    const started = start('/problemset');
    expect(waits()).toBe(true);
    await started;
    expect(seen).toBe(true);
    expect(waits()).toBe(false);
  });

  it('is given back when the toolbar fails', async () => {
    vi.mocked(startProblemsetPage).mockRejectedValueOnce(new Error('no toolbar'));
    await expect(start('/problemset')).rejects.toThrow('no toolbar');
    expect(waits()).toBe(false);
  });
});
