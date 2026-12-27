import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import submitForm from '@/platforms/codeforces/submit-form-languages.cases.json';

import { codeLanguage, plainText } from './code-languages';
import { tokenizeLine } from './highlighter';

const COMPILERS = submitForm.map(([, name = '']) => name);

/** The colored pieces of `source`, as "class:text". A piece over several lines counts once per line. */
function colors(compiler: string, source: string): string[] {
  const language = codeLanguage(compiler) ?? plainText();
  let state = '';
  return source.split('\n').flatMap((line) => {
    const result = tokenizeLine(line, state, language);
    expect(result.tokens.map(({ text }) => text).join('')).toBe(line);
    state = result.state;
    return result.tokens.flatMap(({ text, className }) => (className ? [`${className.slice(2)}:${text}`] : []));
  });
}

const NO_CONTEST_HAS_IT = 'in the problemset and custom test forms, in no saved contest form';
const NO_REFERENCE = 'no public reference to take the words from';

/** Languages of the submit form that stay plain on purpose. */
const PLAIN: Readonly<Record<string, string>> = {
  'ActiveTcl 8.5': NO_CONTEST_HAS_IT,
  'Io-2008-01-07 (Win32)': NO_CONTEST_HAS_IT,
  'Pike 7.8': NO_CONTEST_HAS_IT,
  Befunge: 'code is a grid of single characters without words',
  'OpenCobol 1.0': NO_CONTEST_HAS_IT,
  Factor: 'every word is a plain name',
  Secret_171: NO_REFERENCE,
  Roco: NO_CONTEST_HAS_IT,
  'Mysterious Language': NO_REFERENCE,
  FALSE: 'code is single characters without words',
  'Picat 0.9': NO_CONTEST_HAS_IT,
  J: 'code is signs without keywords',
  'Microsoft Q#': NO_CONTEST_HAS_IT,
  Text: 'the answer itself, no code',
  UnknownX: NO_REFERENCE,
  'Secret 2021': NO_REFERENCE,
};

/** One short program per set of rules: a keyword, a type, a string, a number and a comment that must get their color. */
const SAMPLES: readonly (readonly [compilers: RegExp, source: string, expected: readonly string[]])[] = [
  [/^GNU G?CC C\d/, 'int64_t a = 5; return "x"; // c', ['t:int64_t', 'n:5', 'k:return', 's:"x"', 'c:// c']],
  [/\+\+/, 'const string s = "x"; int a = 5; // c', ['k:const', 't:string', 's:"x"', 'k:int', 'n:5', 'c:// c']],
  [
    /^C#/,
    'foreach (String s in List) F("x", 5); // c',
    ['k:foreach', 't:String', 'k:in', 't:List', 's:"x"', 'n:5', 'c:// c'],
  ],
  [
    /^Java \d/,
    'final Scanner s = new Scanner("x", 5); // c',
    ['k:final', 't:Scanner', 'k:new', 't:Scanner', 's:"x"', 'n:5', 'c:// c'],
  ],
  [/^Kotlin/, 'val a: Int = 5 + f("x") // c', ['k:val', 't:Int', 'n:5', 's:"x"', 'c:// c']],
  [/^Go/, 'var a int = f("x", 5) // c', ['k:var', 't:int', 's:"x"', 'n:5', 'c:// c']],
  [/^Rust/, 'let a: Vec<u8> = f("x", 5); // c', ['k:let', 't:Vec', 't:u8', 's:"x"', 'n:5', 'c:// c']],
  [/^Py/, 'return int("x") + 5 # c', ['k:return', 't:int', 's:"x"', 'n:5', 'c:# c']],
  [/Node|JavaScript/, "const a = new Map('x', 5) // c", ['k:const', 'k:new', 't:Map', "s:'x'", 'n:5', 'c:// c']],
  [
    /^D\b/,
    'foreach (i; 0 .. 5) { string s = "x"; writeln(s); } /+ a /+ b +/ +/',
    ['k:foreach', 'n:0', 'n:5', 't:string', 's:"x"', 'p:writeln', 'c:/+ a /+ b +/ +/'],
  ],
  [
    /^F#/,
    'let rec f (a: int) = match a with 5 -> "x" // c',
    ['k:let', 'k:rec', 't:int', 'k:match', 'k:with', 'n:5', 's:"x"', 'c:// c'],
  ],
  [
    /^Haskell/,
    'f :: Int -> String\nf a = case a of 5 -> show "x" -- c',
    ['t:Int', 't:String', 'k:case', 'k:of', 'n:5', 'p:show', 's:"x"', 'c:-- c'],
  ],
  [
    /^OCaml/,
    'let rec f (a : int) = match a with 5 -> "x" (* c *)',
    ['k:let', 'k:rec', 't:int', 'k:match', 'k:with', 'n:5', 's:"x"', 'c:(* c *)'],
  ],
  [
    /pascal|delphi/i,
    "VAR a: Integer; Begin WriteLn('x''y', 5) end. { c }",
    ['k:VAR', 't:Integer', 'k:Begin', 'p:WriteLn', "s:'x'", "s:'y'", 'n:5', 'k:end', 'c:{ c }'],
  ],
  [
    /^Perl/,
    'foreach my $i (0 .. 5) { print STDERR "x"; } # c',
    ['k:foreach', 'k:my', 'n:0', 'n:5', 'p:print', 't:STDERR', 's:"x"', 'c:# c'],
  ],
  [
    /^PHP/,
    '<?php foreach ($a as $b) { echo "x", NULL, (INT) 5; } # c',
    ['p:<?php', 'k:foreach', 'k:as', 'k:echo', 's:"x"', 'k:NULL', 't:INT', 'n:5', 'c:# c'],
  ],
  [
    /^Ruby/,
    'until a.empty? do puts Array.new(5, "x") end # c',
    ['k:until', 'k:do', 'p:puts', 't:Array', 'n:5', 's:"x"', 'k:end', 'c:# c'],
  ],
  [/^Scala/, 'val a: Int = if (b) 5 else f("x") // c', ['k:val', 't:Int', 'k:if', 'n:5', 'k:else', 's:"x"', 'c:// c']],
  [
    /^Ada/,
    'IF a = 5 THEN Put("x"); END if; b : Integer; -- c',
    ['k:IF', 'n:5', 'k:THEN', 's:"x"', 'k:END', 'k:if', 't:Integer', 'c:-- c'],
  ],
];

