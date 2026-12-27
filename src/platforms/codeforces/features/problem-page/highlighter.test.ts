import { anyLanguage, codeLanguage, plainText } from './code-languages';
import { highlightSource, tokenizeLine } from './highlighter';

/** The colored pieces of each line of `source`, as "class:text". */
function colors(compiler: string, source: string): string[][] {
  const language = codeLanguage(compiler) ?? plainText();
  let state = '';
  return source.split('\n').map((line) => {
    const result = tokenizeLine(line, state, language);
    expect(result.tokens.map(({ text }) => text).join('')).toBe(line);
    state = result.state;
    return result.tokens.flatMap(({ text, className }) => (className ? [`${className.slice(2)}:${text}`] : []));
  });
}
const line = (compiler: string, source: string): string[] | undefined => colors(compiler, source)[0];

const CPP = 'GNU G++23 14.2 (64 bit, msys2)';

describe('C++', () => {
  it('colors the include with its file as one name', () => {
    expect(line(CPP, '#include <bits/stdc++.h>')).toEqual(['p:#include', 's:<bits/stdc++.h>']);
    expect(line(CPP, '  # include "a.h" // x')).toEqual(['p:  # include', 's:"a.h"', 'c:// x']);
    expect(line(CPP, 'if (a <b> c)')).toEqual(['k:if']);
  });

  it('tells keywords, types, numbers and names apart', () => {
    expect(line(CPP, 'vector<int> a(n + 1, 0);')).toEqual(['t:vector', 'k:int', 'n:1', 'n:0']);
    expect(line(CPP, "1'000'000 0xFFull 1e-9 .5 2.5f 1e9+7 x1")).toEqual([
      "n:1'000'000",
      'n:0xFFull',
      'n:1e-9',
      'n:.5',
      'n:2.5f',
      'n:1e9',
      'n:7',
    ]);
  });

  it('keeps comment marks inside strings and quotes inside characters', () => {
    expect(line(CPP, 'f("a // b", \'"\', "\\"x"); // "c"')).toEqual(['s:"a // b"', "s:'\"'", 's:"\\"x"', 'c:// "c"']);
    expect(line(CPP, String.raw`char c = '\'', d = '\\', e = '\x41';`)).toEqual([
      'k:char',
      String.raw`s:'\''`,
      String.raw`s:'\\'`,
      String.raw`s:'\x41'`,
    ]);
  });

  it('carries a block comment over lines and ends it where it closes', () => {
    expect(colors(CPP, 'int a; /* one\ntwo "x"\n*/ int b; /* c */ 1')).toEqual([
      ['k:int', 'c:/* one'],
      ['c:two "x"'],
      ['c:*/', 'k:int', 'c:/* c */', 'n:1'],
    ]);
  });

  it('ends a raw string only at its own delimiter', () => {
    expect(line(CPP, 'auto s = R"x(a)" b)x" + 1;')).toEqual(['k:auto', 's:R"x(a)" b)x"', 'n:1']);
    expect(colors(CPP, 'R"(a\n)" // int\n)" 1')).toEqual([['s:R"(a'], ['s:)"', 'c:// int'], ['s:" 1']]);
  });

  it('ends an open string at the line end unless a backslash joins the next line', () => {
    expect(colors(CPP, 'f("a\nint b;')).toEqual([['s:"a'], ['k:int']]);
    expect(colors(CPP, 'f("a\\\nint" 1')).toEqual([['s:"a\\'], ['s:int"', 'n:1']]);
  });

  it('gives a member with the name of a keyword no color', () => {
    expect(line(CPP, 'a.new, ...int')).toEqual(['k:int']);
  });
});

describe('Python', () => {
  it('carries both kinds of triple quotes over lines', () => {
    expect(colors('PyPy 3.10', 'x = """a # b\n\'\'\' "" int\n""" # c')).toEqual([
      ['s:"""a # b'],
      ["s:''' \"\" int"],
      ['s:"""', 'c:# c'],
    ]);
    expect(colors('Python 3.13.2', "rf'''a\n''' + 1")).toEqual([["s:rf'''a"], ["s:'''", 'n:1']]);
  });

  it('colors comments, prefixes, decorators and built-in names', () => {
    expect(line('Python 3', "def f(a: int): return f'{a}#' # end")).toEqual([
      'k:def',
      't:int',
      'k:return',
      "s:f'{a}#'",
      'c:# end',
    ]);
    expect(line('Python 3', '@lru_cache(None)')).toEqual(['p:@lru_cache', 'k:None']);
    expect(line('Python 3', 'print(len(a) // 2)')).toEqual(['p:print', 'p:len', 'n:2']);
  });
});

