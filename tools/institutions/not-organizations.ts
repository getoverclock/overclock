/**
 * Values people type into the organization field that name no organization, read by hand among the largest unmatched
 * names (users in 2026-12 in brackets for the ones the page would list). Fan clubs, jokes and unknown acronyms stay:
 * they are groups to the people who typed them. Written after `normalizeOrganizationName`.
 */
const REVIEWED: readonly string[] = [
  // Says that there is no organization.
  'none', // 141
  'nowhere', // 41
  'nil', // 11
  'null', // 10
  'no organization',
  'none yet',
  'nothing',
  'nothing all',
  'empty',
  'unknown',
  'idk',
  'private',
  'secret',
  'in middle nowhere',
  // Says who or where the person is.
  'student', // 83
  'home', // 29
  'myself', // 13
  'self', // 11
  'i code for myself', // 11
  'anonymous', // 14
  'college student',
  'cs student',
  '19 cs student',
  'individual',
  'independent',
  'personal',
  'nobody',
  'solo',
  'earth', // 15
  'mars',
  'hell',
  'heaven',
  'universe',
  'life',
  // A job, or the lack of one.
  'retired', // 12
  'unemployed', // 10
  'freelance',
  'freelancer',
  'coder',
  'programmer',
  'competitive programmer',
  'developer',
  'software engineer',
  'teacher',
  // A kind of organization, not one.
  'school', // 90
  'other', // 25
  'others',
  'college', // 17
  'university',
  'organization',
  'company',
  'a company',
  'high school',
  'abc',
  'asd',
  'asdf',
  'hello',
  // Obscene.
  'horny', // 92
  'sperm bank n a v gerasikov', // 32
  'most organization in cf', // 19, the original holds a censored word
  'hentai fan club', // 11
  'brazzers',
  'pornhub',
  'fucked up life',
  'hegemony gay sex',
];

const MAX_NON_NAME_LETTERS = 2;

/** Without a letter ("!", "51"), or one or two letters or digits in an alphabet ("NA", "KT"). */
export function isObviousNonName(key: string): boolean {
  if (!/\p{L}/u.test(key)) return true;
  return !/\p{Script=Han}/u.test(key) && Array.from(key).length <= MAX_NON_NAME_LETTERS;
}

/**
 * The names to keep out of the opened list: the reviewed ones, countries, and the obvious non-names among
 * `unmatchedKeys`. A name an institution owns is never here, so School 239 of Saint Petersburg ("239") stays.
 */
export function notOrganizations(
  unmatchedKeys: Iterable<string>,
  countryKeys: ReadonlySet<string>,
  ownedKeys: ReadonlySet<string>,
): string[] {
  const names = new Set(REVIEWED);
  for (const key of unmatchedKeys) if (isObviousNonName(key) || countryKeys.has(key)) names.add(key);
  return [...names].filter((name) => !ownedKeys.has(name)).sort();
}
