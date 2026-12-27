# Changelog

What changed in each version, for people who use Overclock. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/). How a release is made: [docs/release/releasing.md](docs/release/releasing.md).

## 1.0.0 (2026-12-27)

The first public version. Overclock runs on codeforces.com and needs Chrome 123 or newer. After the install Codeforces looks as before, with new tools on it. Themes are a choice.

### First steps

- A welcome page opens once after the install. Choose a look, what a problem list shows and whether Overclock may send usage counts, and see each choice in a preview. Next is always on the screen, and one button, "Start with defaults", skips everything. The popup opens it again.

### Solve and submit

- Submit from the problem page and watch the verdict there. On other pages it follows you in a small pill, in the tab title and on the toolbar icon.
- Submit sends your code at once. "Run samples" runs the sample tests first when you want that, and a switch in Customize runs them before every submit. You can keep a failed test and run it again.
- When Codeforces asks for its Cloudflare check, the box of the check stands in the submit box, above Submit. Complete it, and a submit that you already pressed goes out by itself.
- Practice problems of Edu courses have the submit box too. After the submit, your submissions open.
- Your code has colours in the submit box, and you do not lose it. A pass on the pretests keeps the draft, the code of an accepted submission stays behind a button, and a hack brings it back. After an update of Overclock in an open tab, the reload puts your code back in the box.
- A draft keeps its language and belongs to one problem and one account. When you leave a page while a submit is on its way, the browser asks first, and the box later says what is known about it.
- The verdict says what is known: "Pretests passed" during a round, and Accepted only after the full tests. It comes back after a reload, on other pages and after a long queue, also in private groups and for a team. While Codeforces does not answer, it says so and never "In queue".
- A submit box that is gone no longer takes a pasted text and saves it over your newer draft.
- "Run samples" compares as the checkers of Codeforces usually do. Other output is "Different from the sample", because it can still be right.
- When the popup of Codeforces names the verdict first, the submit box and the pill show it at the same moment.
- "View test" stands in the submit box after a failure, when Codeforces shows the test.
- In a contest of a group the keys work as in any other contest: `]` and `[` for the next and previous problem, `S` for the submit box, `G` then `S` for the standings. The line with the time left and the contest sounds are there too.
- A form of Codeforces that asks for something the box cannot send, such as a file, stays in view.
- When the answer to a submit is lost, the box says so and looks for your code in your submissions before you can send it again. A check of Cloudflare is named, with a button to pass it.
- Code colours know the keywords of every usual contest language, from C++ to Haskell and Ruby. Open file selects the newest compiler for the file, unless the chosen language already suits it.
- The submit box is one slim bar under your code, so a laptop screen shows more lines and more test cases. Drop a source file on the box to open it.
- `A-` and `A+` in the submit box change the text size of the code alone, from 12 to 24. A press on the number brings back the usual size.
- Zen mode (`Z`) shows only the problem and a slim editor.
- With an Overclock theme you can put the statement beside your code: Desk shows all samples that fit over the code and gives the editor the rest, Bench keeps the tests under it. `D` switches.
- On a rejected submission, "Edit and resubmit" puts that code back in the submit box.
- With an Overclock theme, "Show tests" on the page of a submission opens its tests under the code, on the failed one. Input, expected output and your output stand side by side, and "Hide tests" closes them again.

### Find things

- Press `Ctrl K` or `Cmd K` and type anything: a person, a problem, a contest, an organization, a country, a setting, a page, a word of your notes, or a search such as `dp 1600 unsolved`. The best match stands on top, and the rest stands in groups with an icon and a colour each. A typing error is forgiven, and Russian words work too.
- The menu of your avatar has every personal link of Codeforces, also Write a blog entry and Comments. The search finds them too, by names such as "new post" and "my comments".
- With several tabs open, the tab you look at loads its data first.
- Type `th` and press `Enter` to walk through all themes with the arrows. A switch turns over right in the list. The button Customize Overclock is always beside the search field.
- Friends show by handle and by name. Finding everyone of your organization by name is off until you turn it on.
- Rest the pointer on a problem, a contest or a handle to see a card about it. On the profile of another person the card shows their result and yours. A gold star marks your friends.
- In lists, `J` and `K` move and `Space` opens the statement beside the list.
- With an Overclock theme every list of problems shows at once what you solved: green rows are solved, red rows are tried and not solved. A verdict in another tab colours the row at once. "Green and red problem rows" in Customize turns it off.
- A contest debrief no longer offers "Upsolve" for a problem you solved before the contest or in its twin round.
- Drag a column of a table to another place, as on Codeforces: a line shows where it will stand, and the table stays in order.
- With an Overclock theme the Columns button above a table hides, shows and moves its columns, and each kind of table remembers them. A hidden column stays in the list, so one click brings it back.
- In a problem list, "+2" after the tags opens all tags of the problem, each a link. With hidden tags it comes after you reveal the row.