describe('the languages of the submit form', () => {
  it.each(COMPILERS)('%s has a color rule with a sample, or is plain on purpose', (compiler) => {
    const sample = SAMPLES.find(([compilers]) => compilers.test(compiler));
    if (PLAIN[compiler]) {
      expect(codeLanguage(compiler)).toBeNull();
      expect(sample).toBeUndefined();
      return;
    }
    if (!sample) throw new Error(`${compiler} has no sample`);
    expect(colors(compiler, sample[1])).toEqual(sample[2]);
  });

  // The saved pages are not in git, so this part runs only next to the main checkout.
  const savedPages = join(import.meta.dirname, '../../../../../../../codeforces-extension/.local/lab/fixtures');
  const pages = ['problemset-submit', 'customtest', 'contest-submit', 'problem', 'contest-problem', 'gym-problem'];
  it.skipIf(!existsSync(savedPages))('the list holds every language of the saved submit pages', () => {
    for (const page of pages) {
      const html = readFileSync(join(savedPages, `${page}.html`), 'utf8');
      const select = /<select[^>]*name="programTypeId"[\s\S]*?<\/select>/.exec(html)?.[0] ?? '';
      const names = [...select.matchAll(/<option[^>]*>\s*([^<]*?)\s*<\/option>/g)].map(([, name = '']) => name);
      expect(names.length).toBeGreaterThan(30);
      expect(names.filter((name) => !COMPILERS.includes(name))).toEqual([]);
    }
  });
});

const JS = 'Node.js 15.8.0 (64bit)';
const RUBY = 'Ruby 3.2.2';
const PERL = 'Perl 5.20.1';
const PHP = 'PHP 8.1.7';
const D = 'D DMD32 v2.105.0';
const FSHARP = 'F# 9, .NET SDK 9';
const OCAML = 'OCaml 4.02.1';
const HASKELL = 'Haskell GHC 8.10.1';
const ADA = 'Ada GNAT 4';
const PASCAL = 'Free Pascal 3.2.2';

