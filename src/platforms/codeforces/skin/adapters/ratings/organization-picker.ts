import { el } from '@/core/dom/create-element';
import {
  type Institution,
  type InstitutionDataset,
  loadedInstitutions,
  loadInstitutions,
  loadLoneSpellings,
} from '@/platforms/codeforces/ratings/institution-data';
import {
  type LocationOption,
  locationOptionReader,
  parseLocationOption,
} from '@/platforms/codeforces/ratings/location-options';
import { normalizeOrganizationName, organizationKey } from '@/platforms/codeforces/ratings/organization-names';
import {
  groupMatches,
  type GroupSection,
  groupUnit,
  institutionOfName,
  mergeOrganizationsInSteps,
  namesNoOrganization,
  type OrganizationEntry,
  type OrganizationGroupEntry,
  organizationGroups,
  searchOrganizations,
  searchWithTypingErrors,
  sectionOfGroup,
} from '@/platforms/codeforces/ratings/organizations';
import { ownOrganizationWord } from '@/platforms/codeforces/ratings/own-organization';
import { isSchool } from '@/platforms/codeforces/ratings/schools';
import { lineIcon } from '@/platforms/codeforces/ui/line-icon';
import { organizationTile } from '@/platforms/codeforces/ui/organization-tile';
import { count } from '@/telemetry/count';

import { locationPicker, type Picker, type PickerRow } from './location-picker';
import { type NativeOptions, submitNative } from './native-options';
import {
  anyRow,
  countCell,
  flagByCode,
  formatCount,
  formatPeople,
  groupNameInRow,
  headingRow,
  ownNote,
  placeRow,
  sectionRow,
  smallOrganizationRow,
  TALL_ROW,
} from './picker-rows';
import type { CountedOrganizations } from './place-aside';

const VARIANT_ROW = 32;
const NOTE_ROW = 30;
/** An organization with fewer people over all its spellings is a plain row under the last section. */
const MIN_LISTED_USERS = 10;
/** A company or a university inside its group; a school there needs as many people as any other organization. */
const MIN_GROUPED_USERS = 5;
const MAX_SMALLER_FOUND = 200;
const MAX_CORRECTED = 8;
const SMALLER_STEP_SIZE = 200;
/** An idle period on a quiet page lasts up to 50 ms; working in 4 ms turns lets a click in after at most that. */
const IDLE_TURN_MS = 4;
/** A turn of the counts that the page shows: short enough for a frame, long enough to end within a few turns. */
const COUNT_TURN_MS = 8;
const CHEVRON = ['m9 6 6 6-6 6'];

/** The sections of the opened list, with the number of their largest groups that show before "Show all". */
const SECTIONS: readonly { readonly id: GroupSection; readonly heading: string; readonly largest: number }[] = [
  { id: 'universities', heading: 'Universities', largest: 3 },
  { id: 'companies', heading: 'Companies', largest: 3 },
  { id: 'schools', heading: 'Schools and olympiads', largest: 3 },
];
const ALL_SECTIONS = 'all';
const FILTERS = [
  { value: ALL_SECTIONS, label: 'All' },
  { value: 'universities', label: 'Universities' },
  { value: 'companies', label: 'Companies' },
  { value: 'schools', label: 'Schools' },
] as const;

/** The searches the field names as examples; a test runs them against the data that ships. */
export const SEARCH_EXAMPLES = ['iitb', 'pku'] as const;

interface OrganizationIndex {
  readonly entries: readonly OrganizationEntry[];
  /** The entries and the smaller members of the groups: what a search looks through. */
  readonly searched: readonly OrganizationEntry[];
  readonly groups: readonly OrganizationGroupEntry[];
  /** The largest count of the list, a family's included, so no count line leaves its column. */
  readonly max: number;
  /** Plain rows, most users first: shown under the section row and found by search. */
  readonly smaller: readonly LocationOption[];
  readonly smallerNames: readonly string[];
}