### Practice

- One private note per problem, with links, tables, code and YouTube videos. You need no Markdown. Search all notes in one place and revise them one by one.
- My practice (`G`, then `R`) shows your recent contests, the problems you left open, and the ones you planned for a day. Public gyms have their name. When Overclock cannot be sure that it knows every problem of a contest, it shows no total; open the contest once and the list is complete.
- A timer counts your time on each problem and stops on Accepted.
- Problem ratings show as a number, as the colour of their level, or not at all. Tags can wait for a click. Ratings can hide while your own virtual contest runs.
- With an Overclock theme an Edu course is a grid of lesson cards that show how far you are.
- The palette has a plan for today, problems to upsolve and past rounds you never opened.

### Contests

- Contest pages show how many people solved each problem, a card with your result above the standings, and a debrief after the contest.
- With an Overclock theme the Contests page has four forms: rows, cards, a grid of what you solved, or a table. In rows and cards each past contest of yours shows a letter for every problem, your rating change, your new rating and your rank.
- With an Overclock theme the next 5 contests stand first and "Show more" opens the rest, so past contests are near. A running contest and one you registered for always show. The time left reads the same everywhere: 2d 22h, 16h 38m, or 38:46 in the last hour. While a contest runs, its clock shows seconds too. When registration is not open yet, the list says when it opens.
- With an Overclock theme the Contests page puts a running contest first, with the time left, Enter and Standings.
- Board shows your next contest as one large card in the colour of its division. The other cards arrange themselves beside and under it, so the space is always full.
- During a round and just after it, the Contests page has only that round. With an Overclock theme it is a large card that says what goes on, such as open hacking with the time left. The next contests stand under it, and "All contests" opens the full list.
- While a contest runs, a problem page shows no way to other people's code, the problem list shows one solved number per problem, and the standings card offers a virtual contest only after the contest is finished.
- A thin line on top of the page shows how much of a running contest is gone. In a private gym, whose length Codeforces does not tell, it shows only the time left. Overclock's own cards leave out your rank while it runs, unless you ask for it: the line then says your place in the standings you opened last, and how old it is.
- When Codeforces does not send the friends standings, the card above the standings says so and offers another try.

### Profiles and people

- Every profile shows past contests, solved problems by rating and strengths per problem slot.
- On your own profile, More insights has problems to solve next and the topics near your level that you solved least. On another profile it lists what that person solved near your level and you did not.
- With an Overclock theme: a new profile card in four forms, one rating graph with the month you first reached each rank and a view of your last 40 contests, and an order of sections that you choose with the Customize button on your card.
- With an Overclock theme: after a contest that brought you a new rank, Codeforces goes quiet once and your new rank opens over the whole window. Esc goes back to the page as it was, and for 3 days a button on your profile plays it again, later the More menu of your profile. In every look the search has "Relive your promotion". A switch in Customize turns it off.
- **Share** in that moment makes a picture of your new rank for a chat, a post or a story, with or without your photo, name and contest. You copy or save it; Overclock uploads nothing.
- The first of these pictures is Winter Night: your rank in gold in a painting by Harald Sohlberg.
- With an Overclock theme: every rank has its own emblem, from a plain shield for Newbie to a black winged one from a rating of 4000. The profile card, ratings lists and the Friends page show it. On sharp screens the profile card shows it as a picture of a 3D model, and so do the share pictures after Winter Night.
- With an Overclock theme: the Friends page with pictures, names and groups, and ratings lists with names, flags and logos of organizations.
- With an Overclock theme: the rating lists show the highest rating of each person and their university or company. A school is never shown there.
- With an Overclock theme: ratings lists have a clear title with the emblem of the rank where the rank changes.
- With an Overclock theme: the ratings page of a country or city shows a photo of a known place there. "Photos of places" in Customize turns it off. A country also has a small map of its cities.
- With an Overclock theme: the ratings page of an organization has a card at its top. It says what kind of place it is, since when, what it is known for and who studied there, with a photo of its city when Overclock has one. A school shows its name, type and place, and no people. "Facts about organizations" in Customize turns the card off.
- With an Overclock theme: "Find my row" finds your row on another page of the ratings of your organization, city or country.
- With an Overclock theme: the activity of a year has eight looks and eleven colours. You can pick them on every profile, also on a new one without any activity.

