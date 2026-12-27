/**
 * The pages of one contest while its round runs, made from the saved pages of a finished contest. What differs was read
 * on the real pages of a running round: the words of the state, the countdown under them, and no row of a person who has
 * sent nothing yet.
 */
export function withRoundRunning(html: string, contestId: number): string {
  const countdown = `countdown before-contest-${String(contestId)}-finish`;
  const changed = html
    .replace(
      /(<span class="contest-state-phase">)Finished(<\/span>[\s\S]*?)<span class="contest-state-regular">Practice<\/span>/,
      `$1Contest is running$2<span class="contest-state-regular ${countdown}">01:18:56</span>`,
    )
    .replace(
      /(<span class="contest-status">)\s*Final standings\s*<\/span>/,
      '$1Contest is running</span> <br/><span class="countdown">01:18:38</span>',
    );
  if (changed === html) throw new Error('the saved page does not say that its contest is finished');
  return changed;
}

/** Friends standings without the row of the person who looks at them. */
export function withoutOwnRow(html: string): string {
  const own = /class="lang-chooser"[\s\S]*?href="\/profile\/([^"]+)"/.exec(html)?.[1];
  if (!own) throw new Error('the saved page has no signed-in person');
  return html.replace(/<tr\s[^>]*participantId="[\s\S]*?<\/tr>/g, (row) =>
    row.includes(`/profile/${own}"`) ? '' : row,
  );
}

/** Standings where these rows, counted from 1, have hacks such as "+9 : -2" in the hack cell that Codeforces leaves empty. */
export function withHacks(
  html: string,
  hacksOfRow: Readonly<Record<number, readonly [won: number, lost: number]>>,
): string {
  let row = 0;
  let written = 0;
  const changed = html.replace(/<tr\s[^>]*participantId="[\s\S]*?<\/tr>/g, (whole) => {
    const hacks = hacksOfRow[++row];
    if (!hacks) return whole;
    return whole.replace(/(<td style="font-size: 9px;">)[\s\S]*?(<\/td>)/, (_cell, start: string, end: string) => {
      written++;
      return `${start}
<span class="successfulChallengeCount" title="Successful hacking attempts">+${String(hacks[0])}</span>&nbsp;:&nbsp;<span class="unsuccessfulChallengeCount" title="Unsuccessful hacking attempts">-${String(hacks[1])}</span>
${end}`;
    });
  });
  if (written !== Object.keys(hacksOfRow).length) throw new Error('the saved standings miss a row or a hack cell');
  return changed;
}
