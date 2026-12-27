import { type LanguageKey, languageKey } from '@/platforms/codeforces/languages';

/** The highlight classes of `.oc-syntax`: keyword, type, function or directive, string, number and comment. */
export type TokenClass = 't-k' | 't-t' | 't-p' | 't-s' | 't-n' | 't-c';

/** One way to write a string. `open` is the source of a regular expression without capturing groups. */
interface StringRule {
  readonly open: string;
  /** The end of a string that began with `opened`; without it, the last character of `opened`. */
  readonly close?: (opened: string) => string;
  /** A backslash is a plain character. */
  readonly raw?: true;
  /** The string goes on over line ends. */
  readonly multiline?: true;
  /** Brackets of the same kind inside the string count, so `%w[a [b] c]` ends at the last one. */
  readonly nested?: true;
  /** `open` names the word that ends the string at the start of a later line; the rest of its own line is code. */
  readonly heredoc?: true;
}

interface BlockComment {
  readonly open: string;
  readonly close: string;
  readonly nested?: true;
  /** The start as a regular expression, when `open` alone would match too much. */
  readonly start?: string;
}

/** How to color one language. Every regular expression is given as its source, without capturing groups. */
export interface CodeLanguage {
  /** In lower case when the language ignores case. */
  readonly words: ReadonlyMap<string, TokenClass>;
  readonly ignoresCase?: true;
  readonly lineComment?: string;
  readonly blockComments: readonly BlockComment[];
  readonly strings: readonly StringRule[];
  /** Literals of a single line that are matched whole: characters and the file name of an include. */
  readonly literal?: string;
  /** Directives, decorators, attributes and macros. */
  readonly directive?: string;
  /** Names that follow a dot are members, so `point.type` holds no keyword. */
  readonly membersArePlain: boolean;
  /** Tested on the 2 characters before a word and the 3 after it: a match says that the word is only a name. */
  readonly nameAfter?: RegExp;
  readonly nameBefore?: RegExp;
  /** Numbers that only this language writes, such as `$FF`. */
  readonly ownNumber?: string;
  readonly plainNumbers?: true;
}

type Rules = Partial<Omit<CodeLanguage, 'words'>> & {
  readonly keywords?: string;
  readonly types?: string;
  readonly functions?: string;
};

function language({ keywords = '', types = '', functions = '', ...rules }: Rules): CodeLanguage {
  const words = new Map<string, TokenClass>();
  const add = (names: string, tokenClass: TokenClass): void => {
    for (const name of names.split(' ')) if (name) words.set(rules.ignoresCase ? name.toLowerCase() : name, tokenClass);
  };
  add(functions, 't-p');
  add(types, 't-t');
  add(keywords, 't-k');
  return { blockComments: [], strings: [], membersArePlain: true, ...rules, words };
}

/** Builds the rules on the first use, so a page without code pays nothing for them. */
function lazy(rules: () => Rules): () => CodeLanguage {
  let built: CodeLanguage | undefined;
  return () => (built ??= language(rules()));
}

const SLASHES = String.raw`\/\/`;
const C_BLOCK: BlockComment = { open: '/*', close: '*/' };
/** A closed character literal. An open quote alone is no string: Rust lifetimes and Haskell names hold one. */
const CHARACTER = String.raw`'(?:\\.[^']{0,8}|[\ud800-\udbff][\udc00-\udfff]|[^'\\])'`;
const QUOTED: StringRule = { open: '"' };
const SINGLE_QUOTED: StringRule = { open: "'" };
const RAW_TRIPLE: StringRule = { open: '"""', close: () => '"""', raw: true, multiline: true };
const slashComments = { lineComment: SLASHES, blockComments: [C_BLOCK] } as const;

/** Closes `opened` with the bracket that belongs to its last character, or with that character itself. */
const closeBracket = (opened: string): string => {
  const last = opened.slice(-1);
  return { '(': ')', '[': ']', '{': '}', '<': '>' }[last] ?? last;
};

/**
 * A regular expression between slashes. After a value a slash divides, so one starts a literal only behind an operator,
 * an opening bracket or one of `words`, or as the first character of a line with no space after it.
 */
