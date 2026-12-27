// happy-dom has no `isTrusted`, and every test that presses a control stands for the person who presses it. A test of
// what a page script can do sends `pageScriptEvent` from `page-script-event.ts` instead.
if (!('isTrusted' in Event.prototype)) {
  Object.defineProperty(Event.prototype, 'isTrusted', { configurable: true, get: () => true });
}
