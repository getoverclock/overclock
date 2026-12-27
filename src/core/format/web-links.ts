/** A YouTube video a link leads to. */
export interface YouTubeVideo {
  readonly id: string;
  /** Where the link starts the video, in seconds; 0 for its start. */
  readonly start: number;
}

/** The only shape of a video id that ever gets into an address Overclock builds. */
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOST = /^(?:(?:www|m|music)\.)?youtube(?:-nocookie)?\.com$/;
const LONGEST_LABEL = 80;

/** `90`, `90s` or `1h2m3s` as seconds; 0 for anything else. */
function startSeconds(raw: string | null): number {
  const parts = /^(?:(\d{1,3})h)?(?:(\d{1,4})m)?(?:(\d{1,6})s?)?$/.exec(raw ?? '');
  return parts ? Number(parts[1] ?? 0) * 3600 + Number(parts[2] ?? 0) * 60 + Number(parts[3] ?? 0) : 0;
}

/** The video of a watch, short, live, embed or youtu.be address; null for any other address. */
export function youTubeVideo(href: string): YouTubeVideo | null {
  if (!URL.canParse(href)) return null;
  const url = new URL(href);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  let id: string | null | undefined;
  if (url.hostname === 'youtu.be') id = url.pathname.split('/')[1];
  else if (YOUTUBE_HOST.test(url.hostname))
    id =
      url.pathname === '/watch'
        ? url.searchParams.get('v')
        : /^\/(?:shorts|live|embed|v)\/([^/]+)\/?$/.exec(url.pathname)?.[1];
  if (!id || !VIDEO_ID.test(id)) return null;
  const start = url.searchParams.get('t') ?? url.searchParams.get('start') ?? /^#t=(.+)$/.exec(url.hash)?.[1] ?? null;
  return { id, start: startSeconds(start) };
}

/** Seconds as a player shows them: `1:30`, `1:02:03`. */
export function videoTime(seconds: number): string {
  const pair = (value: number): string => value.toString().padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return hours
    ? `${hours.toString()}:${pair(minutes)}:${pair(seconds % 60)}`
    : `${minutes.toString()}:${pair(seconds % 60)}`;
}

/** The host of an address without `www.`, and the last readable part of its path, or ''. */
export function siteLabel(href: string): { readonly site: string; readonly page: string } {
  if (!URL.canParse(href)) return { site: href.slice(0, LONGEST_LABEL), page: '' };
  const url = new URL(href);
  const last = url.pathname.split('/').findLast(Boolean) ?? '';
  let page = last;
  try {
    page = decodeURIComponent(last);
  } catch {
    // An address with a lone `%` shows as it is written.
  }
  // Control and direction marks could make the label read as another address.
  page = page.replace(/[\p{C}\s]+/gu, ' ').trim();
  return {
    site: url.hostname.replace(/^www\./, ''),
    page: page.length > LONGEST_LABEL ? `${page.slice(0, LONGEST_LABEL)}…` : page,
  };
}

/** One line of a note's plain text with each web address as a short name, as the note itself draws it. */
export function withReadableLinks(line: string): string {
  return line.replace(/https?:\/\/[^\s<>]+/g, (href) => {
    const video = youTubeVideo(href);
    if (video) return video.start ? `YouTube video from ${videoTime(video.start)}` : 'YouTube video';
    const { site, page } = siteLabel(href);
    return page ? `${site}/${page}` : site;
  });
}