### Comments

- With an Overclock theme the form for a comment has open tools for text, code, formulas, links and tags, and shows the preview under your text. Type `@` to find a handle. Post sends once, and when Codeforces does not answer the form says so and can look for your comment in the thread.
- An edit of your own comment opens in the same editor as a new comment.
- A text in a popup of Codeforces, such as a question in a contest, is not lost when the popup closes. Open it again in the same tab and your text is there.
- The other text editors of Codeforces, for posts and longer texts, follow your theme and have clear tools. On a phone, forms fit the screen.
- A comment you did not post waits in its place for 30 days, on your computer only. "Unposted comments" in the settings deletes all of them. "New comment editor" turns the editor off.
- With an Overclock theme a reply in Talks opens as a message window: bubbles by person and day with the newest in view, whole messages with their code, links and pictures, and a writing field that grows with the text. `Ctrl Enter` or `Cmd Enter` sends, and closing asks first when there is a text.
- With an Overclock theme the list of Talks looks like a messenger: each row has the picture and the handle of the other person, "You:" before your own messages and a dot behind the handle for a new one. A press anywhere in the row opens the message, and the star works with the keyboard.

### Look and sound

- Classic, the default, keeps the look of Codeforces. 26 dark and 7 light themes are a choice, and you can add your own.
- With an Overclock theme the sidebar of the home page shows the next contest with a countdown, and the posts with new comments since your last visit.
- On problems, on a laptop and in full screen the top bar scrolls away with the page and is there again at the top, so more of a problem or of the standings is in view. In Desk and Bench your code or the samples take the free height too, and in a contest the time left stays in view. "Top bar stays in view" in the settings changes that. The button back to the top shows the count of your unread notifications.
- With an Overclock theme the line at the bottom, with the copyright and the server time, is smaller. Beside your code it leaves more room for the statement and the samples.
- Themes have one top bar with your own order of tabs, tiles for problem letters, and a choice of drawings of the Codeforces name, each in up to four colours. The Chrome Web Store build starts with the plain word.
- With an Overclock theme, dropdown lists open in the colours of the theme (Chrome 135 or newer).
- Sounds for verdicts, contest times and actions, in seven profiles. They are off until you turn them on.
- With an Overclock theme nothing of Codeforces goes missing: a message, a link or a star that Overclock does not show itself stays where Codeforces puts it. A text that ends in "…" says the rest in its tooltip.
- With an Overclock theme: the photos of the writers in a contest list open the list of all writers.
- With an Overclock theme the pages Enter, Register and Password recovery are one clear column, on a phone too, with readable links and error messages.

### Settings

- Customize Overclock opens every setting on the page, with Export and Import for notes and settings. Import asks before it replaces a setting of yours.
- Pause Overclock gives you Codeforces as it is, for 3 hours or until you turn Overclock on again.
- One switch turns off all single-key shortcuts, for people who use Vimium.
- Every setting has a short, plain name and says when it does nothing in Classic. The command palette also finds the names of earlier versions.
- The popup starts with the theme. Pause Overclock is its last row, and moves to the top while Overclock is paused.
- Desktop notifications can be allowed from Customize Overclock, with the button "Allow in Chrome".

### Privacy

- Notes stay in your browser. So do settings, unless Chrome sync copies them to your other browsers. There is no account.
- The Chrome Web Store build sends anonymous counts of which of its features were used, once a day at most, and only if you agree. It asks first, and you can turn it off again.
- Your private messages are never stored by Overclock.
- Overclock reads a small public file on overclock.page at most once in 3 hours. It can switch off a part of Overclock that is broken, before the store has a repaired version.

### Only in the GitHub build

- Submit from VS Code: code from the cph-ng extension opens on its problem page, and you press Submit there. It is off until you turn it on.
- More logos of organizations, 16 more photos of places and the drawings of the Codeforces logo for the top bar. This build sends no usage counts, and you update it by hand.

### Known issues

- In Desk and Bench, a reload in the middle of a long statement can bring you back a few lines away from where you were.
