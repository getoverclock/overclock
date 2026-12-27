import type { InstitutionDataset } from '../../src/platforms/codeforces/ratings/institution-data';
import type { LocationOption } from '../../src/platforms/codeforces/ratings/location-options';
import { mergeOrganizations } from '../../src/platforms/codeforces/ratings/organizations';

/** An organization the dataset does not know enters the search with this many users. */
const MIN_USERS_OF_UNKNOWN = 20;

/**
 * The Codeforces id and the users of each organization, for the search of a browser that has not read the ratings page
 * yet. One line each, most users first: the institution id, or `=` and the name, then the id and the users in base 36.
 */
export function organizationIds(options: readonly LocationOption[], dataset: InstitutionDataset): string {
  return mergeOrganizations(options, dataset)
    .flatMap(({ institution, name, count, variants: [largest] }) => {
      if (!largest || (!institution && count < MIN_USERS_OF_UNKNOWN)) return [];
      const first = institution ? institution.id : `=${name}`;
      return [`${first} ${Number(largest.value).toString(36)} ${count.toString(36)}`];
    })
    .join('\n');
}
