import { startEarlySwitch } from './early-switch';
import { extensionUrl, type InstitutionDataset, type InstitutionGroup, loadInstitutions } from './institution-data';
import { sectionOfGroup } from './organizations';

/** A person or a thing of a card, with what it is known for. */
export type CardItem = readonly [name: string, known?: string];

export interface CardTexts {
  /** One or two sentences about the organization. */
  readonly line?: string;
  readonly studiedHere?: readonly CardItem[];
  readonly foundedBy?: readonly CardItem[];
  readonly madeHere?: readonly CardItem[];
}

/** What the card of an organization says, without what `institutions.json` has. Every part may be missing. */
export interface OrganizationCard extends CardTexts {
  readonly type: string | null;
  readonly since: number | null;
  /** The years of the ICPC World Finals it won. */
  readonly champion: readonly number[];
  /** Gold, silver and bronze medals of the World Finals since 2018; the source has no older ones. */
  readonly medals: readonly [gold: number, silver: number, bronze: number];
}

/** `public/institutions/cards.json`, which `tools/institutions/build-cards.ts` writes from two reviewed files. */
export interface OrganizationCardFile {
  readonly types: readonly string[];
  /** By institution id: the place of the type in `types` or -1, the founding year or 0, the World Finals. */
  readonly facts: Readonly<
    Record<string, readonly [type: number, since: number, champion?: readonly number[], medals?: readonly number[]]>
  >;
  readonly texts: Readonly<Record<string, CardTexts>>;
}

/** The card of the institution `id`; one without a fact when the file does not know it. */
export function organizationCard(id: string, file: OrganizationCardFile | null): OrganizationCard {
  const [type = -1, since = 0, champion = [], [gold = 0, silver = 0, bronze = 0] = []] = file?.facts[id] ?? [];
  return {
    type: file?.types[type] ?? null,
    since: since || null,
    champion,
    medals: [gold, silver, bronze],
    ...file?.texts[id],
  };
}

/** On `<html>` while the setting "Facts about organizations" is off. The kit then draws the plain head. */
const OFF_ATTRIBUTE = 'data-oc-organization-card-off';

/** The two files behind the page of an organization. */
export interface OrganizationFacts {
  readonly dataset: InstitutionDataset | null;
  readonly cards: OrganizationCardFile | null;
}

let facts: OrganizationFacts | null = null;
let reading: Promise<OrganizationFacts> | null = null;

/** The facts when they are already read, for a first paint that does not wait. */
export const loadedOrganizationFacts = (): OrganizationFacts | null => facts;

/** Reads the two files once. With the card switched off it is only the one that the plain head needs. */
export function loadOrganizationFacts(): Promise<OrganizationFacts> {
  const isOff = document.documentElement.hasAttribute(OFF_ATTRIBUTE);
  reading ??= Promise.all([loadInstitutions(), isOff ? null : loadCards()]).then(
    ([dataset, cards]) => (facts = { dataset, cards }),
  );
  return reading;
}

const loadCards = (): Promise<OrganizationCardFile | null> =>
  fetch(extensionUrl('/institutions/cards.json'))
    .then((response) => (response.ok ? (response.json() as Promise<OrganizationCardFile>) : null))
    .catch(() => null);

/**
 * Applies the saved switch before the first paint and follows changes from every tab. On the page of an organization
 * it also starts to read the facts, before the page itself arrives, so the card has its content and its height at the
 * first paint. Classic draws no card.
 */
export function startOrganizationCardController(): void {
  startEarlySwitch('organizationCard', OFF_ATTRIBUTE);
  const isDrawn = document.documentElement.hasAttribute('data-oc-ds');
  if (isDrawn && location.pathname.startsWith('/ratings/organization/')) void loadOrganizationFacts();
}

/**
 * The group that the page of an institution names: its family, else the smallest group it is in, which says the most.
 * A school names none.
 */
export function groupOfInstitution(id: string, groups: readonly InstitutionGroup[]): InstitutionGroup | null {
  const own = groups.filter((group) => sectionOfGroup(group) !== 'schools' && group.members.includes(id));
  return (
    own.find(({ kind }) => kind === 'family') ?? own.sort((a, b) => a.members.length - b.members.length)[0] ?? null
  );
}
