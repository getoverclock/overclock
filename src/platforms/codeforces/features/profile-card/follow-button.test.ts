import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { followButton } from './follow-button';

let box: HTMLElement;
let requests: string[];
/** What Codeforces answers; `null` never answers. */
let saves: boolean | null;

const shown = (): HTMLImageElement[] =>
  [...box.querySelectorAll<HTMLImageElement>('img.friendStar')].filter((star) => star.style.display !== 'none');

/** Codeforces' own script: a saved click hides the pressed star and adds a new one of the other kind behind it. */
function listen(star: HTMLImageElement): void {
  star.addEventListener('click', () => {
    const adds = star.classList.contains('addFriend');
    requests.push(adds ? 'add' : 'remove');
    if (!saves) return;
    const next = star.cloneNode() as HTMLImageElement;
    next.className = `${adds ? 'removeFriend' : 'addFriend'} friendStar`;
    star.style.display = 'none';
    star.after(next);
    listen(next);
  });
}

function mount(kind: 'addFriend' | 'removeFriend'): HTMLButtonElement {
  document.body.innerHTML = `<div class="userbox"><h1><a href="/profile/someone">someone</a><img class="${kind} friendStar"></h1></div>`;
  box = document.querySelector<HTMLElement>('.userbox') ?? document.body;
  shown().forEach(listen);
  const button = followButton(box);
  if (!button) throw new Error('missing button');
  document.body.append(button);
  return button;
}

const state = (button: HTMLButtonElement): (string | null)[] => [
  button.textContent,
  button.getAttribute('aria-pressed'),
];
/** Lets the mutation observer run. */
const observed = (): Promise<unknown> => vi.advanceTimersByTimeAsync(1);

beforeEach(() => {
  vi.useFakeTimers();
  requests = [];
  saves = true;
});

afterEach(() => {
  vi.useRealTimers();
});

it("is not there without a star of Codeforces, as on the person's own profile", () => {
  expect(followButton(document.createElement('div'))).toBeNull();
});

it.each([
  ['addFriend', ['add', 'remove', 'add'], ['Following', 'Follow', 'Following']],
  ['removeFriend', ['remove', 'add', 'remove'], ['Follow', 'Following', 'Follow']],
] as const)('follows and unfollows again and again from %s, one request for each click', async (kind, sent, labels) => {
  const button = mount(kind);
  for (const [index, label] of labels.entries()) {
    button.click();
    await observed();
    expect(state(button)).toEqual([label, String(label === 'Following')]);
    expect(requests).toEqual(sent.slice(0, index + 1));
  }
  expect(shown()).toHaveLength(1);
});

it('follows a change that was made on the star itself', async () => {
  const button = mount('addFriend');
  shown()[0]?.click();
  await observed();
  expect(state(button)).toEqual(['Following', 'true']);
});

it('ignores a click that a page script makes', async () => {
  const button = mount('addFriend');
  clickFromPageScript(button);
  await observed();
  expect(requests).toEqual([]);
  expect(state(button)).toEqual(['Follow', 'false']);
});

it('waits for the answer, takes no second click meanwhile, and never asks again by itself', async () => {
  saves = null;
  const button = mount('addFriend');
  button.click();
  button.click();
  expect(button.textContent).toBe('Saving');
  expect(button.getAttribute('aria-disabled')).toBe('true');
  await vi.advanceTimersByTimeAsync(9_000);
  expect(button.textContent).toBe('Saving');
  await vi.advanceTimersByTimeAsync(60_000);
  expect(button.textContent).toBe('Not saved. Try again');
  expect(button.getAttribute('aria-disabled')).toBe('false');
  expect(requests).toEqual(['add']);
  saves = true;
  button.click();
  await observed();
  expect(requests).toEqual(['add', 'add']);
  expect(state(button)).toEqual(['Following', 'true']);
});
