import type { PlacePicture } from '../../src/platforms/codeforces/ratings/place-picture-data';

const plain = (text: string): string => text.replace(/[\\`*_[\]<>#|]/gu, String.raw`\$&`);
const link = (text: string, address: string): string =>
  `[${plain(text)}](${address.replaceAll('(', '%28').replaceAll(')', '%29')})`;

/** The credits of every picture as a page of the repository, one line per picture. */
export function placeCreditsPage(pictures: readonly PlacePicture[]): string {
  const lines = [...pictures]
    .sort((a, b) => a.place.localeCompare(b.place, 'en'))
    .map(
      ({ place, landmark, author, licence, licenceUrl, source, changes, builds }) =>
        `- **${plain(place)}:** ${link(landmark, source)}, ${plain(author)}, ${link(licence, licenceUrl)}, ${changes}${builds === 'full' ? ', only in the GitHub build' : ''}`,
    );
  return `# Credits of the place pictures

The country and city pages of Ratings show ${String(pictures.length)} photos from Wikimedia Commons. The files are in \`public/places/\`.

**Each photo keeps its own licence. The MIT licence of Overclock does not cover them.** A photo under CC BY-SA stays under CC BY-SA. Every photo was cropped and made smaller.

\`tools/places/build.ts\` writes this page from the same list that ships in the package as \`places/places.json\`. To have a photo removed, open an [issue](../../../issues) and name the place.

${lines.join('\n')}
`;
}
