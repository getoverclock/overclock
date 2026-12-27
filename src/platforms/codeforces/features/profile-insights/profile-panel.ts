import { browser } from 'wxt/browser';

import { type Children, el } from '@/core/dom/create-element';
import { whenDocumentReady } from '@/core/dom/document-ready';
import { byUser } from '@/core/dom/user-gesture';
import { isExtensionGone } from '@/core/features/extension-context';
import { timeAgo } from '@/core/format/time';
import { prepareModel, type ProfileData } from '@/platforms/codeforces/analytics/skill-model';
import {
  getContestInfo,
  getProblemset,
  getRatingHistory,
  getUserSummary,
  peekContestInfo,
  peekContestProblems,
} from '@/platforms/codeforces/api/queries';
import {
  applyProfileLayout,
  readProfileLayoutCopy,
  rememberProfileLayout,
} from '@/platforms/codeforces/profile-layout';
import {
  isProfileSectionOn,
  orderedSections,
  type ProfileSection,
  type ProfileSectionId,
  profileSectionLabel,
  profileSectionsFor,
  type ProfileView,
  switchSection,
} from '@/platforms/codeforces/profile-sections';
import { currentHandle } from '@/platforms/codeforces/session';
import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import type { ProblemProgress, SubmissionSummary } from '@/platforms/codeforces/submission-summary';
import { attachHoverTooltip } from '@/platforms/codeforces/ui/hover-tooltip';
import { getSettings, onSettingsChanged, saveSettings, type Settings } from '@/settings/settings';

import { compareSection, compareSubtitle } from './compare-section';
import { contestLegend, CONTESTS_SHOWN, contestsNote, contestsSection, contestSubtitle } from './contests-section';
import { type CustomizeSheet, customizeSheet } from './customize-sheet';
import { chevronIcon, refreshIcon } from './icons';
import { type DataSource, isInRatingRange, type ProfilePanel, type ProfileUiState, solvedByMe } from './panel-state';
import { errorMessage, loadError, sectionSkeleton, titleRow } from './panel-widgets';
import { practiceSection, practiceSubtitle } from './practice-section';
import { nothingSolved, ratingSection } from './rating-chart';
import { contestNamesOnPage, isWithoutSubmissionsOnPage, roomStyle } from './section-room';
import { toStoredAbility } from './stored-ability';
import { strengthsSection } from './strengths-section';
import { showMineSwitch, toolbar, unratedSwitch } from './toolbar';
import { topicsSection } from './topics-section';
import { upsolveSection } from './upsolve-section';

const SECTION_NEEDS: Readonly<Partial<Record<ProfileSectionId, readonly DataSource[]>>> = {
  contests: ['sum', 'hist', 'ps'],
  upsolve: ['sum'],
  solved: ['sum', 'hist', 'myHist'],
  practice: ['sum', 'hist', 'ps'],
  topics: ['sum', 'hist'],
  compare: ['sum', 'me', 'myHist', 'ps'],
  strengths: ['sum', 'hist', 'ps', 'contests'],
};

/** The sources a section says nothing true without. The other ones it reads only add to it. */
const SECTION_CANNOT_DO_WITHOUT: Readonly<Partial<Record<ProfileSectionId, readonly DataSource[]>>> = {
  contests: ['hist'],
  practice: ['ps'],
  compare: ['me', 'myHist'],
  strengths: ['hist', 'ps', 'contests'],
};

const DID_NOT_LOAD: Readonly<Record<DataSource, string>> = {
  sum: 'Submissions did not load',
  hist: 'The rated contests did not load',
  myHist: 'Your rating did not load',
  ps: 'The problem list did not load',
  contests: 'The contest list did not load',
  me: 'Your submissions did not load',
};

/** What the loader already started; a source is requested once per page, again only on Reload. */
interface LoaderState {
  readonly requested: Set<DataSource>;
  force: boolean;
  abilitySaved: boolean;
  readonly contestNames: readonly string[] | null;
  /** The page itself shows that the person never submitted. */
  readonly isEmpty: boolean;
}

/** The nodes of the bar under the sections. They stay on the page across renders, so focus and the popover stay. */
interface PanelBar {
  readonly sectionsOn: HTMLElement;
  readonly sectionsOff: HTMLElement;
  readonly more: HTMLButtonElement;
  readonly reload: HTMLButtonElement;
}