export interface OrganizationPickerOptions {
  readonly select: HTMLSelectElement;
  readonly native: NativeOptions;
  /** The picker is the title of the page of a chosen organization, in place of a filter of the bar. */
  readonly asTitle: boolean;
  /** The page shows counts from the list in its head or sidebar, so they are not left to idle time. */
  readonly countsAtOnce: boolean;
  /** Tells what the institution data says about the chosen organization, once it is read. */
  readonly onIdentified: (institution: Institution | null) => void;
  /** Gives the counted organizations of the page, and every option as Codeforces wrote it. */
  readonly onCounted: (counted: CountedOrganizations, options: readonly LocationOption[]) => void;
  /** The organization in the signed-in user's cached account details, as they typed it. */
  readonly ownOrganization: () => string | null;
  readonly signal: AbortSignal;
}

function sortedByUsers(options: readonly LocationOption[]): LocationOption[] {
  return [...options].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

function chevron(size: number): HTMLElement {
  return el('span', { class: 'oc-loc-chevron', 'aria-hidden': 'true' }, lineIcon(CHEVRON, size));
}

/** Stands for the list until the packaged names are read: a count without them would be too low, then grow. */
const LOADING_ROW: PickerRow = {
  key: 'loading',
  kind: 'note',
  height: NOTE_ROW,
  label: '',
  render: (row) => {
    row.textContent = 'Counting people';
  },
};

/** The last row of the list: opens the organizations with fewer than `MIN_LISTED_USERS` people, which search finds. */
function smallerSectionRow(smaller: readonly LocationOption[], open: boolean): PickerRow {
  const heading = `Fewer than ${MIN_LISTED_USERS} people`;
  const people = smaller.reduce((sum, option) => sum + option.count, 0);
  const meta = `${formatCount(smaller.length)} more ${smaller.length === 1 ? 'organization' : 'organizations'}, ${formatPeople(people)}`;
  return {
    key: 'smaller',
    kind: 'option',
    height: TALL_ROW,
    value: null,
    expanded: open,
    label: `${heading}: ${meta}`,
    render: (row) => {
      row.setAttribute('data-oc-loc-group', 'smaller');
      row.append(
        chevron(14),
        el('span', { class: 'oc-loc-lines' }, [
          el('span', { class: 'oc-loc-name' }, heading),
          el('span', { class: 'oc-loc-meta' }, el('span', { class: 'oc-loc-full' }, meta)),
        ]),
      );
    },
  };
}

export function organizationPicker({
  select,
  native,
  asTitle,
  countsAtOnce,
  onIdentified,
  onCounted,
  ownOrganization,
  signal,
}: OrganizationPickerOptions): Picker {
  const reader = locationOptionReader(select);
  let nativeTrimmed = false;
  let institutions: InstitutionDataset | null = loadedInstitutions() ?? null;
  let lone: ReadonlySet<number> = new Set();
  let institutionsSettled = false;
  let index: OrganizationIndex | null = null;
  let indexSteps: Generator<void, OrganizationIndex> | null = null;
  /** The rows for an empty search, kept until the index or an expanded row changes: an open draws without building them. */
  let listRows: PickerRow[] | null = null;
  const expanded = new Set<string>();
  let shownSection: string = ALL_SECTIONS;

  function indexOf(
    entries: readonly OrganizationEntry[],
    searched: readonly OrganizationEntry[],
    groups: readonly OrganizationGroupEntry[],
    smaller: readonly LocationOption[],
  ): OrganizationIndex {
    return {
      entries,
      searched,
      groups,
      max: Math.max(entries[0]?.count ?? 0, groups[0]?.count ?? 0),
      smaller,
      smallerNames: smaller.map((option) => option.name.toLowerCase()),
    };
  }

  /**
   * The index in steps of a few milliseconds each. It reads every name that may share its organization with another one,
   * the names of one person included, so its counts never change afterwards. The 18,700 names known to stand alone skip
   * that work: with them it takes three times as long.
   */
  function* buildIndexSteps(): Generator<void, OrganizationIndex> {
    const byCount: LocationOption[][] = Array.from({ length: MIN_LISTED_USERS }, () => []);
    const toMerge: LocationOption[] = [];
    for (const option of reader.options)
      if (option.count < MIN_LISTED_USERS && lone.has(Number(option.value))) byCount[option.count]?.push(option);
      else toMerge.push(option);
    yield;
    const grouped = new Set(
      (institutions?.groups ?? []).flatMap((group) => (sectionOfGroup(group) === 'schools' ? [] : group.members)),
    );
    const merged = yield* mergeOrganizationsInSteps(toMerge, institutions, (institution) =>
      institution && grouped.has(institution.id) ? MIN_GROUPED_USERS : MIN_LISTED_USERS,
    );
    const entries = merged.filter((entry) => entry.count >= MIN_LISTED_USERS);
    const groups = organizationGroups(merged, institutions);
    const inGroup = new Set(groups.flatMap(({ members }) => members));
    const searched = merged.filter((entry) => entry.count >= MIN_LISTED_USERS || inGroup.has(entry));
    const chosen = chosenInstitution();
    // A task of its own: what the page does with the counts is no part of the picker's work.
    void scheduler.postTask(() => {
      if (!signal.aborted) onCounted({ entries, groups, chosen }, reader.options);
    });
    yield;
    const listed = new Set(searched.flatMap((entry) => entry.variants));
    const hidden = new Set(institutions?.notOrganizations);
    for (const [at, option] of toMerge.entries()) {
      if (at % SMALLER_STEP_SIZE === 0) yield;
      if (option.count < MIN_LISTED_USERS && !listed.has(option) && !hidden.has(organizationKey(option.name)))
        byCount[option.count]?.push(option);
    }
    // The small names sort one user count at a time, most people first.
    let smaller: LocationOption[] = [];
    for (let users = MIN_LISTED_USERS - 1; users >= 0; users--) {
      yield;
      smaller = smaller.concat(sortedByUsers(byCount[users] ?? []));
    }
    yield;
    // Read once: the select looks through its 40,000 options for its value.
    const chosenValue = select.value;
    if (smaller.some((option) => option.value === chosenValue)) expanded.add('smaller');
    return indexOf(entries, searched, groups, smaller);
  }

  function chosenOption(): LocationOption | null {
    const chosen = select.selectedOptions[0];
    return chosen ? parseLocationOption(chosen.value, chosen.text) : null;
  }

  const chosenInstitution = (): Institution | null => {
    const option = chosenOption();
    return option && institutionOfName(option.name, institutions);
  };

  /** Runs index steps while `hasTime()` holds, at least one; true once the index is ready. */
  function buildIndex(hasTime: () => boolean): boolean {
    indexSteps ??= buildIndexSteps();
    do {
      const step = indexSteps.next();
      if (step.done) {
        index = step.value;
        indexSteps = null;
        listRows = null;
        return true;
      }
    } while (hasTime());
    return false;
  }

  function build(): OrganizationIndex {
    reader.read(() => true);
    buildIndex(() => true);
    if (!index) throw new Error('the organization index did not finish');
    return index;
  }

  const ensureIndex = (): OrganizationIndex => index ?? build();

  function entryRows(
    entry: OrganizationEntry,
    max: number,
    chosen: string,
    rows: PickerRow[],
    {
      depth = 0,
      family = null,
      withPlace = true,
      note,
    }: { depth?: number; family?: string | null; withPlace?: boolean; note?: string } = {},
  ): void {
    const key = `${note ? 'own' : 'entry'}:${entry.id}:${depth}`;
    const isOpen = expanded.has(key);
    const largest = entry.variants[0];
    const merged = entry.variants.length > 1 && !note;
    const { institution } = entry;
    const place = institution?.displayCity ?? institution?.city ?? null;
    const spellings = entry.variants.length > 1 ? `${entry.variants.length} spellings` : null;
    // Built with the row, not before: a search for one letter lists over a thousand rows and shows ten.
    const details = () =>
      [
        // Members of a family repeat its name and country; the city tells them apart.
        // The user's own row says so in place of the full name, which a long name on the first line would push out.
        ownNote(note),
        depth === 0 && entry.fullName && !note
          ? el('span', { class: 'oc-loc-full oc-loc-full--official' }, entry.fullName)
          : null,
        withPlace && (institution?.country || place) && !(institution && isSchool(institution))
          ? el('span', { class: 'oc-loc-place' }, [
              depth === 0 ? flagByCode(institution?.country ?? null, 'small') : null,
              place ? el('span', { class: 'oc-loc-city' }, place) : null,
            ])
          : null,
        family && !institution ? el('span', { class: 'oc-loc-full' }, 'Campus not given') : null,
        spellings && !note ? el('span', { class: 'oc-loc-spelling-total' }, spellings) : null,
      ].filter((part) => part !== null);
    rows.push({
      key,
      kind: 'option',
      height: TALL_ROW,
      value: largest?.value ?? null,
      depth,
      selected: entry.variants.some((variant) => variant.value === chosen),
      ...(merged ? { expanded: isOpen } : {}),
      label: `${entry.name}${entry.fullName ? `, ${entry.fullName}` : ''}, ${formatPeople(entry.count)}${spellings ? `, ${spellings}` : ''}${note ? `, ${note}` : ''}`,
      render: (row) => {
        const meta = details();
        row.append(
          organizationTile(entry, 'md', family),
          el('span', { class: 'oc-loc-lines' }, [
            el('span', { class: 'oc-loc-name' }, entry.name),
            meta.length > 0 ? el('span', { class: 'oc-loc-meta' }, meta) : null,
          ]),
        );
        if (merged)
          row.append(
            el(
              'span',
              { class: 'oc-loc-expand', title: isOpen ? 'Hide the spellings' : 'Show every spelling' },
              lineIcon(CHEVRON, 14),
            ),
          );
        row.append(countCell(entry.count, max));
      },
    });
    if (!isOpen || !merged) return;
    rows.push({
      key: `${key}:note`,
      kind: 'note',
      height: NOTE_ROW,
      depth: depth + 1,
      label: '',
      render: (row) => {
        row.textContent = 'Codeforces filters by one exact name. The row above opens the first one.';
      },
    });
    for (const variant of entry.variants)
      rows.push({
        key: `${key}:variant:${variant.value}`,
        kind: 'option',
        height: VARIANT_ROW,
        value: variant.value,
        depth: depth + 1,
        selected: variant.value === chosen,
        label: `${variant.name}, ${formatPeople(variant.count)}`,
        render: (row) => {
          row.append(el('span', { class: 'oc-loc-name' }, variant.name), countCell(variant.count, max));
        },
      });
  }

  function groupRows(
    { group, members, count: people }: OrganizationGroupEntry,
    max: number,
    chosen: string,
    rows: PickerRow[],
  ): void {
    const key = `group:${group.id}`;
    const isOpen = expanded.has(key);
    const institutionCount = members.filter((member) => member.institution !== null).length;
    const isFamily = group.kind === 'family';
    const meta = `${institutionCount} ${groupUnit(group)}, choose one`;
    rows.push({
      key,
      kind: 'option',
      height: TALL_ROW,
      value: null,
      expanded: isOpen,
      label: `${group.name}, ${meta}, ${formatPeople(people)}`,
      render: (row) => {
        row.setAttribute('data-oc-loc-group', group.kind);
        row.append(
          chevron(14),
          el('span', { class: 'oc-loc-lines' }, [
            el('span', { class: 'oc-loc-name', title: group.name }, groupNameInRow(group)),
            el('span', { class: 'oc-loc-meta' }, [
              flagByCode(group.country, 'small'),
              el('span', { class: 'oc-loc-full' }, meta),
            ]),
          ]),
          countCell(people, max),
        );
      },
    });
    if (isOpen)
      for (const member of members)
        entryRows(member, max, chosen, rows, {
          depth: 1,
          family: isFamily ? group.shortName : null,
          // The seat of a company is not where its people are, and a school shows only its name and count.
          withPlace: sectionOfGroup(group) === 'universities',
        });
  }

  /** The row of the signed-in user's own organization, from account details Overclock already has. */
  function ownRow({ searched, smaller, max }: OrganizationIndex, chosen: string, rows: PickerRow[]): void {
    const name = ownOrganization();
    if (!name || namesNoOrganization(name, institutions)) return;
    const institution = institutionOfName(name, institutions);
    const id = institution?.id ?? `key:${normalizeOrganizationName(name)}`;
    const note = `Your ${ownOrganizationWord(name, institution, institutions?.groups ?? [])}`;
    const entry = searched.find((candidate) => candidate.id === id);
    if (entry) {
      entryRows(entry, max, chosen, rows, { note });
      return;
    }
    const text = name.replace(/\s+/gu, ' ').trim();
    const option = smaller.find((candidate) => candidate.name === text);
    if (option) rows.push(placeRow(option, 0, chosen === option.value, 'tile', note));
  }

  function listedRows(current: OrganizationIndex, chosen: string): PickerRow[] {
    const { entries, groups, max, smaller } = current;
    const rows = [anyRow('Any organization', chosen === '')];
    if (shownSection === ALL_SECTIONS) ownRow(current, chosen, rows);
    for (const { id, heading, largest } of SECTIONS) {
      if (shownSection !== ALL_SECTIONS && shownSection !== id) continue;
      const own = groups.filter(({ group }) => sectionOfGroup(group) === id);
      if (own.length === 0) continue;
      const key = `section:${id}`;
      const isWhole = shownSection === id || own.length <= largest;
      rows.push(isWhole ? headingRow(key, heading) : sectionRow(key, heading, own.length, expanded.has(key)));
      for (const group of isWhole || expanded.has(key) ? own : own.slice(0, largest))
        groupRows(group, max, chosen, rows);
    }
    if (shownSection !== ALL_SECTIONS) return rows;
    rows.push(headingRow('heading:all', 'All organizations'));
    for (const entry of entries) entryRows(entry, max, chosen, rows);
    if (smaller.length === 0) return rows;
    const showSmaller = expanded.has('smaller');
    rows.push(smallerSectionRow(smaller, showSmaller));
    if (showSmaller) for (const option of smaller) rows.push(smallOrganizationRow(option, chosen === option.value));
    return rows;
  }

  function foundRows(
    { searched, groups, max, smaller, smallerNames }: OrganizationIndex,
    query: string,
    chosen: string,
  ): PickerRow[] {
    const rows: PickerRow[] = [];
    const text = normalizeOrganizationName(query);
    const matchingGroups = groups.filter(({ group }) => groupMatches(group, text));
    for (const group of matchingGroups) groupRows(group, max, chosen, rows);
    // An open family already lists its members.
    const shown = new Set(
      matchingGroups.filter(({ group }) => expanded.has(`group:${group.id}`)).flatMap(({ members }) => members),
    );
    const found = searchOrganizations(searched, query).filter((entry) => !shown.has(entry));
    if (matchingGroups.length > 0 && found.length > 0) rows.push(headingRow('heading:found', 'Organizations'));
    for (const entry of found) entryRows(entry, max, chosen, rows);
    if (rows.length === 0) {
      const corrected = searchWithTypingErrors(searched, query).slice(0, MAX_CORRECTED);
      if (corrected.length > 0) rows.push(headingRow('heading:corrected', 'Did you mean'));
      for (const entry of corrected) entryRows(entry, max, chosen, rows);
    }
    const lowerQuery = query.trim().toLowerCase();
    const same: LocationOption[] = [];
    const starts: LocationOption[] = [];
    const inside: LocationOption[] = [];
    smallerNames.forEach((name, position) => {
      const option = smaller[position];
      if (option && name === lowerQuery) same.push(option);
      else if (option && name.startsWith(lowerQuery)) starts.push(option);
      else if (option && name.includes(lowerQuery)) inside.push(option);
    });
    const smallerFound = [...same, ...starts, ...inside];
    if (smallerFound.length > 0) rows.push(headingRow('heading:smaller', `Fewer than ${MIN_LISTED_USERS} people`));
    for (const option of smallerFound.slice(0, MAX_SMALLER_FOUND))
      rows.push(smallOrganizationRow(option, chosen === option.value));
    if (smallerFound.length > MAX_SMALLER_FOUND)
      rows.push({
        key: 'smaller:more',
        kind: 'note',
        height: NOTE_ROW,
        label: '',
        render: (row) => {
          row.textContent = `${formatCount(smallerFound.length - MAX_SMALLER_FOUND)} more match; type more to narrow`;
        },
      });
    return rows;
  }

  const picker = locationPicker({
    id: 'oc-loc-organization',
    name: 'Organization',
    searchLabel: `Search organizations, for example ${SEARCH_EXAMPLES.join(' or ')}`,
    emptyText: 'No organization matches',
    asTitle,
    renderValue: (slot) => {
      const option = chosenOption();
      if (!option) {
        slot.textContent = 'Any';
        return false;
      }
      if (namesNoOrganization(option.name, institutions)) {
        slot.textContent = 'Not an organization';
        return true;
      }
      const institution = institutionOfName(option.name, institutions);
      if (asTitle) {
        const name = institution?.name ?? option.name;
        slot.append(el('span', { class: 'oc-loc-value-name', title: name }, name));
        return true;
      }
      // The exact spelling, which is what Codeforces filters by.
      slot.append(
        organizationTile({ name: institutionsSettled ? option.name : '', institution }, 'sm'),
        el('span', { class: 'oc-loc-value-name' }, option.name),
      );
      return true;
    },
    rows: (query) => {
      if (!institutionsSettled) return [LOADING_ROW];
      const current = ensureIndex();
      if (query.trim()) return foundRows(current, query, select.value);
      return (listRows ??= listedRows(current, select.value));
    },
    filters: {
      label: 'Show',
      choices: FILTERS,
      choose: (section) => {
        if (section === shownSection) return;
        shownSection = section;
        listRows = null;
      },
    },
    toggle: (key) => {
      if (!expanded.delete(key)) expanded.add(key);
      listRows = null;
    },
    choose: (value) => {
      count('ratings.filter_org');
      submitNative(select, value);
    },
  });

  function warmListRows(): void {
    if (index) listRows ??= listedRows(index, select.value);
  }

  /**
   * One idle turn of the work an open needs: read the options, trim the native select, build the index and its rows.
   */
  function prepareInIdleTime(deadline: IdleDeadline): void {
    if (signal.aborted) return;
    const until = performance.now() + IDLE_TURN_MS;
    const hasTime = () => deadline.timeRemaining() > 1 && performance.now() < until;
    if (countsAtOnce && !index) return;
    if (!reader.read(hasTime)) {
      requestIdleCallback(prepareInIdleTime);
      return;
    }
    if (!nativeTrimmed) {
      nativeTrimmed = native.trim(select, hasTime);
      requestIdleCallback(prepareInIdleTime);
      return;
    }
    if (!institutionsSettled) return;
    if (!index) {
      buildIndex(hasTime);
      requestIdleCallback(prepareInIdleTime);
      return;
    }
    warmListRows();
  }
  /** The counts in tasks and not in idle time, which a tab in the background gets only every few seconds. */
  async function countInTurns(): Promise<void> {
    for (;;) {
      await scheduler.postTask(() => undefined);
      if (signal.aborted) return;
      const until = performance.now() + COUNT_TURN_MS;
      const hasTime = (): boolean => performance.now() < until;
      if (!reader.read(hasTime)) continue;
      if (!institutionsSettled) return;
      if (index || buildIndex(hasTime)) break;
    }
    requestIdleCallback(prepareInIdleTime);
  }
  if (countsAtOnce) void countInTurns();
  else requestIdleCallback(prepareInIdleTime);
  void Promise.all([loadInstitutions(), loadLoneSpellings()]).then(([loaded, loneIds]) => {
    if (signal.aborted) return;
    institutions = loaded;
    lone = loneIds;
    institutionsSettled = true;
    const institution = chosenInstitution();
    if (chosenOption()) onIdentified(institution);
    picker.refresh();
    if (countsAtOnce) void countInTurns();
    else requestIdleCallback(prepareInIdleTime);
  });
  return {
    ...picker,
    refresh: () => {
      listRows = null;
      picker.refresh();
      requestIdleCallback(warmListRows);
    },
  };
}
