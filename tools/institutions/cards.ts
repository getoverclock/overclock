import type { InstitutionDataset } from '../../src/platforms/codeforces/ratings/institution-data';
import type {
  CardItem,
  CardTexts,
  OrganizationCardFile,
} from '../../src/platforms/codeforces/ratings/organization-cards';
import { isSchool } from '../../src/platforms/codeforces/ratings/schools';

/** `card-facts.json`: from ROR, Wikidata and the English Wikipedia article about the ICPC, read on 2026-12-23. */
export interface CardFacts {
  readonly name: string;
  readonly type: string | null;
  /** Null when the sources differ by more than one year. */
  readonly since: number | null;
  readonly champion?: readonly number[];
  readonly medalsSince2018?: readonly number[];
}

interface SourcedItem {
  readonly name: string;
  readonly known?: string;
  /** The article that connects the person or the thing with the organization. */
  readonly article: string;
}

/** `card-texts.json`: our own sentences, with the article behind each claim. The articles do not ship. */
export interface SourcedTexts {
  readonly name: string;
  readonly line?: string;
  readonly sources?: readonly { readonly claim: string; readonly article: string }[];
  readonly studiedHere?: readonly SourcedItem[];
  readonly foundedBy?: readonly SourcedItem[];
  readonly madeHere?: readonly SourcedItem[];
}

const items = (list: readonly SourcedItem[] | undefined): CardItem[] | undefined =>
  list?.map(({ name, known }) => (known === undefined ? [name] : [name, known]));

/** What ships of the reviewed files. The people of a school are minors: its card has a type and a line at most. */
export function cardFile(
  facts: Readonly<Record<string, CardFacts>>,
  texts: Readonly<Record<string, SourcedTexts>>,
  institutions: InstitutionDataset['institutions'],
): OrganizationCardFile {
  const types: string[] = [];
  const typeNumber = (type: string | null): number => {
    if (type === null) return -1;
    if (!types.includes(type)) types.push(type);
    return types.indexOf(type);
  };
  const shipped: { facts: Record<string, OrganizationCardFile['facts'][string]>; texts: Record<string, CardTexts> } = {
    facts: {},
    texts: {},
  };
  for (const institution of institutions) {
    const { id } = institution;
    const school = isSchool(institution);
    const fact = facts[id];
    if (school) shipped.facts[id] = [typeNumber(fact?.type === 'Olympiad' ? 'Olympiad' : 'School'), 0];
    else if (fact) {
      const { type, since, champion, medalsSince2018 } = fact;
      const start = [typeNumber(type), since ?? 0] as const;
      if (champion && medalsSince2018) shipped.facts[id] = [...start, champion, medalsSince2018];
      else if (type !== null || since !== null) shipped.facts[id] = start;
    }
    const text = texts[id];
    if (!text) continue;
    const { line, studiedHere, foundedBy, madeHere } = text;
    if (school && !line) continue;
    // JSON leaves out what is undefined.
    shipped.texts[id] = school
      ? { line }
      : { line, studiedHere: items(studiedHere), foundedBy: items(foundedBy), madeHere: items(madeHere) };
  }
  return { types, ...shipped };
}