/** The sources a section reads on this profile. */
function sourcesOf(panel: ProfilePanel, id: ProfileSectionId): DataSource[] {
  const otherProfileSignedIn = !panel.viewingSelf && !!panel.signedInHandle;
  const needs = SECTION_NEEDS[id] ?? [];
  return [...needs, ...(id === 'solved' && panel.ui.showMine ? (['me'] as const) : [])].filter(
    (source) => (source !== 'myHist' && source !== 'me') || otherProfileSignedIn,
  );
}

function isSettled(data: ProfileData, source: DataSource): boolean {
  if (source === 'myHist') return data.myHist !== undefined;
  return (data[source] ?? null) !== null || !!data.errors[source];
}

async function readStored(contestIds: readonly number[]): Promise<ProfileData['stored']> {
  const [contests, problems] = await Promise.all([
    peekContestInfo().catch(() => null),
    peekContestProblems(contestIds).catch(() => new Map<number, never>()),
  ]);
  return { contests: contests?.value ?? null, problems };
}

async function fetchSource(panel: ProfilePanel, source: DataSource, force: boolean): Promise<void> {
  const { data, handle } = panel;
  try {
    if (source === 'sum') {
      const result = await getUserSummary(handle, { force });
      data.sum = result.value;
      data.sumAt = result.at;
    } else if (source === 'hist') {
      const history = (await getRatingHistory(handle, { force })).value;
      data.stored = await readStored(history.slice(-CONTESTS_SHOWN.all).map((round) => round.contestId));
      data.hist = history;
    } else if (source === 'myHist') data.myHist = (await getRatingHistory(panel.signedInHandle)).value;
    else if (source === 'ps') data.ps = (await getProblemset()).value;
    else if (source === 'contests') data.contests = (await getContestInfo()).value;
    else data.me = (await getUserSummary(panel.signedInHandle, { force })).value;
    data.errors[source] = null;
  } catch (error) {
    if (source === 'myHist') data.myHist = null;
    data.errors[source] = errorMessage(error);
  }
}

/** Saves the fitted ability on the user's own profile, for the solve chances on other pages. */
function saveAbility(panel: ProfilePanel): void {
  const model = prepareModel({ handle: panel.handle, viewingSelf: panel.viewingSelf, D: panel.data });
  if (!model || model.traj.length < 3 || isExtensionGone()) return;
  void browser.storage.local.set({ [STORAGE_KEYS.ability(panel.handle)]: toStoredAbility(model, Date.now()) });
}

function loadMissing(panel: ProfilePanel, loader: LoaderState, sources: ReadonlySet<DataSource>): void {
  const force = loader.force;
  loader.force = false;
  for (const source of sources) {
    if (loader.requested.has(source)) continue;
    loader.requested.add(source);
    void fetchSource(panel, source, force).then(() => {
      panel.render();
      const { data } = panel;
      if (!panel.viewingSelf || loader.abilitySaved || !data.sum || !data.hist || !data.ps || !data.contests) return;
      loader.abilitySaved = true;
      saveAbility(panel);
    });
  }
}

/** Title, note, controls and body of one section whose data is in. */
interface SectionContent {
  readonly title?: string;
  readonly note: Children;
  readonly end: Children;
  readonly body: Children;
}

function sectionContent(panel: ProfilePanel, id: ProfileSectionId, summary: SubmissionSummary): SectionContent {
  const { settings, data } = panel;
  const failed = (SECTION_CANNOT_DO_WITHOUT[id] ?? []).filter(
    (source) => sourcesOf(panel, id).includes(source) && data.errors[source],
  );
  const [first] = failed;
  if (first) {
    const retry = (): void => {
      panel.loadAgain(failed);
    };
    const body = loadError(DID_NOT_LOAD[first], data.errors[first] ?? '', { focusKey: `retry-${id}`, retry });
    return { note: null, end: null, body };
  }
  const mine = solvedByMe(panel);
  const solvedInRange = (): ProblemProgress[] =>
    summary.problems.filter((p) => p.solvedAt && isInRatingRange(settings, p, mine.has(p.key)));
  const attemptedInRange = (): ProblemProgress[] =>
    summary.problems.filter((p) => !p.solvedAt && isInRatingRange(settings, p, mine.has(p.key)));
  switch (id) {
    case 'contests':
      if (!summary.problems.length && !panel.data.hist?.length)
        return { note: null, end: null, body: contestsSection(panel) };
      return { note: contestSubtitle(panel), end: contestLegend(), body: contestsSection(panel) };
    case 'upsolve': {
      const tried = attemptedInRange();
      const note = summary.problems.length ? `${tried.length} tried, never accepted` : null;
      return { note, end: null, body: upsolveSection(panel, tried) };
    }
    case 'solved':
      if (!summary.problems.length) return { note: null, end: null, body: nothingSolved(panel) };
      return {
        note: null,
        end: [...toolbar(panel), unratedSwitch(panel), showMineSwitch(panel)],
        body: [
          panel.ui.showMine && data.errors.me
            ? loadError(DID_NOT_LOAD.me, data.errors.me, {
                focusKey: 'retry-mine',
                isLine: true,
                retry: () => {
                  panel.loadAgain(['me']);
                },
              })
            : null,
          ratingSection(panel, solvedInRange(), attemptedInRange(), !!panel.ui.showMine),
        ].flat(),
      };
    case 'topics':
      return { end: null, ...topicsSection(panel) };
    case 'compare':
      return {
        title: `Solved by ${panel.handle}, not by you`,
        note: compareSubtitle(panel),
        end: null,
        body: compareSection(panel),
      };
    case 'practice':
      return { note: practiceSubtitle(panel), end: null, body: practiceSection(panel) };
    case 'strengths':
      return { note: 'from rated contests', end: null, body: strengthsSection(panel) };
    default:
      return { note: null, end: null, body: null };
  }
}

