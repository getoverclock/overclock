/** Where a logo stands in a square of 24, so that all of them look equally large: x, y, width, height. */
type LogoBox = readonly [x: number, y: number, width: number, height: number];

export interface ShareLogo {
  /** The file under `public/`, and the one for a dark page where the owner has one. */
  readonly file: string;
  readonly darkFile?: string;
  readonly box: LogoBox;
}

export interface ListedShareLogo extends ShareLogo {
  /** Whether the store build and the public source hold it. The others are in `tools/release/github-overlay.json`. */
  readonly isInStoreBuild: boolean;
}

/**
 * The logos of the places in the share window: the owners' files, unchanged in shape and colour. Only the GitHub package
 * shows them (`docs/share-logos.md`). The code of the window never imports this list: a build gives it the logos that it
 * holds, so the store package does not even name the others.
 */
export const SHARE_LOGOS = {
  whatsapp: {
    file: 'share-logos/whatsapp.svg',
    darkFile: 'share-logos/whatsapp-dark.svg',
    box: [1.63, 1.63, 20.74, 20.74],
    isInStoreBuild: false,
  },
  telegram: { file: 'share-logos/telegram.svg', box: [1.45, 1.45, 21.1, 21.1], isInStoreBuild: false },
  instagram: {
    file: 'share-logos/instagram.svg',
    darkFile: 'share-logos/instagram-dark.svg',
    box: [2.27, 2.27, 19.46, 19.46],
    isInStoreBuild: false,
  },
  linkedin: {
    file: 'share-logos/linkedin.svg',
    darkFile: 'share-logos/linkedin-dark.svg',
    box: [1, 2.63, 22, 18.76],
    isInStoreBuild: false,
  },
  discord: {
    file: 'share-logos/discord.svg',
    darkFile: 'share-logos/discord-dark.svg',
    box: [0.5, 3.28, 23, 17.44],
    isInStoreBuild: false,
  },
  snapchat: {
    file: 'share-logos/snapchat.svg',
    darkFile: 'share-logos/snapchat-dark.svg',
    box: [1.38, 1, 21.11, 22],
    isInStoreBuild: false,
  },
  x: {
    file: 'share-logos/x.svg',
    darkFile: 'share-logos/x-dark.svg',
    box: [1.12, 1.16, 21.69, 21.69],
    isInStoreBuild: false,
  },
  facebook: { file: 'share-logos/facebook.svg', box: [1.45, 1.45, 21.1, 21.1], isInStoreBuild: false },
  tiktok: {
    file: 'share-logos/tiktok.svg',
    darkFile: 'share-logos/tiktok-dark.svg',
    box: [1, 1, 22, 22],
    isInStoreBuild: false,
  },
  wechat: {
    file: 'share-logos/wechat.svg',
    darkFile: 'share-logos/wechat-dark.svg',
    box: [0.5, 2.7, 23.05, 18.6],
    isInStoreBuild: false,
  },
  qq: { file: 'share-logos/qq.svg', box: [2.76, 1, 18.49, 21.98], isInStoreBuild: false },
  xiaohongshu: { file: 'share-logos/xiaohongshu.svg', box: [-1.79, -1.79, 27.58, 27.58], isInStoreBuild: false },
  bilibili: { file: 'share-logos/bilibili-icon.svg', box: [1.16, 1.16, 21.67, 21.67], isInStoreBuild: false },
  weibo: { file: 'share-logos/weibo.svg', box: [0.5, 2.69, 23, 18.63], isInStoreBuild: false },
  vk: { file: 'share-logos/vk.svg', box: [2.37, 2.37, 19.27, 19.27], isInStoreBuild: false },
} as const satisfies Readonly<Record<string, ListedShareLogo>>;

export type ShareLogoId = keyof typeof SHARE_LOGOS;

export const SHARE_LOGO_DIR = 'share-logos/';

/** The files of a logo, under `public/`. */
export const logoFiles = ({ file, darkFile }: ShareLogo): readonly string[] => (darkFile ? [file, darkFile] : [file]);
