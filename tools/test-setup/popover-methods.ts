/** happy-dom has no popover methods. A test that looks at what is shown reads the `open` attribute. */
for (const method of ['showPopover', 'hidePopover'] as const) {
  if (!(method in HTMLElement.prototype))
    Object.defineProperty(HTMLElement.prototype, method, { value: () => undefined, configurable: true });
}
