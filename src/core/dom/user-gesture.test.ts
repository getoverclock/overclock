import { clickFromPageScript, pageScriptEvent } from '@@/tools/test-setup/page-script-event';

import { byUser, onUserToggle } from './user-gesture';

describe('byUser', () => {
  it('runs the handler for the person and never for a page script', () => {
    const handler = vi.fn();
    const button = document.createElement('button');
    button.addEventListener('click', byUser(handler));
    clickFromPageScript(button);
    expect(handler).not.toHaveBeenCalled();
    button.click();
    expect(handler).toHaveBeenCalledOnce();
  });
});

describe('onUserToggle', () => {
  function checkbox(): { box: HTMLInputElement; onChange: ReturnType<typeof vi.fn<(checked: boolean) => void>> } {
    const box = document.createElement('input');
    box.type = 'checkbox';
    document.body.append(box);
    const onChange = vi.fn<(checked: boolean) => void>();
    onUserToggle(box, onChange);
    return { box, onChange };
  }

  it('reports each switch the person makes', () => {
    const { box, onChange } = checkbox();
    box.click();
    box.click();
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  it('ignores the trusted change event that follows a click a page script made', () => {
    const { box, onChange } = checkbox();
    clickFromPageScript(box);
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('ignores a change event a page script sends without a click', () => {
    const { box, onChange } = checkbox();
    box.dispatchEvent(pageScriptEvent(new Event('change')));
    expect(onChange).not.toHaveBeenCalled();
  });
});
