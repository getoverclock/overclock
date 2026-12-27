import { questionAnswerParts, questionTextWrapping } from './question-text-wrapping';

describe('questionTextWrapping', () => {
  it('runs only on the home pages of contests, also in a gym and a group', () => {
    expect(questionTextWrapping.matches?.(new URL('https://codeforces.com/group/MWSDmqGsZm/contest/219158'))).toBe(
      true,
    );
    expect(questionTextWrapping.matches?.(new URL('https://codeforces.com/contest/2000'))).toBe(true);
    expect(questionTextWrapping.matches?.(new URL('https://codeforces.com/gym/104000/'))).toBe(true);
    expect(questionTextWrapping.matches?.(new URL('https://codeforces.com/contest/2000/problem/A'))).toBe(false);
  });

  it('replaces non-breaking spaces in every text node of the cell', () => {
    const cell = document.createElement('td');
    cell.className = 'question-requestText-td';
    cell.innerHTML = 'Is\u00a0n\u00a0even?<br><b>Yes,\u00a0it\u00a0is</b>';
    questionTextWrapping.adapt(cell);
    expect(cell.textContent).toBe('Is n even?Yes, it is');
    expect(cell.querySelector('b')?.textContent).toBe('Yes, it is');
    questionTextWrapping.revert?.(cell);
    expect(cell.textContent).toBe('Is\u00a0n\u00a0even?Yes,\u00a0it\u00a0is');
  });
});

describe('the spaces of a grid or a sample in an answer', () => {
  it('stay, and a line can still wrap after each word', () => {
    const cell = document.createElement('td');
    cell.innerHTML =
      'Look:<br>1&nbsp;&nbsp;&nbsp;2&nbsp;or&nbsp;3<br>&nbsp;*<br>\n&nbsp;&nbsp;***<br><code>&nbsp;x&nbsp;<b>y</b>&nbsp;z</code>';
    questionTextWrapping.adapt(cell);
    const shown = cell.innerHTML.replaceAll('&nbsp;', '_');
    expect(shown).toBe('Look:<br>1__ 2 or 3<br>_*<br>\n__***<br><code>_x <b>y</b> z</code>');
  });
});

describe('questionAnswerParts', () => {
  it('marks the subject and the divider, and restores the answer on revert', () => {
    const answer = document.createElement('div');
    answer.className = 'question-response';
    answer.innerHTML = 'Problem F. Homecoming<br>*****<br><code>It is guaranteed.</code>';
    const original = answer.innerHTML;
    expect(answer.matches(questionAnswerParts.selector)).toBe(true);

    questionAnswerParts.adapt(answer);
    expect(answer.querySelector('[data-oc-question-subject]')?.textContent).toBe('Problem F. Homecoming');
    expect(answer.querySelector('[data-oc-question-divider]')?.textContent).toBe('*****');
    expect(answer.hasAttribute('data-oc-question-split')).toBe(true);

    questionAnswerParts.revert?.(answer);
    expect(answer.innerHTML).toBe(original);
    expect(answer.hasAttribute('data-oc-question-split')).toBe(false);
  });

  it('leaves an answer without a divider alone', () => {
    const answer = document.createElement('div');
    answer.className = 'question-response';
    answer.innerHTML = '<code>Read the statement.</code>';
    questionAnswerParts.adapt(answer);
    expect(answer.hasAttribute('data-oc-question-split')).toBe(false);
  });
});
