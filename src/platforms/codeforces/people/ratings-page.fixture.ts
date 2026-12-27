/**
 * A ratings page in the markup of Codeforces, trimmed to the organization select, the full 200-row table and its
 * pagination. Every person, organization and country in it is invented.
 */

/** The spellings of one invented institute, as people really type a name: typos, commas, a stray number, no space. */
const INSTITUTE_SPELLINGS: readonly (readonly [value: string, text: string])[] = [
  ['101', 'Quillmere Institue Of Technology, 17'],
  ['102', 'Quillmere Institue Of Technology (QIT), Quillmere,, 81'],
  ['103', 'Quillmere Institue Of Technology (QIT), Quillmere, 303, 3'],
  ['104', 'Quillmere Institue Of Technology (QIT), Quillmere, 348, 2'],
  ['105', 'Quillmere Institue Of Technology (QIT), Quillmere, 366, 4'],
  ['106', 'Quillmere Institue Of Technology,quillmere, 3'],
  ['107', 'Quillmere Institute Of Technology (QIT), Quillmere, 540'],
  ['108', 'Quillmere Institute Of Technology (QIT), Quillmere , 251, 2'],
  ['109', 'Quillmere Institute Of Technology (QIT), Quillmere , 293, 2'],
  ['110', 'Quillmere Institute Of Technology (QIT), Quillmere,, 5'],
  ['111', 'Quillmere Institute Of Technology (QIT), Quillmere, 357, 1'],
  ['112', 'Quillmere Institute Of Technology (QIT), Quillmere, 363, 1'],
  ['113', 'Quillmere Institute Of Technology(QIT) , Quillmere, 4'],
  ['114', 'Quillmere Institute Of Technology(QIT) , Quillmere, 157, 4'],
  ['115', 'Quillmere Institute Of Technology(QIT) , Quillmere,157, 2'],
  ['116', 'Quillmere Institute Of Technology(QIT), Quillmere, 1'],
  ['117', 'quillmere institute of technology, 8'],
];

const OPTIONS: readonly (readonly [value: string, text: string])[] = [
  // People without an organization, and names of only marks and spaces.
  ['5', ', 115265'],
  ['6', '!, 2'],
  ['7', '!                    QK!, 1'],
  ['8', 'Quillmere Medical College, 1'],
  ...INSTITUTE_SPELLINGS,
];

/** No flag, a flag named in English, and one named in Russian, as Codeforces mixes them. */
const COUNTRIES: readonly (readonly [file: string, name: string] | null)[] = [
  ['x1', 'Примерия'],
  ['x2', 'Exampland'],
  null,
];

const HANDLE_FORMS: readonly ((n: string) => string)[] = [
  (n) => `invented_${n}`,
  (n) => `Made.Up${n}`,
  (n) => `no-one-${n}`,
  (n) => `${n}nobody`,
];

const LEGENDARY = 3000;
const INTERNATIONAL = 2600;

function row(place: number): string {
  const handle = HANDLE_FORMS[place % HANDLE_FORMS.length]?.(String(place).padStart(3, '0')) ?? '';
  // 3720 to 2520, with equal ratings side by side as on the real page.
  const rating = 3720 - Math.floor(place / 2) * 12;
  const country = COUNTRIES[place % COUNTRIES.length];
  const flag = country
    ? `<img class="standings-flag" src="//codeforces.com/codeforces.org/s/99633/images/flags-16/${country[0]}.png"
         alt="${country[1]}" title="${country[1]}"/>`
    : '';
  const title =
    rating >= LEGENDARY
      ? 'Legendary Grandmaster'
      : rating >= INTERNATIONAL
        ? 'International Grandmaster'
        : 'Grandmaster';
  const name =
    rating >= LEGENDARY
      ? `<span class="legendary-user-first-letter">${handle.slice(0, 1)}</span>${handle.slice(1)}`
      : handle;
  // Codeforces does not close its rows.
  return `<tr >
    <td>
            ${place}
    </td>
    <td style="text-align:left;padding-left:1em;">
${flag}<a href="/profile/${handle}" title="${title} ${handle}" class="rated-user ${rating >= LEGENDARY ? 'user-legendary' : 'user-red'}">${name}</a>    </td>
    <td>
        ${20 + ((place * 37) % 280)}
    </td>
    <td>
        ${rating}
    </td>
`;
}

const pageLink = (n: number, active = ''): string => `        <li>
                <span class="page-index${active}" pageIndex="${n}"><a href="/ratings/page/${n}">${n}</a></span>
        </li>`;

export const RATINGS_PAGE = `
                <select name="organizationId" style="font-size:1.0rem !important;padding:1px;">
                    <option value="" selected>any organization</option>
${OPTIONS.map(
  ([value, text]) => `                        <option value="${value}">
                        ${text}
                        </option>`,
).join('\n')}
                </select>
<div class="datatable ratingsDatatable"

     style="background-color: #E1E1E1; padding-bottom: 3px;margin-top:2em;">
            <div style="padding: 4px 0 0 6px;font-size:1.4rem;position:relative;">
                Rating:&nbsp;users&nbsp;participated&nbsp;in&nbsp;recent&nbsp;6&nbsp;months
            </div>
            <div style="background-color: white;margin:0.3em 3px 0 3px;position:relative;">
            <table class="">
<tr>
    <th style="width:2em;">&nbsp;</th>
    <th style="text-align:left;">Who</th>
    <th style="width:2em;"><span title="Number of participations">#</span></th>
    <th style="width:2em;">=</th>
</tr>
${Array.from({ length: 200 }, (_, i) => row(i + 1)).join('')}
            </table>
            </div>
</div>
    <script type="text/javascript">
        $(function () {
            $("<tr class='no-items visible'><td style=\\"text-align:left;\\"colspan=\\"32\\">No items<\\/td><\\/tr>").appendTo(this);
        });
    </script>
<div class="pagination">
    <ul>
            <span class="inactive">&larr;</span>
${pageLink(1, ' active')}
${pageLink(2)}
${pageLink(3)}
        <li>
                ...
        </li>
${pageLink(665)}
${pageLink(666)}
            <li><a href="/ratings/page/2" class="arrow">&rarr;</a></li>
    </ul>
</div>
`;
