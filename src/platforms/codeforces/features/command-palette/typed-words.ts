/**
 * What most people mean by the first letters: "th" is Theme, "se" the settings, "no" the notes. In this order for a
 * letter that starts several of them.
 */
export const MAIN_ROWS: readonly string[] = [
  'Theme…',
  'Customize Overclock',
  'Write and submit',
  'Standings',
  'Submit',
  'Problemset',
  'Contests',
  'My profile',
  'Friends',
  'Notes',
  'Rating',
  'My submissions',
  'Gym',
  'My practice',
  'Zen mode',
];
/**
 * Other names that people type for a page or a command, by its title. Small letters, no punctuation. The Russian words
 * are here too, because half of Codeforces reads it in Russian.
 */
export const OTHER_NAMES: Readonly<Record<string, readonly string[]>> = {
  'Theme…': ['theme', 'colours', 'colour scheme', 'skin', 'look', 'appearance', 'тема', 'темы', 'оформление', 'цвет'],
  'Dark themes…': ['night mode', 'black theme', 'dark colours', 'темная тема', 'ночная тема', 'темный режим'],
  'Light themes…': ['white theme', 'day mode', 'bright theme', 'светлая тема', 'светлый режим'],
  'Customize Overclock': [
    'customization',
    'customise',
    'customize',
    'customizations',
    'settings',
    'extension',
    'extension settings',
    'configure',
    'config',
    'configuration',
    'setup',
    'preference',
    'option',
    'gear',
    'overclock',
    'настройки',
    'настроить',
    'расширение',
    'параметры',
  ],
  Notes: ['note', 'заметки', 'мои заметки', 'заметка'],
  'My practice': ['training', 'практика'],
  'Toggle full screen': ['на весь экран', 'полный экран'],
  'Upsolve queue': ['upsolve', 'upsolving', 'дорешка', 'дорешать'],
  'Random unsolved problem near my level': ['random', 'random problem', 'случайная задача'],
  'Random unsolved problem': ['random', 'random problem', 'случайная задача'],
  'People from my organization': [
    'my organization',
    'my company',
    'my college',
    'my institute',
    'my university',
    'my school',
    'college',
    'classmates',
    'мой университет',
    'мой вуз',
  ],
  'My profile': ['me', 'my account', 'my rating', 'профиль', 'мой профиль'],
  'My submissions': ['my solutions', 'мои посылки', 'посылки'],
  Problemset: ['problem set', 'archive', 'all problems', 'практика задач', 'задачи', 'архив', 'архив задач'],
  Contests: [
    'contest list',
    'upcoming contests',
    'virtual contests',
    'register',
    'rounds',
    'соревнования',
    'контесты',
    'раунды',
  ],
  Friends: ['my friends', 'my people', 'friend list', 'друзья', 'мои друзья'],
  Gym: ['тренировки', 'зал'],
  Rating: ['leaderboard', 'ranking', 'rankings', 'top rated', 'рейтинг', 'рейтинги'],
  Submit: ['submit code', 'submit solution', 'отправить', 'сдать', 'отослать'],
  Status: ['verdict', 'queue', 'статус', 'очередь'],
  Standings: ['ranklist', 'rank list', 'scoreboard', 'положение', 'таблица'],
  'Friends standings': ['friends ranklist', 'положение друзей'],
  'Custom test': ['custom invocation', 'run code', 'compiler', 'ide', 'запуск'],
  Groups: ['группы', 'мои группы', 'teams'],
  Favourites: ['saved', 'saved problems', 'bookmarks', 'starred', 'избранное'],
  Talks: ['inbox', 'chat', 'private messages', 'dm', 'сообщения', 'диалоги'],
  'My blog': ['мой блог', 'блог'],
  'Write a blog entry': ['write a post', 'write new entry', 'new blog entry', 'написать пост', 'новая запись'],
  'My comments': ['мои комментарии', 'комментарии'],
  'My contests': ['мои соревнования', 'contest history', 'rating changes'],
  Home: ['home page', 'main page', 'homepage', 'главная', 'домой'],
  Catalog: ['каталог'],
  Edu: ['itmo academy', 'courses', 'lessons', 'академия', 'курсы'],
  Calendar: ['schedule', 'календарь', 'расписание'],
  Help: ['faq', 'помощь', 'справка'],
  Top: ['popular posts', 'top blogs'],
  'Write and submit': ['отправить', 'сдать'],
  'Zen mode': ['focus mode', 'дзен'],
  Editorial: ['разбор', 'editorials', 'solution'],
  'Next problem': ['следующая задача'],
  'Previous problem': ['предыдущая задача'],
};

