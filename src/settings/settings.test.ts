import { fakeBrowser } from 'wxt/testing/fake-browser';

import { appearanceMode } from '@/themes/themes';

import { DEFAULT_SETTINGS, getSettings, onSettingsChanged, saveSettings, type Settings } from './settings';

describe('settings', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('returns the defaults when nothing is saved', async () => {
    expect(await getSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('starts a new install in Classic, so the first view shows Codeforces as it is', async () => {
    expect(appearanceMode(await getSettings())).toBe('classic');
  });

  it('checks the stored settings once and not on every read, and gives each reader a copy of its own', async () => {
    await fakeBrowser.storage.sync.set({ settings: { theme: 'nord' } });
    const first = await getSettings();
    const check = vi.spyOn(Object, 'fromEntries');
    const second = await getSettings();
    expect(check).not.toHaveBeenCalled();
    check.mockRestore();
    expect(second).toEqual(first);
    second.topBar = { ...DEFAULT_SETTINGS.topBar };
    second.profileSectionOrder.push('changed by one reader');
    expect(await getSettings()).toEqual(first);
  });

  it('gives an open page what another tab, the popup or an import wrote, although it has read the settings before', async () => {
    await saveSettings({ theme: 'nord' });
    expect((await getSettings()).theme).toBe('nord');
    const heard = vi.fn<(settings: Settings) => void>();
    const stop = onSettingsChanged(heard);
    // Written past saveSettings of this page, as another page of the extension does.
    await fakeBrowser.storage.sync.set({ settings: { theme: 'dracula', hideTags: true, readingWidth: 'no width' } });
    expect(await getSettings()).toMatchObject({ theme: 'dracula', hideTags: true, readingWidth: 'comfortable' });
    expect(heard).toHaveBeenLastCalledWith(expect.objectContaining({ theme: 'dracula', hideTags: true }));
    await fakeBrowser.storage.sync.remove('settings');
    expect((await getSettings()).theme).toBe(DEFAULT_SETTINGS.theme);
    stop();
  });

  it('checks the stored settings anew in the first page after an update', async () => {
    await fakeBrowser.storage.sync.set({ settings: { theme: 'modern' } });
    await getSettings();
    // A page keeps its copy in the module, and an updated extension runs only in pages that load it anew.
    vi.resetModules();
    const updated = await import('./settings');
    const check = vi.spyOn(Object, 'fromEntries');
    expect((await updated.getSettings()).theme).toBe('overclock-light');
    expect(check).toHaveBeenCalled();
    check.mockRestore();
  });

  it('merges a patch into the saved settings', async () => {
    await saveSettings({ theme: 'overclock-dark' });
    await saveSettings({ hideTags: true });
    expect(await getSettings()).toMatchObject({
      theme: 'overclock-dark',
      hideTags: true,
      ratingDisplay: 'shown',
      solveChance: false,
    });
  });

  it('fills fields added after the settings were saved', async () => {
    await fakeBrowser.storage.sync.set({ settings: { theme: 'nord' } });
    expect((await getSettings()).debrief).toBe(true);
  });

  it('reads the old hide rating switch as a rating mode, and lets a saved mode win over it', async () => {
    await fakeBrowser.storage.sync.set({ settings: { hideRating: true } });
    expect((await getSettings()).ratingDisplay).toBe('hidden');
    await saveSettings({ hideTags: true });
    expect((await getSettings()).ratingDisplay).toBe('hidden');
    expect((await fakeBrowser.storage.sync.get('settings')).settings).not.toHaveProperty('hideRating');
    fakeBrowser.reset();
    await fakeBrowser.storage.sync.set({ settings: { hideRating: false } });
    expect((await getSettings()).ratingDisplay).toBe('shown');
    fakeBrowser.reset();
    await fakeBrowser.storage.sync.set({ settings: { hideRating: true, ratingDisplay: 'color' } });
    expect((await getSettings()).ratingDisplay).toBe('color');
    fakeBrowser.reset();
    await fakeBrowser.storage.sync.set({ settings: { ratingDisplay: 'blurred' } });
    expect((await getSettings()).ratingDisplay).toBe('shown');
  });

  it('shows the Focused aside unless the user asked for every aside box', async () => {
    expect((await getSettings()).asideBlocks).toBe('focused');
    await saveSettings({ asideBlocks: 'all' });
    expect((await getSettings()).asideBlocks).toBe('all');
    await fakeBrowser.storage.sync.set({ settings: { asideBlocks: 'some' } });
    expect((await getSettings()).asideBlocks).toBe('focused');
  });

  it('reads a sound pack that does not exist as the default pack and keeps the volume inside 0 to 1', async () => {
    await fakeBrowser.storage.sync.set({ settings: { soundPack: 'old-pack', soundVolume: 50 } });
    expect(await getSettings()).toMatchObject({ soundPack: 'soft', soundVolume: 1 });
    await fakeBrowser.storage.sync.set({ settings: { soundPack: 'toString', soundVolume: -0.5 } });
    expect(await getSettings()).toMatchObject({ soundPack: 'soft', soundVolume: 0 });
  });

  it('keeps saved profile section choices and starts with none', async () => {
    expect((await getSettings()).profileSections).toEqual({});
    await fakeBrowser.storage.sync.set({ settings: { collapsed: { contests: true }, profileCard: false } });
    expect((await getSettings()).profileSections).toEqual({});
    await saveSettings({ profileSections: { topics: true, solved: false } });
    expect((await getSettings()).profileSections).toEqual({ topics: true, solved: false });
  });

  it('reads a profile card or a view of the graph that does not exist as the default one', async () => {
    expect(await getSettings()).toMatchObject({ profileCardVariant: 'standard', ratingGraphView: 'all' });
    await saveSettings({ profileCardVariant: 'player', ratingGraphView: 'recent' });
    expect(await getSettings()).toMatchObject({ profileCardVariant: 'player', ratingGraphView: 'recent' });
    for (const [card, graph] of [
      ['bento', 'form'],
      ['toString', 'steps'],
      [true, null],
    ]) {
      await fakeBrowser.storage.sync.set({
        settings: { profileCard: true, profileCardVariant: card, ratingGraphView: graph },
      });
      expect(await getSettings()).toMatchObject({ profileCardVariant: 'standard', ratingGraphView: 'all' });
    }
  });

  it.each([
    ['bands', 'all', false],
    ['compact', 'all', false],
    ['milestones', 'all', false],
    ['form', 'recent', false],
    ['original', 'all', true],
  ])('gives a saved graph style %s the view %s, Codeforces own graph %s', async (style, view, native) => {
    await fakeBrowser.storage.sync.set({ settings: { ratingGraphStyle: style } });
    expect(await getSettings()).toMatchObject({ ratingGraphView: view, nativeRatingGraph: native });
    await saveSettings({ hideTags: true });
    const { settings } = await fakeBrowser.storage.sync.get<{ settings: object }>('settings');
    expect(settings).toMatchObject({ ratingGraphView: view, nativeRatingGraph: native });
    expect(settings).not.toHaveProperty('ratingGraphStyle');
  });

  it('follows a graph style that a browser on an older version syncs, until a new choice is saved', async () => {
    const heard: unknown[] = [];
    await getSettings();
    onSettingsChanged(({ ratingGraphView, nativeRatingGraph }) => heard.push([ratingGraphView, nativeRatingGraph]));
    await fakeBrowser.storage.sync.set({ settings: { ratingGraphStyle: 'form' } });
    await vi.waitFor(() => {
      expect(heard.at(-1)).toEqual(['recent', false]);
    });
    await saveSettings({ ratingGraphView: 'all' });
    const { settings } = await fakeBrowser.storage.sync.get<{ settings: object }>('settings');
    await fakeBrowser.storage.sync.set({ settings: { ...settings, ratingGraphStyle: 'original' } });
    expect(await getSettings()).toMatchObject({ ratingGraphView: 'all', nativeRatingGraph: false });
  });

  it('reads an activity look or colour that does not exist as the default one', async () => {
    await saveSettings({ activityColour: 'violet' });
    expect(await getSettings()).toMatchObject({ activityLook: 'boxes', activityColour: 'violet' });
    for (const [activityLook, activityColour] of [
      ['spirals', 'gold'],
      ['toString', '#ff0000'],
      [null, 4],
    ]) {
      await fakeBrowser.storage.sync.set({ settings: { activityLook, activityColour } });
      expect(await getSettings()).toMatchObject({ activityLook: 'boxes', activityColour: 'green' });
    }
  });

  it('keeps each section id of the profile order once and drops what is no id', async () => {
    expect((await getSettings()).profileSectionOrder).toEqual([]);
    await fakeBrowser.storage.sync.set({ settings: { profileSectionOrder: ['solved', 4, 'rating', null, 'solved'] } });
    expect((await getSettings()).profileSectionOrder).toEqual(['solved', 'rating']);
    await fakeBrowser.storage.sync.set({ settings: { profileSectionOrder: 'solved' } });
    expect((await getSettings()).profileSectionOrder).toEqual([]);
  });

  it('keeps the star as the favourite icon unless the user picked the bookmark', async () => {
    expect((await getSettings()).favouriteIcon).toBe('star');
    await saveSettings({ favouriteIcon: 'bookmark' });
    expect((await getSettings()).favouriteIcon).toBe('bookmark');
    await fakeBrowser.storage.sync.set({ settings: { favouriteIcon: 'heart' } });
    expect((await getSettings()).favouriteIcon).toBe('star');
  });

  it('draws the contest list as Lineup unless the user picked another layout', async () => {
    expect((await getSettings()).contestsLayout).toBe('lineup');
    await saveSettings({ contestsLayout: 'table' });
    expect((await getSettings()).contestsLayout).toBe('table');
    await saveSettings({ contestsLayout: 'grid' });
    expect((await getSettings()).contestsLayout).toBe('grid');
    await fakeBrowser.storage.sync.set({ settings: { contestsLayout: 'agenda' } });
    expect((await getSettings()).contestsLayout).toBe('lineup');
  });

  it('keeps the choices of the Friends page and drops one it does not know', async () => {
    expect(await getSettings()).toMatchObject({ friendsView: 'grid', friendsGroup: 'none', friendsSort: 'site' });
    await saveSettings({ friendsView: 'list', friendsGroup: 'country', friendsSort: 'seen' });
    expect(await getSettings()).toMatchObject({ friendsView: 'list', friendsGroup: 'country', friendsSort: 'seen' });
    await fakeBrowser.storage.sync.set({ settings: { friendsView: 'x', friendsGroup: 'x', friendsSort: 'x' } });
    expect(await getSettings()).toMatchObject({ friendsView: 'grid', friendsGroup: 'none', friendsSort: 'site' });
  });

  it('draws the problem page as Column unless the user picked a split, and holds its lines to their limits', async () => {
    expect(await getSettings()).toMatchObject({
      problemLayout: 'column',
      problemLastSplit: 'desk',
      problemDeskRatio: null,
      problemBenchRatio: null,
      problemSamplesRatio: null,
    });
    await saveSettings({ problemLayout: 'bench', problemLastSplit: 'bench', problemDeskRatio: 0.4 });
    expect(await getSettings()).toMatchObject({
      problemLayout: 'bench',
      problemLastSplit: 'bench',
      problemDeskRatio: 0.4,
    });
    await fakeBrowser.storage.sync.set({
      settings: {
        problemLayout: 'triple',
        problemLastSplit: 'column',
        problemDeskRatio: 0.01,
        problemBenchRatio: 3,
        problemSamplesRatio: 2,
      },
    });
    expect(await getSettings()).toMatchObject({
      problemLayout: 'column',
      problemLastSplit: 'desk',
      problemDeskRatio: 0.3,
      problemBenchRatio: 0.6,
      problemSamplesRatio: 0.85,
    });
  });

  it('reads comfortable unless the user saved the narrow reading width', async () => {
    expect((await getSettings()).readingWidth).toBe('comfortable');
    await saveSettings({ readingWidth: 'narrow' });
    expect((await getSettings()).readingWidth).toBe('narrow');
    await fakeBrowser.storage.sync.set({ settings: { readingWidth: 'wide' } });
    expect((await getSettings()).readingWidth).toBe('comfortable');
  });

  it('drops stored fields of the wrong type or an unknown key and keeps every valid one', async () => {
    await fakeBrowser.storage.sync.set({
      settings: {
        soundGroups: null,
        navTabs: 5,
        notASetting: true,
        minRating: '1200',
        hideTags: true,
        zenItems: { timer: 'off', submitStrip: false },
        profileSections: { topics: true, solved: 'no' },
        problemPeekWidth: 420,
        failedTestWidth: '300',
      },
    });
    const settings = await getSettings();
    expect(settings).toEqual({
      ...DEFAULT_SETTINGS,
      hideTags: true,
      zenItems: { ...DEFAULT_SETTINGS.zenItems, submitStrip: false },
      profileSections: { topics: true },
      problemPeekWidth: 420,
    });
    expect(settings).not.toHaveProperty('notASetting');
  });

  it('drops the choices of parts that no longer exist', async () => {
    await fakeBrowser.storage.sync.set({ settings: { compare: false, labs: { edge: true }, hideTags: true } });
    expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, hideTags: true });
  });

  it('reads valid saved settings back unchanged', async () => {
    const saved = {
      ...DEFAULT_SETTINGS,
      theme: 'nord',
      navTabs: { order: ['/gyms', '/blog'], hidden: ['/edu'] },
      soundPack: 'retro',
      soundGroups: {
        verdicts: false,
        contest: false,
        actions: true,
        navigation: true,
        hover: true,
        voice: false,
        ambience: true,
      },
      failedTestWidth: 512,
    };
    await fakeBrowser.storage.sync.set({ settings: saved });
    expect(await getSettings()).toEqual(saved);
  });

  it('loads sound settings saved before profiles: the pack id stays, and new groups take their defaults', async () => {
    await fakeBrowser.storage.sync.set({
      settings: { soundPack: 'glass', soundGroups: { verdicts: false, actions: true, navigation: false, hover: true } },
    });
    expect(await getSettings()).toMatchObject({
      soundPack: 'glass',
      soundGroups: {
        verdicts: false,
        contest: true,
        actions: true,
        navigation: false,
        hover: true,
        voice: true,
        ambience: false,
      },
    });
  });

  it('stores only checked values for known keys when a patch is saved over broken stored ones', async () => {
    await fakeBrowser.storage.sync.set({ settings: { soundGroups: null } });
    await saveSettings({ navTabs: 5 as unknown as Settings['navTabs'], hideTags: true });
    const { settings } = await fakeBrowser.storage.sync.get('settings');
    expect(settings).toEqual({ ...DEFAULT_SETTINGS, hideTags: true });
  });

  it('keeps the values a newer version saved under known keys when it saves another setting', async () => {
    const newer = {
      theme: 'aurora',
      lightTheme: 'dawn',
      contestsLayout: 'timeline',
      problemLayout: 'triple',
      soundPack: 'glass',
      ratingDisplay: 'faded',
    };
    await fakeBrowser.storage.sync.set({ settings: newer });
    const saved = await saveSettings({ lastLanguage: '54' });
    expect(saved.contestsLayout).toBe(DEFAULT_SETTINGS.contestsLayout);
    expect((await fakeBrowser.storage.sync.get('settings')).settings).toMatchObject({ ...newer, lastLanguage: '54' });
    await saveSettings({ contestsLayout: 'grid' });
    expect((await fakeBrowser.storage.sync.get('settings')).settings).toMatchObject({
      ...newer,
      contestsLayout: 'grid',
    });
  });

  it('keeps stored keys a newer version added when it saves, and never returns them to readers', async () => {
    const zenItemsOfANewerVersion = { ...DEFAULT_SETTINGS.zenItems, zenClock: true };
    await fakeBrowser.storage.sync.set({ settings: { focusTimerMinutes: 25, zenItems: zenItemsOfANewerVersion } });
    await saveSettings({ hideTags: true, notASetting: 1 } as Partial<Settings>);
    const { settings } = await fakeBrowser.storage.sync.get('settings');
    expect(settings).toEqual({
      ...DEFAULT_SETTINGS,
      hideTags: true,
      focusTimerMinutes: 25,
      zenItems: zenItemsOfANewerVersion,
    });
    expect(await getSettings()).toEqual({ ...DEFAULT_SETTINGS, hideTags: true });
  });

  it('notifies listeners with complete settings', async () => {
    const listener = vi.fn();
    const stop = onSettingsChanged(listener);
    await saveSettings({ theme: 'overclock-light' });
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ theme: 'overclock-light', palette: true }));
    stop();
  });

  it.each([
    ['modern', 'overclock-light'],
    ['dark', 'overclock-dark'],
    ['serika-dark', 'lamplight'],
    ['lava', 'lava'],
    ['classic', 'classic'],
    ['auto', 'auto'],
    ['a-theme-that-was-removed', 'classic'],
  ])('reads the theme saved as %s as %s', async (saved, expected) => {
    await fakeBrowser.storage.sync.set({ settings: { theme: saved } });
    expect((await getSettings()).theme).toBe(expected);
  });

  it('keeps the Match system choices to a light and a dark palette theme', async () => {
    await fakeBrowser.storage.sync.set({ settings: { lightTheme: 'overclock-dark', darkTheme: 'dark' } });
    expect(await getSettings()).toMatchObject({ lightTheme: 'overclock-light', darkTheme: 'overclock-dark' });
  });
});
