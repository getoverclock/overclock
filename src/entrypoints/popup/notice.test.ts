import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fakeBrowser } from 'wxt/testing/fake-browser';

import { FLAGS_KEY, type StoredFlags } from '@/core/availability/remote-flags';
import { saveSettings } from '@/settings/settings';

const HTML = readFileSync(join(import.meta.dirname, 'index.html'), 'utf8');

async function openPopup(
  notice: string,
  off: string[],
): Promise<{ notice: HTMLElement; paused: HTMLElement; offer: HTMLElement }> {
  vi.resetModules();
  await fakeBrowser.storage.local.set({
    [FLAGS_KEY]: { askedAt: 1, file: { notice, rules: [{ off, upTo: null }] } } satisfies StoredFlags,
  });
  document.body.innerHTML =
    /<body[^>]*>([\s\S]*)<\/body>/.exec(HTML)?.[1]?.replace(/<script[\s\S]*<\/script>/, '') ?? '';
  await import('./main');
  const paused = document.querySelector<HTMLElement>('#paused')!;
  const offer = document.querySelector<HTMLElement>('#pause')!;
  await vi.waitFor(() => {
    expect(paused.childElementCount + offer.childElementCount).toBeGreaterThan(0);
  });
  return { notice: document.querySelector<HTMLElement>('#notice')!, paused, offer };
}

describe('popup while a remote flag applies', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    vi.stubEnv('OC_FLAGS_ADDRESS', 'https://flags.example/flags.json');
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({ version: '1.0.0' } as never);
    vi.spyOn(fakeBrowser.tabs, 'query').mockResolvedValue([] as never);
    vi.spyOn(fakeBrowser.permissions, 'contains').mockResolvedValue(false as never);
    Object.assign(fakeBrowser.storage.local, { getBytesInUse: () => Promise.resolve(0) });
    Object.defineProperty(document, 'fonts', { value: { ready: Promise.resolve() }, configurable: true });
    const append = document.head.append.bind(document.head);
    vi.spyOn(document.head, 'append').mockImplementation((...nodes) => {
      for (const node of nodes) {
        if (node instanceof HTMLLinkElement) node.dispatchEvent(new Event('load'));
        else append(node);
      }
    });
    await saveSettings({ theme: 'overclock-light' });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('shows the words of the file as text, never as markup', async () => {
    const words = '<img src=x onerror="alert(1)"><b>Submit is off.</b>';
    const { notice } = await openPopup(words, ['feature:problem-page']);
    expect(notice.hidden).toBe(false);
    expect(notice.childElementCount).toBe(0);
    expect(notice.textContent).toBe(words);
  });

  it('has a standard line when the file has no words, and keeps the saved theme chosen under `skin`', async () => {
    const { notice } = await openPopup('', ['skin']);
    expect(notice.textContent).toContain('Themes are switched off for now');
    expect(document.querySelector('[data-id="overclock-light"]')?.getAttribute('aria-selected')).toBe('true');
  });

  it('says that everything is off under `all` and offers no button that could not work', async () => {
    const { notice, paused, offer } = await openPopup('', ['all']);
    expect(notice.hidden).toBe(true);
    expect(offer.hidden).toBe(true);
    expect(paused.textContent).toContain('Overclock is switched off for now');
    expect(paused.querySelector('button')).toBeNull();
  });

  it('shows nothing when no rule applies', async () => {
    const { notice } = await openPopup('Old words.', []);
    expect(notice.hidden).toBe(true);
    expect(notice.textContent).toBe('');
  });
});
