import { currentHandle } from '@/platforms/codeforces/session';

/** A rating as Codeforces shows it, with the rank class that colors it, such as `user-cyan`. */
export interface RatedValue {
  readonly text: string;
  readonly rankClass: string;
}

/** A relative time such as "6 years ago", with the exact date Codeforces puts in its tooltip. */
export interface ShownTime {
  readonly text: string;
  readonly exact: string;
}

/** Everything the Codeforces user box on a profile page shows, read from its markup. */
export interface UserboxFacts {
  readonly handleLink: HTMLAnchorElement | null;
  readonly rankTitle: string;
  readonly rankClass: string;
  /** The large profile photo, or null when the user has none. */
  readonly photo: string | null;
  readonly badges: readonly { readonly src: string; readonly title: string }[];
  /** Name and location lines, kept as markup because they link to rating pages. */
  readonly infoLines: readonly HTMLElement[];
  readonly rating: RatedValue | null;
  readonly maxRating: RatedValue | null;
  readonly maxRankTitle: string;
  readonly contribution: number | null;
  readonly followers: number | null;
  readonly lastVisit: (ShownTime & { readonly online: boolean }) | null;
  readonly registered: ShownTime | null;
  readonly email: string | null;
  readonly blogEntries: number | null;
  readonly links: Readonly<Partial<Record<UserboxLink, string>>>;
  /** Lines of the box that none of the facts above covers, such as "Problemset submissions" or a line added later. */
  readonly otherLines: readonly { readonly text: string; readonly href: string | null }[];
  /** True on the signed-in user's own profile: it offers photo changes, or names the person in the page header. */
  readonly isOwn: boolean;
}

export type UserboxLink = 'blog' | 'comments' | 'talks' | 'sendMessage' | 'writeEntry' | 'friends' | 'settings';

const LINKS: readonly (readonly [UserboxLink, string])[] = [
  ['blog', 'a[href^="/blog/"]:not([href^="/blog/entry"])'],
  ['comments', 'a[href^="/comments/with/"]'],
  ['sendMessage', 'a[href^="/usertalk?other="]'],
  ['talks', 'a[href^="/usertalk"]:not([href*="?other="])'],
  ['writeEntry', 'a[href^="/blog/entry/new"]'],
  ['friends', 'a[href="/friends"]'],
  ['settings', 'a[href^="/settings/"]'],
];

function rankClassOf(node: Element | null | undefined): string {
  return [...(node?.classList ?? [])].find((name) => name.startsWith('user-')) ?? '';
}

function itemWithIcon(items: readonly HTMLLIElement[], iconFile: string): HTMLLIElement | undefined {
  return items.find((item) => item.querySelector(`img[src*="/${iconFile}"]`));
}

// The bitmap icon adapter puts a `span.oc-ico` after each icon image, often before the profile has been read.
const VALUE_SPAN = 'span:not(.oc-ico)';

function numberIn(text: string | undefined): number | null {
  const match = /[-+]?\d+/.exec((text ?? '').replace(/\s/g, ''));
  return match ? Number(match[0]) : null;
}

/** Reads the facts of a Codeforces `.userbox`. Works in every site language, since it reads structure and icons. */
export function readUserbox(box: Element): UserboxFacts {
  const items = [...box.querySelectorAll<HTMLLIElement>('.info > ul > li')];
  const ratingItem = itemWithIcon(items, 'rating-24x24.png');
  const ratingSpans = ratingItem ? [...ratingItem.querySelectorAll(`:scope > ${VALUE_SPAN}`)] : [];
  const maxSpans = ratingItem ? [...ratingItem.querySelectorAll(`.smaller > ${VALUE_SPAN}`)] : [];
  const contributionItem = itemWithIcon(items, 'star_blue_24.png');
  const followersItem = items.find(
    (item) => item.querySelector('img[src*="star_yellow_24"]') && !item.querySelector('a'),
  );
  const emailItem = itemWithIcon(items, 'mail.png');
  const plainItems = items.filter((item) => !item.querySelector('img') && item.querySelector(VALUE_SPAN));
  const timeOf = (item: HTMLLIElement | undefined): ShownTime | null => {
    const span = item?.querySelector(VALUE_SPAN);
    return span ? { text: span.textContent.trim(), exact: span.getAttribute('title') ?? '' } : null;
  };
  const lastVisitItem = plainItems.length > 1 ? plainItems[0] : undefined;
  const lastVisit = timeOf(lastVisitItem);
  const photo = [...box.querySelectorAll<HTMLImageElement>('.title-photo img')].find(
    (img) => !img.closest('.badge'),
  )?.src;
  const rankSpan = box.querySelector('.user-rank span');
  const links: Partial<Record<UserboxLink, string>> = {};
  for (const [name, selector] of LINKS) {
    const href = box.querySelector<HTMLAnchorElement>(`.info ul ${selector}`)?.getAttribute('href');
    if (href) links[name] = href;
  }
  const known = new Set([ratingItem, contributionItem, followersItem, emailItem, lastVisitItem, plainItems.at(-1)]);
  const knownLinks = LINKS.map(([, selector]) => selector).join(', ');
  const otherLines = items.flatMap((item) => {
    if (known.has(item)) return [];
    const others = [...item.querySelectorAll('a')].filter(
      (link) => !link.matches(knownLinks) && link.textContent.trim(),
    );
    if (others.length) return others.map((a) => ({ text: a.textContent.trim(), href: a.getAttribute('href') }));
    const text = item.textContent.replace(/\s+/g, ' ').trim();
    return item.querySelector('a') || !text ? [] : { text, href: null };
  });
  const handleLink = box.querySelector<HTMLAnchorElement>('.main-info h1 a');
  const handle = handleLink?.textContent.trim().toLowerCase();
  return {
    otherLines,
    handleLink,
    rankTitle: rankSpan?.textContent.trim() ?? '',
    rankClass: rankClassOf(rankSpan),
    photo: photo && !/no-title|no-avatar/.test(photo) ? photo : null,
    badges: [...box.querySelectorAll<HTMLImageElement>('.badge img')].map((img) => ({
      src: img.src,
      title: img.title,
    })),
    infoLines: [...box.querySelectorAll<HTMLElement>('.main-info > div:not(.user-rank) > div')],
    rating: ratingSpans[0] ? { text: ratingSpans[0].textContent.trim(), rankClass: rankClassOf(ratingSpans[0]) } : null,
    maxRating: maxSpans[1] ? { text: maxSpans[1].textContent.trim(), rankClass: rankClassOf(maxSpans[1]) } : null,
    maxRankTitle: maxSpans[0]?.textContent.trim().replace(/,$/, '') ?? '',
    contribution: numberIn(contributionItem?.querySelector(VALUE_SPAN)?.textContent),
    followers: numberIn(followersItem?.textContent),
    lastVisit: lastVisit
      ? { ...lastVisit, online: !lastVisitItem?.querySelector(VALUE_SPAN)?.classList.contains('format-humantime') }
      : null,
    registered: timeOf(plainItems.at(-1)),
    email: emailItem?.textContent.trim() ?? null,
    blogEntries: numberIn(
      /\((\d+)\)/.exec(
        [...box.querySelectorAll('.info ul a[href^="/blog/"]')].map((a) => a.textContent).join(' '),
      )?.[1],
    ),
    links,
    isOwn: !!box.querySelector('#change-title-photo') || (!!handle && handle === currentHandle().toLowerCase()),
  };
}
