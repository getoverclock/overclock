# Chrome Web Store submission kit

Everything the developer dashboard asks for, ready to paste. The policy page and this kit must agree with the code: when a feature starts storing or sending something new, update [privacy-policy.html](privacy-policy.html), the public copy on the website, [../privacy.md](../privacy.md) and the answers below together.

## 1. Build the package

```sh
pnpm zip:store
```

It writes the zip to `.output/store/`. The store build differs from the GitHub build:

- It has no manifest `key`, because the store assigns its own ID.
- It holds only institution logos with a free license (public domain, CC0, CC BY, CC BY-SA), and no redrawn Codeforces logo among the home marks.
- It holds 225 of the 241 photos of places. The other 16 have a free license too, but show a building that the law of its country may protect.
- It has no part for submitting from VS Code.
- It sends the usage counts of section 3. The GitHub build sends none.

The build stops with an error if the logo license data is missing or the lab mirror setting is on.

## 2. Store listing tab

The dashboard takes the name and the short description from the manifest (`wxt.config.ts`). They are here to read and to check.

**Name** (24 characters): Overclock for Codeforces. The product is called Overclock everywhere else.

**Short description** (123 characters, at most 132):

> Practice tools for Codeforces: submit with live verdicts, notes, timer, search, themes, and optional rating and tag hiding.

**Category:** Developer Tools.

**Language:** English.

**Detailed description** (at most 16,000 characters):

> Open a problem on codeforces.com. A submit box now stands under the statement. Paste your code, press Submit, and watch the verdict on the same page. Press Ctrl+K or Cmd+K and type a few letters to open any problem, contest or person. The site keeps its own look until you pick a theme.
>
> Overclock runs on that site only. It is free and needs no account of its own.
>
> Practice
>
> - Submit from the problem page, with live verdicts on the page and the toolbar icon.
> - Run the sample tests before you submit, and keep a failed test to run again.
> - With an Overclock theme and a wide window: the statement on the left, your code and the tests on the right.
> - Private notes on every problem: paste a link or a YouTube video, add lists, tables and code from a menu, and search and revise them in one list.
> - A practice timer per problem, and Zen mode, which shows only the problem.
> - Optional: hide problem ratings and tags, or show only the colour of a rating's level.
>
> Find things
>
> - One search field (Ctrl+K or Cmd+K): jump to any problem, contest, person, organization or setting, or search "dp 1600 unsolved".
> - Problem lists filtered by your level, with solved and tried marks.
>
> Contests
>
> - Solve counts on contest pages, a summary card above the standings and a time line during a contest.
> - With an Overclock theme: a Contests page with your next contest first and your result on each problem of past ones.
>
> People
>
> - Practice insights on every profile: solved problems by rating, strengths and what you left open.
> - With an Overclock theme: a new profile head, one rating graph for all your contests, and an own symbol for every rank.
> - With an Overclock theme: after a contest that brought you a new rank, your new rank opens once over the page, silent, and Esc closes it. For 3 days a button on your profile plays it again. A switch turns it off.
> - Make a picture of your new rank, and copy or save it. Overclock uploads nothing.
> - With an Overclock theme: a Friends page, and rating lists of countries, cities and organizations with photos of places, small maps and a card of facts. Photos of places and logos come with Overclock and work offline.
> - With an Overclock theme: a reply in Talks opens as a message window, and a comment editor has formulas, code blocks and a preview.
> - A comment, a reply or an edit you did not post waits for you for 30 days. A text in a popup is there again when you open the popup in the same tab.
>
> Look
>
> - Classic, the default, keeps the original look. 33 light and dark themes, including Tokyo Night and Nord, are a choice.
>
> What changes by default after you install it
>
> - The site keeps its Classic look, and none of its own boxes are hidden. Themes redraw the header, profile and lists, and hide side boxes that Overclock replaces.
> - Problem pages get a submit box, a Save button for your favourites, notes, a practice timer, a status bar and a list of solutions. Profiles get practice insights. Contest pages get solve counts, a summary card and a time line.
> - Every page gets a "Jump to" button and two small buttons in the menu, a gold star after your friends' names, cards when you rest the pointer on a link, and keyboard shortcuts such as F for full screen.
> - A welcome page opens once after the install. There you choose a look and whether usage counts may be sent.
> - "Run samples" runs the sample tests in the site's custom test page. A switch, off by default, runs them before every submit when the code changed.
> - The toolbar icon and the tab title show your latest verdict. If your row on a status page stops updating, Overclock fills in the verdict from the public API.
> - Overclock reads your friends page, at most every 6 hours, to mark your friends.
> - The search lists the problems, contests and profiles you opened last. The list stays in your browser.
> - The search finds your friends by handle or name. Overclock reads their public names and ratings about once a day.
> - Finding the people of your organization by name is off until you turn on "Find people of my organization". Then Overclock reads your profile and up to 30 rating pages of your organization about once a week, and keeps public names and ratings in your browser.
>
> Every setting is in the toolbar popup and in Customize Overclock on the page. Export and Import move your notes and settings to another computer. Sounds are off until you turn them on, and desktop notifications wait for your permission.
>
> Your data in three lines
>
> - Your notes, code drafts and unsent texts stay in your browser. Your code leaves it only when you submit or run it.
> - Overclock asks whether it may send its developer anonymous counts of the features you used, once a day. Without your yes nothing is counted.
> - Overclock never stores your private messages and never sends your handle to its developer. No ads, nothing sold.
>
> The same in full
>
> Privacy: notes stay in your browser. So do settings, unless Chrome sync copies them to your other browsers. Overclock talks to codeforces.com and its picture host, and, only if you agree, sends usage counts to its own server. Every few hours it also reads a small public file on overclock.page that says which of its own parts are switched off because they are broken. A note with a YouTube link loads that video's picture from YouTube when the note is open; the video itself loads only after a click. "Report a problem" opens a form on GitHub with five facts filled in: the version of Overclock, the main version of your browser, the look, the design and the kind of page. After you remove Overclock, the browser opens one page on overclock.page that asks why. Overclock asks before it sends usage counts, and counts nothing without your yes. Once a day when you have Codeforces open, Overclock sends its developer which of its features you used and how many times, with your rating band, theme, main settings, Overclock and Chrome version, install week and reports of its own errors. This shows which features are used and what breaks. All of this happens only after your yes. No ID, no handle, never your code, your notes or the addresses of the pages you open. It does count clicks on Overclock's own menu tabs. You can change your answer in Overclock settings, under Usage counts. A script on the page itself can read or type into a note or a code draft while its editor is open. No account, no ads, nothing sold.
>
> Made by Dipankar Kumar Singh. Questions: hello@overclock.page. Overclock is not affiliated with or endorsed by Codeforces.

