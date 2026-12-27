import { profilePath } from '@/platforms/codeforces/components/user-handle/user-handle';
import { newEntryHref } from '@/platforms/codeforces/new-entry-link';

import type { PaletteItem } from './palette-list';
import { OTHER_NAMES } from './typed-words';

let built: { readonly handle: string; readonly newEntry: string; readonly rows: readonly PaletteItem[] } | null = null;

/** The pages the palette opens by name. The rows with `typedOnly` stay out of the empty palette. */
export function pageRows(handle: string): readonly PaletteItem[] {
  const newEntry = handle && newEntryHref(handle);
  if (built?.handle !== handle || built.newEntry !== newEntry)
    built = { handle, newEntry, rows: buildPageRows(handle, newEntry) };
  return built.rows;
}

function buildPageRows(handle: string, newEntry: string): PaletteItem[] {
  const rows: (Omit<PaletteItem, 'kind'> | false)[] = [
    !!handle && {
      title: 'My profile',
      keys: ['g', 'u'],
      href: profilePath(handle),
      aliases: ['profile', handle.toLowerCase()],
      keywords: 'account me',
    },
    !!handle && {
      title: 'My submissions',
      href: `/submissions/${handle}`,
      aliases: ['submissions'],
      keywords: 'status verdicts solutions',
    },
    { title: 'Problemset', keys: ['g', 'p'], href: '/problemset', aliases: ['problems'], keywords: 'problem list' },
    { title: 'Contests', keys: ['g', 'o'], href: '/contests', keywords: 'upcoming rounds register' },
    !!handle && { title: 'Friends', href: '/friends', keywords: 'people following' },
    {
      title: 'Gym',
      href: '/gyms',
      aliases: ['gyms'],
      keywords: 'training contests',
      typedOnly: true,
    },
    {
      title: 'Rating',
      href: '/ratings',
      aliases: ['ratings'],
      keywords: 'top users ranking leaderboard',
      typedOnly: true,
    },
    { title: 'Submit', href: '/problemset/submit', keywords: 'send code solution', typedOnly: true },
    { title: 'Status', href: '/problemset/status', keywords: 'queue verdicts submissions', typedOnly: true },
    { title: 'Standings', href: '/problemset/standings', keywords: 'problemset most solved', typedOnly: true },
    {
      title: 'Custom test',
      href: '/problemset/customtest',
      aliases: ['custom invocation'],
      keywords: 'run code',
      typedOnly: true,
    },
    {
      title: 'Groups',
      href: handle ? '/groups/my' : '/groups',
      aliases: ['my groups'],
      keywords: 'mashup',
      typedOnly: true,
    },
    { title: 'Top', href: '/top', keywords: 'blog posts entries', typedOnly: true },
    { title: 'API', href: '/apiHelp', keywords: 'methods documentation', typedOnly: true },
    !!handle && {
      title: 'Favourites',
      href: '/favourite/problems',
      aliases: ['favorites', 'my favourites', 'my favorites'],
      keywords: 'saved problems starred',
      typedOnly: true,
    },
    !!handle && {
      title: 'Talks',
      href: '/usertalk',
      aliases: ['messages', 'my talks'],
      keywords: 'private chat inbox',
      typedOnly: true,
    },
    !!handle && { title: 'My blog', href: `/blog/${handle}`, aliases: ['blog'], typedOnly: true },
    !!handle && {
      title: 'Write a blog entry',
      href: newEntry,
      aliases: ['new post', 'new entry', 'write blog', 'new blog'],
      keywords: 'post article',
      typedOnly: true,
    },
    !!handle && {
      title: 'My comments',
      href: `/comments/with/${handle}`,
      aliases: ['comments'],
      keywords: 'blog replies',
      typedOnly: true,
    },
    !!handle && { title: 'My contests', href: `/contests/with/${handle}`, keywords: 'history rounds', typedOnly: true },
    { title: 'Home', href: '/', keywords: 'main page blog posts news', typedOnly: true },
    { title: 'Catalog', href: '/catalog', keywords: 'articles blog', typedOnly: true },
    { title: 'Edu', href: '/edu/courses', keywords: 'education courses lessons', typedOnly: true },
    { title: 'Calendar', href: '/calendar', keywords: 'dates schedule', typedOnly: true },
    { title: 'Help', href: '/help', keywords: 'faq rules', typedOnly: true },
    !!handle && {
      title: 'Codeforces account settings',
      sub: 'Password, email and name on codeforces.com',
      href: '/settings/general',
      aliases: ['codeforces settings', 'account settings', 'password', 'change password', 'email', 'пароль'],
      keywords: 'account preferences',
      typedOnly: true,
    },
  ];
  return rows
    .filter((row) => row !== false)
    .map((row) => ({
      kind: 'Go to',
      ...row,
      aliases: [...(row.aliases ?? []), ...(OTHER_NAMES[row.title] ?? [])],
    }));
}
