import type { BrowserContext, Page } from 'playwright';

const SAMPLE_NOTE = `Sort by the **right end**, see https://a.example/greedy.html first.

- Take the first one that fits
- [ ] Solve it again

https://youtu.be/dQw4w9WgXcQ?t=90

| Case | Answer |
| ---- | ------ |
| even | \`YES\`  |
| odd  | \`NO\`   |`;

/** Saves a note with a list, links, a video and a table on the problem at `path`, before that page is opened. */
export async function saveSampleNote(context: BrowserContext, path: string): Promise<void> {
  const [, contest, index] =
    /^\/(?:problemset\/problem\/(?=\d+\/)|contest\/(?=\d+\/problem\/))(\d+)\/(?:problem\/)?(\w+)$/.exec(path) ?? [];
  if (!contest || !index) throw new Error(`--note needs a problem page, and ${path} is not one`);
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await worker.evaluate(
    ([key, text]) => {
      const { local } = (
        globalThis as unknown as { chrome: { storage: { local: { set(items: object): Promise<void> } } } }
      ).chrome.storage;
      return local.set({ [key]: { text, t: Date.parse('2026-01-01') } });
    },
    [`note:${contest}${index}`, SAMPLE_NOTE] as const,
  );
}

/** Throws when the page does not show its note: a check with a note must not pass on a page without one. */
export async function assertNoteShows(page: Page): Promise<void> {
  const drawn = page.locator('.oc-note .cm-md-table').first();
  await drawn.waitFor({ state: 'attached', timeout: 10_000 }).catch(() => {
    throw new Error(`${page.url()} does not show the sample note, so this page tests no note`);
  });
}