const slashLiteral = (words: string, body: string): string =>
  String.raw`\/(?<=(?:^|[=(,:[!&|?{;+\-*%~]|=>|(?<![$@%.\w])(?:${words.replaceAll(' ', '|')}))\s*\/)(?<!(?:\+\+|--)\s*\/)(?!(?<=^\s*\/)\s)(?![/*])(?:${body})+\/[a-z]*`;
const SLASH_BODY = String.raw`[^\\/]|\\.`;

const C_KEYWORDS =
  'auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while';

const c = lazy(() => ({
  ...slashComments,
  strings: [{ open: '(?:u8|[uUL])?"' }],
  literal: String.raw`(?:u8|[uUL])?${CHARACTER}|<(?<=^\s*#\s*include\s*<)[^>]*>?`,
  directive: String.raw`^\s*#\s*\w*`,
  keywords: C_KEYWORDS,
  types:
    'FILE NULL bool false int8_t int16_t int32_t int64_t uint8_t uint16_t uint32_t uint64_t size_t ssize_t ptrdiff_t true',
}));

const cpp = lazy(() => ({
  ...slashComments,
  strings: [
    {
      open: String.raw`(?:u8|[uUL])?R"[^()\\\s"]{0,16}\(`,
      close: (opened) => `)${opened.slice(opened.indexOf('"') + 1, -1)}"`,
      raw: true,
      multiline: true,
    },
    { open: '(?:u8|[uUL])?"' },
  ],
  literal: String.raw`(?:u8|[uUL])?${CHARACTER}|<(?<=^\s*#\s*include\s*<)[^>]*>?`,
  directive: String.raw`^\s*#\s*\w*`,
  keywords: `${C_KEYWORDS} alignas alignof and asm bool catch char8_t char16_t char32_t class co_await co_return co_yield concept const_cast consteval constexpr constinit decltype delete dynamic_cast explicit export false final friend mutable namespace new noexcept not nullptr operator or override private protected public reinterpret_cast requires static_assert static_cast template this thread_local throw true try typeid typename using virtual wchar_t xor`,
  types:
    'array bitset cerr cin complex cout deque endl function greater int8_t int16_t int32_t int64_t istream less list ll map multimap multiset mt19937 mt19937_64 numeric_limits optional ostream pair priority_queue queue set size_t span stack std string string_view stringstream tuple uint8_t uint16_t uint32_t uint64_t ull unordered_map unordered_multimap unordered_multiset unordered_set vector',
}));

const TRIPLE = `(?:"""|''')`;
const python = lazy(() => ({
  lineComment: '#',
  strings: [
    { open: `(?:[rRbBuUfF]{1,2})?${TRIPLE}`, close: (opened) => opened.slice(-3), multiline: true },
    { open: `(?:[rRbBuUfF]{1,2})?["']` },
  ],
  directive: String.raw`(?<=^\s*)@[\w.]+`,
  keywords:
    'False None True and as assert async await break case class continue def del elif else except finally for from global if import in is lambda match nonlocal not or pass raise return try while with yield',
  types:
    'Counter Decimal Fraction OrderedDict bool bytearray bytes complex defaultdict deque dict float frozenset int list object self set str tuple',
  functions:
    'abs all any ascii bin bisect_left bisect_right callable chr divmod enumerate exit filter format gcd getattr hash heappop heappush hex id input isinstance iter len map max min next oct open ord pow print range reversed round setattr sorted sum super type xrange raw_input zip',
}));

const rust = lazy(() => ({
  lineComment: SLASHES,
  blockComments: [{ ...C_BLOCK, nested: true }],
  strings: [
    {
      open: 'b?r#*"',
      close: (opened) => `"${opened.slice(opened.indexOf('r') + 1, -1)}`,
      raw: true,
      multiline: true,
    },
    { open: 'b?"', multiline: true },
  ],
  literal: `b?${CHARACTER}`,
  directive: String.raw`#!?\[[^\]]*\]?|[a-z_]\w*!(?!=)`,
  keywords:
    'Self as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self static struct super trait true type unsafe use where while',
  types:
    'BTreeMap BTreeSet BinaryHeap Box Err HashMap HashSet None Ok Option Ordering Rc RefCell Result Reverse Some String Vec VecDeque bool char f32 f64 i8 i16 i32 i64 i128 isize str u8 u16 u32 u64 u128 usize',
}));

