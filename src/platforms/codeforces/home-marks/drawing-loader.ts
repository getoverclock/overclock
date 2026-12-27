import { browser } from 'wxt/browser';

import { STORAGE_KEYS } from '@/platforms/codeforces/storage-keys';
import { colorOfMark, findHomeMark, HOME_MARKS, isHomeMark } from '@/themes/home-marks';

import {
  DRAW_MESSAGE,
  type HomeMarkDrawing,
  type HomeMarkForms,
  type HomeMarkMessage,
  type HomeMarkRequest,
  LIST_MESSAGE,
  readKeptDrawing,
} from './drawing';
import { finishDrawing } from './paint';

/** Reads one file of `home-marks/` in the package (`wxt.config.ts` puts them there). No page can read these files. */
async function readForms(mark: string): Promise<HomeMarkForms> {
  const url = new URL(`home-marks/${mark}.json`, browser.runtime.getURL('/'));
  return (await (await fetch(url)).json()) as HomeMarkForms;
}

async function drawAndKeep(wanted: HomeMarkRequest): Promise<HomeMarkDrawing> {
  const drawing = finishDrawing(wanted, await readForms(wanted.mark));
  await browser.storage.local.set({ [STORAGE_KEYS.homeMarkDrawing]: drawing });
  return drawing;
}

/**
 * Background side of the home mark: draws the one mark a page asks for and keeps it for the first frame of the next
 * page, and gives the picker the forms of the marks it shows. After an update it draws the kept mark again, because the
 * new version may have a new drawing.
 */
export function startHomeMarkLoader(): void {
  browser.runtime.onMessage.addListener(
    (message: HomeMarkMessage | null, _sender, sendResponse: (answer: unknown) => void) => {
      const answer = (work: Promise<unknown>): true => {
        work.then(sendResponse, (error: unknown) => {
          console.error('[Overclock] the home mark did not load', error);
          sendResponse(null);
        });
        return true;
      };
      if (message?.type === LIST_MESSAGE)
        return answer(
          Promise.all(
            HOME_MARKS.filter(({ id }) => message.marks?.includes(id)).map(
              async ({ id }) => [id, await readForms(id)] as const,
            ),
          ).then(Object.fromEntries),
        );
      if (message?.type !== DRAW_MESSAGE || !isHomeMark(message.mark)) return undefined;
      const { mark, form = 'm' } = message;
      return answer(drawAndKeep({ mark, color: colorOfMark(findHomeMark(mark), message.color), form }));
    },
  );
  browser.runtime.onInstalled.addListener(() => {
    void readKeptDrawing()
      .then((kept) => (kept && isHomeMark(kept.mark) ? drawAndKeep(kept) : null))
      .catch(() => undefined);
  });
}
