/** What pages and the service worker (`keeper.ts`) say to each other about submissions from the editor. */
import { browser } from 'wxt/browser';

import type { EditorRequest } from './request';

const ASK = 'oc-editor-submit';
const TELL = 'oc-editor-submit-news';

/** A submission that waits for the person, as its tab gets it. */
export interface WaitingRequest extends EditorRequest {
  readonly id: string;
  /** Time in milliseconds after which nothing is sent any more. */
  readonly expiresAt: number;
  /** The problem of the newest submission that came while this one waited, and was dropped. */
  readonly passedOver?: string;
}

/**
 * Where the connection stands. `off`: the switch is off. `stopped`: Overclock is paused or a flag switched the feature
 * off. `no-tab`: no Codeforces tab is open. `waiting`: nothing answers yet. `elsewhere`: the router sends the
 * submissions to another browser extension.
 */
export type EditorLinkState = 'off' | 'stopped' | 'no-tab' | 'waiting' | 'connected' | 'elsewhere';

/** What a press on Submit gets: the request is used up now, or it is too early, or nothing waits under that id. */
export type TakeAnswer =
  | { readonly taken: true }
  | { readonly taken: false; readonly waitMs: number }
  | { readonly taken: false; readonly gone: true };

interface Answers {
  /** A tab was opened or looked at: the worker connects when it should, and gives the request that waits for this tab. */
  readonly request: WaitingRequest | null;
  readonly take: TakeAnswer;
  /** The person pressed Cancel. */
  readonly cancel: null;
  /** The page has no submit box for the code. Not an answer of the person. */
  readonly 'no-box': null;
  readonly state: EditorLinkState;
  /** The person wants the submissions in this browser. */
  readonly use: null;
}

export type EditorQuestion = { [K in keyof Answers]: { readonly ask: K } }[keyof Answers] & { readonly id?: string };

export async function askEditorKeeper<K extends keyof Answers>(ask: K, id?: string): Promise<Answers[K]> {
  return browser.runtime.sendMessage({ type: ASK, ask, id });
}

/** Service worker side: answers every question with what `answer` resolves to. */
export function answerEditorQuestions(
  answer: (question: EditorQuestion, sender: { tabId?: number | undefined; path: string }) => Promise<unknown>,
): void {
  browser.runtime.onMessage.addListener(
    (message: (EditorQuestion & { type?: string }) | null, sender, sendResponse: (response: unknown) => void) => {
      if (message?.type !== ASK) return undefined;
      const isTopFrame = !sender.frameId;
      void answer(message, {
        tabId: isTopFrame ? sender.tab?.id : undefined,
        path: sender.url ? new URL(sender.url).pathname : '',
      }).then(sendResponse, () => {
        sendResponse(null);
      });
      return true;
    },
  );
}

/** What the worker tells a tab: ask again, because its request changed, or the reason of a refused submission. */
export type EditorNews = { readonly news: 'changed' } | { readonly news: 'refused'; readonly text: string };

/** Tells one tab. A tab that still loads has no listener; it asks when it starts. */
export async function tellTab(tabId: number, news: EditorNews): Promise<void> {
  await browser.tabs.sendMessage(tabId, { type: TELL, ...news }).catch(() => undefined);
}

export function onEditorNews(listener: (news: EditorNews) => void): void {
  browser.runtime.onMessage.addListener((message: (EditorNews & { type?: string }) | null) => {
    if (message?.type === TELL) listener(message);
    return undefined;
  });
}
