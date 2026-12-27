# Features

What Overclock does, page by page. The switches are in the toolbar popup and in **Customize Overclock**, a panel on the page. Both draw the same rows, and the command palette finds each one after `>`.

How to read the tables:

- **Themes only:** the feature needs an Overclock theme. In Classic, the default look, Codeforces keeps its own block.
- **Key:** single keys work when you are not typing in a field. The switch "Single-key shortcuts" turns off every key without Ctrl or Cmd.
- **Build:** "Both" is the store build and the GitHub build. "GitHub" is only in the zip from GitHub.
- A feature is on unless the row says "Off by default".

Longer pages: [command palette](features/command-palette.md), [notes](features/notes.md), [layouts and Zen mode](features/layouts.md). What each feature reads and stores: [privacy.md](privacy.md).

## Problem page

| Feature | What it does | Switch | Key | Build |
| --- | --- | --- | --- | --- |
| Submit box | Paste code under the statement, or drop a source file on the box or choose it with "Open file", which also picks the language. Submit, and watch the verdict there. The verdict comes back after a reload, on other pages and after a long queue. A pass on the pretests says "Pretests passed", not Accepted. Your code stays: a draft until its submission is accepted for good, and the accepted code behind a button. A draft keeps its language and belongs to one problem and one account. Leaving the page while a submit is on its way asks first, and the next visit says what is known about it. After a failure "View test" opens the failed test when Codeforces shows it. A problem that takes a file keeps the form of Codeforces. When the answer is lost, the box looks for the code in your submissions before you can send it again. When Codeforces asks for its Cloudflare check, you complete it in the box. It is also on practice problems of Edu courses, where your submissions open after the submit. | Submit box under the statement | `S` goes to the box, `Ctrl/Cmd Enter` submits | Both |
| Code colours | Keywords, strings, numbers and comments in colour, in the language you picked. | Code colours in the editor |  | Both |
| Code text size | `A-`, the number and `A+` in the head of the submit box make only the code smaller or larger, from 12 to 24 px. A press on the number brings back the usual 13. This browser remembers it for all problems. | none |  | Both |
| Sample runner | "Run samples" runs the samples and the failed tests you kept. Submit sends at once; with the switch on, it runs them first when the code changed, and you can still submit after a fail. Spaces do not count, and letter case and small errors count as the statement says. Output that differs is "Different from the sample", because a problem can take several answers. Problems with files and interactive ones do not run. | Run samples before submit. Off by default | `Ctrl/Cmd '` | Both |
| Layouts | Column, Desk or Bench: the statement alone, or beside your code and tests. In all three the header leaves as you scroll, so you see more of the problem and the code. In a running contest the time left stays in view. Themes only. | Problem layout | `D` | Both |
| Zen mode | Only the title, the limits, the statement, the samples, an open note and a slim submit strip. | Zen mode on problem pages. Off by default | `Z` | Both |
| Previous and next problem | Moves through the problems of a contest. | none | `[` and `]` | Both |
| Practice timer | Counts your time on a problem, pauses when you leave and stops on Accepted. | Practice timer |  | Both |
| Private notes | One note per problem, also in groups. | Private notes |  | Both |
| Save | Adds the problem to your own Codeforces favourites, with a star or a bookmark. | Save button icon |  | Both |
| Status, rating and tags | Your state on the problem, its rating, its tags and quick links in one bar. | Status, rating and tags bar | `G E` editorial, `G A` all solutions | Both |
| Solutions | Accepted code of top rated people, of your friends and of you, beside the statement, also in private groups. While you hide tags or do not show ratings as numbers, it is locked until you solve the problem, with a button to look anyway. While the contest runs, only Friends standings and My submissions. | Solutions in the sidebar | `←` and `→` in the viewer | Both |
| Edit and resubmit | On your rejected submission: opens that code in the submit box. | none |  | Both |
| Reading width | Comfortable or narrow lines for statements and blog posts. Themes only. | Reading width | `W` | Both |
| Sample tests | A sample with several tests has a faint band on every other test, and a number for the test under the pointer. Themes only. | none |  | Both |
| Submit from VS Code | Code that you submit in VS Code with the cph-ng extension opens on its problem page ([below](#submit-from-vs-code)). | Submit from VS Code. Off by default |  | GitHub |

### Submit from VS Code

This is only in the GitHub build. You need the cph-ng extension in VS Code.

1. Turn on **Submit from VS Code** in Customize Overclock and keep a Codeforces tab open.
2. Submit in VS Code. The problem page opens with a card: the problem, the size, the language and "Show code".
3. Press Submit on the card. Nothing is sent before that press. The submit box then sends the code as always.

Good to know:

- An unsent draft in the box is set aside. "Restore my draft" brings it back.
- Newer code for the same problem replaces older code. Code for another problem is dropped while a card waits, and the card names it.
- Code expires after 10 minutes. Two submissions from the editor are at least 10 seconds apart.
- Overclock connects to cph-ng on this computer only, and only while the switch is on. What that means for safety: [privacy.md](privacy.md#submitting-from-vs-code).

## Contests

| Feature | What it does | Switch | Key | Build |
| --- | --- | --- | --- | --- |
| Contests page | Four forms. Lineup: rows with the division first and your next contest on top. Board: your next contest as one large card in the colour of its division, and the others as smaller cards that fill the space beside and under it, in the order of their start. Grid: a cell for each problem of past contests. Table: the columns of Codeforces. The next 5 contests stand over the past ones, with a button for the rest. In Lineup and Board a past contest of yours shows a letter for each problem (solved, tried or open), your rating change, your new rating and your rank. Grid and Table have one line with your next contest over the list. While a round runs and just after it, Codeforces shows only that round. Lineup and Board draw one to three contests as large cards with the state, the time left and the main button, and the next contests under them. "All contests" beside the layouts opens the full list. Grid is not offered there. At the side, your recent virtual contests show how many problems you solved. Themes only. | Contests page layout | `G O` | Both |
| Writer photos | Names and pictures of the writers on the Contests page. A press on them opens the list of all writers. Off shows their initials. | Writer photos |  | Both |
| Register | Opens the registration of the next contest. | none | `G N` | Both |
| Contest progress line | A 2 px line on top of every page of a running contest: the share of its time that is gone. | Contest progress line |  | Both |
| Contest links | The contest, its standings, the friends standings and your submissions from any of its pages. | none | `G C`, `G S`, `G F`, `G M` | Both |
| Standings card | Your place, your rating change and the friends who took part, above the standings. | My result above the standings |  | Both |
| Rank out of sight | Overclock's own cards leave out your rank while a contest runs for you. | My rank during a contest. Off by default |  | Both |
| Contest debrief | Each problem of a contest you took part in against what the skill model expected. | Contest debrief |  | Both |
| Ratings in contest lists | The rating of each problem. In themes also its limits and, when you turn it on, your solve chance. | Ratings on contest pages |  | Both |
| Solve counts | How many people solved each problem during the contest, and the share of contestants. | Solve counts on contest pages |  | Both |
| No ratings in a virtual contest | Hides ratings of unsolved problems on every page while your own virtual contest runs. | Hide ratings in virtual contests. Off by default |  | Both |

## Lists and practice

| Feature | What it does | Switch | Key | Build |
| --- | --- | --- | --- | --- |
| My practice | Your recent contests with one mark per problem, the problems you worked on, and what you left open. A problem left open can be planned for a day or skipped. | My practice page, and one switch each for last 4 weeks, left open, tries and time | `G R` opens it, `J` and `K` or the arrows move, `U` next unsolved, `N` note, `R` reload, `Esc` closes | Both |
| Statement preview | Move through the rows of a list and read a statement beside it. Its edge can be dragged. | none | `J`, `K`, `Space` | Both |
| Problem ID | The letter of the problem in a tile. A full tile is solved, a ring is tried, a soft one is new. Copy and find still see `2294A`. Themes only. | Problem ID style |  | Both |
| Columns of tables | A Columns button above a table lists its columns. Untick one to hide it, tick it to bring it back, drag it or use the arrow keys to move it. Each kind of table remembers its columns, also when you move or hide one on the table itself. Themes only. | Reset table columns | `Up`, `Down` on a grip in the list | Both |
| Row colours | In every list of problems a solved row is green, and one you tried and did not solve is red. Themes only. | Green and red problem rows |  | Both |
| Ratings your way | Show the number, show only its colour, or hide it. A solved problem shows its number again. | Problem ratings, Show spoilers after solving |  | Both |
| Hidden tags | Tags stay hidden until you click. | Hide problem tags. Off by default |  | Both |
| All tags of a problem | The "+2" after the tags of a row opens all of them in a small panel. A tag filters the list. Themes only. | none | `Enter` on "+2", `Esc` closes | Both |
| Solve chance | Your estimated chance to solve each problem, in lists, on the problem page and in the palette. | My chance to solve. Off by default |  | Both |
| Problemset toolbar | Filters near your level, and a switch that hides solved problems. | in the toolbar itself | `G P` opens the problemset | Both |
| Edu courses | A course is a grid of lesson cards with your progress, and a button opens the step to go on with. Every number comes from the page. Themes only. | none |  | Both |
| Practice plan | "Today's plan", problems to upsolve and rounds you never opened, in the [command palette](features/command-palette.md#practice). | Search with Ctrl/Cmd K | `T`, `U`, `V`, `B` in the palette | Both |
| All notes | One page with every note: search, sort, filter by solved or not, and Revise. | Private notes | `>notes` in the palette | Both |

## People

| Feature | What it does | Switch | Key | Build |
| --- | --- | --- | --- | --- |
| Friends page | Your friends with picture, name and rating, as a grid or a list. Group by organization, rank or country, and sort. Themes only. | Friends page layout, group by, sort by, Friend photos | `/` finds a friend | Both |
| Star beside friends | A gold star after the handle of each friend, on every page. | Star beside friends |  | Both |
| User cards | Rest the pointer on a handle: name, rating, last seen and an add friend button. | Previews on handles |  | Both |
| People search | Friends and profiles you visited by handle or by name, and well-known people by handle, in the palette. | Search with Ctrl/Cmd K | `Ctrl/Cmd K` | Both |
| People from my organization | Finds the people of your organization by name. It needs a weekly read of rating pages. Turning it off deletes what it read. | Find people of my organization. Off by default |  | Both |
| Ratings page | The list in parts by rank, each under a title with the emblem of the rank, with your row and your friends marked. Your organization, city and country are tabs. Themes only. | none |  | Both |
| Photos of places | A wide photo of a known place behind the name of a country, city or organization on its ratings page. A click on it opens its credit. A place without a photo keeps its flag. The photos are files of the extension, so nothing is requested. Themes only. | Photos of places |  | Both, with 16 fewer photos in the store build |
| Card of an organization | At the top of the ratings page of a university or company: logo, name, type, founding year, city with its photo when there is one, a line about it, up to three people, up to two things made there, its ICPC World Finals titles and medals, and its group. Only known parts show. A school shows its name, type and place, and a line when it has one. All of it is a file of the extension, so nothing is requested. Themes only. | Facts about organizations |  | Both |
| Map of cities | On the page of a country, its cities as dots on a small map in the sidebar, with the list of the largest under it. On the page of a city or an organization, a small map with that city. Drawn from files in the extension, with no request. Themes only. | none |  | Both |
| Place beside the list | Your place, friends here, the ranks, nearby organizations, and for a country its cities. **Find my row** finds your row on another page. Themes only. | none |  | Both |
| Ratings lists | Countries, cities and organizations with flags, logos and a search that knows short names. The organization list has groups of universities and of companies (Big Tech, IT services, trading and banking, software), and of schools and informatics olympiads, with a filter for each part. In the list a school shows only its name and count. Different spellings of one organization count as one, and the page of a rare spelling links the largest one. Themes only. | none |  | Both, with fewer logos in the store build |
| Names on leaderboards | The columns Name, Organization and Peak (the highest rating, in the colour of its rank) on ratings pages. The page of an organization has the year each person joined in place of Organization. A school leaves its cell empty. Themes only. | none |  | Both |

The source and the licence of every logo are in Customize Overclock, under Logo credits. Those of every photo of a place are under Picture credits, and in [place-pictures.md](place-pictures.md). Theme credits opens the [notices](../THIRD_PARTY_NOTICES.md) that ship in the package, with the project and the licence behind each theme. All photos of places and logos are in the package, so they also work offline.

## Looks

| Feature | What it does | Switch | Key | Build |
| --- | --- | --- | --- | --- |
| Classic | Codeforces as it draws itself, plus the tools. This is the default. | Theme |  | Both |
| 33 themes | 26 dark and 7 light. They redraw every page. | Theme | `theme <name>` in the palette | Both |
| Match system | One light and one dark theme that follow your system. | Theme |  | Both |
| Your own theme | Add a `.tokens.json` file of 18 colours in the popup ([themes.md](themes.md)). | Theme |  | Both |
| Richer colours | Ranks, verdicts and the accent in Display P3, on screens that can show it. Themes only. | Richer colours |  | Both |
| Dropdown lists | The open list of a dropdown has the colours of your theme instead of the look of your system. Needs Chrome 135 or newer; an older Chrome shows the system list. Themes only. | none |  | Both |
| Top bar | Jump to, the bell and your account in one bar. On problems, on a laptop and in full screen it scrolls away with the page, so you see more of it; on other pages of a tall window it stays. Hide and order the tabs, and pick the light of the current tab. Themes only. | Top bar |  | Both |
| Home logo | The drawing of the Codeforces name at the left of the bar, up to four colours for each. The GitHub build has eleven and starts with the Original. The store build has no drawing of the Codeforces logo: it starts with the plain word and has Wide, Serif and the nine other drawings. Themes only. | Top bar, Home logo |  | GitHub 11, the store build 12 |
| Your links | The menu of your avatar has the personal links of Codeforces, also Write a blog entry, Comments, Talks and Groups. Themes only. | none |  | Both |

## Profile

| Feature | What it does | Switch | Key | Build |
| --- | --- | --- | --- | --- |
| Rank emblems | Every rank has its own emblem, from a plain shield for Newbie to a black winged one from a rating of 4000, on the profile card, in ratings lists and on the Friends page. On screens of 2x and up the profile card shows the picture of a 3D model, and so do the share pictures after Winter Night. Themes only. | none |  | Both |
| Profile card | Rank, rating, last change, the ladder of ranks, peak, streaks and organization. Your own profile also shows how many friends you have, with a link to the list. Four forms: Standard, Compact, Player and Quiet. Themes only. | Customize profile |  | Both |
| Rank up moment | After a contest that brought you a new rank, the next calm page shows it once over the whole window: the old symbol goes dark, the new one opens in the light, with your old and new rating. Never during a round, while you type or while a verdict is on its way. Esc or Continue goes back to the page as it was. For 3 days a button on your profile card and an entry in your account menu play it again, later the More menu and the search. It is silent until you press Play with sound. In Classic it opens only from the search. | Celebrate a new rank |  | Both |
| Share your rank | **Share** in the rank up moment opens a window with finished cards of your new rank for a chat, a post or a story. The first one, Winter Night, sets the symbol of your rank in gold in a painting by Harald Sohlberg, with your handle and your number of contests; its two credit lines always stay. You choose the place, the kind of card and what is on it: photo, name, handle, rating, contest, place, Overclock mark, as far as that card has a place for it. Your real name and your place are off until you turn them on. Copy or save the picture; Overclock uploads nothing. | none |  | Both. The store version shows the places as plain names. The GitHub release shows their logos ([share-logos.md](share-logos.md)) |
| Rating graph | One graph in Codeforces' band colours, with the month each rank was first reached and the peak. All time, or the last 40 contests with a bar for each change; both can show unrated rounds. Codeforces' own graph is a switch in the settings. Themes only. | Use Codeforces' own graph |  | Both |
| Activity | The active days of a year in eight looks: Boxes, Crossed days, Knitted, Moons, Four bits, Meadow, Segment tree and Abacus. Eleven colours: nine hues, the accent of the theme, or the rank of the person. The year list shows a bar and the active days of each year. A new account without a year list has the same choice. Themes only. | Activity look, on the profile and in Customize profile |  | Both |
| Upsolve tracker | Past contests with what is left. On your own profile also a queue of problems you tried and never solved. | Customize profile |  | Both |
| Solved by rating | One bar per rating. A click lists its problems, unsolved first. | Customize profile |  | Both |
| Contest strengths | Solve rate per problem slot and performance per round type. | Customize profile |  | Both |
| More insights | On your own profile: Next practice, and the topics near your level that you solved least. On another profile: problems near your level that this person solved and you did not. | Customize profile. Off by default |  | Both |
| Customize profile | A switch and a drag handle for each section. One order serves every profile. The Customize button on your own profile card opens it. | Extra charts on profiles turns off all of Overclock's sections | `G U` opens your profile | Both |

How the estimates work: [research/analytics.md](research/analytics.md).

## Everywhere

| Feature | What it does | Switch | Key | Build |
| --- | --- | --- | --- | --- |
| Command palette | People, problems, contests, organizations, countries, cities, settings, pages and notes from one field, in groups with icons. One command opens a problem you have not solved, near your level. | Search with Ctrl/Cmd K | `Ctrl/Cmd K` or `/`, then `?` for all keys | Both |
| Live verdict | A small pill follows a waiting submission across pages and tabs until it is judged. | Verdict on every page |  | Both |
| Verdict outside the page | The verdict in the tab title, on the toolbar icon, as a short glow, and as a desktop notification when no Codeforces tab is in front. Chrome asks for the notification permission when you turn that one on. | Verdict in the browser tab, Verdict on the Overclock icon, Glow when a verdict arrives, Desktop notification |  | Both |
| Previews | Rest the pointer on a problem or contest link to see more. On the profile of another person the card names both of you, each with their own result. | Previews on links |  | Both |
| Comment editor | Codeforces' form for a comment, a reply or an edit of an own comment with open tools for text, code, formulas, links and tags, and the preview under the text. `@` finds a handle, and the shortcut for bold a second time ends the bold text. Post sends once for each press and says in words when Codeforces does not answer. A comment you did not post waits in its place for 30 days, on this computer only. The editor of Codeforces for posts and messages shows the tools people use most, and all others under More. Themes only. | New comment editor | `Ctrl/Cmd Enter` posts, `Alt Enter` previews | Both |
| Talks window | A reply or a new message opens as a message window: bubbles by person and day with the newest in view, and a field that grows with the text. Closing asks first when there is a text. The form and the request stay those of Codeforces, and Overclock stores no message ([privacy.md](privacy.md#talks-private-messages)). Themes only. | none | `Ctrl/Cmd Enter` sends, `Esc` closes | Both |
| Talks page | The list looks like a messenger: the picture and the handle of the other person, "You:" before your own messages, and a dot for a message you did not read. A press anywhere in the row opens it. Themes only. | none |  | Both |
| Texts of popups | What you wrote in a popup of Codeforces and did not send, such as a question in a contest, is there again when you open it in the same tab. Never a private message. Themes only. | none |  | Both |
| Shorter sidebar | Each side box shows only where it helps. Themes only. | Shorter sidebar |  | Both |
| Hide replaced Codeforces boxes | Hides the Codeforces boxes that Overclock replaces: Submit, tags and last submissions. Themes only. | Hide replaced Codeforces boxes |  | Both |
| Home sidebar | The next contest with its countdown and one button, and Recent actions with the time and the number of new comments since your last visit. Themes only. | none |  | Both |
| New posts on home | The home page marks the first post that was there on your last visit. Themes only. | Mark new posts on home |  | Both |
| Sounds | Seven profiles for verdicts, contest times, actions and navigation. | Sounds. Off by default |  | Both |
| Full screen | The browser window in full screen. Esc shows how to leave, at the bottom of the window. | none | `F` | Both |
| Customize Overclock | Every setting in a panel on the page, with Export and Import. **Clear** deletes the cached data and keeps your notes and drafts. **Report a problem** opens a form on GitHub with the versions and the kind of page filled in, and sends nothing before you do. A feature that a change on Codeforces breaks can be switched off for everyone until it is repaired ([release/flags.md](release/flags.md)). | none | `>customize` in the palette | Both |
| Welcome page | Opens once after the install, never after an update: choose a look, what a problem list shows and the usage counts, each with a preview. Next is on the screen at every window size and Enter presses it. "Start with defaults" goes to Codeforces at once and turns nothing on. | Welcome page, near the foot of the popup |  | Both |
| Pause Overclock | Codeforces as it is, for 3 hours or until you turn Overclock on again. The toolbar icon is grey meanwhile. Settings, notes and timers stay. | Pause Overclock, the last row of the popup |  | Both |
| Single-key shortcuts | Leaves the single keys to the page, or to an extension such as Vimium. | Single-key shortcuts |  | Both |
| Usage counts | Anonymous counts of used features. The settings show the exact data that is sent ([telemetry.md](telemetry.md)). | Send anonymous usage counts |  | Store only sends |
| Several tabs | Codeforces allows one API call in 2 seconds for all tabs. The tab you look at gets its data first. | none |  | Both |
| Whole texts | A text that ends in "…" says itself in full in a tooltip. Themes only. | none |  | Both |
| Small repairs | Copy buttons say that they copied, and Tab reaches the back-to-top control. | none |  | Both |

## Where the code is

For contributors: a feature folder is in `src/platforms/codeforces/features/`. The start order is in its `index.ts` ([architecture](architecture.md#how-a-feature-registers-and-starts)). Settings are in `src/settings/settings.ts`, their rows in `src/platforms/codeforces/settings-ui/settings-sections.ts`.

| Group | Folders |
| --- | --- |
| Problem page | `problem-page`, `problem-desk`, `zen-mode`, `practice-timer`, `submit-page`, `reading-width`, `favourite-stars`, `editor-submit` |
| Contests | `contest-list`, `contest-facts`, `contest-debrief`, `contest-time-line`, `contest-sounds`, `standings-card` |
| Lists and practice | `practice-view`, `problem-lists`, `problem-peek`, `spoiler-guard`, `notes-view` |
| People | `friends-page`, `user-handles`, `people-cache`, `ratings-names`, `hover-cards` |
| Looks | `site-header`, `settings-panel`; themes are in `src/themes/`, the skin in `src/platforms/codeforces/skin/` |
| Profile | `profile-card`, `profile-insights`, `rank-up`, `share-card` |
| Everywhere | `command-palette`, `live-verdict`, `comment-editor`, `talk-window`, `seen-posts`, `home-activity`, `usage-notice`, `full-screen`, `copy-feedback`, `back-to-top-keyboard` |

Two parts have no row above because a person rarely sees them. The remote switch that can turn off a broken feature is in `src/core/availability/` ([release/flags.md](release/flags.md)), which reads https://overclock.page/flags.json. The links "Report a problem" and "Privacy" are in `support-links.ts`; an empty address hides a link.