/** The parts of a title row that need no data, so it wraps as it will once the data is in. */
const loadingTitle = (panel: ProfilePanel, id: ProfileSectionId): Omit<SectionContent, 'body'> =>
  id === 'contests' ? { note: contestsNote(panel), end: contestLegend() } : { note: null, end: null };

/** How a list of sections is drawn. */
interface SectionsStyle {
  /** The sections wait under More insights, offer their way to the page and keep no room, because the page ends there. */
  readonly off: boolean;
  /** The rated contests that the page itself names, or `null`. */
  readonly contestNames: readonly string[] | null;
  readonly isEmpty: boolean;
}

function drawSection(
  panel: ProfilePanel,
  section: ProfileSection,
  style: SectionsStyle,
  isPaired: boolean,
): HTMLElement {
  const { off, contestNames, isEmpty } = style;
  const id = section.id as ProfileSectionId;
  const label = profileSectionLabel(section, panel.viewingSelf);
  const showButton = off
    ? el(
        'button',
        {
          type: 'button',
          class: 'oc-button oc-button--ghost oc-button--xs',
          'data-focus-key': `show-${id}`,
          onclick: byUser(() => void panel.save(switchSection(panel.settings, id, true))),
        },
        'Show on profile',
      )
    : null;
  const summary = panel.data.sum;
  const ready = summary !== null && sourcesOf(panel, id).every((source) => isSettled(panel.data, source));
  const content: SectionContent = ready
    ? sectionContent(panel, id, summary)
    : { ...(isEmpty ? { note: null, end: null } : loadingTitle(panel, id)), body: sectionSkeleton() };
  return el(
    'section',
    {
      class: 'oc-part',
      'data-sec': id,
      id: `oc-sec-${id}`,
      'aria-label': label,
      'data-held': !off,
      'data-loading': !ready,
      'data-nothing-yet': isEmpty,
      style:
        off && ready
          ? null
          : roomStyle(id, {
              handle: panel.handle,
              viewingSelf: panel.viewingSelf,
              contests: contestNames,
              isPaired,
              isEmpty,
            }),
    },
    [titleRow(content.title ?? label, content.note, [content.end, showButton]), content.body],
  );
}

/** The section nodes in page order; the contest tracker and the upsolve queue share one row when both are drawn. */
function drawSections(panel: ProfilePanel, sections: readonly ProfileSection[], style: SectionsStyle): HTMLElement[] {
  const nodes: HTMLElement[] = [];
  const isPair = sections.some(({ id }, i) => id === 'upsolve' && sections[i - 1]?.id === 'contests');
  for (const section of sections) {
    const node = drawSection(panel, section, style, isPair);
    const previous = nodes.at(-1);
    if (section.id === 'upsolve' && previous?.dataset.sec === 'contests') {
      nodes[nodes.length - 1] = el('div', { class: 'oc-pi-pair' }, [previous, node]);
    } else nodes.push(node);
  }
  return nodes;
}

function sumError(panel: ProfilePanel, error: string): HTMLElement {
  return loadError(DID_NOT_LOAD.sum, error, {
    focusKey: 'panel-retry',
    retry: () => {
      panel.reload();
    },
  });
}

