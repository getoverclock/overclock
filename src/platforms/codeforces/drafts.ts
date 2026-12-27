import { browser } from 'wxt/browser';

import { peekUserSummary } from './api/queries';
import { readLiveState } from './live-submissions';
import { STORAGE_KEYS } from './storage-keys';
import type { ProblemProgress } from './submission-summary';
import { isFinalAccept } from './verdicts';

/** The compiler that code was written for. */
export interface CodeLanguage {
  /** Its value in the submit form; unset for code read from a submission page, which only names the compiler. */
  readonly value?: string;
  readonly name: string;
}

/**
 * Code of the submit box, saved per person and problem with its language. After an accepted submission it stays, set aside for its author:
 * the box opens empty then and offers the code.
 */
export interface StoredDraft {
  readonly code: string;
  /** Save time in milliseconds. */
  readonly t: number;
  /** Unset in drafts of versions 1 and 2. */
  readonly lang?: CodeLanguage | undefined;
  /** The submission that sent exactly this code; unset once the code changes. */
  readonly sent?: string;
  /** Written by builds of 25 December only, in place of the mark under `STORAGE_KEYS.acceptedDraft`. */
  readonly acceptedFrom?: string | undefined;
  /** Unsent code that "Edit and resubmit" put aside, so the person can take it back. */
  readonly replaced?: EarlierCode;
}

export interface EarlierCode extends Pick<StoredDraft, 'code' | 't' | 'lang'> {
  /** The next one to put back, so that a second code beside the draft is not lost. */
  readonly replaced?: EarlierCode;
}

/** Opens a problem page with the focus in the submit box. */
export const EDIT_HASH = '#oc-edit';

/** Says that submission `sent`, whose code is the draft, was accepted. */
interface AcceptedMark {
  readonly sent: string;
  readonly handle: string;
}

interface Stored {
  readonly draft: StoredDraft | null;
  /** Handle of the person whose submission of exactly this code was accepted. */
  readonly acceptedFrom?: string | undefined;
}

/** The name of a person's draft in storage. Without a handle the draft belongs to the page that shows none. */
export const draftRecord = (problemKey: string, handle: string): string => `${problemKey}@${handle.toLowerCase()}`;

/**
 * The person's draft of a problem. Versions 1 and 2 stored one draft per problem without a name: that one belongs to
 * the person who opens it first. A mark beside it says so, because moving the code could land over newer code.
 */
async function readStored(problemKey: string, handle: string): Promise<Stored> {
  const record = draftRecord(problemKey, handle);
  const [ownKey, ownMarkKey] = [STORAGE_KEYS.draft(record), STORAGE_KEYS.acceptedDraft(record)];
  const [oldKey, oldMarkKey] = [STORAGE_KEYS.draft(problemKey), STORAGE_KEYS.acceptedDraft(problemKey)];
  const ownerKey = STORAGE_KEYS.draftOwner(problemKey);
  const stored = await browser.storage.local.get([ownKey, ownMarkKey, oldKey, oldMarkKey, ownerKey]);
  const [ownMark, oldMark] = [stored[ownMarkKey], stored[oldMarkKey]] as (AcceptedMark | undefined)[];
  const acceptedFrom = (draft: StoredDraft): string | undefined =>
    [ownMark, oldMark].find((mark) => draft.sent && mark?.sent === draft.sent)?.handle ?? draft.acceptedFrom;
  const own = stored[ownKey] as StoredDraft | undefined;
  if (own) return { draft: own, acceptedFrom: acceptedFrom(own) };
  const old = stored[oldKey] as StoredDraft | undefined;
  if (!old) return { draft: null };
  const owner = (stored[ownerKey] as string | undefined) ?? acceptedFrom(old);
  if (owner && !isSamePerson(owner, handle)) return { draft: null };
  if (!stored[ownerKey] && handle) {
    // A full disk must not keep the person from the code.
    await browser.storage.local.set({ [ownerKey]: handle }).catch(() => undefined);
  }
  return { draft: old, acceptedFrom: acceptedFrom(old) };
}

/**
 * What the person's submissions say about the submission that sent `draft`; `null` when their newest one of the problem
 * is another. The list can be older than the submission, so a rejected attempt of a minute ago says nothing about it.
 */
function verdictOnDraft(draft: StoredDraft, progress: ProblemProgress | undefined): 'accepted' | 'not-accepted' | null {
  if (!draft.sent || !progress || String(progress.lastId) !== draft.sent || progress.lastVerdict === 'TESTING')
    return null;
  if (progress.lastVerdict !== 'OK') return 'not-accepted';
  return progress.lastOnPretests ? null : 'accepted';
}

/**
 * Sets the draft that submission `sent` sent aside. The mark has a key of its own, because writing the draft back would
 * put this code over what the person typed since it was read.
 */
