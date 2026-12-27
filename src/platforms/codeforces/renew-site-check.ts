interface CheckWidget {
  readonly reset: (id?: string) => void;
}

/**
 * Makes the check that Codeforces has on the page start again, with the public call that Codeforces' own page makes
 * when a check expires. The person, or Cloudflare by itself, completes the new check. Nothing reads or fills it here.
 */
export function renewSiteCheck(): void {
  const page = window as { turnstile?: CheckWidget; grecaptcha?: CheckWidget; hcaptcha?: CheckWidget };
  for (const widget of [page.turnstile, page.grecaptcha, page.hcaptcha]) {
    try {
      widget?.reset();
    } catch {
      // A script that is on the page without a widget throws.
    }
  }
}
