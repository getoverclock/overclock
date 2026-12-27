/**
 * States that Codeforces can show and that no saved page shows. Each one is made by Codeforces' own code on a saved
 * page: the state calls the function or presses the link that the site uses, and answers the site's requests with the
 * fields its script reads. `from` names the place in the source. `guessed` names what no source gives: mostly the words
 * that the server sends. Lines are of the files in `.local/lab/fixtures` and of `codeforces.org/s/99633` in the cache.
 */

export interface UnseenState {
  readonly id: string;
  readonly name: string;
  readonly when: string;
  readonly path: string;
  readonly from: string;
  readonly guessed?: string;
  /** Runs in the page after it settled. An expression or a list of statements, `$` is Codeforces' jQuery. */
  readonly run: string;
  /** Answers for the site's requests, by the part of the address after the origin. */
  readonly answers?: Readonly<Record<string, unknown>>;
  /** Text of the page as served and what stands there instead, for what the server writes itself. */
  readonly served?: readonly (readonly [string, string])[];
  /** What to judge and to bring into view. */
  readonly target: string;
  /** Presses and keys after `run`, which need a real pointer. */
  readonly hover?: string;
}

const NOTICE_WORDS =
  'Codeforces and Polygon may be unavailable from <a href="/blog/entry/1">December 24, 20:00 (UTC)</a> to <a href="/blog/entry/2">December 25, 00:00 (UTC)</a> due to technical maintenance.';
/** The markup of the live home page of 2026-12-24 (tools/lab/derived-boxes.ts on branch notice-close). */
const infobar = (kind: string, id: number): string =>
  `<div style="margin:1em;text-align: center; position: relative;" class="alert alert-${kind}" data-infobarid="${String(id)}">${NOTICE_WORDS}<span class="infobar-close" style="position: absolute; top: 0.2em; right: 0.3em; cursor: pointer; font-size: 1.4em;">×</span></div>`;
const addInfobar = (...kinds: string[]): string =>
  `$('#body > br').first().after(${JSON.stringify(kinds.map((kind, at) => infobar(kind, 98 + at)).join(''))});`;
const CHANGED = `$('.diff-notifier').first().show();`;
const user = (name: string, rank: string): string =>
  `<a href="/profile/${name}" title="${name}" class="rated-user user-${rank}">${name}</a>`;
const TOAST = (text: string): string => `Codeforces.showMessage(${JSON.stringify(text)});`;
const FORM_ERROR = 'Field should contain at least 3 characters';
const CODE =
  '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    int n; // size\n    cin >> n;\n    string s = "YES";\n    cout << s << endl;\n    return 0;\n}\n';
const SOURCE = {
  prettifyClass: 'lang-cpp',
  source: CODE,
  partyName: 'lab_member',
  contestName: 'Lab Round 1',
  problemName: '(A) Domino String',
  verdict: "<span class='verdict-rejected'>Wrong answer on test <span class='verdict-format-judged'>2</span></span>",
  href: '/contest/2294/submission/1',
  offerChallenge: 'true',
  challengeLink: '/contest/2294/challenge/1',
  prevId: 1,
  nextId: 2,
  testCount: '2',
  'accepted#1': 'true',
  'verdict#1': 'OK',
  'timeConsumed#1': '15',
  'memoryConsumed#1': '102400',
  'exitCode#1': '0',
  'checkerExitCode#1': '0',
  'input#1': '3\n1 2 3',
  'output#1': 'YES',
  'answer#1': 'YES',
  'checkerStdoutAndStderr#1': 'ok answer is YES',
  'accepted#2': 'false',
  'verdict#2': 'WRONG_ANSWER',
  'timeConsumed#2': '31',
  'memoryConsumed#2': '102400',
  'exitCode#2': '0',
  'checkerExitCode#2': '1',
  'interactionLog#2': '< 5\n~> ? 1 2\n< 1\n> ! 3\n...',
};
const notification = (id: number, type: string, more: object = {}): object => ({
  id,
  type,
  read: false,
  reasonId: id,
  creationTimeString: '2026-12-24 20:0' + String(id % 10) + ':00',
  data: {},
  dataJson: JSON.stringify({
    reasonType: type,
    url: '/blog/entry/1',
    reasonUserUrl: '/profile/lab_member',
    reasonUserThumbnailUrl: '//codeforces.com/userpic.codeforces.org/no-avatar.jpg',
    reasonUserHtml: user('lab_member', 'violet'),
    ...more,
  }),
});

