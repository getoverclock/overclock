/** The server of the picture packs. It must send `Access-Control-Allow-Origin: *`, so no host permission is needed. */
export const PACKS_ADDRESS = 'https://pictures.overclock.page';

/** Lab builds name a host that only the lab leads anywhere (tools/build/picture-packs.ts). */
export const packsAddress = (): string => import.meta.env.OC_PICTURES_ADDRESS ?? PACKS_ADDRESS;
