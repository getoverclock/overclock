import { isRatingTag, pageProblemRating } from './rating-tag';

it('knows the rating by its form, whatever the language of the title', () => {
  document.body.innerHTML = `<div id="sidebar"><div class="roundbox"><span class="tag-box" title="ДП">дп</span>
    <span class="tag-box" title="Special problem">*special</span><span class="tag-box" title="Сложность"> *1900 </span></div></div>`;
  expect([...document.querySelectorAll('.tag-box')].map(isRatingTag)).toEqual([false, false, true]);
  expect(pageProblemRating()).toBe(1900);
});