const java = lazy(() => ({
  ...slashComments,
  strings: [{ open: '"""', close: () => '"""', multiline: true }, QUOTED],
  literal: CHARACTER,
  directive: String.raw`@\w+`,
  keywords:
    'abstract assert boolean break byte case catch char class const continue default do double else enum extends false final finally float for goto if implements import instanceof int interface long native new null package permits private protected public record return sealed short static strictfp super switch synchronized this throw throws transient true try var void volatile while yield',
  types:
    'ArrayDeque ArrayList Arrays BigDecimal BigInteger Boolean BufferedReader Character Collections Comparator Deque Double Exception HashMap HashSet Integer Iterator LinkedHashMap LinkedHashSet LinkedList List Long Map Math Object PrintWriter PriorityQueue Queue Random Scanner Set Stack StreamTokenizer String StringBuilder StringTokenizer System TreeMap TreeSet',
}));

const kotlin = lazy(() => ({
  lineComment: SLASHES,
  blockComments: [{ ...C_BLOCK, nested: true }],
  strings: [RAW_TRIPLE, QUOTED],
  literal: CHARACTER,
  directive: String.raw`@\w+`,
  keywords:
    'abstract as break by class companion const continue data do else enum false final for fun if import in infix init inline interface internal is it lateinit null object open operator override package private protected public return sealed super suspend tailrec this throw true try typealias val var when where while',
  types:
    'Any Array ArrayDeque ArrayList Boolean BooleanArray Byte ByteArray Char CharArray Double DoubleArray Float HashMap HashSet Int IntArray List Long LongArray Map MutableList MutableMap MutableSet Pair PriorityQueue Set Short String StringBuilder TreeMap TreeSet Triple UInt ULong Unit',
}));

const go = lazy(() => ({
  ...slashComments,
  strings: [{ open: '`', raw: true, multiline: true }, QUOTED],
  literal: CHARACTER,
  keywords:
    'break case chan const continue default defer else fallthrough false for func go goto if import interface iota map nil package range return select struct switch true type var',
  types:
    'any bool byte complex64 complex128 error float32 float64 int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 uintptr',
  functions: 'append cap clear close copy delete len make max min new panic print println recover',
}));

const javascript = lazy(() => ({
  ...slashComments,
  strings: [{ open: '`', multiline: true }, QUOTED, SINGLE_QUOTED],
  // A slash inside the brackets of a character class does not end the literal.
  literal: slashLiteral(
    'await case delete do else in new of return throw typeof void yield',
    String.raw`[^\\/[]|\\.|\[(?:[^\]\\]|\\.)*\]`,
  ),
  directive: String.raw`@\w+`,
  keywords:
    'abstract as async await break case catch class const continue debugger declare default delete do else enum export extends false finally for from function get if implements import in infer instanceof interface keyof let namespace new null of private protected public readonly return satisfies set static super switch this throw true try type typeof undefined var void while with yield',
  types:
    'Array BigInt BigInt64Array Boolean Date Error Float64Array Int32Array Infinity JSON Map Math NaN Number Object Promise Record RegExp Set String Symbol Uint32Array Uint8Array WeakMap any bigint boolean console never number object process string symbol unknown',
}));

const csharp = lazy(() => ({
  ...slashComments,
  strings: [RAW_TRIPLE, { open: String.raw`(?:\$@|@\$?)"`, raw: true, multiline: true }, { open: String.raw`\$?"` }],
  literal: CHARACTER,
  directive: String.raw`^\s*#\s*\w*`,
  keywords:
    'abstract as async await base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly record ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using var virtual void volatile when where while yield',
  types:
    'Array BigInteger Console Convert DateTime Dictionary Enumerable Func HashSet IEnumerable Int32 Int64 LinkedList List Math PriorityQueue Queue Random SortedDictionary SortedSet Stack StreamReader StreamWriter String StringBuilder Tuple',
}));