describe('Rust', () => {
  it('reads lifetimes, characters, raw strings, macros and nested comments', () => {
    expect(line('Rust 1.89.0 (2024)', "fn f<'a,'b>(x: &'a str) -> char { '\"' }")).toEqual([
      'k:fn',
      't:str',
      't:char',
      "s:'\"'",
    ]);
    expect(line('Rust 1.89.0 (2024)', 'println!(r#"a"b"#, 0..n)')).toEqual(['p:println!', 's:r#"a"b"#', 'n:0']);
    expect(colors('Rust 1.89.0 (2024)', '/* a /* b\n*/ let */ let')).toEqual([
      ['c:/* a /* b'],
      ['c:*/ let */', 'k:let'],
    ]);
  });
});

describe('the other languages', () => {
  it.each([
    ['Java 21 64bit', '@Override public String s = """', ['p:@Override', 'k:public', 't:String', 's:"""']],
    ['Kotlin 2.2.0', 'val a = readln().map { it.toInt() } // x', ['k:val', 'k:it', 'c:// x']],
    ['Go 1.22.2', 'var s []int = make(`a\\`, 1)', ['k:var', 't:int', 'p:make', 's:`a\\`', 'n:1']],
    ['Node.js 15.8.0 (64bit)', "const a = `x ${'y'}` + 'z' + 10n", ['k:const', "s:`x ${'y'}`", "s:'z'", 'n:10n']],
    ['TypeScript 5', 'let a: number = 1', ['k:let', 't:number', 'n:1']],
    ['C# 13, .NET SDK 9', 'string s = @"a\\" + $"b";', ['k:string', 's:@"a\\"', 's:$"b"']],
    ['GNU GCC C11 5.1.0', '#define N 5 /* n */', ['p:#define', 'n:5', 'c:/* n */']],
    ['Haskell GHC 8.10.1', "main = f' 'a' \"s\" 1 -- c", ["s:'a'", 's:"s"', 'n:1', 'c:-- c']],
    ['OCaml 4.02.1', 'let a = 1 (* b *)', ['k:let', 'n:1', 'c:(* b *)']],
    ['Free Pascal 3.2.2', "writeln('a'); { b } // c", ['p:writeln', "s:'a'", 'c:{ b }', 'c:// c']],
    ['Perl 5.20.1', '$#a + 1 # b', ['n:1', 'c:# b']],
    ['Ruby 3.2.2', 'puts "a#b" # c', ['p:puts', 's:"a#b"', 'c:# c']],
    ['Befunge', 'int a = "1" // b', []],
  ])('%s', (compiler, source, expected) => {
    expect(line(compiler, source)).toEqual(expected);
  });
});

describe('highlightSource', () => {
  const classes = (source: string, compiler?: string) =>
    highlightSource(source, compiler).map((node) =>
      [...node.querySelectorAll('.oc-lc > span')].map((span) => `${span.className}:${span.textContent}`),
    );

  it('numbers every line', () => {
    const lines = highlightSource('a\nb');
    expect(lines.map((node) => node.querySelector('.oc-ln')?.textContent)).toEqual(['1', '2']);
    expect(lines[1]?.textContent).toBe('2b\n');
  });

  it('uses the language of the submission', () => {
    expect(classes('a = 7 // 2 # x', 'PyPy 3-64')).toEqual([['t-n:7', 't-n:2', 't-c:# x']]);
  });

  it('colors the keywords of all common languages when the language is not known', () => {
    const source = '#include "a\\"b" // note\nvector<ll> def x /* open\nstill */ return 0';
    const expected = [
      ['t-p:#include', 't-s:"a\\"b"', 't-c:// note'],
      ['t-t:vector', 't-t:ll', 't-k:def', 't-c:/* open'],
      ['t-c:still */', 't-k:return', 't-n:0'],
    ];
    expect(classes(source)).toEqual(expected);
    expect(classes(source, 'Mysterious Language')).toEqual(expected);
    expect(tokenizeLine('a.type', '', anyLanguage()).tokens.at(-1)?.className).toBe('t-k');
  });
});
