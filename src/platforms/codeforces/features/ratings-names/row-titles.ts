import type { Institution } from '@/platforms/codeforces/ratings/institution-data';
import { institutionTitle } from '@/platforms/codeforces/ratings/organizations';

/**
 * Large institutions whose title is longer than a cell of the rating lists, by the short name their students use. The
 * pickers have room and keep the full name, and so does the tip of the cell.
 */
export const ROW_TITLES: Readonly<Record<string, string>> = {
  '00714q468': 'CIT Chennai',
  '00eda4j42': 'IIUC',
  '00et6q107': 'LPU',
  '00gvj4587': 'MBSTU',
  '01fczmh85': 'NSUT Delhi',
  '01tqv1p28': 'UIU Dhaka',
  '01ztcvt22': 'DTU Delhi',
  '028vtqb15': 'BIT Mesra',
  '02j8ga255': 'AIUB',
  '03rjt0z37': 'GUC Cairo',
  '0400am365': 'BUBT',
  '049ysg747': 'RUET',
  '04d4hxn32': 'DJ Sanghvi',
  '04ywb0864': 'Jahangirnagar',
  '04vddbq17': 'AKGEC Ghaziabad',
  '04wfbp123': 'AUST Dhaka',
  '052qsay17': 'CUET',
  '052t4a858': 'Daffodil University',
  '057gnqw22': 'IUT Dhaka',
  '05gqbhv12': 'AIT Pune',
  '05hm0vv72': 'SUST',
  '05sttyy11': 'JIIT Noida',
  Q5012994: 'CMRIT Hyderabad',
  Q7260106: 'PICT Pune',
  'x-scaler': 'Scaler',
};

/** The title of an institution in a row of the rating lists. */
export const rowTitle = (institution: Institution): string =>
  ROW_TITLES[institution.id] ?? institutionTitle(institution);