const scala = lazy(() => ({
  lineComment: SLASHES,
  blockComments: [{ ...C_BLOCK, nested: true }],
  strings: [{ ...RAW_TRIPLE, open: '[a-z]*"""' }, { open: '[a-z]*"' }],
  literal: CHARACTER,
  directive: String.raw`@\w+`,
  keywords:
    'abstract case catch class def do else extends false final finally for forSome if implicit import lazy macro match new null object override package private protected return sealed super this throw trait try true type val var while with yield',
  types:
    'Any AnyRef AnyVal Array BigDecimal BigInt Boolean Byte Char Double Either Float Int Iterator Left List Long Map Nil None Nothing Null Numeric Option Ordering Range Right Seq Set Short Some Stream String StringBuilder Unit Vector',
  functions: 'assert print printf println require',
}));
const php = lazy(() => ({
  lineComment: String.raw`\/\/|#(?!\[)`,
  blockComments: [C_BLOCK],
  strings: [
    { open: String.raw`<<<[ \t]*(?:"\w+"|'\w+'|[A-Za-z_]\w*)`, heredoc: true },
    { open: '"', multiline: true },
    { open: "'", multiline: true },
  ],
  directive: String.raw`<\?(?:php\b|=)?|\?>`,
  ignoresCase: true,
  membersArePlain: false,
  nameAfter: /(?:->|::)$/,
  keywords:
    '$this __CLASS__ __DIR__ __FILE__ __FUNCTION__ __LINE__ __METHOD__ __NAMESPACE__ __TRAIT__ __halt_compiler abstract and array as break callable case catch class clone const continue declare default die do echo else elseif empty enddeclare endfor endforeach endif endswitch endwhile enum eval exit extends false final finally fn for foreach from function global goto if implements include include_once instanceof insteadof interface isset list match namespace new null or parent print private protected public readonly require require_once return self static switch throw trait true try unset use var while xor yield',
  types:
    'ArrayObject Exception SplFixedArray SplMaxHeap SplMinHeap SplObjectStorage SplPriorityQueue SplQueue SplStack bool float int iterable mixed never object string void',
  functions:
    'abs array_fill array_filter array_key_exists array_keys array_map array_merge array_pop array_push array_reverse array_shift array_slice array_sum array_values asort ceil chr count explode fgets floor fopen fscanf implode in_array intdiv intval ksort max min number_format ord pow preg_match preg_split printf range round rsort sort sprintf sqrt str_repeat str_split strlen strpos strrev substr trim usort',
}));
/** ML names may end with a prime, so `list'` is no type. */
const PRIME = /^'/;
const fsharp = lazy(() => ({
  lineComment: SLASHES,
  // `(*)` is the multiplication as a function.
  blockComments: [{ open: '(*', start: String.raw`\(\*(?!\))`, close: '*)', nested: true }],
  strings: [
    RAW_TRIPLE,
    { open: String.raw`(?:\$@|@\$?)"`, raw: true, multiline: true },
    { open: '"', multiline: true },
  ],
  literal: String.raw`(?<![\w'])${CHARACTER}`,
  directive: String.raw`^\s*#\w+|\[<.*?>\]`,
  nameBefore: PRIME,
  keywords:
    'abstract and as assert base begin class const default delegate do done downcast downto elif else end exception extern false finally fixed for fun function global if in inherit inline interface internal lazy let match member module mutable namespace new not null of open or override private public rec return select static struct then to true try type upcast use val void when while with yield',
  types:
    'Array Error List Map None Ok Option Result Seq Set Some String array bigint bool byte char decimal double exn float float32 int int16 int32 int64 int8 list nativeint obj option ref sbyte seq single string uint uint16 uint32 uint64 uint8 unit',
  functions:
    'abs ceil compare exit failwith floor fst id ignore invalidArg max min pown printf printfn raise round sprintf sqrt stdin stdout snd',
}));
const haskell = lazy(() => ({
  lineComment: String.raw`--+(?![!#$%&*+./<=>?@\\^|~:])`,
  blockComments: [{ open: '{-', close: '-}', nested: true }],
  strings: [QUOTED],
  literal: String.raw`(?<![\w'])${CHARACTER}`,
  // A dot composes functions.
  membersArePlain: false,
  nameBefore: PRIME,
  keywords:
    'case class data default deriving do else foreign hiding if import in infix infixl infixr instance let module newtype of qualified then type where',
  types:
    'Bool Bounded Char Double EQ Either Enum Eq False Float Floating Fractional Functor GT IO Int Integer Integral Just LT Left Maybe Monad Nothing Num Ord Ordering Rational Read Real RealFrac RealFloat Right Show ShowS String True',
  functions:
    'abs all and any concat concatMap const curry cycle div divMod drop dropWhile elem error even filter flip foldl foldr fromIntegral fst gcd getContents getLine head id init interact iterate last lcm length lines lookup map mapM mapM_ max maxBound maximum min minBound minimum mod negate not null odd or otherwise print product putStr putStrLn quot quotRem read readLn rem repeat replicate return reverse scanl seq sequence show snd span splitAt sqrt subtract sum tail take takeWhile truncate uncurry undefined unlines until unwords unzip words zip zipWith',
}));
const ocaml = lazy(() => ({
  blockComments: [{ open: '(*', close: '*)', nested: true }],
  strings: [
    {
      open: String.raw`\{[a-z_]*\|`,
      close: (opened) => `|${opened.slice(1, -1)}}`,
      raw: true,
      multiline: true,
    },
    { open: '"', multiline: true },
  ],
  literal: String.raw`(?<![\w'])${CHARACTER}`,
  nameBefore: PRIME,
  keywords:
    'and as asr assert begin class constraint do done downto else end exception external false for fun function functor if in include inherit initializer land lazy let lor lsl lsr lxor match method mod module mutable new object of open or private rec sig struct then to true try type val virtual when while with',
  types:
    'Array Buffer Char End_of_file Failure Hashtbl Invalid_argument List Map None Not_found Printf Queue Scanf Set Some Stack String array bool bytes char exn float int int32 int64 list nativeint option string unit',
  functions:
    'abs abs_float ceil char_of_int compare decr exit failwith float_of_int float_of_string floor fst ignore incr int_of_char int_of_float int_of_string invalid_arg max max_int min min_int not print_char print_endline print_float print_int print_newline print_string raise read_int read_line ref snd sqrt string_of_float string_of_int truncate',
}));
/** Where a value starts, so `<<EOT` is a text and no shift, and `%(` a text and no remainder. */
const VALUE_STARTS = String.raw`(?<=(?:^|[=(,[{;|&!?:]|\b(?:and|or|print|puts|return))\s*)`;
const ruby = lazy(() => ({
  // A `#` after `$` or inside a word is no comment.
  lineComment: String.raw`(?<![$\w\\])#`,
  blockComments: [{ open: '=begin', start: String.raw`^=begin\b`, close: '=end' }],
  strings: [
    {
      open: `<<[~-](?:["'\`][^"'\`]+["'\`]|[A-Za-z_]\\w*)|${VALUE_STARTS}<<(?:"[^"]+"|'[^']+'|[A-Z_]\\w*)`,
      heredoc: true,
    },
    {
      open: String.raw`(?<![\w)\]}])%[qQwWiIrx][{(\[<|!/]|${VALUE_STARTS}%[{(\[]`,
      close: closeBracket,
      multiline: true,
      nested: true,
    },
    { open: '(?<!\\$)["\'`]', multiline: true },
  ],
  // `?"` is the text of one character.
  literal: `${String.raw`(?<![\w)\]}?])\?(?:\\.|[^\s\\\w])(?!\w)`}|${slashLiteral(
    'and elsif gsub if in index match not or puts return scan split sub then unless until when while',
    SLASH_BODY,
  )}`,
  nameAfter: /@$/,
  // The name of a keyword argument or of a hash key.
  nameBefore: /^:(?!:)/,
  keywords:
    'BEGIN END __ENCODING__ __FILE__ __LINE__ alias and begin break case class def defined do else elsif end ensure false for if in module next nil not or redo rescue retry return self super then true undef unless until when while yield',
  types:
    'Array Comparable Complex Enumerable Enumerator Float Hash Integer Kernel Math Object Proc Random Range Rational Regexp Set StandardError String Struct Symbol Time',
  functions:
    'abort attr_accessor attr_reader attr_writer catch exit extend format gets include lambda loop print printf private proc protected public puts raise rand require require_relative sprintf srand throw',
}));

