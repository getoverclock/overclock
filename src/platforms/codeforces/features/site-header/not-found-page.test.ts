import { siteHeader } from '.';

vi.mock('@/platforms/codeforces/api/queries', () => ({ getUserInfo: vi.fn(() => Promise.resolve({ value: {} })) }));

/** A page as the server writes it for a refusal: the header, then bare messages between lines. */
async function open(...messages: string[]): Promise<void> {
  document.body.innerHTML = `<div id="header"></div>${messages.map((text) => `<h3>${text}</h3><hr>`).join('')}`;
  document.body.removeAttribute('data-oc-page-state');
  await siteHeader.start(new URL('https://codeforces.com/nowhere'));
}

const title = (): string | undefined => document.querySelector('.oc-pagestate__title')?.textContent;
const hidden = (): string[] => [...document.querySelectorAll('h3[data-oc-repeated]')].map((line) => line.textContent);

describe('the page state of a bare server message', () => {
  it('replaces the two languages of "not found"', async () => {
    await open('The requested URL was not found on this server.', 'Запрошенный URL не найден на сервере.');
    expect(title()).toBe('Page not found');
    expect(hidden()).toHaveLength(2);
  });

  it('says another refusal in the words of the site, and keeps every further line', async () => {
    await open('You are blocked for 10 minutes', 'Write to the administrators');
    expect(title()).toBe('You are blocked for 10 minutes');
    expect(hidden()).toEqual(['You are blocked for 10 minutes']);
  });
});