function profileView(panel: ProfilePanel): ProfileView {
  return {
    viewingSelf: panel.viewingSelf,
    signedIn: !!panel.signedInHandle,
    skinned: !!document.documentElement.dataset.ocDs,
  };
}

function renderPanel(panel: ProfilePanel, bar: PanelBar, loader: LoaderState): void {
  const { root, data, settings, ui } = panel;
  const { contestNames, isEmpty } = loader;
  const focused = document.activeElement;
  const focusKey =
    focused instanceof HTMLElement && (bar.sectionsOn.contains(focused) || bar.sectionsOff.contains(focused))
      ? focused.dataset.focusKey
      : undefined;
  const scrollKeep = window.scrollY;
  const view = profileView(panel);
  const isOn = (section: ProfileSection): boolean => isProfileSectionOn(settings, section.id as ProfileSectionId);
  const on = orderedSections(view, settings).filter((section) => !section.codeforcesBlock && isOn(section));
  const off = profileSectionsFor(view).filter((section) => !section.codeforcesBlock && !isOn(section));
  const moreOpen = !!ui.moreOpen && off.length > 0;
  const drawn = moreOpen ? [...on, ...off] : on;
  const error = data.errors.sum;
  bar.sectionsOn.replaceChildren(
    ...(error && on.length ? [sumError(panel, error)] : drawSections(panel, on, { off: false, contestNames, isEmpty })),
  );
  bar.sectionsOff.replaceChildren(
    ...(moreOpen && !error ? drawSections(panel, off, { off: true, contestNames, isEmpty }) : []),
  );
  bar.more.hidden = off.length === 0;
  bar.more.setAttribute('aria-expanded', moreOpen ? 'true' : 'false');
  bar.more.replaceChildren(
    chevronIcon(moreOpen),
    'More insights',
    el('span', { class: 'oc-faint' }, `${off.length} ${off.length === 1 ? 'section' : 'sections'}`),
  );
  bar.reload.dataset.tip = data.sumAt
    ? `Reload from Codeforces, updated ${timeAgo(data.sumAt)}`
    : 'Reload from Codeforces';
  loadMissing(panel, loader, new Set(drawn.flatMap((section) => sourcesOf(panel, section.id as ProfileSectionId))));
  if (focusKey) root.querySelector<HTMLElement>(`[data-focus-key="${focusKey}"]`)?.focus({ preventScroll: true });
  window.scrollTo({ top: scrollKeep });
}

/** Development builds only: a tab whose order is pinned with `#oc-po` keeps that order over the saved one. */
function withPinnedOrder(settings: Settings): Settings {
  if (!import.meta.env.DEV || !sessionStorage.getItem('oc-dev-oc-po')) return settings;
  return { ...settings, profileSectionOrder: readProfileLayoutCopy().order };
}

/** The section the address links to with `#oc-sec-<id>`. Any other hash, valid or not, links to none. */
function linkedSection(): HTMLElement | null {
  if (!location.hash.startsWith('#oc-')) return null;
  try {
    // A hash can hold anything, and a selector made from it can throw.
    // eslint-disable-next-line unicorn/prefer-query-selector
    return document.getElementById(decodeURIComponent(location.hash.slice(1)));
  } catch {
    return null;
  }
}

const GRAPH_SCRIPT = ':has(> #usersRatingGraphPlaceholder) + script';
const ACTIVITY_FRAME = '#pageContent > ._UserActivityFrame_frame';

/** Matches once the first Codeforces block that a section can sit above is parsed, with the script that belongs to it. */
export const FIRST_BLOCK_PARSED = `${GRAPH_SCRIPT}, ${ACTIVITY_FRAME} ~ script + *`;

/** Puts the panel under the profile's last Codeforces block. */
function insertPanel(root: HTMLElement): void {
  const anchor =
    document.querySelector(ACTIVITY_FRAME) ??
    document.querySelector('#usersRatingGraphPlaceholder')?.closest('.roundbox') ??
    document.querySelector('#pageContent .userbox')?.closest('.roundbox');
  if (anchor) anchor.after(root);
  else document.querySelector('#pageContent')?.append(root);
}

/**
 * Puts the panel into a page that is still loading, never between a Codeforces block and its script, because the
 * profile card finds the script by that. The saved order places the sections, so the later move shows nowhere.
 */