const setAside = (problemKey: string, sent: string, handle: string): Promise<void> =>
  browser.storage.local.set({
    [STORAGE_KEYS.acceptedDraft(draftRecord(problemKey, handle))]: { sent, handle } satisfies AcceptedMark,
  });

/**
 * The draft of a problem. A draft whose submission was accepted for good on another page, where no submit box saw the
 * verdict, is set aside here and reads as none. One that was hacked or failed the full tests later comes back. Asks
 * Codeforces nothing.
 */
export async function readDraft(problemKey: string, handle: string): Promise<StoredDraft | null> {
  const { draft, acceptedFrom } = await readStored(problemKey, handle);
  if (!draft?.sent) return draft;
  const live = (await readLiveState()).subs[draft.sent];
  const progress = (await peekUserSummary(handle))?.value.problems.find(({ key }) => key === problemKey);
  const known = verdictOnDraft(draft, progress);
  if (acceptedFrom) {
    if (known !== 'not-accepted' || !isSamePerson(acceptedFrom, handle)) return null;
    return { ...draft, acceptedFrom: undefined };
  }
  if (known !== 'accepted' && !isFinalAccept(live?.verdict, live?.testset)) return draft;
  await setAside(problemKey, draft.sent, handle);
  return null;
}

const isSamePerson = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** The code of the person's accepted submission, which `readDraft` leaves out. */
export async function readAcceptedCode(problemKey: string, handle: string): Promise<StoredDraft | null> {
  const { draft, acceptedFrom } = await readStored(problemKey, handle);
  return acceptedFrom && isSamePerson(acceptedFrom, handle) ? draft : null;
}

/** Saves the person's draft of a problem. */
export function saveDraft(problemKey: string, handle: string, draft: StoredDraft): Promise<void> {
  return browser.storage.local.set({ [STORAGE_KEYS.draft(draftRecord(problemKey, handle))]: draft });
}

/** Deletes the person's draft of a problem, also one of version 1 or 2 that is theirs. */
export async function removeDraft(problemKey: string, handle: string): Promise<void> {
  // Before any read, so that code saved after this call stays.
  await browser.storage.local.remove(STORAGE_KEYS.draft(draftRecord(problemKey, handle)));
  const ownerKey = STORAGE_KEYS.draftOwner(problemKey);
  const owner = (await browser.storage.local.get<Record<string, string | undefined>>(ownerKey))[ownerKey];
  if (owner && isSamePerson(owner, handle))
    await browser.storage.local.remove([STORAGE_KEYS.draft(problemKey), ownerKey]);
}

/** Sets the draft that submission `id` sent aside, once it was accepted for good; a draft edited since then stays. */
export async function setSentDraftAside(problemKey: string, id: string, handle: string): Promise<void> {
  const { draft } = await readStored(problemKey, handle);
  if (draft?.sent === id) await setAside(problemKey, id, handle);
}

/** Sets the sent draft of a problem aside when fresh `progress` says its submission was accepted for good. */
export async function setAcceptedDraftAside(progress: ProblemProgress, handle: string): Promise<void> {
  const { draft, acceptedFrom } = await readStored(progress.key, handle);
  if (draft?.sent && !acceptedFrom && verdictOnDraft(draft, progress) === 'accepted')
    await setAside(progress.key, draft.sent, handle);
}

/** A draft as the code that is kept beside another one. */
export const earlierCode = ({ code, t, lang }: StoredDraft): EarlierCode => ({ code, t, ...(lang && { lang }) });

/** Puts codes behind each other, each with the ones it holds, so that "Restore" gives them back one after the other. */
export function inTurn(...codes: readonly (EarlierCode | null | undefined)[]): EarlierCode | undefined {
  const all: EarlierCode[] = [];
  for (const first of codes) {
    let next = first;
    while (next) {
      const { code } = next;
      if (code.trim() && !all.some((one) => one.code === code)) all.push(next);
      next = next.replaced;
    }
  }
  return all.reduceRight<EarlierCode | undefined>(
    (replaced, code) => ({ ...earlierCode(code), ...(replaced && { replaced }) }),
    undefined,
  );
}

/** Makes the code of a submission the draft of its problem. Unsent code that was there is put aside in the draft. */
export async function saveSubmissionAsDraft(
  problemKey: string,
  handle: string,
  code: string,
  lang?: CodeLanguage,
): Promise<void> {
  const { draft: existing } = await readStored(problemKey, handle);
  const unsent = existing?.code.trim() && !existing.sent && existing.code !== code ? existing : null;
  const replaced = unsent ? earlierCode(unsent) : existing?.replaced;
  await saveDraft(problemKey, handle, { code, t: Date.now(), ...(lang && { lang }), ...(replaced && { replaced }) });
}
