import type { ModelContext } from '@/platforms/codeforces/analytics/skill-model';

/** Words that change between "you" on one's own profile and the handle on someone else's. */
export interface Voice {
  readonly You: string;
  readonly your: string;
  /** Verb ending: "solve" or "solves". */
  readonly s: string;
  /** Verb ending: "finish" or "finishes". */
  readonly es: string;
  readonly do: string;
}

/** The {@link Voice} for the profile being viewed. */
export function voice(context: Pick<ModelContext, 'handle' | 'viewingSelf'>): Voice {
  return context.viewingSelf
    ? { You: 'You', your: 'your', s: '', es: '', do: 'do' }
    : {
        You: context.handle,
        your: `${context.handle}'s`,
        s: 's',
        es: 'es',
        do: 'does',
      };
}