describe('a literal that holds a quote does not color the code behind it', () => {
  it.each<readonly [compiler: string, source: string, expected: readonly string[]]>([
    [JS, `const r = /["']/; let y = 2;`, ['k:const', `s:/["']/`, 'k:let', 'n:2']],
    [JS, String.raw`s.split(/[/"]\/'/gi, 2)`, [String.raw`s:/[/"]\/'/gi`, 'n:2']],
    [JS, `return /'/.test(a)`, ['k:return', "s:/'/"]],
    [JS, `/'/.test(a)`, ["s:/'/"]],
    [JS, `a.map(x => /"/.test(x))`, ['s:/"/']],
    [JS, `a / b / 'c'`, ["s:'c'"]],
    [JS, `(a + b) / 2 + c[0] / 3 + "x"`, ['n:2', 'n:0', 'n:3', 's:"x"']],
    [JS, `i++ / 2 / 3`, ['n:2', 'n:3']],
    [JS, ` / 2 / 3`, ['n:2', 'n:3']],
    [JS, `x = 1 // it's`, ['n:1', "c:// it's"]],
    [JS, `a = /* it's */ 1`, ["c:/* it's */", 'n:1']],
    [RUBY, `a.scan(/["']/) if b`, [`s:/["']/`, 'k:if']],
    [RUBY, `puts a / 2 / 3 if b`, ['p:puts', 'n:2', 'n:3', 'k:if']],
    [RUBY, `if a =~ /it's/ then 1 end`, ['k:if', "s:/it's/", 'k:then', 'n:1', 'k:end']],
    [RUBY, `x = %w[it's [a] b] + %q(") + %r{'}`, [`s:%w[it's [a] b]`, 's:%q(")', "s:%r{'}"]],
    [RUBY, `x = %(it's); y = a %(b)`, [`s:%(it's)`]],
    [RUBY, `c == ?" || c == ?' ? 1 : 2`, ['s:?"', "s:?'", 'n:1', 'n:2']],
    [RUBY, `a = <<~EOS + b if c\n it's\n EOS\nend`, ['s:<<~EOS', 'k:if', "s: it's", 's: EOS', 'k:end']],
    [RUBY, `a <<X; b << "x"; a << 1`, ['s:"x"', 'n:1']],
    [RUBY, `=begin\nit's\n=end\nend`, ['c:=begin', "c:it's", 'c:=end', 'k:end']],
    [PERL, `if ($a =~ /["']/) { last }`, ['k:if', `s:/["']/`, 'k:last']],
    [PERL, `$a =~ s/'/"/g; next;`, [`s:s/'/"/g`, 'k:next']],
    [PERL, `$a =~ s{'}{"}g; $a =~ tr/a-z'/A-Z"/; next`, [`s:s{'}{"}g`, `s:tr/a-z'/A-Z"/`, 'k:next']],
    [PERL, `$a =~ m{'}; my @b = qw(it's (a) b); next`, [`s:m{'}`, 'k:my', "s:qw(it's (a) b)", 'k:next']],
    [PERL, `my @a = qw(\nit's\n); next`, ['k:my', 's:qw(', "s:it's", 's:)', 'k:next']],
    [PERL, `$x{y} / $s / 2 . "a"; $m = $q;`, ['n:2', 's:"a"']],
    [PERL, `my ($a) = split /'/, $"; next`, ['k:my', 'p:split', "s:/'/", 'k:next']],
    [PERL, `print <<"END" . 1;\nit's\nEND\nnext`, ['p:print', 's:<<"END"', 'n:1', "s:it's", 's:END', 'k:next']],
    [PERL, `=pod\nit's\n=cut\nnext`, ['c:=pod', "c:it's", 'c:=cut', 'k:next']],
    [PHP, `echo <<<EOT\nit's\nEOT . 1;\nexit`, ['k:echo', 's:<<<EOT', "s:it's", 's:EOT', 'n:1', 'k:exit']],
    [PHP, `return "it's" . 1;`, ['k:return', `s:"it's"`, 'n:1']],
    [D, 'auto a = r"\\" ~ q"(a " b)" ~ `\\`; return', ['k:auto', 's:r"\\"', 's:q"(a " b)"', 's:`\\`', 'k:return']],
    [D, 'a = q"END\nit"s\nEND"; return', ['s:q"END', 's:it"s', 's:END"', 'k:return']],
    [FSHARP, `let a = @"\\" + "b" // c`, ['k:let', 's:@"\\"', 's:"b"', 'c:// c']],
    [FSHARP, 'List.fold (*) 1 "a"', ['t:List', 'n:1', 's:"a"']],
    [OCAML, `let a = {|"|} ^ {id|"|}|id} in '"'`, ['k:let', 's:{|"|}', 's:{id|"|}|id}', 'k:in', `s:'"'`]],
    [ADA, `Put(Character'('"') & '\\' & ''' & "a");`, ['t:Character', `s:'"'`, `s:'\\'`, `s:'''`, 's:"a"']],
  ])('%s: %s', (compiler, source, expected) => {
    expect(colors(compiler, source)).toEqual(expected);
  });
});

describe('a name that looks like a word of the language stays plain', () => {
  it.each<readonly [compiler: string, source: string, expected: readonly string[]]>([
    [PERL, '@keys = %index; $#values; $h{length}; $o->print; (time => 1)', ['n:1']],
    [RUBY, '@next = f(end: 1, if: 2)', ['n:1', 'n:2']],
    [PHP, '$list->count(); $array; A::print()', []],
    [HASKELL, "let' = foldl' max 0", ['p:max', 'n:0']],
    [OCAML, "let list' = val'", ['k:let']],
    [ADA, "Integer'First; a'Range", ['t:Integer']],
    [PASCAL, 'a.begin := $FF + 16#0', ['n:$FF', 'n:16', 'n:0']],
    [PASCAL, 'match := foreach', []],
    ['PascalABC.NET 3.8.3', 'foreach var a in b do', ['k:foreach', 'k:var', 'k:in', 'k:do']],
    [ADA, '16#FF#', ['n:16#FF#']],
  ])('%s: %s', (compiler, source, expected) => {
    expect(colors(compiler, source)).toEqual(expected);
  });
});
