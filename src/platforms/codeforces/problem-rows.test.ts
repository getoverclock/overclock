import { fakeBrowser } from 'wxt/testing/fake-browser';

import { saveSettings } from '@/settings/settings';

import { startProblemRowsController } from './problem-rows';

const root = document.documentElement;
const flush = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

beforeEach(() => {
  fakeBrowser.reset();
  localStorage.clear();
  root.dataset.ocDs = 'overclock';
  delete root.dataset.ocProblemRows;
});

describe('the fill of solved and tried rows', () => {
  it('is on from the start, and follows the switch', async () => {
    startProblemRowsController();
    expect(root.dataset.ocProblemRows).toBe('filled');
    await flush();
    await saveSettings({ problemRowColours: false });
    await vi.waitFor(() => {
      expect(root.dataset.ocProblemRows).toBeUndefined();
    });
    expect(localStorage.getItem('oc-problem-rows')).toBe('plain');
  });

  it('is off before extension storage answers when it was off on the last page', () => {
    localStorage.setItem('oc-problem-rows', 'plain');
    startProblemRowsController();
    expect(root.dataset.ocProblemRows).toBeUndefined();
  });

  it('is never on the page in Classic', async () => {
    delete root.dataset.ocDs;
    startProblemRowsController();
    await flush();
    expect(root.dataset.ocProblemRows).toBeUndefined();
    root.dataset.ocDs = 'overclock';
    await flush();
    expect(root.dataset.ocProblemRows).toBe('filled');
  });
});