function insertPanelEarly(root: HTMLElement): void {
  const script = document.querySelector(GRAPH_SCRIPT);
  if (script) script.after(root);
  else document.querySelector(ACTIVITY_FRAME)?.before(root);
  if (!root.isConnected) document.querySelector('#pageContent')?.append(root);
  void whenDocumentReady().then(() => {
    insertPanel(root);
  });
}

/** Adds Overclock's profile sections under the profile's activity box, unless the panel is switched off. */
export async function mountProfilePanel(handle: string, ui: ProfileUiState): Promise<void> {
  const initialSettings = withPinnedOrder(await getSettings());
  if (!initialSettings.profilePanel) return;
  const signedInHandle = currentHandle();
  const data: ProfileData = { sum: null, sumAt: 0, me: null, hist: null, ps: null, contests: null, errors: {} };
  const contestNames = contestNamesOnPage();
  const loader: LoaderState = {
    requested: new Set(),
    force: false,
    abilitySaved: false,
    contestNames,
    isEmpty: isWithoutSubmissionsOnPage(contestNames),
  };
  const root = el('div', { class: 'oc oc-pi', id: 'oc-profile' });
  let writes = 0;
  const follow = (saved: Settings): void => {
    // While writes are on their way this may be the state after an earlier one, and would undo the later ones.
    if (writes) return;
    const next = withPinnedOrder(saved);
    if (JSON.stringify(next) === JSON.stringify(panel.settings)) return;
    panel.settings = next;
    panel.render();
    customize.refresh();
  };
  const panel: ProfilePanel = {
    handle,
    signedInHandle,
    viewingSelf: !!signedInHandle && signedInHandle.toLowerCase() === handle.toLowerCase(),
    data,
    ui,
    root,
    settings: initialSettings,
    render: () => {
      renderPanel(panel, bar, loader);
    },
    save: async (patch) => {
      panel.settings = { ...panel.settings, ...patch };
      if (patch.profileSections || patch.profileSectionOrder) {
        // The rating graph and the activity move in the same frame as the sections drawn below.
        rememberProfileLayout(panel.settings);
        applyProfileLayout(readProfileLayoutCopy());
      }
      panel.render();
      writes += 1;
      let written = false;
      try {
        await saveSettings(patch);
        written = true;
      } catch (error) {
        console.error('[Overclock] profile settings were not saved', error);
      }
      writes -= 1;
      if (written) follow(await getSettings());
    },
    reload: () => {
      Object.assign(data, { sum: null, sumAt: 0, me: null, hist: null, ps: null, contests: null, errors: {} });
      delete data.myHist;
      loader.requested.clear();
      loader.force = true;
      loader.abilitySaved = false;
      panel.render();
    },
    loadAgain: (sources) => {
      for (const source of sources) {
        data.errors[source] = null;
        if (source === 'myHist') delete data.myHist;
        loader.requested.delete(source);
      }
      panel.render();
    },
  };
  const customize: CustomizeSheet = customizeSheet(panel, () => profileView(panel));
  const bar: PanelBar = {
    sectionsOn: el('div', { class: 'oc-pi-sections' }),
    sectionsOff: el('div', { class: 'oc-pi-sections', id: 'oc-pi-more-list' }),
    more: el('button', {
      type: 'button',
      class: 'oc-button oc-button--ghost oc-button--sm oc-pi-bar__more',
      'aria-controls': 'oc-pi-more-list',
      onclick: () => {
        ui.moreOpen = !ui.moreOpen;
        panel.render();
      },
    }),
    reload: el(
      'button',
      {
        type: 'button',
        class: 'oc-button oc-button--ghost oc-button--icon oc-button--xs',
        'aria-label': 'Reload from Codeforces',
        onclick: () => {
          panel.reload();
        },
      },
      refreshIcon(),
    ),
  };
  root.append(
    bar.sectionsOn,
    el('div', { class: 'oc-pi-bar' }, [
      bar.more,
      el('div', { class: 'oc-pi-bar__end' }, [
        bar.reload,
        el(
          'button',
          {
            type: 'button',
            class: 'oc-button oc-button--ghost oc-button--sm oc-pi-bar__customize',
            popovertarget: 'oc-pi-customize',
            'aria-haspopup': 'dialog',
          },
          'Customize profile',
        ),
        customize.element,
      ]),
    ]),
    bar.sectionsOff,
  );
  if (document.readyState === 'loading') insertPanelEarly(root);
  else insertPanel(root);
  attachHoverTooltip(root);
  panel.render();
  linkedSection()?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  onSettingsChanged(follow);
}
