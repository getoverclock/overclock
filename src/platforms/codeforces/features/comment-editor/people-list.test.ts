import { handleEdit, handleStart } from './people-list';
import { applyEdit, type TextState } from './text-edits';

/** `|` is the caret. */
function at(marked: string): TextState {
  const start = marked.indexOf('|');
  return { text: marked.replace('|', ''), start, end: start };
}

describe('the handle at the caret', () => {
  it.each([
    ['@|', 0, ''],
    ['Same as @lab|', 8, 'lab'],
    ['(@a.b-c_1|)', 1, 'a.b-c_1'],
    ['one\n@x|', 4, 'x'],
    ['by [user:la|]', 3, 'la'],
  ])('is found in %j', (marked, from, query) => {
    expect(handleStart(at(marked))).toEqual({ from, query });
  });

  it.each(['|@', 'me@host|', '`@x|`', '~~~~~\n@Override|\n~~~~~', '@two words|', '@привет|', 'x [user:a]|'])(
    'is none in %j',
    (marked) => {
      expect(handleStart(at(marked))).toBeNull();
    },
  );

  it('is none while words are selected', () => {
    expect(handleStart({ text: '@lab', start: 1, end: 4 })).toBeNull();
  });

  it.each([
    ['Same as @la|, right', 'Same as [user:lab_member], right'],
    ['by [user:la|] here', 'by [user:lab_member] here'],
  ])('gives way to the tag in %j', (marked, wanted) => {
    const state = at(marked);
    const edit = handleEdit(state, handleStart(state)?.from ?? -1, 'lab_member');
    expect(applyEdit(state.text, edit)).toBe(wanted);
    expect(edit.select[0]).toBe(wanted.indexOf(']') + 1);
  });
});
