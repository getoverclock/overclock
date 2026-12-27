import { describe, expect, it } from 'vitest';

import { labelWithoutColon, submitFormLayout, submittedProblemKey } from './submit-form-layout';

const SUBMIT_FORM = `<form class="submit-form"><table class="table-form" style="width: 90%;">
<tr><td class="field-name">Problem:</td><td><select name="submittedProblemIndex"><option value="">Choose</option><option value="B">B</option></select></td></tr>
<tr class="subscription-row"><td>&nbsp;</td><td><div class="shiftUp"><span class="error for__submittedProblemIndex" style="display: none;">&nbsp;</span></div></td></tr>
<tr><td class="field-name">Language:</td><td><select name="programTypeId"><option value="91">G++</option></select></td></tr>
<tr class="programSourceTr"><td class="field-name">Source code:</td><td class="aceEditorTd">
<textarea hidden="true" id="sourceCodeTextarea" name="source"></textarea><div id="editor"></div>
<input type="checkbox" id="toggleEditorCheckbox"><label for="toggleEditorCheckbox" class="toggleEditorCheckboxLabel">Switch off editor</label>
<div class="small tabSizeDiv"><label for="tabSizeInput">Tab size:</label><input type="number" id="tabSizeInput"></div>
<span class="error for__source">Source is empty</span></td></tr>
<tr><td class="field-name">Or choose file:</td><td><input name="sourceFile" type="file"></td></tr>
<tr><td colspan="2"><div style="text-align: center;"><div style="display: inline-block;"><input class="submit" type="submit" id="singlePageSubmitButton" value="Submit"></div></div></td></tr>
</table></form>`;

const CUSTOM_TEST_FORM = `<form class="customtest"><table style="width:95%;"><tr>
<td><div style="margin-bottom: 1em;"><div>Source:</div><textarea hidden="true" id="sourceCodeTextarea" name="source"></textarea><div id="editor"></div>
<input type="checkbox" id="toggleEditorCheckbox"><label class="toggleEditorCheckboxLabel">Switch off editor</label><div class="small tabSizeDiv"></div></div>
<div class="shiftUp error__sourceCode"></div><div style="text-align:center;"><input name="submit" type="submit" value="Run"></div></td>
<td><div>
Language:
<select name="programTypeId"></select></div><div><div>Input:</div><textarea name="input"></textarea></div><div><div>Output:</div><textarea name="output"></textarea></div></td>
</tr></table></form>`;

function adaptTwiceThenRevert(markup: string, path: string): { adapted: string; reverted: string; original: string } {
  history.replaceState(null, '', path);
  document.body.innerHTML = markup;
  const original = document.body.innerHTML;
  const lastField = document.querySelector<HTMLElement>(submitFormLayout.selector)!;
  submitFormLayout.adapt(lastField);
  submitFormLayout.adapt(lastField);
  const adapted = document.body.innerHTML;
  submitFormLayout.revert!(lastField);
  return { adapted, reverted: document.body.innerHTML, original };
}

describe('submitFormLayout', () => {
  it('builds one editor card on the submit page and restores the form exactly', () => {
    const { adapted, reverted, original } = adaptTwiceThenRevert(SUBMIT_FORM, '/contest/2294/submit');
    const page = new DOMParser().parseFromString(adapted, 'text/html');
    expect(page.querySelectorAll('.oc-editor-card')).toHaveLength(1);
    expect(page.querySelector('.oc-editor-card__body #editor')).not.toBeNull();
    expect(page.querySelector('.oc-editor-card__tools div.tabSizeDiv')).not.toBeNull();
    expect(page.querySelector('.oc-editor-card__foot #singlePageSubmitButton')).not.toBeNull();
    expect(page.querySelector('.oc-editor-card')?.classList.contains('is-invalid')).toBe(true);
    expect(page.querySelector('td.field-name')?.textContent).toBe('Problem');
    expect(reverted).toBe(original);
  });

  it('puts the Run button in the card foot on the custom test page and restores the form exactly', () => {
    const { adapted, reverted, original } = adaptTwiceThenRevert(CUSTOM_TEST_FORM, '/problemset/customtest');
    const page = new DOMParser().parseFromString(adapted, 'text/html');
    expect(page.querySelectorAll('.oc-editor-card')).toHaveLength(1);
    expect(page.querySelector('.oc-editor-card__sub')).toBeNull();
    expect(page.querySelector('.oc-editor-card__foot input[name="submit"]')).not.toBeNull();
    expect(page.querySelector('[data-oc-submit-part="output"] > div')?.textContent).toBe('Output');
    expect(reverted).toBe(original);
  });
});

describe('labelWithoutColon', () => {
  it('drops the trailing colon and the white space around the label', () => {
    expect(labelWithoutColon('Problem:')).toBe('Problem');
    expect(labelWithoutColon('\n        Language:\n    ')).toBe('Language');
    expect(labelWithoutColon('Or choose file:')).toBe('Or choose file');
  });

  it('keeps a colon inside the text', () => {
    expect(labelWithoutColon('Time: limit')).toBe('Time: limit');
  });
});

describe('submittedProblemKey', () => {
  it('joins the contest id and the chosen problem index on a contest page', () => {
    expect(submittedProblemKey('/contest/2294/submit', 'B', '')).toBe('2294B');
    expect(submittedProblemKey('/gym/105000/submit', 'C1', '')).toBe('105000C1');
  });

  it('shows the typed problem code on the problemset page', () => {
    expect(submittedProblemKey('/problemset/submit', '', ' 33a ')).toBe('33A');
  });

  it('shows nothing before a problem is chosen', () => {
    expect(submittedProblemKey('/contest/2294/submit', '', '')).toBe('');
    expect(submittedProblemKey('/problemset/submit', '', '')).toBe('');
  });
});
