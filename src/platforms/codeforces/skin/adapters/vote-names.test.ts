import { voteNames } from './vote-names';

it('gives the vote arrows the words of their hidden picture, and takes them back', () => {
  document.body.innerHTML = `<a class="vote-for-comment"><img title="Vote: I like it"></a>
    <a class="topic-vote-down-1"><img title="Vote: I do not like it"></a>`;
  const before = document.body.innerHTML;
  const links = [...document.querySelectorAll<HTMLElement>(voteNames.selector)];
  for (const link of links) voteNames.adapt(link);
  expect(links.map((link) => link.title)).toEqual(['Vote: I like it', 'Vote: I do not like it']);
  expect(links[0]?.getAttribute('aria-label')).toBe('Vote: I like it');
  for (const link of links) voteNames.revert?.(link);
  expect(document.body.innerHTML).toBe(before);
});
