import { fakeBrowser } from 'wxt/testing/fake-browser';

import { onPageEvent } from '@/platforms/codeforces/page-events';
import { MORE_PRACTICE, settingRows, SettingsSections } from '@/platforms/codeforces/settings-ui/settings-sections';
import { DEFAULT_SETTINGS, getSettings, type Settings } from '@/settings/settings';
import { BAR_STYLES, type BarStyle } from '@/themes/bar-styles';
import { HOME_MARKS } from '@/themes/home-marks';

import { commands } from './commands';
import { fitRows } from './row-match';

const withSound: Settings = { ...DEFAULT_SETTINGS, soundEnabled: true };

const commandsFor = (settings: Settings) =>
  commands({ settings, handle: 'me', rating: 1500, problems: [], solved: new Set(), openThemes: () => undefined });

/** The labels of the rows that hold a switch, a choice or a slider, as Customize Overclock and the popup draw them. */
async function drawnSettings(settings: Settings): Promise<string[]> {
  const sections = new SettingsSections(settings, {
    notifications: { isGranted: () => Promise.resolve(true), request: null },
    backup: { openExport: () => undefined, openImport: () => undefined },
    onSaved: () => undefined,
  });
  const body = document.createElement('div');
  body.append(
    ...sections.practiceRows(true),
    sections.toggleRow(MORE_PRACTICE, true),
    ...(await sections.moreSections()),
  );
  return [...body.querySelectorAll('.oc-settings__row')]
    .filter((row) => row.matches('[data-setting]') || row.querySelector('input, .oc-segmented'))
    .filter((row) => !row.hasAttribute('hidden'))
    .map((row) => (row.querySelector('.oc-settings__text') ?? row.querySelector('span'))?.textContent ?? '');
}

