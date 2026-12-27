import { backToTopKeyboard } from './index';

describe('backToTopKeyboard', () => {
  it('names a button without a name, and keeps a name that already says the unread count', async () => {
    const url = new URL('https://codeforces.com/');
    for (const [name, wanted] of [
      [null, 'Back to top'],
      ['Back to top, 3 unread notifications', 'Back to top, 3 unread notifications'],
    ] as const) {
      const button = document.createElement('div');
      button.className = 'button-up';
      if (name) button.setAttribute('aria-label', name);
      document.body.replaceChildren(button);
      await backToTopKeyboard.start(url);
      expect(button.getAttribute('aria-label')).toBe(wanted);
    }
  });
});
