/**
 * Checks that no letter typed right after Ctrl K is lost: it sends Ctrl K and 5 letters without waiting, on a CPU 6
 * times slower, for the first and the second open of 20 pages. Exits with an error when the search field misses one.
 *
 * pnpm exec tsx tools/lab/checks/palette-first-keys.mts <lab build> [pages]
 */
import { ensureMirror, launchLab, openLabPage } from '../browser';

const TEXT = 'rohan';
const CONTROL = 2;
const [build, pages = '20'] = process.argv.slice(2);
if (!build) throw new Error('Name a lab build, see `pnpm lab build <name>`');

await ensureMirror();
const lab = await launchLab({ build, viewport: { width: 1440, height: 900 }, scale: 1, keepProfile: false });
const typed: Record<'first open' | 'second open', string[]> = { 'first open': [], 'second open': [] };
try {
  for (let i = 0; i < Number(pages); i++) {
    const { page } = await openLabPage(lab.context, '/problemset/problem/4/A', 'overclock-dark');
    await page.waitForTimeout(1500);
    const session = await lab.context.newCDPSession(page);
    await session.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    const press = (letter: string, modifiers = 0): Promise<unknown>[] => {
      const code = letter.toUpperCase();
      const key = { modifiers, key: letter, code: `Key${code}`, windowsVirtualKeyCode: code.charCodeAt(0) };
      return [
        session.send('Input.dispatchKeyEvent', { ...key, type: 'keyDown', ...(modifiers ? {} : { text: letter }) }),
        session.send('Input.dispatchKeyEvent', { ...key, type: 'keyUp' }),
      ];
    };
    for (const open of ['first open', 'second open'] as const) {
      // Sent in order and not awaited one by one, so every key is on its way before the page handles the first.
      await Promise.all([press('k', CONTROL), ...[...TEXT].map((letter) => press(letter))].flat());
      await page.waitForTimeout(1500);
      typed[open].push(
        await page.evaluate(() => document.querySelector<HTMLInputElement>('.oc-palette input')?.value ?? '(closed)'),
      );
      await page.keyboard.press('Escape');
      await page.waitForTimeout(700);
    }
    await page.close();
  }
} finally {
  await lab.close();
}
for (const [open, texts] of Object.entries(typed)) {
  const wrong = texts.filter((text) => text !== TEXT);
  if (wrong.length) process.exitCode = 1;
  console.log(`${build}, ${open}: ${String(wrong.length)} of ${String(texts.length)} lost letters`, new Set(wrong));
}
