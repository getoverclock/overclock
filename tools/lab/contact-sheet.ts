import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { launchOfflineChromium } from './browser';
import type { LabPage } from './pages';

interface SheetEntry {
  readonly page: string;
  readonly theme: string;
  readonly file: string | null;
  readonly audit: number | null;
  readonly consoleErrors: readonly string[];
}

const escapeHtml = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** Writes one grid image per theme (`sheet-<theme>.png`): the top of every page with its label, audit count and errors. */
export async function writeContactSheets(
  dir: string,
  themes: readonly string[],
  entries: readonly SheetEntry[],
  pages: readonly LabPage[],
): Promise<string[]> {
  const browser = await launchOfflineChromium({ headless: true });
  const files: string[] = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1800, height: 900 } });
    for (const theme of themes) {
      const cells = entries
        .filter((entry) => entry.theme === theme)
        .map((entry) => {
          const label = pages.find((p) => p.id === entry.page)?.label ?? entry.page;
          const image = entry.file
            ? `<img src="${pathToFileURL(join(dir, entry.file)).href}">`
            : '<div class="missing">failed</div>';
          const notes = [
            entry.audit === null ? 'audit n/a' : `audit ${entry.audit}`,
            entry.consoleErrors.length ? `${entry.consoleErrors.length} console errors` : '',
          ].filter(Boolean);
          return `<figure>${image}<figcaption><b>${escapeHtml(label)}</b> ${escapeHtml(entry.page)}<br>${notes.join(', ')}</figcaption></figure>`;
        })
        .join('');
      const html = `<!doctype html><meta charset="utf-8"><style>
        body { margin: 16px; font: 13px system-ui, sans-serif; background: #e9e9ee; }
        h1 { font-size: 20px; margin: 0 0 12px; }
        main { display: grid; grid-template-columns: repeat(6, 1fr); gap: 12px; }
        figure { margin: 0; background: #fff; border: 1px solid #ccc; border-radius: 6px; overflow: hidden; }
        img, .missing { display: block; width: 100%; aspect-ratio: 1440 / 900; object-fit: cover; object-position: top; }
        .missing { display: grid; place-items: center; background: #fdd; color: #900; }
        figcaption { padding: 6px 8px; line-height: 1.35; }
      </style><h1>${escapeHtml(theme)}</h1><main>${cells}</main>`;
      const htmlFile = join(dir, `sheet-${theme}.html`);
      writeFileSync(htmlFile, html);
      await page.goto(pathToFileURL(htmlFile).href, { waitUntil: 'load' });
      const file = join(dir, `sheet-${theme}.png`);
      await page.screenshot({ path: file, fullPage: true });
      files.push(file);
    }
  } finally {
    await browser.close();
  }
  return files;
}
