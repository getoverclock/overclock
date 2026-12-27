import { type Language, StreamLanguage, type StreamParser } from '@codemirror/language';
import { c, cpp, csharp, java, kotlin, scala } from '@codemirror/legacy-modes/mode/clike';
import { go } from '@codemirror/legacy-modes/mode/go';
import { haskell } from '@codemirror/legacy-modes/mode/haskell';
import { javascript, typescript } from '@codemirror/legacy-modes/mode/javascript';
import { fSharp, oCaml } from '@codemirror/legacy-modes/mode/mllike';
import { pascal } from '@codemirror/legacy-modes/mode/pascal';
import { perl } from '@codemirror/legacy-modes/mode/perl';
import { python } from '@codemirror/legacy-modes/mode/python';
import { ruby } from '@codemirror/legacy-modes/mode/ruby';
import { rust } from '@codemirror/legacy-modes/mode/rust';
import { shell } from '@codemirror/legacy-modes/mode/shell';

/** Code block languages by the names people write after the fence, such as ```go or ```py. */
const PARSERS_BY_NAME: ReadonlyMap<string, StreamParser<unknown>> = new Map(
  (
    [
      [['cpp', 'c++', 'cc', 'cxx', 'hpp', 'h'], cpp],
      [['c'], c],
      [['java'], java],
      [['kotlin', 'kt', 'kts'], kotlin],
      [['cs', 'csharp', 'c#'], csharp],
      [['scala'], scala],
      [['py', 'python', 'python3', 'pypy', 'pypy3'], python],
      [['rs', 'rust'], rust],
      [['go', 'golang'], go],
      [['js', 'javascript', 'node', 'nodejs'], javascript],
      [['ts', 'typescript'], typescript],
      [['hs', 'haskell'], haskell],
      [['ml', 'ocaml'], oCaml],
      [['fs', 'fsharp', 'f#'], fSharp],
      [['rb', 'ruby'], ruby],
      [['pl', 'perl'], perl],
      [['pas', 'pascal', 'delphi'], pascal],
      [['sh', 'bash', 'shell', 'zsh'], shell],
    ] as const
  ).flatMap(([names, parser]) => names.map((name) => [name, parser as StreamParser<unknown>] as const)),
);

const languages = new Map<StreamParser<unknown>, Language>();

const PLAIN_TEXT = StreamLanguage.define({
  name: 'text',
  token(stream) {
    stream.skipToEnd();
    return null;
  },
});

/** The language for a fence's info string (its first word), or null when Overclock does not know it. */
export function codeLanguage(info: string): Language | null {
  const parser = PARSERS_BY_NAME.get(info.trim().split(/\s+/)[0]?.toLowerCase() ?? '');
  if (!parser) return null;
  let language = languages.get(parser);
  if (!language) languages.set(parser, (language = StreamLanguage.define(parser)));
  return language;
}

/** The language for a fence that names one: a name Overclock does not know, such as ```text, stays plain text. */
export function namedFenceLanguage(info: string): Language {
  return codeLanguage(info) ?? PLAIN_TEXT;
}
