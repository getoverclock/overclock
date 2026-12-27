import { el } from '@/core/dom/create-element';
import type { LeaderboardPerson } from '@/platforms/codeforces/api/queries';
import type { Institution, InstitutionDataset } from '@/platforms/codeforces/ratings/institution-data';
import { type LocationOption, parseLocationOption } from '@/platforms/codeforces/ratings/location-options';
import { normalizeOrganizationName } from '@/platforms/codeforces/ratings/organization-names';
import { namesNoOrganization, type OrganizationEntry } from '@/platforms/codeforces/ratings/organizations';
import { namesSchool } from '@/platforms/codeforces/ratings/schools';
import { NAMES_ARRIVED_EVENT } from '@/platforms/codeforces/skin/adapters/ratings/page-search';
import { organizationPath } from '@/platforms/codeforces/skin/adapters/ratings/place-scope';
import { placeTile } from '@/platforms/codeforces/skin/adapters/ratings/place-tile';
import { listPeople } from '@/platforms/codeforces/skin/adapters/ratings/rank-bands';
import { columnCell } from '@/platforms/codeforces/table-columns';

import { rowTitle } from './row-titles';

const ORGANIZATION_CLASS = 'oc-list-organization';

/** The name as Codeforces' own list of organizations spells it: single spaces, none before a comma. */
const asListed = (written: string): string => parseLocationOption('0', `${written}, 0`)?.name ?? '';

/**
 * The institution of each of `names`, read from the whole data once: by the spellings of Codeforces, else by an official
 * name of several words that only one institution has. One word can be the acronym of another institution ("MIT").
 */
function institutionsOf(names: ReadonlySet<string>, dataset: InstitutionDataset | null): Map<string, Institution> {
  const namesOfKey = new Map<string, string[]>();
  for (const name of names) {
    const key = normalizeOrganizationName(name);
    namesOfKey.set(key, [...(namesOfKey.get(key) ?? []), name]);
  }
  const keyOfFullName = new Map([...names].map((name) => [name.toLowerCase(), normalizeOrganizationName(name)]));
  const bySpelling = new Map<string, Institution>();
  const byOfficialName = new Map<string, Set<Institution>>();
  for (const institution of dataset?.institutions ?? []) {
    for (const key of institution.keys) if (namesOfKey.has(key)) bySpelling.set(key, institution);
    for (const official of [keyOfFullName.get(institution.name.toLowerCase()), ...institution.aliases])
      if (official?.includes(' ') && namesOfKey.has(official))
        byOfficialName.set(official, (byOfficialName.get(official) ?? new Set()).add(institution));
  }
  const found = new Map<string, Institution>();
  for (const [key, written] of namesOfKey) {
    const [official, other] = byOfficialName.get(key) ?? [];
    const institution = bySpelling.get(key) ?? (other ? undefined : official);
    if (institution) for (const name of written) found.set(name, institution);
  }
  return found;
}

/** An organization of the page: its cells wait for the list of the page, which gives the address of its own page. */
interface ShownOrganization {
  readonly name: string;
  readonly institution: Institution | null;
  readonly cells: HTMLElement[];
}

/**
 * Writes the organization of each person into the empty cell of their row: its mark and short name in one line, with
 * the full name as the tip. The cell stays empty for a school, whose people are minors, and for an answer that names no
 * organization ("none"). Returns what is shown, for `linkOrganizations`.
 */
export function fillOrganizationCells(
  frame: Element,
  people: ReadonlyMap<string, LeaderboardPerson>,
  dataset: InstitutionDataset | null,
): ShownOrganization[] {
  const table = frame.querySelector('table');
  if (!table) return [];
  const rows = listPeople(table).flatMap(({ row, handle }) => {
    const cell = columnCell(row, 'organization');
    const name = asListed(people.get(handle)?.organization ?? '');
    return cell && name ? [{ cell, name }] : [];
  });
  const institutions = institutionsOf(new Set(rows.map(({ name }) => name)), dataset);
  const shown = new Map<string, ShownOrganization>();
  for (const { name } of rows) {
    const institution = institutions.get(name) ?? null;
    if (!shown.has(name) && !namesNoOrganization(name, dataset) && !namesSchool(name, institution))
      shown.set(name, { name, institution, cells: [] });
  }
  for (const { cell, name } of rows) {
    const organization = shown.get(name);
    if (!organization) continue;
    const { institution } = organization;
    cell.replaceChildren(
      el('span', { class: ORGANIZATION_CLASS }, [
        placeTile(institution?.logo ?? null),
        el('span', { class: `${ORGANIZATION_CLASS}__name` }, institution ? rowTitle(institution) : name),
      ]),
    );
    cell.title = institution?.name ?? name;
    organization.cells.push(cell);
  }
  frame.dispatchEvent(new Event(NAMES_ARRIVED_EVENT));
  return [...shown.values()];
}

/**
 * Makes each organization a link to its rating: the spelling that most of its people use, else the very name the person
 * wrote. One that the list of the page does not have stays plain text.
 */
export function linkOrganizations(
  organizations: readonly ShownOrganization[],
  entries: readonly OrganizationEntry[],
  options: readonly LocationOption[],
): void {
  const largest = new Map(
    entries.flatMap(({ institution, variants }) => (institution ? [[institution.id, variants[0]]] : [])),
  );
  const written = new Set(organizations.map(({ name }) => name));
  const sameName = new Map<string, LocationOption>();
  for (const option of options)
    if (written.has(option.name) && option.count > (sameName.get(option.name)?.count ?? -1))
      sameName.set(option.name, option);
  for (const { name, institution, cells } of organizations) {
    const option = (institution && largest.get(institution.id)) ?? sameName.get(name);
    if (!option) continue;
    for (const cell of cells) {
      const text = cell.querySelector(`span.${ORGANIZATION_CLASS}`);
      text?.replaceWith(
        el('a', { class: ORGANIZATION_CLASS, href: organizationPath(option.value) }, [...text.childNodes]),
      );
    }
  }
}
