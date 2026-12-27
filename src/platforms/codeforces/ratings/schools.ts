import type { Institution } from './institution-data';

const SCHOOL =
  /\b(?:high|middle|secondary|grammar|boarding) schools?\b|\bl[iy]ceums?\b|\bgymnasium\b|\bgimnazij|\b(?:national|model) college\b|\bscience academy\b|\bcol[eé]gio\b|\btrường t(?:hpt|rung học)\b|\bman (?:\d|insan)|\binternatsschule\b|\bcollegiate institute\b|\bgifted children\b|\bexceptional talents\b|\b(?:sejong|exeter) academy\b|\baitchison college\b|\bnotre dame college, dhaka\b/iu;
const ANY_SCHOOL = /\bschools?\b/iu;
/** Words of a school for adults: "Higher School of Economics", "Colorado School of Mines", "Tunisia Polytechnic School". */
const HIGHER_EDUCATION =
  /\bhigher (?:oil )?school\b|\b(?:coding|engineering|graduate|polytechnic) school\b|\bvnu\b|\bschool of (?:business|comput|economics|electr|engineering|interdisciplinary|mines|public works|technology)/iu;

/**
 * Whether most people of an institution are under 18. The data marks the members of the groups of schools and olympiads;
 * for the others the name decides, and a school that the words do not settle counts as one.
 */
export const isSchool = ({ name, school }: Pick<Institution, 'name' | 'school'>): boolean =>
  school === true || SCHOOL.test(name) || (ANY_SCHOOL.test(name) && !HIGHER_EDUCATION.test(name));

/** Whole words of any script: `\b` knows Latin letters only. */
const words = (...parts: readonly string[]): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${parts.join('|')})(?![\\p{L}\\p{N}])`, 'u');

/** How people write a school on Codeforces, for text without accents and in lower case. */
const WRITTEN_SCHOOL = [
  words(
    // English, also as schools in India, Singapore and Russia are written
    '\\p{L}*schools?|(?:high|middle)$|middle|hs|phs|shs|ghs|homeschool\\p{L}*|kindergarten|schoolboy|schoolgirl|pupils?',
    'secondary|elementary|gifted|gymnasiums?|collegiate institute|(?:junior|cadet|national|model|sixth form) colleges?',
    'class \\d+\\P{L}*\\p{L}?|\\p{L}*olympiads?|olimpiad\\p{L}*|exceptional talents',
    '(?:kendriya|navodaya) \\p{L}+|vidyalaya|vidya ?mandir|dps|jnv|hwa chong(?: institution)?|raffles (?:institution|girls)',
    '\\p{L}*stem (?:class|weekend|b)|[mg]bou|maou|gaou|sesc|aesc|sunc|\\p{L}{0,3}fmli?|\\p{L}{1,3}ml ?[#№]? ?\\d+|fmsh|ktl|pmg|smg',
    // Other languages in Latin letters
    'l[iy]c(?:eums?|eams?|euls?|eu|eo|ees?|ej)|l[iy](?:ts|s|z)e(?:y|yi|um|ums|si)|g[iy]mna[sz]\\p{L}*|himnazi\\p{L}*',
    '\\p{L}*shkol\\p{L}*|skol[aey]|szkol[ay]|\\p{L}*(?<!hoch)schule|scuola|escola|escuela|colegi\\p{L}*|kolej[iy]?|technikum|tehnikum|preparatoria',
    'cobaem|cbtis|cetis|conalep|ipvce|ichb|[ivxl]+ lo|thpt|thcs|ptnk|chuyen|trung hoc|sman?|smas|smak|smpn?|smkn?|man \\d+|man insan cendekia',
    // Schools attached to a Chinese normal university: ASDFZ, HNSDFZ
    '\\p{L}*[ds]fz',
  ),
  /^nis(?: |$)/u,
  // The words of these scripts take endings, or stand without spaces
  /школ|лице[йяею]|ліце[йяюї]|гимнази|гімназі|интернат|мектеб|(?<!\p{L})(?:сунц|[пф]мл|фмш|[мг]б?а?оу|ниш|[пс]мг)(?!\p{L})/u,
  /λυκει|γυμνασι|სკოლა|ლიცეუმი|გიმნაზია|դպրոց|վարժարան|دبیرستان|مدرسة|مدرسه|ثانوية|תיכון|בית ספר|विद्यालय|স্কুল/u,
  /[中小]学|[中小]學|高中|附中|初中|[一二三四五六七八九十]中|学校|學校|高校|중학교|고등학교|과학고|영재학교|초등학교/u,
];

/** Lower case without accents: "Lycée" and "LYCEE" are one word. */
const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .normalize('NFC')
    .replace(/đ/giu, 'd')
    .toLowerCase();

/** Places for adults whose name has one of the words above. */
const WRITTEN_HIGHER_EDUCATION =
  /\b(?:scuola|escuela) (?:normale|superior|politecnica|colombiana|tecnologica|de (?:minas|ingenier))|\bnational college of engineering\b|\bmiddle east|\b100xschool\b/u;

/**
 * Whether the organization a person wrote is a school or an olympiad; `institution` is what the data knows about that name.
 * Most people there are minors, so nothing beside their handle says which one it is. A name that only may be a school
 * counts as one: an empty place is the smaller mistake.
 */
export function namesSchool(written: string, institution: Institution | null): boolean {
  if (institution?.school) return true;
  const name = plain(institution?.name ?? written);
  if (WRITTEN_HIGHER_EDUCATION.test(name)) return false;
  return isSchool({ name }) || (!HIGHER_EDUCATION.test(name) && WRITTEN_SCHOOL.some((word) => word.test(name)));
}
