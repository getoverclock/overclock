import type { PackFacts, PackFault, PackId, PackStates } from './picture-packs';

/** Several packs as the one download that a person sees. */
export interface PacksSummary {
  /** `update`: every pack has pictures, and at least one has newer ones on the server. */
  readonly status: 'offer' | 'loading' | 'paused' | 'failed' | 'update' | 'ready';
  readonly fault: PackFault | null;
  /** Of the packs that are not complete. */
  readonly received: number;
  readonly bytes: number;
  /** Something is stored, whole or in part. */
  readonly canRemove: boolean;
}

export function summarize(facts: Partial<Record<PackId, PackFacts>>, states: PackStates): PacksSummary {
  const packs = (Object.keys(facts) as PackId[]).flatMap((pack) => {
    const known = facts[pack];
    return known ? [{ known, state: states[pack] }] : [];
  });
  const open = packs.filter(({ known, state }) => state?.status !== 'ready' || state.shown !== known.version);
  const failed = open.find(({ state }) => state?.status === 'failed')?.state;
  const has = (status: string): boolean => open.some(({ state }) => state?.status === status);
  const status =
    open.length === 0
      ? 'ready'
      : has('loading')
        ? 'loading'
        : failed
          ? 'failed'
          : has('paused')
            ? 'paused'
            : open.every(({ state }) => state?.shown)
              ? 'update'
              : 'offer';
  return {
    status,
    fault: status === 'failed' ? (failed?.fault ?? null) : null,
    received: open.reduce((sum, { state }) => sum + (state && state.status !== 'ready' ? state.received : 0), 0),
    bytes: open.reduce((sum, { known }) => sum + known.bytes, 0),
    canRemove: packs.some(({ state }) => state !== undefined && (state.shown !== null || state.received > 0)),
  };
}

/** The size as people read it: never 0.0, and one digit after the point. */
export const megabytes = (bytes: number): string => (Math.max(bytes, 100_000) / 1_000_000).toFixed(1);

const FAULTS: Readonly<Record<PackFault, string>> = {
  offline: 'The connection was lost. What is here stays.',
  server: 'Our server did not answer. Try again in a few minutes.',
  changed: 'A file failed its check. It was not kept.',
  full: 'There is no room left on the disk.',
  removed: 'The browser deleted the pictures.',
};

const count = (files: number, one: string, many: string): string =>
  `${files.toLocaleString('en-US')} ${files === 1 ? one : many}`;

/** "225 photos of places and 463 logos". */
export function packContents(facts: Partial<Record<PackId, PackFacts>>): string {
  return [
    facts.places && count(facts.places.files, 'photo of a place', 'photos of places'),
    facts.logos && count(facts.logos.files, 'logo', 'logos'),
  ]
    .filter(Boolean)
    .join(' and ');
}

/** On a page, under the name of one photo: "With 224 more and 463 logos. 7.9 MB, once." */
export function comesWith(facts: Partial<Record<PackId, PackFacts>>): string {
  const more = [
    facts.places && `${(facts.places.files - 1).toLocaleString('en-US')} more`,
    facts.logos && count(facts.logos.files, 'logo', 'logos'),
  ];
  const bytes = (facts.places?.bytes ?? 0) + (facts.logos?.bytes ?? 0);
  return `With ${more.filter(Boolean).join(' and ')}. ${megabytes(bytes)} MB, once.`;
}

/** The line under the title. `isSavingData`: the person asked the browser to load less. */
export function detailOf({ status, fault, received, bytes }: PacksSummary, isSavingData: boolean): string {
  const size = `${megabytes(bytes)} MB`;
  switch (status) {
    case 'offer':
      return `${size}, once. Then also offline.${isSavingData ? ' Your browser is set to save data.' : ''}`;
    case 'loading':
      return `${received > 0 ? megabytes(received) : '0'} of ${size}`;
    case 'paused':
      return `Paused at ${megabytes(received)} of ${size}`;
    case 'failed':
      return FAULTS[fault ?? 'server'];
    case 'update':
      return `Newer pictures are here, at most ${size}.`;
    case 'ready':
      return 'Downloaded. Also there offline.';
  }
}

/** The main button; null when there is nothing left to press. */
export function pressOf({ status, received }: PacksSummary): { label: string; act: 'download' | 'pause' } | null {
  switch (status) {
    case 'offer':
      return { label: 'Download', act: 'download' };
    case 'loading':
      return { label: 'Pause', act: 'pause' };
    case 'paused':
      return { label: 'Continue', act: 'download' };
    case 'failed':
      return { label: received > 0 ? 'Continue' : 'Try again', act: 'download' };
    case 'update':
      return { label: 'Update', act: 'download' };
    case 'ready':
      return null;
  }
}
