import type { Institution, InstitutionGroup } from './institution-data';
import { isSchool, namesSchool } from './schools';

/** What a person calls the organization of their profile: "Your college". */
export type OwnOrganizationWord = 'college' | 'school' | 'company' | 'organization';

const COLLEGE =
  /universi|school|[eé]cole|escuela|scuola|facult|engineering|\buniv\b|colleg|\binstitut|polyt[eé]ch|polit[eé]c|politekn|hochschule|\bacadem|vidyalaya|vidyapeet|\btech\b|\bcampus\b|\btu\b|\beth\b|đại học|học viện|университет|институт|академия|大学|大學/iu;
const NOT_COLLEGE = /\bresearch (?:institute|cent(?:er|re)|laborator)/iu;

/**
 * The word for the person's own organization, "organization" when its kind is not known. `written` is the name on the
 * profile, `institution` what the data knows about it.
 */
export function ownOrganizationWord(
  written: string,
  institution: Institution | null,
  groups: readonly InstitutionGroup[],
): OwnOrganizationWord {
  const kinds = institution
    ? groups.filter(({ members }) => members.includes(institution.id)).map(({ kind }) => kind)
    : [];
  if (kinds.includes('companies')) return 'company';
  if (kinds.includes('olympiads')) return 'organization';
  if (institution ? isSchool(institution) : namesSchool(written, null)) return 'school';
  if (kinds.length > 0) return 'college';
  const name = institution?.name ?? written;
  return COLLEGE.test(name) && !NOT_COLLEGE.test(name) ? 'college' : 'organization';
}
