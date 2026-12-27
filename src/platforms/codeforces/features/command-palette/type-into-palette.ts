/** Types `text` into the open palette, as if the user did. */
export function typeIntoPalette(text: string): void {
  const input = document.querySelector<HTMLInputElement>('dialog.oc-palette[open] input');
  if (!input) return;
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
