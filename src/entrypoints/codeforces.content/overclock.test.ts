import { ContentScriptContext } from 'wxt/utils/content-script-context';

const { startFeatures, startSkinAdapters } = vi.hoisted(() => ({ startFeatures: vi.fn(), startSkinAdapters: vi.fn() }));
vi.mock('@/core/features/content-feature', () => ({ startFeatures }));
vi.mock('@/core/features/extension-context', () => ({
  watchExtensionContext: vi.fn(),
  isExtensionGone: () => false,
  onExtensionGone: () => () => undefined,
}));
vi.mock('@/core/availability/page-start', () => ({ flagsOnPage: () => new Set(['adapter:broken']) }));
vi.mock('@/platforms/codeforces/skin/adapters', () => ({
  SKIN_ADAPTERS: [{ name: 'broken' }, { name: 'sound' }],
  startSkinAdapters,
}));
vi.mock('@/platforms/codeforces/problem-rows', () => ({
  startProblemRowsController: () => {
    throw new Error('a changed page');
  },
}));

import { startOverclock } from './overclock';

describe('the start on a page', () => {
  it('goes on past a part that throws, and leaves out an adapter that a remote flag switched off', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubEnv('DEV', false);
    startOverclock(new ContentScriptContext('test'));
    expect(startSkinAdapters).toHaveBeenCalledWith([{ name: 'sound' }]);
    expect(startFeatures).toHaveBeenCalledOnce();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('draws nothing a second time in a page that an older version has drawn', () => {
    startFeatures.mockClear();
    startOverclock(new ContentScriptContext('test'));
    expect(startFeatures).not.toHaveBeenCalled();
  });
});