export const STATES: readonly UnseenState[] = [
  // A running contest
  {
    id: 'verdict-toast',
    name: 'Verdict message of your submission',
    when: 'In a round, each time a verdict comes',
    path: '/contest/2294/problem/A',
    from: 'every page, e.g. api-help.html:330 showEventCatcherUserMessage, js/codeforces.js:852, js/jquery.jgrowl.js:146',
    run: TOAST('Wrong answer on pretest 2'),
    target: '#jGrowl',
  },
  {
    id: 'three-toasts',
    name: 'Three messages with "close all"',
    when: 'Two or more messages within 10 s',
    path: '/contest/2294/problem/A',
    from: 'js/jquery.jgrowl.js:177 closerTemplate',
    run:
      TOAST('Wrong answer on pretest 2') +
      TOAST('Pretests passed') +
      TOAST('The example input has been copied into the clipboard'),
    target: '#jGrowl',
  },
  {
    id: 'contest-over',
    name: '"The contest is over" dialog',
    when: 'The countdown of a round reaches zero',
    path: '/contest/2294',
    from: 'js/codeforces.js:704 countdown, words of contests.html:1356',
    run: `Codeforces.alert('The contest is over, would you like to see the results?', () => {});`,
    target: '#facebox .popup',
  },
  {
    id: 'ask-question',
    name: 'Ask a question',
    when: 'The link on the contest page during a round',
    path: '/contest/2294',
    from: 'contest.html:1666 and 1724',
    run: `$('.ask-question-link').first().click();`,
    target: '#facebox .popup',
  },
  {
    id: 'ask-question-errors',
    name: 'Ask a question with errors on two fields',
    when: 'A question is sent without a problem or text',
    path: '/contest/2294',
    from: 'contest.html:1691, 1707, js/codeforces.js:966',
    guessed: 'the words of the errors',
    answers: {
      '/data/newProblemQuestion': {
        error__submittedProblemIndex: 'Choose problem',
        error__question: 'Field should not be empty',
      },
    },
    run: `$('.ask-question-link').first().click(); $('#facebox .ask-question-box .submit').click();`,
    target: '#facebox .popup',
  },
  {
    id: 'question-answers',
    name: 'Answers of the jury and a hidden question',
    when: 'Announcements and answers in a round',
    path: '/contest/2294',
    from: 'contest.html:1430 (rows) and 1595 highlighted-row',
    guessed: 'the words of the question',
    run: `const row = $('.problem-question').last(); const own = row.clone().removeClass('broadcast-question').insertAfter(row); own.find('.question-content').text('Is it guaranteed that n is even?'); own.find('.question-response').text('No.'); row.clone().addClass('highlighted-row').insertAfter(own);`,
    target: '.problem-questions-table',
  },
  {
    id: 'lock-problem',
    name: 'Lock a problem',
    when: 'Before hacking in a Div. 1 or Div. 2 round',
    path: '/contest/2294',
    from: 'contest.html:1230 to 1300',
    answers: { '/data/problemLock': { prettifyClass: 'lang-cpp', code: CODE } },
    run: `Codeforces.facebox('.lock-problem-form'); const twin = $('.twinProblemsTemplate').clone().removeClass('twinProblemsTemplate').show(); twin.find('.twinProblemsList').text('C1, C2'); $('#facebox .twinProblemsPlaceholder').replaceWith(twin); $('#facebox .waitingIndicator').show(); $('#facebox pre').addClass('lang-cpp').removeClass('prettyprinted').text(${JSON.stringify(CODE)}); prettyPrint();`,
    target: '#facebox .popup',
  },
  {
    id: 'submit-locked',
    name: 'Submit: the problem is locked',
    when: 'A locked problem is picked on the submit page',
    path: '/contest/2294/submit',
    from: 'contest-submit.html:1203 updateProblemLockInfo',
    answers: { '/data/problemLock': { problemLocked: 'true' } },
    run: `$('select[name=submittedProblemIndex]').val('A').change();`,
    target: 'form.submit-form',
  },
  {
    id: 'submit-errors',
    name: 'Submit: error at the source code',
    when: 'The same code twice, or no code',
    path: '/contest/2294/submit',
    from: 'contest-submit.html (span.error.for__submittedProblemIndex), customtest.html (span.error.for__sourceCode)',
    guessed: 'the words, and the error at the end of the editor cell, as in submit-form-layout.test.ts',
    served: [
      [
        '<span class="error for__submittedProblemIndex" style="display: none;">&nbsp;</span>',
        '<span class="error for__submittedProblemIndex">Choose valid problem</span>',
      ],
      [
        'name="tabSize" value="4"/>\n    </div>',
        'name="tabSize" value="4"/>\n    </div><span class="error for__source">You have submitted exactly the same code before</span>',
      ],
    ],
    run: '',
    target: 'form.submit-form',
  },
  {
    id: 'pypy-notice',
    name: 'Submit: note about PyPy',
    when: 'Python 3 or Python 2 is picked as the language',
    path: '/contest/2294/submit',
    from: 'contest-submit.html adjustNotice',
    run: `$("select[name='programTypeId']").val('31').change();`,
    target: '.programTypeNotice',
  },
  {
    id: 'verdicts',
    name: 'All kinds of verdicts in the status table',
    when: 'The status page during judging and hacks',
    path: '/contest/2294/status',
    from: 'js/preparedVerdictFormats-en.js, contest-my.html:1770 (waiting image)',
    run: `const kinds = {}; for (const html of Object.values(preparedVerdictFormats)) { const key = html.replace(/<[^>]*>/g, '') ; kinds[key] ??= html; } const cells = $('.status-verdict-cell'); Object.values(kinds).slice(0, cells.length).forEach((html, at) => cells.eq(at).html(html)); cells.eq(0).append("<img style='margin-left:1em;position:relative;top:4px;' src='//codeforces.com/codeforces.org/s/99633/images/ajax-jump-loader.gif'/>");`,
    target: '.status-frame-datatable',
  },
  {
    id: 'judge-protocol',
    name: 'Compilation error (judgement protocol)',
    when: 'A press on "Compilation error" in My submissions',
    path: '/contest/2294/my',
    from: 'contest-my.html:1386, .information-box',
    answers: {
      '/data/judgeProtocol':
        "Can't compile file:\nprogram.cpp: In function 'int main()':\nprogram.cpp:7:5: error: 'cot' was not declared in this scope; did you mean 'cos'?\n    7 |     cot << \"YES\" << endl;\n      |     ^~~\n      |     cos\n",
    },
    run: `$('.status-verdict-cell').first().html("<span class='verdict-waiting'>Compilation error</span>"); setVerdictClickable($('.status-verdict-cell').first()); $('.status-verdict-cell').first().find('a').click();`,
    target: '#facebox .popup',
  },
  {
    id: 'source-popup',
    name: 'Source of a submission with tests, interaction log and "hack it!"',
    when: 'A press on a submission number',
    path: '/contest/2294/status',
    from: 'contest-status.html showSubmissionSourceCode (contest-friends.html:1899)',
    answers: {
      '/data/submitSource': {
        ...SOURCE,
        diagnosticsMessage: 'Diagnostics detected issues [cpp.clang++-diagnose]: runtime error: index 5 out of bounds',
        diagnosticsLine: 6,
      },
    },
    run: `showSubmissionSourceCode(1); setTimeout(() => $('#facebox .source-popup').scrollTop(260), 900);`,
    target: '#facebox .popup',
  },
  {
    id: 'standings-history',
    name: 'History of a participant with hacks and a lock',
    when: 'A double press on a name in the standings',
    path: '/contest/2294/standings',
    from: 'contest-friends.html:2193 handleContestantHistory',
    answers: {
      '/data/standings': [
        { type: 'ROOM', contestTime: '00:00', room: 'Room 12' },
        {
          type: 'SUBMIT',
          contestTime: '00:12',
          problem: 'A',
          submissionId: 11,
          verdict: "<span class='verdict-accepted'>Pretests passed</span>",
          offerChallenge: 'true',
        },
        { type: 'PROBLEM_LOCK', contestTime: '00:20', problem: 'A' },
        {
          type: 'CHALLENGE_BY_PARTY',
          contestTime: '00:31',
          problem: 'A',
          submissionId: 12,
          verdict: "<span class='verdict-successful-challenge'>Successful hacking attempt</span>",
          otherParty: user('lab_second', 'green'),
        },
        {
          type: 'CHALLENGE_FOR_PARTY',
          contestTime: '00:44',
          problem: 'B',
          submissionId: 13,
          verdict: "<span class='verdict-unsuccessful-challenge'>Unsuccessful hacking attempt</span>",
          otherParty: user('lab_third', 'orange'),
        },
      ],
    },
    run: `$('.standings .contestant-cell').eq(1).dblclick();`,
    target: '#facebox .popup',
  },
  {
    id: 'standings-cells',
    name: 'Cells of solutions you looked at while hacking',
    when: 'After a solution was opened in the room',
    path: '/contest/2294/standings',
    from: 'contest-friends.html:2193 lightRed, lightGreen, darkBlue',
    run: `const cells = $('.standings td[problemId]'); cells.eq(8).css('background-color', '#FFE3E3'); cells.eq(9).css('background-color', '#D4EDC9'); cells.eq(10).css('background-color', '#E3E3FF');`,
    target: '.standings',
  },
  // Problem page
  {
    id: 'changed-statement',
    name: 'The statement was changed',
    when: 'The jury fixes a statement in a round',
    path: '/problemset/problem/4/A',
    from: 'problem-easy.html .diff-notifier',
    run: CHANGED,
    target: '.diff-notifier',
  },
  {
    id: 'statement-diff',
    name: 'View the changes',
    when: 'The link in the changed statement note',
    path: '/problemset/problem/4/A',
    from: 'problem.html:1279, .diff-popup',
    guessed: 'the markup of the differences (ins and del)',
    run: `Codeforces.facebox('.diff-popup'); $('#facebox .diff-popup').html('The first line contains <del style="background:#ffe6e6;">one integer</del> <ins style="background:#e6ffe6;">two integers</ins> n (1 ≤ n ≤ 100).');`,
    target: '#facebox .popup',
  },
  {
    id: 'remove-tag',
    name: 'Yes or No dialog',
    when: 'A tag is removed; the same dialog asks before many actions',
    path: '/contest/2294/problem/A',
    from: 'contest-problem.html:1044, js/codeforces.js:759',
    run: `Codeforces.confirm('Are you sure you want to remove this tag?', () => {}, () => {}, 'Yes', 'No');`,
    target: '#facebox .popup',
  },
  {
    id: 'loading-popup',
    name: 'A popup that still loads',
    when: 'Every popup, on a slow connection',
    path: '/contest/2294/problem/A',
    from: 'js/facebox.js:108',
    run: `$('facebox').facebox(); $.facebox.loading();`,
    target: '#facebox .popup',
  },
  {
    id: 'sample-marker',
    name: 'Number of a test case beside the sample',
    when: 'The pointer is on a line of a sample',
    path: '/contest/2294/problem/A',
    from: 'contest-problem.html:1323 showTestCaseMarker',
    run: `$('.test-example-line-2').first().trigger('mouseenter');`,
    target: '.sample-test',
  },
  {
    id: 'polygon-tex',
    name: 'Old statement parts: epigraph, listing, tables, verbatim',
    when: 'Older problems and gym problems',
    path: '/problemset/problem/4/A',
    from: 'css/problem-statement.css:73 to 512',
    guessed: 'the nesting; only the class names are known',
    run: `$('.problem-statement .header').after('<div><div class="epigraph"><div class="epigraph-text">To be or not to be</div><div class="epigraph-source">Hamlet</div></div><pre class="lstlisting"><code>for i in range(n): print(i)</code></pre><table class="tex-tabular"><tr><td class="tex-tabular-border-left tex-tabular-border-right tex-tabular-border-top tex-tabular-border-bottom tex-tabular-text-align-center">n</td><td class="tex-tabular-border-right tex-tabular-border-top tex-tabular-border-bottom tex-tabular-text-align-right">points</td></tr></table><p><span class="tex-font-style-tt">tt</span> <span class="tex-font-style-striked">struck</span> <span class="text-verb">verb</span> <span class="tex-font-style-sc">Small caps</span></p></div>');`,
    target: '.problem-statement',
  },
  // Messages of the site
  ...(['success', 'info', 'warning', 'error'] as const).map((kind) => ({
    id: `infobar-${kind}`,
    name: `Message of the site, kind ${kind}`,
    when: 'Maintenance, a restart, news',
    path: '/',
    from: 'live home page of 2026-12-24 (derived-boxes.ts), css/style.css:700 to 720',
    ...(kind === 'success' ? {} : { guessed: 'that the site uses this kind with the same markup' }),
    run: addInfobar(kind),
    target: '.alert',
  })),
  {
    id: 'two-infobars',
    name: 'Two messages of the site',
    when: 'Maintenance and news on one day',
    path: '/',
    from: 'as above',
    guessed: 'that two can stand together',
    run: addInfobar('success', 'error'),
    target: '.alert',
  },
  {
    id: 'all-at-once',
    name: 'Message of the site, changed statement, dialog and two toasts',
    when: 'The end of a round',
    path: '/contest/2294/problem/A',
    from: 'the states above',
    run:
      addInfobar('success') +
      `if (!$('.diff-notifier').length) $('.problem-statement').before('<div style="margin:1em 0;text-align: center; position: relative;" class="alert alert-info diff-notifier"><div>The problem statement has recently been changed. <a class="view-changes" href="#">View the changes.</a></div><span class="diff-notifier-close" style="position: absolute; top: 0.2em; right: 0.3em; cursor: pointer; font-size: 1.4em;">&times;</span></div>');` +
      CHANGED +
      TOAST('Pretests passed') +
      TOAST('Wrong answer on pretest 2') +
      `Codeforces.alert('The coding phase of "Lab Round 1" is finished, reload the page to view changes', () => {});`,
    target: '#facebox .popup',
  },
  {
    id: 'messages-without-dialog',
    name: 'Message of the site, changed statement and three toasts',
    when: 'A statement changes during maintenance',
    path: '/contest/2294/problem/A',
    from: 'the states above',
    run:
      addInfobar('success') +
      CHANGED +
      TOAST('Pretests passed') +
      TOAST('Wrong answer on pretest 2') +
      TOAST('Copied to clipboard'),
    target: '.alert',
  },
  {
    id: 'menu-highlight',
    name: 'Highlighted entry in the menu',
    when: 'The site draws attention to a menu entry',
    path: '/',
    from: 'css/style.css:290 .menu-list li.item-highlighted',
    guessed: 'which entry gets it',
    run: `$('.menu-list li').eq(3).addClass('item-highlighted');`,
    target: '.menu-list',
  },
  {
    id: 'bell',
    name: 'Notifications: six kinds',
    when: 'Someone mentions or answers you',
    path: '/',
    from: 'every page, api-help.html:631 Bell',
    run: `for (const item of ${JSON.stringify([notification(1, 'Comment'), notification(2, 'BlogEntry'), notification(3, 'CommentReply'), notification(4, 'FriendComment'), notification(5, 'FriendBlogEntry'), notification(6, 'ProposalComment', { proposalType: 'Contest', proposalName: 'Lab Round 9' })])}) { item.data = JSON.parse(item.dataJson); bell.notifications[item.id] = item; bell.renderRow(item); } bell.renewCount(); setTimeout(() => { (document.querySelector('button.oc-tools__bell-link') ?? document.querySelector('.header-bell')).click(); }, 300);`,
    target: '.bell-details',
  },
  {
    id: 'user-lists',
    name: 'Pick a list of users',
    when: 'The mark beside the friends filter',
    path: '/contest/2294/standings',
    from: 'every page, api-help.html:1370',
    answers: {
      '/data/lists': [
        { name: 'Lab team', readKey: 'a1' },
        { name: 'People of my university with a long name', readKey: 'b2' },
      ],
    },
    run: `const mark = $('.userListMarker'); if (mark.length) mark.first().click(); else { Codeforces.facebox('.userListsFacebox'); }`,
    target: '#facebox .popup',
  },
  {
    id: 'help-popup',
    name: 'Help behind a question mark',
    when: 'A press on a question mark',
    path: '/profile/tourist',
    from: 'every page, .clickable-title click; words of profile-other.html .trust-user-form-proto',
    run: `Codeforces.alert($('.trust-user-form .clickable-title').attr('data-title') || $('.clickable-title').first().attr('title'));`,
    target: '#facebox .popup',
  },
  {
    id: 'photobox',
    name: 'Picture in a colorbox',
    when: 'A photo in a post or gallery',
    path: '/blog/entry/159436',
    from: 'every page, a[rel=photobox]; js/jquery.colorbox-min.js',
    run: `$.colorbox({ html: '<div style="width:300px;height:200px">A picture</div>', title: 'Photo 1', open: true });`,
    target: '#colorbox',
  },
  // Blogs
  {
    id: 'image-popup',
    name: 'Large picture of a post',
    when: 'A press on a picture in a post or statement',
    path: '/',
    from: 'js/codeforces.js:2080 to 2115',
    guessed: "the class resource on the picture, which no saved post has; the box and its behaviour are the site's",
    run: `$('.ttypography img').first().addClass('resource'); $('body').append('<div id="imagePopup" style="display: none; position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0, 0, 0, 0.8); justify-content: center; align-items: center; z-index: 1000;"><img id="popupImage" src="" alt="" style="max-width: 80vw; max-height: 80vh; border-radius: 8px; box-shadow: 0 0 15px rgba(255, 255, 255, 0.3);"></div>'); $(document).on('click', '#imagePopup', (e) => { if (e.target.id === 'imagePopup') $('#imagePopup').fadeOut(); }).on('keydown', (e) => { if (e.key === 'Escape') $('#imagePopup').fadeOut(); }); $('#popupImage').attr('src', $('img.resource').attr('src')); $('#imagePopup').fadeIn().css('display', 'flex');`,
    target: '#imagePopup',
  },
  {
    id: 'comment-reply',
    name: 'Answer to a comment with an error and the toolbar',
    when: 'A press on Reply',
    path: '/blog/entry/159570',
    from: 'blog-tutorial.html:9403 and 9622, markitup/jquery.markitup.js, js/jquery.drafts.js:129',
    guessed: 'the words of the error',
    answers: { '/data/draft': { success: 'true', drafts: [] } },
    run: `$('.comment-table .reply a[class^="comment-"]').first().click(); setTimeout(() => { $('.current-comment-reply .error__content .error').text(${JSON.stringify(FORM_ERROR)}).show(); $('.drafts-prototype').show(); }, 1300);`,
    target: '.current-comment-reply',
  },
  {
    id: 'comment-new',
    name: 'New comment',
    when: 'A press on "Write comment"',
    path: '/blog/entry/159570',
    from: 'blog-tutorial.html:9560',
    run: `$('a.write-comment, .add-comment a, a:contains("Write comment")').first().click();`,
    target: '.commentReplyForm:visible',
  },
  {
    id: 'drafts-popup',
    name: 'Drafts',
    when: 'A press on Drafts at a comment',
    path: '/blog/entry/159570',
    from: 'js/jquery.drafts.js:60 and 136, css/jquery.drafts.css',
    run: `$("<div class='drafts-popup'><div class='drafts-close'>&times;</div><h1>Drafts</h1><div class='drafts-entries'><pre class='drafts-entry-body'>I think the second test is wrong because</pre><div class='drafts-entry-actions'><span class='drafts-button'>Use it</span></div></div></div>").appendTo('body').css('top', $(window).scrollTop() + 40).show();`,
    target: '.drafts-popup',
  },
  {
    id: 'comment-kinds',
    name: 'A comment with many downvotes, a translated and a marked one',
    when: 'Every busy post',
    path: '/blog/entry/159570',
    from: 'css/style.css:35 to 497',
    guessed: 'where comment-bad is set (on .comment-table)',
    run: `const tables = $('.comment-table').filter(':visible'); tables.eq(0).addClass('highlight'); tables.eq(1).addClass('highlight-blue'); tables.eq(2).addClass('comment-bad'); const text = tables.eq(3).find('.ttypography').first(); text.wrap('<div class="comment-translatable comment-translated"><div class="comment-translation"></div></div>');`,
    target: '.comments',
  },
  {
    id: 'spoiler-open',
    name: 'Open spoiler',
    when: 'Editorials: every hint and solution',
    path: '/blog/entry/159570',
    from: 'js/codeforces.js:1652',
    run: `$('.spoiler-title').first().click();`,
    target: '.spoiler',
  },
  // Lists, settings, talks
  {
    id: 'virtual-time',
    name: 'New start time of a virtual contest, with the calendar',
    when: 'A virtual contest is moved',
    path: '/contests',
    from: 'contests.html:1239, js/jquery.datepick.js, js/jquery.timeentry.js',
    run: `$('<a class="change-virtual-contest-start-time" data-contest-id="1" data-virtual-start-time="Dec/25/2026 12:00">'); Codeforces.facebox('.change-virtual-contest-start-time-form'); $('#facebox input[name=startDay]').val('12/25/2026').datepick({ yearRange: '-2:+2', showOn: 'button', buttonImageOnly: true, buttonImage: '//codeforces.com/codeforces.org/s/99633/images/icons/calendar.png' }); $('#facebox input[name=startTime]').val('12:00').timeEntry({ spinnerImage: '//codeforces.com/codeforces.org/s/99633/images/timeentry/spinnerDefault.png' }); setTimeout(() => $('#facebox .datepick-trigger, #facebox img[src*=calendar]').first().click(), 300);`,
    target: '#facebox .popup',
  },
  {
    id: 'contest-copy',
    name: 'Create a contest by example, with name suggestions',
    when: 'Mashup and gym authors',
    path: '/contests',
    from: 'contests.html:6549, js/jquery.textcomplete.min.js, js/codeforces.js:167',
    answers: { '/data/handles': 'lab_member|1|lab_member\nlab_second|2|lab_second' },
    run: `Codeforces.facebox('.contest-copy-popup'); $('#facebox .error').text(${JSON.stringify(FORM_ERROR)}).show(); $('body').append('<ul class="dropdown-menu" style="display:block;position:absolute;z-index:100;top:' + ($(window).scrollTop() + 420) + 'px;left:' + $('#facebox').offset().left + 'px"><li class="textcomplete-item active" data-index="0"><a>lab_member</a></li><li class="textcomplete-item" data-index="1"><a>lab_second</a></li></ul>');`,
    target: '#facebox .popup',
  },
  {
    id: 'solved-counts',
    name: '"Solved: 3 out of 6" in the contest list',
    when: 'Every contest you took part in',
    path: '/contests',
    from: 'contests.html:6324',
    run: `const cells = $('.contests-table tr[data-contestId] td.state'); cells.eq(0).css('background-color', '#def').append("<div class='notice small' style='margin-top: 0.5em;'>Solved: 3 out of 6</div>"); cells.eq(1).css('background-color', '#D4EDC9').append("<div class='notice small' style='margin-top: 0.5em;'>Solved: 6 out of 6</div>");`,
    target: '.contests-table',
  },
  {
    id: 'table-filter',
    name: 'Filter of a table without a match',
    when: 'The magnifier over a table',
    path: '/problemset/standings',
    from: 'every page, api-help.html:1261',
    run: `const field = $('.datatable .filter input').first(); field.val('zzzzzz'); updateDatatableFilter(field[0]);`,
    target: '.datatable',
  },
  {
    id: 'autocomplete',
    name: 'Suggestions under a field (organization)',
    when: 'Typing an organization, a city, a contest or a blog',
    path: '/settings/social',
    from: 'settings-social.html:1690, js/jquery.autocomplete.js:611, css/jquery.autocomplete.css',
    answers: { '/data/organizations': 'Lab University\nLab State University of Technology\nSchool of Labs No. 5\n' },
    run: `const field = $('#settings-form input.organization'); field[0].scrollIntoView({ block: 'center' }); field.val('Lab').focus(); field.click(); field.trigger($.Event('keydown', { keyCode: 66 })); setTimeout(() => $('.ac_results li').eq(1).trigger('mouseover'), 900);`,
    target: '.ac_results',
  },
  {
    id: 'new-organization',
    name: 'New organization with an error, then "too short"',
    when: 'An organization that Codeforces does not know',
    path: '/settings/social',
    from: 'settings-social.html:1681',
    guessed: 'the words of the error',
    run: `Codeforces.facebox('.new-organization-form'); $('#facebox .englishName').val('Lab'); $('#facebox .error').text(${JSON.stringify(FORM_ERROR)}).show(); $('#facebox .notice').hide();`,
    target: '#facebox .popup',
  },
  {
    id: 'settings-errors',
    name: 'Settings with errors at the fields',
    when: 'A wrong password or name',
    path: '/settings/general',
    from: 'settings.html span.error.for__*',
    guessed: 'the words, and span.error before the note, as customtest.html:1058 has it',
    run: `$('#settings-form .shiftUp').each(function () { $(this).prepend('<span class="error">Invalid password</span>'); });`,
    target: '#settings-form',
  },
  {
    id: 'custom-test-errors',
    name: 'Custom test with errors',
    when: 'An empty source or a full queue',
    path: '/problemset/customtest',
    from: 'customtest.html span.error.for__*',
    guessed: 'the words of the errors',
    run: `$('.error').text('Source should not be empty').show(); $('.ajax-loading-gif').show();`,
    target: '#pageContent',
  },
  {
    id: 'talks',
    name: 'Warning about scams over the talks',
    when: 'Not known: only the style sheet has it',
    path: '/usertalk',
    from: 'css/style.css:939',
    guessed: 'the words and place of the warning',
    run: `$('.talk-text').first().closest('.datatable').before('<div class="user-talk-scam-caution">Never send money or passwords to people you do not know.</div>');`,
    target: '#pageContent',
  },
  {
    id: 'test-results',
    name: 'Results of tests and the difference of two submissions',
    when: 'The page of a submission',
    path: '/contest/2294/submission/401180368',
    from: 'failed-submission.html:1005 and 1157',
    guessed: 'the words of the error',
    run: `addTestBox($('.testResultBoxPrototype').parent(), 1, 15, 102400, 'OK', 'true', 'false', '3', 'YES', 'YES', 0, 'ok', 0); addTestBox($('.testResultBoxPrototype').parent(), 2, 31, 102400, 'WRONG_ANSWER', 'false', 'true', '4', 'NO', 'YES', 0, 'wrong answer', 1);`,
    target: '.roundbox:has(.infoline):not(.testResultBoxPrototype)',
  },
  {
    id: 'submission-diff',
    name: 'Compare two submissions, with an error',
    when: 'The button Compare on a submission',
    path: '/contest/2294/submission/401180368',
    from: 'failed-submission.html:1157 and 1234',
    guessed: 'the words of the error',
    run: `Codeforces.facebox('.submissions-diff-popup'); $('#facebox .error').text('Invalid submission id').show();`,
    target: '#facebox .popup',
  },
  {
    id: 'text-labels',
    name: 'Coloured labels',
    when: 'Not known; the newest rules of the site',
    path: '/contests',
    from: 'css/style.css:1095 to 1133',
    guessed: 'the place',
    run: `$('.contests-table tr[data-contestId] td:first-child').slice(0, 5).each(function (at) { $(this).append(' <span class="text-label text-label-' + ['blue', 'green', 'yellow', 'red', 'gray'][at] + '">Label</span>'); });`,
    target: '.contests-table',
  },
  {
    id: 'centered-message',
    name: 'A page with only a message',
    when: 'No access, a closed registration',
    path: '/groups',
    from: 'css/style.css:497 .centered-message',
    guessed: 'the words and that it stands alone',
    run: `$('#pageContent').html('<div class="centered-message">You are not allowed to view the requested page</div>');`,
    target: '.centered-message',
  },
];