const PERL_NAME_BEFORE = String.raw`(?<![$@%\w]|->)`;
/** `s/a/b/`, `y/a/b/` and `tr/a/b/` with the delimiters people use; the two parts may also stand in brackets. */
const perlReplacement = (): string => {
  const same = ['/', String.raw`\|`, '!', '#', '~'].map((d) => {
    const part = String.raw`(?:[^\\${d}]|\\.)*${d}`;
    return d + part + part;
  });
  const bracketed = String.raw`\{(?:[^\\{}]|\\.|\{[^{}]*\})*\}`;
  return `${PERL_NAME_BEFORE}(?:s|y|tr)(?:${same.join('|')}|${bracketed}\\s*${bracketed})[a-z]*`;
};
const perl = lazy(() => ({
  lineComment: String.raw`(?<![$\w\\])#`,
  // Plain old documentation: from a line such as `=pod` or `=head1` to `=cut`.
  blockComments: [{ open: '=', start: String.raw`^=[a-zA-Z]\w*`, close: '=cut' }],
  strings: [
    { open: `${VALUE_STARTS}<<(?:"[^"]+"|'[^']+'|[A-Za-z_]\\w*)`, heredoc: true },
    {
      open: String.raw`${PERL_NAME_BEFORE}(?:q[qwxr]?|m)(?:[/|!~#<]|\s*[{(\[])`,
      close: closeBracket,
      multiline: true,
      nested: true,
    },
    // `$'` and `$"` are variables.
    { open: '(?<!\\$)["\'`]', multiline: true },
  ],
  literal: `${perlReplacement()}|${slashLiteral(
    'and cmp eq grep if join map ne not or push return split unless until when while x',
    SLASH_BODY,
  )}`,
  // A dot joins texts. `@keys`, `%index` and `$#values` are variables, `{length}` and `length =>` name a hash key.
  membersArePlain: false,
  nameAfter: /(?:[@%#]|->|::)$/,
  nameBefore: /^(?:\}|\s*=>)/,
  keywords:
    'AUTOLOAD BEGIN CHECK CORE DESTROY END INIT UNITCHECK __DATA__ __END__ __FILE__ __LINE__ __PACKAGE__ __SUB__ and break cmp continue default do else elsif eq eval for foreach ge given goto gt if import last le local lt my ne next no not or our package redo require return state sub unless until use when while x xor',
  types: 'ARGV ENV STDERR STDIN STDOUT',
  functions:
    'abs atan2 binmode bless chomp chop chr close cos defined delete die each exists exit exp grep hex index int join keys lc lcfirst length log map oct open ord pack pop pos print printf push rand read ref reverse rindex say scalar shift sin sort splice split sprintf sqrt srand substr time uc ucfirst undef unpack unshift values wantarray warn',
}));

const PASCAL_KEYWORDS =
  'absolute abstract and array as asm assembler begin break case cdecl class const constructor continue deprecated destructor dispinterface div do downto dynamic else end except exports external false file finalization finally for forward function generic goto if implementation in inherited initialization inline interface is label library mod nil not object of on operator or out overload override packed private procedure program property protected public published raise record reintroduce repeat resourcestring self set shl shr specialize stdcall then threadvar to true try type unit until uses var virtual while with xor';
const pascalRules = (): Rules => ({
  lineComment: SLASHES,
  blockComments: [
    { open: '{', close: '}' },
    { open: '(*', close: '*)' },
  ],
  strings: [{ open: "'", raw: true }],
  ownNumber: String.raw`\$[\dA-Fa-f]+|%[01]+`,
  ignoresCase: true,
  keywords: PASCAL_KEYWORDS,
  types:
    'AnsiChar AnsiString Boolean Byte Cardinal Char Comp Currency Double Extended Int64 Integer LongInt LongWord Pointer QWord Real ShortInt ShortString Single SmallInt String Text WideChar WideString Word',
  functions:
    'Abs Assign Chr Close Copy Dec Delete Dispose Eof Eoln Exit FillChar Frac Halt High Inc Insert Length Low New Odd Ord Pos Pred Random Randomize Read ReadLn Reset Rewrite Round SetLength SizeOf Sqr Sqrt Str Succ Trunc UpCase Val Write WriteLn',
});
const pascal = lazy(pascalRules);
/** PascalABC.NET has words that are plain names in the other Pascal compilers. */
const pascalAbc = lazy(() => ({
  ...pascalRules(),
  keywords: `${PASCAL_KEYWORDS} async auto await event explicit extensionmethod foreach implicit internal lock loop match namespace new params partial sealed sequence sizeof static step template typeof when where yield`,
}));
const ada = lazy(() => ({
  lineComment: '--',
  strings: [{ open: '"', raw: true }],
  // A quote after a name starts an attribute, and a backslash is a plain character.
  literal: String.raw`(?<![\w)])'(?:[\ud800-\udbff][\udc00-\udfff]|[^\n])'`,
  ownNumber: String.raw`\d[\d_]*#[\dA-Fa-f_.]+#(?:[eE][+-]?\d+)?`,
  ignoresCase: true,
  nameAfter: /'$/,
  keywords:
    'abort abs abstract accept access aliased all and array at begin body case constant declare delay delta digits do else elsif end entry exception exit for function generic goto if in interface is limited loop mod new not null of or others out overriding package pragma private procedure protected raise range record rem renames requeue return reverse select separate some subtype synchronized tagged task terminate then type until use when while with xor',
  types:
    'Boolean Character Constraint_Error Duration False Float Integer Natural Positive Program_Error Storage_Error String True Wide_Character Wide_String',
}));
const d = lazy(() => ({
  lineComment: SLASHES,
  blockComments: [C_BLOCK, { open: '/+', close: '+/', nested: true }],
  strings: [
    { open: '`', raw: true, multiline: true },
    { open: 'r"', raw: true, multiline: true },
    {
      open: String.raw`q"(?:[(\[{<]|[A-Za-z_]\w*$)`,
      close: (opened) => `${/\w$/.test(opened) ? opened.slice(2) : closeBracket(opened)}"`,
      raw: true,
      multiline: true,
    },
    { open: '"', multiline: true },
  ],
  literal: CHARACTER,
  directive: String.raw`@\w+|^\s*#\s*line\b`,
  keywords:
    'abstract alias align asm assert auto bool break byte case cast catch char class const continue dchar debug default delegate delete deprecated do double else enum export extern false final finally float for foreach foreach_reverse function goto if immutable import in inout int interface invariant is lazy long macro mixin module new nothrow null out override package pragma private protected public pure real ref return scope shared short static struct super switch synchronized template this throw true try typeid typeof ubyte uint ulong union unittest ushort version void wchar while with __FILE__ __FILE_FULL_PATH__ __FUNCTION__ __LINE__ __MODULE__ __PRETTY_FUNCTION__ __gshared __parameters __traits __vector',
  types: 'Exception Object dstring ptrdiff_t size_t string wstring Array BinaryHeap DList RedBlackTree SList',
  functions: 'readf readln stdin stdout write writef writefln writeln',
}));

const LANGUAGES: Readonly<Record<LanguageKey, () => CodeLanguage>> = {
  pypy: python,
  python,
  cplusplus: cpp,
  c,
  kotlin,
  java,
  rust,
  go,
  nodejs: javascript,
  javascript,
  csharp,
  fsharp,
  haskell,
  ocaml,
  ruby,
  php,
  scala,
  perl,
};

/** Compilers without a logo. The first name that matches wins. */
const OTHER_LANGUAGES: readonly (readonly [name: RegExp, rules: () => CodeLanguage])[] = [
  [/typescript/i, javascript],
  [/pascalabc/i, pascalAbc],
  [/pascal|delphi/i, pascal],
  [/^d\b/i, d],
  [/^ada\b/i, ada],
];

/** The rules for a Codeforces compiler name such as "GNU G++23 14.2", or `null` when its language is not known. */
export function codeLanguage(compilerName: string): CodeLanguage | null {
  const key = languageKey(compilerName);
  const rules = key ? LANGUAGES[key] : OTHER_LANGUAGES.find(([name]) => name.test(compilerName))?.[1];
  return rules?.() ?? null;
}

/** For text of an unknown language in the editor: no color at all. */
export const plainText = lazy(() => ({ plainNumbers: true }));

/** For a solution whose language the page does not know: the keywords of the languages people submit most. */
export const anyLanguage = lazy(() => ({
  ...slashComments,
  strings: [QUOTED, SINGLE_QUOTED],
  directive: String.raw`#\s*\w+`,
  membersArePlain: false,
  keywords:
    'auto break case catch char class const constexpr continue default delete do double else enum explicit extern false float for friend goto if inline int long namespace new nullptr operator private protected public return short signed sizeof static struct switch template this throw true try typedef typename union unsigned using virtual void volatile while bool define include ifdef ifndef endif pragma def lambda None True False and or not in is elif pass import from as with yield print fn let mut impl pub use mod match val var fun final import package interface extends implements static boolean func go chan select range type',
  types:
    'vector string map set pair ll int64_t size_t array queue deque priority_queue unordered_map unordered_set multiset bitset cin cout endl std',
}));
