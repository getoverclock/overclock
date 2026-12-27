/** Codeforces' page keeps these two values in its scripts and puts them in the form when it is sent. */
const FILLED_ON_SUBMIT = ['ftaa', 'bfaa'] as const;

/** Every field that the site's own form sends, with the values that the page's script adds on a submit. */
export function formFields(form: HTMLFormElement): FormData {
  const data = new FormData(form);
  for (const name of FILLED_ON_SUBMIT) {
    if (data.get(name) !== '') continue;
    const assignment = new RegExp(`window\\._${name}\\s*=\\s*"([^"]*)"`);
    const value = [...document.scripts].map(({ text }) => assignment.exec(text)?.[1]).find(Boolean);
    if (value) data.set(name, value);
  }
  return data;
}

/**
 * Puts the session of `fresh`, the form in a new copy of the page, in what the open page sends. A page that is open
 * for long can hold a token of an old session.
 */
export function takeSessionOf(fresh: HTMLFormElement, address: URL, data: FormData): void {
  const token = new FormData(fresh).get('csrf_token');
  if (typeof token !== 'string' || !token) return;
  data.set('csrf_token', token);
  if (address.searchParams.has('csrf_token')) address.searchParams.set('csrf_token', token);
}