**Screenshots** (1280 × 800, PNG without alpha, in `screenshots/`). Upload them in this order:

| File             | Line in the picture             | Theme                                     | Shows                                                    |
| ---------------- | ------------------------------- | ----------------------------------------- | -------------------------------------------------------- |
| `1-submit.png`   | Submit right under the problem. | Overclock Dark                            | The submit box with code, and an Accepted verdict        |
| `2-find.png`     | Find anything from one field.   | Overclock Dark                            | The search with friends and problems for one word        |
| `3-contests.png` | Your next contest, up front.    | Overclock Dark                            | The next contest as a large card, with others under it   |
| `4-new-rank.png` | Your new rank, full screen.     | Overclock Dark                            | The moment of a new rank after a contest                 |
| `5-looks.png`    | 33 themes. Or keep Classic.     | Synthwave '84, Solarized Light, Night Owl | The same code in three themes, and that Classic is first |

Every person, problem name and problem id in them is invented. No picture shows the top bar or a logo of Codeforces, and the Overclock name stands in each one, so none reads as an official Codeforces page. Pictures 1 to 4 say that they show a theme, and picture 5 says that Classic is the default. They come from a lab build with the home marks of the store, because the store build works on codeforces.com only. [README.md](README.md#make-the-pictures-again) has the commands.

**Small promo tile** (440 × 280): `promo/tile-440x280.png`. **Marquee** (1400 × 560): `promo/marquee-1400x560.png`.

**Icon:** `public/icon/128.png`, taken from the package. The artwork is 96 by 96 with transparent padding, as the store asks ([Images](https://developer.chrome.com/docs/webstore/images)). `tools/store/icon.mts` draws it from `docs/assets/logo.svg`.

## 3. Privacy practices tab

**Single purpose:**

> Overclock improves the Codeforces website for competitive programmers: it restyles Codeforces pages and adds practice tools (inline submit with live verdicts, notes, rating and tag hiding, profile statistics, search and contest tools). It runs only on codeforces.com.

**Permission justifications:**

| Permission                      | Justification                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage`                       | Saves the user's settings, notes, practice timers, code drafts, comments, replies and edits that were not posted (30 days), kept test cases and own themes, and caches Codeforces data, including the public profiles used by people search. A text of a popup that was not sent stays in the site storage of its tab until the tab closes. Saves the highest rank reached and the last promotion in Chrome sync, so that a new rank is shown once on all computers of the user, and the last choices in the window that makes a picture of a new rank. It saves no picture. |
| `unlimitedStorage`              | The cached Codeforces problem list is about 1.7 MB and the submission summary of one very active account about 1 MB. A user who opens several such profiles in a week can pass Chrome's default 10 MB limit, and saving notes would then fail.                                                                                                                                                                                                                                                                                                                               |
| `alarms`                        | Clears the verdict on the toolbar badge a short time after judging ends, deletes expired cached data once a day, times the daily usage counts and the check for switched-off parts, and ends a pause the user set for 3 hours, also after the service worker sleeps.                                                                                                                                                                                                                                                                                                         |
| `scripting`                     | Registers Overclock's packaged theme stylesheets on Codeforces pages, and loads packaged parts of Overclock, such as the note editor or the message window of Talks, into a Codeforces tab when they are first needed. Tells open Codeforces tabs when the user pauses Overclock or turns it on. No remote code.                                                                                                                                                                                                                                                             |
| `notifications` (optional)      | Shows a system notification with the verdict when no Codeforces tab is in front, only after the user grants the permission.                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Host `https://codeforces.com/*` | All features run on Codeforces pages and read Codeforces pages and the public Codeforces API. Overclock asks for no other site.                                                                                                                                                                                                                                                                                                                                                                                                                                              |

**Remote code:** No, I am not using remote code. Every script is in the package, and the manifest allows scripts from the package only (`script-src 'self'`). The server for the usage counts returns no code and no settings. A small public file on overclock.page holds only names of parts that are switched off because they are broken, and one sentence that the popup shows as text.

**Data usage.** The store asks also about data that stays in the browser ([User data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)), so the rows say where each kind stays.

When the counts start (consent mode `ask`, D237): Overclock asks everyone on its welcome page after the install, and later on Codeforces when there was no answer. It counts nothing without a yes, and sends nothing in the 24 hours after each new yes. No handle and no ID is sent (D257).

| Data type                           | Check it | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Personally identifiable information | Yes      | Handles, real names, join years, ratings, highest ratings, organizations, countries, cities and picture addresses from public Codeforces profiles stay in the browser, for people search, leaderboards and the Friends page. Overclock's server gets none of them. The anonymous counts, sent only after a yes, hold a wide rating band such as 1600 to 1899.                                                                                                                                                           |
| Health information                  | No       |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Financial and payment information   | No       |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Authentication information          | No       | The browser sends the session cookie to codeforces.com. Overclock copies the page's security token only into Codeforces' own requests, and stores neither.                                                                                                                                                                                                                                                                                                                                                              |
| Personal communications             | Yes      | In a theme, Overclock shows the user's own private Codeforces messages in its message window on codeforces.com. It does not store, log or collect any message. Message text goes only to Codeforces, through Codeforces' own form and draft saving. Comments, replies and edits that the user did not post stay in the browser for 30 days.                                                                                                                                                                             |
| Location                            | Yes      | The country, city and organization on public Codeforces profiles stay in the browser, for the Friends page and the rating lists. The server uses the IP address for a 60 second request limit and does not store it. It derives no location for the reports of the extension.                                                                                                                                                                                                                                           |
| Web history                         | Yes      | The 20 problem pages opened last, with titles, and when the user opened a profile. Stays in the browser.                                                                                                                                                                                                                                                                                                                                                                                                                |
| User activity                       | Yes      | Practice timers stay in the browser. Counts of Overclock's own controls, its menu tabs included, or none when no control was used, are sent once a day when Codeforces is open, only after a yes, without an ID and without a handle (off switch in settings). "Report a problem" opens a GitHub form with five facts in its address (version of Overclock, main browser version, look, design, kind of page), only after a click, and nothing about the user.                                                          |
| Website content                     | Yes      | Problem statements, standings, submission source and tests read from Codeforces pages, and the notes, code drafts, unposted comments, replies and edits, and unsent popup texts the user writes there. Stays in the browser; unposted comments, replies and edits for 30 days, popup texts until the tab closes. Code goes only to Codeforces, when the user submits or runs it, and a comment only when the user posts it or asks for its preview; Codeforces' own form saves its drafts as it does without Overclock. |

**Certifications:** check all three: not sold to third parties outside the approved use cases, not used or transferred for purposes unrelated to the core functionality, not used for creditworthiness or lending. They stay true only while the counts are used to improve Overclock and go to nobody but the host.

**Privacy policy URL:** https://overclock.page/privacy/

## 4. Notes for the reviewer

The dashboard has a field for test instructions. Overclock needs no account of its own, and most of it works on codeforces.com without a Codeforces account.

> No account is needed for these steps. Overclock works only on https://codeforces.com.
>
> 1. Install Overclock. A welcome page opens. Choose "Overclock Dark" or keep "Classic". Usage counts are off until you say yes.
> 2. Open https://codeforces.com/problemset and press Ctrl+K (Cmd+K on a Mac). Type "dp 1600" and press Enter on a result, or type "theme" to change the look.
> 3. Open any problem of the problem set. The bar above the statement has a timer and a Note button for a private note. The submit box under the statement asks you to sign in.
> 4. Open https://codeforces.com/contests to see the next contests.
> 5. Press the toolbar icon for the settings. "Pause Overclock", the last row, shows the site as it is without Overclock.
>
> Submitting code, running samples, friends and Talks need a Codeforces account, because the site itself asks for one. Overclock never submits or posts anything by itself.
> After a new rank, the Share button makes a picture in the page. The person copies or saves it. The window names places such as chats and social sites in plain text, without logos. Overclock uploads and posts nothing.
> All scripts are in the package. Every few hours Overclock reads https://overclock.page/flags.json, a file with names of broken parts to switch off. It holds no code.

**Short version** (at most 480 characters). Use this one if the field refuses the long text:

> No account needed. Works only on https://codeforces.com.
>
> 1. Open /problemset, press Ctrl+K (Cmd+K on a Mac), type "dp 1600" and press Enter.
> 2. Open a problem: the bar above the statement has a timer and a Note button, and the submit box is under the statement.
> 3. Press the toolbar icon for the settings. "Pause Overclock" shows the site without it.
>
> Submit and Talks need a Codeforces sign-in. All scripts are in the package.

## 5. Before each upload

1. `pnpm check` passes.
2. `pnpm zip:store` and `pnpm release:verify` pass.
3. `pnpm exec tsx tools/store/check-pack.mts` passes. It fails on a missing picture, a wrong size, an alpha channel, icon artwork over 96 by 96, an icon corner that is not transparent, a short description over 132 characters, or one that differs from the manifest.
4. If the data the extension stores or sends changed, the policy page, its public copy and section 3 are updated first.
5. The website has the text of `privacy-policy.html` and is published before the package is uploaded.

## 6. Open points for the owner

These lines are notes, not texts a user reads.

1. DONE: the rows Personal communications and Location say Yes. The store asks also about data that is only shown or stays in the browser, and a row too many costs less than a row that is missing.
2. Done: the policy names the developer, hello@overclock.page, the legal ground (consent) and the right to complain.
3. OWNER: who publishes the policy page, and when. The public page still has an old text, and the listing, the popup and the view link to it. **Recommended: you, before the package is uploaded.** A policy that differs from the answers can stop the review.
   - Ready, if yes: the owner publishes it as the last step of section 5, before the upload, and brings `web/src/pages/privacy.astro` of the site to the same text.
4. DONE (D237): Overclock asks everyone before it counts. The [disclosure rule](https://developer.chrome.com/docs/webstore/program-policies/policies) wants "the user's affirmative and informed consent", and a notice is not a yes.
5. OWNER: the row Authentication information. Overclock copies the security token of the page into Codeforces' own requests and stores neither the token nor the cookie. **Recommended: No,** with the reason in the table.
6. OWNER: all five screenshots show a theme, and a new user sees Classic. **Recommended: keep them.** Each picture says so in words, and the description says that the site keeps its look until a theme is picked.
