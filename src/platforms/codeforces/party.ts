const MEMBER = '.rated-user, a[href*="/profile/"]';

/** Who takes part: one person, or a team with its members. */
export interface Party {
  /** Every member, in the order of the page. */
  readonly members: readonly HTMLElement[];
  readonly handles: readonly string[];
  /** The name of the team; empty for a person alone. */
  readonly team: string;
}

/**
 * Reads a party as Codeforces writes it in the standings, the status and the head of a submission:
 * `<a href="/team/1">Name</a>: <a class="rated-user">a</a>, <a class="rated-user">b</a>`.
 */
export function readParty(cell: Element): Party {
  const members = [...cell.querySelectorAll<HTMLElement>(MEMBER)].filter(
    (member) => !member.parentElement?.closest(MEMBER),
  );
  const team = cell.querySelector('a[href*="/team/"]')?.textContent.trim() ?? '';
  return { members, handles: members.map((member) => member.textContent.trim()), team };
}

/** The handles of everybody in a cell or a line that names a party: one person, or a team with its members. */
export function partyHandles(party: Element | null | undefined): string[] {
  return party ? [...readParty(party).handles] : [];
}

/** True when a party that `cell` names has `handle` in it. */
export function isInParty(cell: Element | null | undefined, handle: string): boolean {
  return partyHandles(cell).some((member) => member.toLowerCase() === handle.toLowerCase());
}
