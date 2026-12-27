import { currentHandle } from './session';

describe('currentHandle', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('reads the native header link, not the links of the Overclock account menu', () => {
    document.body.innerHTML = `
      <div class="lang-chooser">
        <div><a href="/profile/tourist">tourist</a> | <a href="/abc/logout">Logout</a></div>
        <div class="oc oc-user">
          <a href="/profile/tourist">tourist</a>
          <a href="/profile/tourist">Profile</a>
        </div>
      </div>`;
    expect(currentHandle()).toBe('tourist');
  });

  it('is empty when signed out', () => {
    document.body.innerHTML = '<div class="lang-chooser"><a href="/enter">Enter</a></div>';
    expect(currentHandle()).toBe('');
  });
});
