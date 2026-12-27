import { FLAGS_ADDRESS } from '../../src/core/availability/flags-address';
import { SHIPPED_LINKS, type SupportLinks } from '../../src/platforms/codeforces/support-links';

const LINKS_FILE = 'src/platforms/codeforces/support-links.ts';
const FLAGS_FILE = 'src/core/availability/flags-address.ts';

/** What a person misses while each address is empty. */
const WITHOUT: Readonly<Record<keyof SupportLinks | 'flags', string>> = {
  report: '"Report a problem" in the popup and in Customize opens no form',
  email: '"Report a problem" has no email address to fall back on',
  site: 'Overclock has no home page to name',
  privacy: 'the popup, Customize and the usage report view show no "Privacy" link',
  uninstall: 'no page asks for the reason after Overclock is removed',
  flags: 'no remote flag can switch off a broken feature',
};

const isAddress = (name: string, value: string): boolean =>
  name === 'email' ? /^[^\s@]+@[^\s@]+$/.test(value) : URL.canParse(value) && new URL(value).protocol === 'https:';

/**
 * The one message that stops a release while an address of the launch is empty or is no address, or null. Every other
 * build may have empty ones: they hide their links.
 */
export function launchAddressProblem(
  links: SupportLinks = SHIPPED_LINKS,
  flags: string = FLAGS_ADDRESS,
): string | null {
  const missing = Object.entries({ ...links, flags })
    .filter(([name, value]) => !isAddress(name, value))
    .map(([name, value]) => {
      const place = name === 'flags' ? `FLAGS_ADDRESS in ${FLAGS_FILE}` : `${name} in ${LINKS_FILE}`;
      const what =
        value === ''
          ? 'is empty'
          : `is ${JSON.stringify(value)}, which is no ${name === 'email' ? 'email' : 'https'} address`;
      return `- ${place} ${what}: ${WITHOUT[name as keyof typeof WITHOUT]}.`;
    });
  if (missing.length === 0) return null;
  return `This is no release yet: ${missing.length} of ${Object.keys(WITHOUT).length} addresses are missing. Set them (docs/release/releasing.md, "The six addresses"):\n${missing.join('\n')}`;
}
