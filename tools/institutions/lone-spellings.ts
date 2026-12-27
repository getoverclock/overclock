import type { InstitutionDataset } from '../../src/platforms/codeforces/ratings/institution-data';
import type { LocationOption } from '../../src/platforms/codeforces/ratings/location-options';
import { organizationKey } from '../../src/platforms/codeforces/ratings/organization-names';

/**
 * The Codeforces ids of the names that are the only spelling of an organization the dataset does not know, ascending,
 * each as its base 36 distance to the one before. The picker reads every other name before its first open, which are
 * 3,400 of 22,000, so its counts are exact without the work of all of them. An id that is not here is read too, so a
 * name that Codeforces adds later is counted at once.
 */
export function loneSpellings(
  options: readonly LocationOption[],
  dataset: Pick<InstitutionDataset, 'institutions' | 'notOrganizations'>,
): string {
  const spoken = new Set(dataset.notOrganizations);
  for (const { keys } of dataset.institutions) for (const key of keys) spoken.add(key);
  const idsByKey = new Map<string, number[]>();
  for (const { name, value } of options) {
    const key = organizationKey(name);
    const ids = idsByKey.get(key);
    if (ids) ids.push(Number(value));
    else idsByKey.set(key, [Number(value)]);
  }
  const lone = [...idsByKey].flatMap(([key, ids]) => (ids.length === 1 && !spoken.has(key) ? ids : []));
  lone.sort((a, b) => a - b);
  return lone.map((id, at) => (id - (lone[at - 1] ?? 0)).toString(36)).join(' ');
}