/** As {@link OTHER_NAMES}, for a setting by its key. */
export const OTHER_SETTING_NAMES: Readonly<Record<string, readonly string[]>> = {
  ratingDisplay: [
    'hide ratings',
    'show ratings',
    'rating colours',
    'difficulty',
    'problem difficulty',
    'скрыть рейтинг',
    'сложность',
  ],
  hideTags: ['hide tags', 'show tags', 'tags', 'problem tags', 'скрыть теги', 'теги'],
  readingWidth: ['font', 'font size', 'text size', 'page width', 'text width', 'narrow', 'wide', 'ширина'],
  problemLayout: ['layout', 'split view', 'split screen', 'side by side', 'раскладка', 'вид'],
  contestsLayout: ['contest layout', 'contest page'],
  practiceTimer: ['timer', 'stopwatch', 'таймер', 'секундомер'],
  zenMode: ['zen', 'focus mode', 'distraction free', 'дзен'],
  soundEnabled: ['sound', 'mute', 'audio', 'звук', 'звуки'],
  soundPack: ['sounds', 'sound pack', 'sound theme'],
  verdictNotifications: ['notification', 'notifications', 'alerts', 'уведомления'],
  singleKeyShortcuts: ['shortcuts', 'keyboard shortcuts', 'hotkeys', 'keys', 'vim', 'горячие клавиши'],
  nativeRatingGraph: ['graph', 'rating graph', 'chart', 'old graph', 'график'],
  activityLook: ['activity', 'heatmap', 'streak'],
  editorColors: ['syntax highlighting', 'code highlighting', 'editor theme'],
  placePictures: ['photos'],
  liveVerdict: ['live verdict'],
  profileCardVariant: ['profile card', 'profile style'],
};

/** British and American forms of one word count as the same word, in what is typed and in every name. */
const ONE_SPELLING: readonly (readonly [RegExp, string])[] = [
  [/colou?r/g, 'colour'],
  [/favou?rite/g, 'favourite'],
  [/([a-z]{4})is(e|ed|es|ing|ation|ations)\b/g, '$1iz$2'],
  [/\bgr[ae]y/g, 'grey'],
  [/ё/g, 'е'],
];
const MAY_HAVE_TWO_SPELLINGS = /colo|favo|is(?:e|a|i)|gr[ae]y|ё/;

/** `text`, in small letters, with one spelling for the words that have two. */
export function inOneSpelling(text: string): string {
  if (!MAY_HAVE_TWO_SPELLINGS.test(text)) return text;
  return ONE_SPELLING.reduce((changed, [form, one]) => changed.replace(form, one), text);
}

const LATIN_KEYS = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`";
const RUSSIAN_KEYS = 'йцукенгшщзхъфывапролджэячсмитьбюё';
const RUSSIAN_OF = new Map(Array.from(LATIN_KEYS, (key, at) => [key, RUSSIAN_KEYS[at] ?? key]));
const LATIN_OF = new Map(Array.from(RUSSIAN_KEYS, (key, at) => [key, LATIN_KEYS[at] ?? key]));

/** The text the same keys write in the other keyboard layout: "еруьу" is "theme"; null when no key differs. */
export function inOtherLayout(text: string): string | null {
  const lower = text.toLowerCase();
  const keys = /[а-яё]/.test(lower) ? LATIN_OF : RUSSIAN_OF;
  const other = Array.from(lower, (key) => keys.get(key) ?? key).join('');
  return other === lower ? null : other;
}

/** The Latin letter people mean by a Russian one in a problem id: it looks the same, or it sounds the same. */
const LATIN_LETTERS = new Map(
  Object.entries({ а: 'a', б: 'b', в: 'b', с: 'c', ц: 'c', д: 'd', е: 'e', э: 'e', ф: 'f', г: 'g', н: 'h', х: 'h' }),
);

/** A problem id typed with a Russian letter, in Latin ones: "4А" is 4A. Any other text stays as it is. */
export const withLatinId = (text: string): string =>
  text.replace(/^(\d{1,4}\s*)([а-я])(\d?)$/i, (all, number: string, letter: string, part: string) => {
    const latin = LATIN_LETTERS.get(letter.toLowerCase());
    return latin ? `${number}${latin.toUpperCase()}${part}` : all;
  });
