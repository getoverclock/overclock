import type { Plugin } from 'vite';

/** Unicode noncharacters in the Basic Multilingual Plane: U+FDD0 to U+FDEF, U+FFFE and U+FFFF. */
const NONCHARACTER = /[\uFDD0-\uFDEF\uFFFE\uFFFF]/g;

/** Writes each noncharacter in `code` as a `\uXXXX` escape, which means the same in strings, templates and regexes. */
export function escapeNoncharacters(code: string): string {
  return code.replace(NONCHARACTER, (character) => `\\u${character.charCodeAt(0).toString(16)}`);
}

/**
 * Chrome refuses to run a content script file that holds a noncharacter, with "It isn't UTF-8 encoded". CodeMirror
 * keeps U+FFFF in strings and the bundler writes it as a raw character, so every emitted script gets it escaped.
 */
export function escapeNoncharactersInScripts(): Plugin {
  return {
    name: 'overclock:escape-noncharacters',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type === 'chunk') output.code = escapeNoncharacters(output.code);
      }
    },
  };
}