describe('settings in the palette (U-25)', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    Object.assign(fakeBrowser.storage.local, { getBytesInUse: () => Promise.resolve(0) });
  });

  it('lists exactly the settings Customize Overclock draws, in its order', async () => {
    for (const settings of [DEFAULT_SETTINGS, withSound])
      expect(settingRows(settings).map((row) => row.label)).toEqual(await drawnSettings(settings));
  });

  it('has a command for every setting', () => {
    const found = new Set(commandsFor(withSound).map((row) => row.setting));
    expect(settingRows(withSound).filter((row) => !found.has(row.key))).toEqual([]);
  });

  it('offers no command that a switched off feature would have to carry out', () => {
    const titles = (off: readonly string[]): readonly string[] =>
      commands({
        settings: DEFAULT_SETTINGS,
        switchedOff: new Set(off),
        handle: 'me',
        rating: 1500,
        problems: [],
        solved: new Set(),
        openThemes: () => undefined,
      }).map(({ title }) => title);
    expect(titles([])).toEqual(expect.arrayContaining(['Problem layout: Desk', 'Notes', 'My practice']));
    const left = titles(['feature:problem-desk', 'feature:notes-view', 'feature:practice-view']);
    expect(left.filter((title) => /^(?:Problem layout|Notes$|My practice)/u.test(title))).toEqual([
      'Problem layout: off',
      'My practice page: off',
      'My practice: last 4 weeks: off',
      'My practice: left open: off',
      'My practice: tries and time: off',
    ]);
    expect(titles(['feature:settings-panel']).filter((title) => title.startsWith('Customize Overclock'))).toEqual([]);
  });

  it('says the state and what Enter does', () => {
    const timer = (practiceTimer: boolean) =>
      commandsFor({ ...DEFAULT_SETTINGS, practiceTimer }).find((row) => row.setting === 'practiceTimer');
    expect(timer(true)).toMatchObject({ title: 'Practice timer: on', sub: 'Turn off' });
    expect(timer(false)).toMatchObject({ title: 'Practice timer: off', sub: 'Turn on' });
  });

  it.each(settingRows(withSound).flatMap((row) => (row.turnedOver ? [[row.key]] : [])))(
    'turns %s over and nothing else',
    async (key) => {
      await fakeBrowser.storage.sync.set({ settings: withSound });
      commandsFor(withSound)
        .find((item) => item.setting === key)
        ?.run?.();
      const changed = settingRows(withSound).find((item) => item.key === key)?.turnedOver;
      expect({ ...withSound, ...changed }).not.toEqual(withSound);
      await vi.waitFor(async () => {
        expect(await getSettings()).toEqual({ ...withSound, ...changed });
      });
    },
  );

  it('opens the panel for the solve chance while numbers do not show, because its switch is off there', () => {
    const opened = vi.fn();
    const stop = onPageEvent('oc-open-settings', opened);
    commandsFor({ ...DEFAULT_SETTINGS, ratingDisplay: 'color' })
      .find((row) => row.setting === 'solveChance')
      ?.run?.();
    stop();
    expect(opened).toHaveBeenCalledOnce();
  });

  it('changes the settings that only a profile or the top bar draws, and lists none of them in Classic', async () => {
    const dark: Settings = { ...DEFAULT_SETTINGS, theme: 'overclock-dark' };
    await fakeBrowser.storage.sync.set({ settings: dark });
    const run = (title: string): void => {
      commandsFor(dark)
        .find((row) => row.title === title)
        ?.run?.();
    };
    run('Profile card: Compact');
    await vi.waitFor(async () => {
      expect((await getSettings()).profileCardVariant).toBe('compact');
    });
    run('Activity colour: Violet');
    await vi.waitFor(async () => {
      expect((await getSettings()).activityColour).toBe('violet');
    });
    const drawnOnly = ['profileCardVariant', 'topBar', 'activityLook', 'activityColour'];
    const inClassic = commandsFor({ ...DEFAULT_SETTINGS, theme: 'classic' });
    expect(inClassic.filter((row) => drawnOnly.includes(row.setting ?? ''))).toEqual([]);
  });

  it('names when the top bar stays in view, keeps its former name for search, and opens its setting', () => {
    const row = commandsFor({ ...DEFAULT_SETTINGS, theme: 'overclock-dark' }).find(
      ({ title }) => title === 'Top bar stays in view: on tall windows',
    );
    expect(row?.aliases).toContain('top bar always in view');
    const opened = vi.fn();
    const stop = onPageEvent('oc-open-settings', opened);
    row?.run?.();
    stop();
    expect(opened).toHaveBeenCalledOnce();
  });

  it('has no command for a top bar style while there is one, and one for each of two', () => {
    const titles = (): string[] =>
      commandsFor({ ...DEFAULT_SETTINGS, theme: 'overclock-dark' })
        .map(({ title }) => title)
        .filter((title) => ['Top bar: Dock', 'Top bar: Second'].includes(title));
    expect(titles()).toEqual([]);
    const styles = BAR_STYLES as unknown as BarStyle[];
    styles.push({ id: 'second', label: 'Second', group: 'compact', bestFor: 'A test', height: 40 });
    expect(titles()).toEqual(['Top bar: Dock', 'Top bar: Second']);
    styles.pop();
  });

  it('finds the home mark by what it is, by the name of each mark, and by its colour', () => {
    const row = commandsFor({ ...DEFAULT_SETTINGS, theme: 'overclock-dark' }).find(({ name }) => name === 'Home logo');
    const words = `${row?.title ?? ''} ${row?.keywords ?? ''}`.toLowerCase();
    for (const word of ['logo', 'wordmark', 'mark', 'colour', ...HOME_MARKS.map((mark) => mark.name)])
      expect(words).toContain(word.toLowerCase());
  });

  it.each([
    ['grid', 'contestsLayout'],
    ['streak', 'practiceStrip'],
    ['upsolve', 'practiceLeftOpen'],
    ['attempts', 'practiceFacts'],
    ['zoom', 'nativeRatingGraph'],
    ['heatmap', 'activityLook'],
    ['color', 'activityColour'],
  ])('finds by the word %s the setting %s', (word, setting) => {
    const row = commandsFor({ ...DEFAULT_SETTINGS, theme: 'overclock-dark' }).find((item) => item.setting === setting);
    expect(`${row?.title ?? ''} ${row?.keywords ?? ''} ${row?.help ?? ''}`.toLowerCase()).toContain(word);
  });

  it.each([
    ['Problem rating', 'ratingDisplay'],
    ['Show solve chance', 'solveChance'],
    ['Reveal after I solve it', 'revealAfterSolve'],
    ['Favourite icon', 'favouriteIcon'],
    ['Zen mode', 'zenMode'],
    ['Check samples before submit', 'samplesBeforeSubmit'],
    ['Practice insights on profiles', 'profilePanel'],
    ['Command palette', 'palette'],
    ['People search in the background', 'peopleSearch'],
    ['Hover cards on links', 'hoverCards'],
    ['User cards on hover', 'userCards'],
    ['Friend marks', 'friendMarks'],
    ['Standings summary card', 'standingsCard'],
    ['Contest time line', 'contestTimeLine'],
    ['Hide ratings during my virtual contests', 'hideRatingsInVirtual'],
    ['Show my rank during a contest', 'showMyRankInContest'],
    ['Ratings on contest problem lists', 'contestRatings'],
    ['Solve counts on contest problem lists', 'contestSolveCounts'],
    ['Live verdict pill', 'liveVerdict'],
    ['Clean mode', 'cleanMode'],
    ['Last visit line on home', 'homeSeenLine'],
    ['Friend pictures', 'friendsPictures'],
    ['Place pictures', 'placePictures'],
    ['Contests page', 'contestsLayout'],
    ['Friends page', 'friendsView'],
    ['Table columns', 'tableColumns'],
    ['Focused sidebar', 'asideBlocks'],
    ['Vivid colors on wide-gamut displays', 'vividColors'],
    ['System notification', 'verdictNotifications'],
    ['Verdict in the tab title', 'verdictInTabTitle'],
    ['Toolbar badge', 'toolbarBadge'],
    ['Verdict animation', 'verdictAnimation'],
    ['Sound effects', 'soundEnabled'],
    ['Submit from VS Code (cph-ng)', 'editorSubmit'],
    ['Labels', 'topBar'],
    ['Stay at the top', 'topBar'],
    ['Tab light', 'topBar'],
    ['Home mark', 'topBar'],
  ])('finds a setting by its former name %s first', (name, setting) => {
    const rows = commandsFor({ ...DEFAULT_SETTINGS, theme: 'overclock-dark' });
    expect(fitRows(rows, name)[0]?.row.setting).toBe(setting);
  });

  it.each(['spot', 'dawn', 'halo', 'limb', 'ember', 'highlight', 'glow'])(
    'finds by the word %s the tab light',
    (word) => {
      const rows = commandsFor({ ...DEFAULT_SETTINGS, theme: 'overclock-dark' });
      const row = rows.find((item) => item.name === 'Light on the current tab');
      expect(`${row?.title ?? ''} ${row?.keywords ?? ''}`.toLowerCase()).toContain(word);
    },
  );

  it('opens the panel at a setting that is no switch', () => {
    const opened = vi.fn();
    const stop = onPageEvent('oc-open-settings', opened);
    document.body.innerHTML =
      '<div class="oc-settings-panel"><div class="oc-settings__row"><span class="oc-settings__text">Save button icon</span><button>Star</button></div></div>';
    commandsFor(DEFAULT_SETTINGS)
      .find((row) => row.setting === 'favouriteIcon')
      ?.run?.();
    stop();
    expect(opened).toHaveBeenCalledOnce();
    expect(document.activeElement?.textContent).toBe('Star');
  });
});
