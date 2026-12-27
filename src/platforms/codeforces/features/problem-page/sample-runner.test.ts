import { compareOutputLines, normalizeOutput, normalizeSampleText } from '@/platforms/codeforces/sample-tests';

import { readCustomTestAnswer } from './sample-runner';

describe('normalizeSampleText', () => {
  it('drops carriage returns and trailing space and ends with one newline', () => {
    expect(normalizeSampleText('1 2\r\n3\r\n\n  ')).toBe('1 2\n3\n');
    expect(normalizeSampleText('')).toBe('\n');
  });
});

describe('normalizeOutput', () => {
  it('ignores surrounding blank lines and trailing spaces', () => {
    expect(normalizeOutput('\n3 4   \n5\n\n')).toBe('3 4\n5');
  });

  it('keeps leading spaces inside a line', () => {
    expect(normalizeOutput('a\n  b')).toBe('a\n  b');
  });
});

describe('compareOutputLines', () => {
  it('marks the lines that differ from the expected output', () => {
    expect(compareOutputLines('YES\n3', 'YES  \n4\nextra')).toEqual([
      { text: 'YES  ', matches: true },
      { text: '4', matches: false },
      { text: 'extra', matches: false },
    ]);
  });
});

describe('readCustomTestAnswer', () => {
  it('parses a JSON answer', async () => {
    await expect(readCustomTestAnswer(new Response('{"customTestSubmitId":7}'))).resolves.toEqual({
      customTestSubmitId: 7,
    });
  });

  it('names the HTTP status and the next step instead of a parser error', async () => {
    const answer = readCustomTestAnswer(new Response('the lab is read only', { status: 403 }));
    await expect(answer).rejects.toThrow('Codeforces refused the run (HTTP 403). Open the custom test page');
  });

  it('knows a check of Cloudflare, a sign in page and a busy server', async () => {
    const check = readCustomTestAnswer(new Response('<title>Just a moment...</title>', { status: 403 }));
    await expect(check).rejects.toMatchObject({ reason: 'check' });
    const signIn = Object.defineProperty(new Response(''), 'url', { value: 'https://codeforces.com/enter' });
    await expect(readCustomTestAnswer(signIn)).rejects.toMatchObject({ reason: 'signed-out' });
    const busy = readCustomTestAnswer(new Response('', { status: 503 }));
    await expect(busy).rejects.toMatchObject({ reason: 'busy', status: 503 });
  });

  it('turns a page that is not JSON into the same plain message', async () => {
    const answer = readCustomTestAnswer(new Response('<html>Something else</html>'));
    await expect(answer).rejects.toThrow(/^Codeforces refused the run\. Open the custom test page/);
  });
});
