import type { InstitutionGroup } from '../../src/platforms/codeforces/ratings/institution-data';
import { COMPANY_GROUPS } from './company-groups';
import { SCHOOL_GROUPS } from './school-groups';

/** One member of a group: its id, its name for the reader, and the address of the page that proves the membership. */
export type MemberProof = readonly [id: string, name: string, source: string];

/** A group written by hand; members are ROR ids or exact ROR names, resolved by the build. */
export interface GroupSource {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly kind: InstitutionGroup['kind'];
  readonly country: string | null;
  readonly members: readonly string[];
  /**
   * Families only: names, after `normalizeOrganizationName`, that mean the whole family with no campus ("nit"). They
   * never match one institution.
   */
  readonly keys?: readonly string[];
  /** What the lists call the members, when the word of the kind is wrong: "networks", or "organizations" for a mixed group. */
  readonly unit?: string;
  /** Where the membership is written, for groups whose name does not say it; never ships. */
  readonly proof?: readonly MemberProof[] | string;
}

export const GROUPS: readonly GroupSource[] = [
  {
    id: 'ivy',
    name: 'Ivy League',
    shortName: 'Ivy',
    kind: 'league',
    country: 'US',
    members: [
      'Brown University',
      'Columbia University',
      'Cornell University',
      'Dartmouth College',
      'Harvard University',
      'University of Pennsylvania',
      'Princeton University',
      'Yale University',
    ],
  },
  {
    id: 'c9',
    name: 'C9 League',
    shortName: 'C9',
    kind: 'league',
    country: 'CN',
    members: [
      'Peking University',
      'Tsinghua University',
      'Fudan University',
      'Shanghai Jiao Tong University',
      'Nanjing University',
      'Zhejiang University',
      'University of Science and Technology of China',
      'Harbin Institute of Technology',
      "Xi'an Jiaotong University",
    ],
  },
  {
    id: 'russell',
    name: 'Russell Group',
    shortName: 'Russell',
    kind: 'league',
    country: 'GB',
    members: [
      'University of Birmingham',
      'University of Bristol',
      'University of Cambridge',
      'Cardiff University',
      'Durham University',
      'University of Edinburgh',
      'University of Exeter',
      'University of Glasgow',
      'Imperial College London',
      "King's College London",
      'University of Leeds',
      'University of Liverpool',
      'London School of Economics and Political Science',
      'University of Manchester',
      'Newcastle University',
      'University of Nottingham',
      'University of Oxford',
      'Queen Mary University of London',
      "Queen's University Belfast",
      'University of Sheffield',
      'University of Southampton',
      'University College London',
      'University of Warwick',
      'University of York',
    ],
  },
  {
    id: 'rnru',
    name: 'National Research Universities of Russia',
    shortName: 'Russian NRU',
    kind: 'league',
    country: 'RU',
    members: [
      '04w8z7f34',
      '019vsm959',
      '055f7t516',
      '01b7wh712',
      '03shav252',
      '033zpbv42',
      '00pb8h375',
      '00v0z9322',
      '05sa6gg87',
      '00em04n91',
      '02hf6mx60',
      '05jcsqx24',
      '01bb1zm18',
      '04t2ss102',
      '0262qgk29',
      '029njb796',
      '05c0ns027',
      '018159086',
      '044cm3z84',
      '05ggagb37',
      '05ne3s142',
      '04txgxn49',
      '02x91aj62',
      '01ma17032',
      '03sfk2504',
      '02he2nc27',
      '00a45v709',
      '01zzkcm34',
      '0082yr561',
    ],
  },
  {
    id: 'rufed',
    name: 'Federal Universities of Russia',
    shortName: 'Russian Federal',
    kind: 'league',
    country: 'RU',
    members: [
      '017kqpz20',
      '05256ym39',
      '05fw97k56',
      '0412y9z21',
      '00hs7dr46',
      '01tv9ph92',
      '02p6aa271',
      '05g1k4d79',
      '0421w8947',
    ],
  },
  {
    id: 'go8',
    name: 'Group of Eight',
    shortName: 'Go8',
    kind: 'league',
    country: 'AU',
    members: ['028g18b61', '019wvm592', '01ej9dk98', '02bfwt286', '03r8z3t63', '00rqy9422', '0384j8v12', '047272k79'],
  },
  {
    id: 'u15',
    name: 'U15 Canada',
    shortName: 'U15',
    kind: 'league',
    country: 'CA',
    members: [
      '0160cpw27',
      '03rmrcq20',
      '03yjb2x39',
      '01e6qks80',
      '04sjchr03',
      '02gfys938',
      '01pxwe438',
      '02fa3aq29',
      '0161xgx34',
      '03c4mmv16',
      '02y72wh86',
      '010x8gc63',
      '03dbr7087',
      '01aff2v68',
      '02grkyz14',
    ],
  },
  {
    id: 'tu9',
    name: 'TU9 German Universities of Technology',
    shortName: 'TU9',
    kind: 'league',
    country: 'DE',
    members: [
      '04xfq0f34',
      '03v4gjf40',
      '010nsgg66',
      '05n911h24',
      '042aqky30',
      '0304hq317',
      '04t3en479',
      '02kkvpp62',
      '04vnq7t77',
    ],
  },
  {
    id: 'uc',
    name: 'University of California',
    shortName: 'UC',
    kind: 'family',
    country: 'US',
    keys: ['uc', 'university california'],
    members: [
      '01an7q238',
      '05rrcem69',
      '04gyf1771',
      '046rm7j60',
      '00d9ah105',
      '03nawhv43',
      '0168r3w48',
      '043mz5j54',
      '02t274463',
      '03s65by71',
    ],
  },
  {
    id: 'iiser',
    name: 'Indian Institutes of Science Education and Research',
    shortName: 'IISER',
    kind: 'family',
    country: 'IN',
    keys: ['iiser', 'indian institute science education research'],
    unit: 'institutes',
    members: ['028qa3n13', '01vztzd79', '02rb21j89', '00djv2c17', '032d0e990', '023vrr657', '01pe3t004'],
  },
  {
    id: 'iit',
    name: 'Indian Institutes of Technology',
    shortName: 'IIT',
    kind: 'family',
    country: 'IN',
    keys: ['iit'],
    unit: 'institutes',
    members: [
      'Indian Institute of Technology Kharagpur',
      'Indian Institute of Technology Bombay',
      'Indian Institute of Technology Madras',
      'Indian Institute of Technology Kanpur',
      'Indian Institute of Technology Delhi',
      'Indian Institute of Technology Guwahati',
      'Indian Institute of Technology Roorkee',
      'Indian Institute of Technology Ropar',
      'Indian Institute of Technology Bhubaneswar',
      'Indian Institute of Technology Gandhinagar',
      'Indian Institute of Technology Hyderabad',
      'Indian Institute of Technology Jodhpur',
      'Indian Institute of Technology Patna',
      'Indian Institute of Technology Indore',
      'Indian Institute of Technology Mandi',
      'Indian Institute of Technology BHU',
      'Indian Institute of Technology Palakkad',
      'Indian Institute of Technology Tirupati',
      'Indian Institute of Technology Dhanbad',
      'Indian Institute of Technology Bhilai',
      'Indian Institute of Technology Goa',
      'Indian Institute of Technology Jammu',
      'Indian Institute of Technology Dharwad',
    ],
  },
  {
    id: 'nit',
    name: 'National Institutes of Technology',
    shortName: 'NIT',
    kind: 'family',
    country: 'IN',
    keys: ['nit'],
    unit: 'institutes',
    members: [
      'National Institute of Technology Agartala',
      'Motilal Nehru National Institute of Technology',
      'National Institute of Technology Andhra Pradesh',
      'National Institute of Technology Arunachal Pradesh',
      'Maulana Azad National Institute of Technology',
      'National Institute of Technology Calicut',
      'National Institute of Technology Delhi',
      'National Institute of Technology Durgapur',
      'National Institute of Technology Goa',
      'National Institute of Technology Hamirpur',
      'Malaviya National Institute of Technology Jaipur',
      'Dr. B. R. Ambedkar National Institute of Technology Jalandhar',
      'National Institute of Technology Jamshedpur',
      'National Institute of Technology Karnataka',
      'National Institute of Technology Kurukshetra',
      'National Institute of Technology Manipur',
      'National Institute of Technology Meghalaya',
      'National Institute of Technology Nagaland',
      'Visvesvaraya National Institute of Technology',
      'National Institute of Technology Patna',
      'National Institute of Technology, Puducherry',
      'National Institute of Technology Raipur',
      'National Institute of Technology Rourkela',
      'National Institute of Technology Sikkim',
      'National Institute Of Technology Silchar',
      'National Institute of Technology Srinagar',
      'Sardar Vallabhbhai National Institute of Technology Surat',
      'National Institute of Technology Tiruchirappalli',
      'National Institute of Technology Uttarakhand',
      'National Institute of Technology Warangal',
      'Q6973735',
    ],
  },
  {
    id: 'iiit',
    // Hyderabad, Bangalore, Naya Raipur and Bhubaneswar are "International", Delhi is "Indraprastha".
    name: 'Institutes of Information Technology (IIIT)',
    shortName: 'IIIT',
    kind: 'family',
    country: 'IN',
    keys: ['iiit'],
    unit: 'institutes',
    members: [
      'Indian Institute of Information Technology Allahabad',
      'Atal Bihari Vajpayee Indian Institute of Information Technology and Management',
      'Indian Institute of Information Technology Design and Manufacturing Jabalpur',
      'Indian Institute of Information Technology, Design and Manufacturing, Kancheepuram',
      'Indian Institute of Information Technology Design and Manufacturing, Kurnool',
      'Indian Institute of Information Technology Guwahati',
      'Indian Institute of Information Technology Sri City',
      'Indian Institute of Information Technology Vadodara',
      'Indian Institute of Information Technology Kota',
      'Indian Institute of Information Technology Lucknow',
      'Indian Institute of Information Technology Kalyani',
      'Indian Institute of Information Technology Dharwad',
      'Indian Institute of Information Technology Una',
      'Indian Institute of Information Technology, Sonepat',
      'Indian Institute of Information Technology, Nagpur',
      'Indian Institute of Information Technology, Pune',
      'Indian Institute of Information Technology Senapati, Manipur',
      'Indian Institute of Information Technology Bhopal',
      'Indian Institute of Information Technology Surat',
      'International Institute of Information Technology, Hyderabad',
      'International Institute of Information Technology Bangalore',
      'Indraprastha Institute of Information Technology Delhi',
      '00qryer39',
      '016kfyg29',
      '04mj1ps34',
      '03desb770',
      'Q30625726',
      'Q96382085',
      'Q96382086',
      'Q17056179',
    ],
  },
  {
    id: 'bits',
    name: 'Birla Institute of Technology and Science',
    shortName: 'BITS',
    kind: 'family',
    country: null,
    keys: ['bits'],
    members: ['001p3jz28', '046sh6j17', '014ctt859', '05jnbme07'],
  },
  {
    // The "VIT - Campuses" menu of vit.ac.in: "all 4 campuses: Vellore, Chennai, AP & Bhopal" (read 2026-12-22).
    id: 'vit',
    name: 'Vellore Institute of Technology',
    shortName: 'VIT',
    kind: 'family',
    country: 'IN',
    keys: ['vit', 'vit university'],
    members: ['00qzypv28', 'x-vitchennai', '02d03ve54', '007v4hf75'],
  },
  {
    // The university "child" records of ROR 02jmfj006 (Hanoi) and 00waaqh38 (Ho Chi Minh City), dump v2.17; their
    // research institutes, funds and hospital are left out.
    id: 'vnu',
    name: 'Vietnam National Universities',
    shortName: 'VNU',
    kind: 'family',
    country: 'VN',
    keys: ['vnu', 'vietnam national university'],
    unit: 'universities',
    members: [
      '05w54hk79',
      '019sx5d52',
      '011109p83',
      '01z1bn264',
      '03p84hv22',
      '00wdqh079',
      '04z6cm680',
      '01k6wgm65',
      '056kdz329',
      '05n473c60',
      '04w94d148',
      '00397f963',
      '05jfbgm49',
      '04qva2324',
      '05kdc4973',
      '003szmg30',
      '0138jhg57',
      '02c6yhw44',
      '023pm6532',
      '01drx8a35',
    ],
  },
  {
    // The campus menu of isb.nu.edu.pk: Chiniot-Faisalabad, Karachi, Lahore, Multan, Peshawar (read 2026-12-22).
    id: 'fast',
    name: 'National University of Computer and Emerging Sciences',
    shortName: 'FAST NUCES',
    kind: 'family',
    country: 'PK',
    keys: ['fast nuces', 'fastnuces', 'nuces', 'fast nu'],
    members: ['003eyb898', 'x-fastkhi', 'x-fastlhr', 'x-fastpwr', 'x-fastcfd', 'x-fastmtn'],
  },
  {
    // The campus menu of hse.ru/en: Moscow, Nizhny Novgorod, Saint Petersburg, Perm (read 2026-12-22). A bare "HSE"
    // is the university itself, whose main campus is Moscow, so this family has no bare name.
    id: 'hse',
    name: 'HSE University campuses',
    shortName: 'HSE',
    kind: 'family',
    country: 'RU',
    keys: [],
    members: ['055f7t516', 'x-hsespb', 'x-hsenn', 'x-hseperm'],
  },
  {
    // ROR lists the Samarkand branch as a child of the university; ubtuit.uz is the site of the Urgench branch. TUIT has
    // more branches, which are not listed because no record of them was found.
    id: 'tuit',
    name: 'Tashkent University of Information Technologies',
    shortName: 'TUIT',
    kind: 'family',
    country: 'UZ',
    keys: ['tuit'],
    members: ['05987a729', '02yxx9y43', 'x-tuiturgench'],
  },
  {
    // The ROR names of the two: the institute in Hanoi and its "Cơ sở TP. Hồ Chí Minh" (Ho Chi Minh City campus).
    id: 'ptit',
    name: 'Posts and Telecommunications Institute of Technology',
    shortName: 'PTIT',
    kind: 'family',
    country: 'VN',
    keys: ['ptit', 'ptit vietnam'],
    members: ['0363rtq22', '00v416254'],
  },
  {
    id: 'bd-eng',
    name: 'Engineering Universities of Bangladesh',
    shortName: 'BD Engineering',
    kind: 'league',
    country: 'BD',
    proof: 'https://en.wikipedia.org/wiki/Category:Public_engineering_universities_of_Bangladesh',
    members: [
      '05a1qpv97', // Bangladesh University of Engineering and Technology
      '049ysg747', // Rajshahi University of Engineering and Technology
      '052qsay17', // Chittagong University of Engineering & Technology
      '04y58d606', // Khulna University of Engineering and Technology
      '03qxvyy35', // Dhaka University of Engineering & Technology
    ],
  },
  {
    id: 'cn985',
    name: 'Project 985 Universities',
    shortName: '985',
    kind: 'league',
    country: 'CN',
    proof: 'https://en.wikipedia.org/wiki/Project_985',
    members: [
      '04qr3zq92', // University of Electronic Science and Technology of China
      '00wk2mp56', // Beihang University
      '00a2xv884', // Zhejiang University
      '0530pts50', // South China University of Technology
      '00p991c53', // Huazhong University of Science and Technology
      '01skt4w74', // Beijing Institute of Technology
      '02v51f717', // Peking University
      '0220qvk04', // Shanghai Jiao Tong University
      '03cve4549', // Tsinghua University
      '033vjfk17', // Wuhan University
      '01rxvg760', // Nanjing University
      '01y0j0j86', // Northwestern Polytechnical University
      '013q1eq08', // Fudan University
      '023rhb549', // Chongqing University
      '01yqg2h08', // Harbin Institute of Technology
      '04c4dkn09', // University of Science and Technology of China
      '0064kty71', // Sun Yat-sen University
      '02n96ep67', // East China Normal University
      '011ashp19', // Sichuan University
      '0207yh398', // Shandong University
      '017zhmm22', // Xi'an Jiaotong University
      '03awzbc87', // Northeastern University
      '03rc6as71', // Tongji University
      '023hj5876', // Dalian University of Technology
      '05d2yfz11', // National University of Defense Technology
      '01mkqqe32', // Lanzhou University
      '012tb2g32', // Tianjin University
      '00js3aw79', // Jilin University
      '022k4wk35', // Beijing Normal University
      '00mcjh785', // Xiamen University
      '01y1kjr75', // Nankai University
      '00f1zfq44', // Central South University
      '05htk5m33', // Hunan University
      '0051rme32', // Northwest A&F University
      '041pakw92', // Renmin University of China
      '04rdtx186', // Ocean University of China
      '04ct4d772', // Southeast University
    ],
  },
  {
    id: 'sky',
    name: 'SKY Universities',
    shortName: 'SKY',
    kind: 'league',
    country: 'KR',
    proof: 'https://en.wikipedia.org/wiki/SKY_(universities)',
    members: [
      '04h9pn542', // Seoul National University
      '047dqcg40', // Korea University
      '01wjejq96', // Yonsei University
    ],
  },
  {
    id: 'imperial',
    name: 'Former Imperial Universities, Japan',
    shortName: 'Imperial',
    kind: 'league',
    country: 'JP',
    proof: 'https://en.wikipedia.org/wiki/Imperial_Universities',
    members: [
      '057zh3y96', // The University of Tokyo
      '02kpeqv85', // Kyoto University
      '035t8zc32', // The University of Osaka
      '02e16g702', // Hokkaido University
      '01dq60k83', // Tohoku University
      '04chrp450', // Nagoya University
      '00p4k0j84', // Kyushu University
    ],
  },
  ...COMPANY_GROUPS,
  ...SCHOOL_GROUPS,
];

/**
 * Family members whose short name does not follow from their ROR name. Every family member reads "<family> <campus>"
 * ("NIT Bhopal"); the name its students use ("MANIT") stays searchable as an alias. Keys are ROR ids or exact ROR names.
 */
export const FAMILY_SHORT_NAMES: Readonly<Record<string, { short: string; aliases: readonly string[] }>> = {
  '00qzypv28': { short: 'VIT Vellore', aliases: [] },
  '02d03ve54': { short: 'VIT Bhopal', aliases: [] },
  '007v4hf75': { short: 'VIT Amaravati', aliases: ['vit ap'] },
  '003eyb898': { short: 'FAST NUCES Islamabad', aliases: [] },
  '046rm7j60': { short: 'UC Los Angeles', aliases: ['ucla'] },
  '055f7t516': { short: 'HSE University', aliases: ['hse moscow'] },
  '05987a729': { short: 'TUIT Tashkent', aliases: [] },
  '02yxx9y43': { short: 'TUIT Samarkand', aliases: ['samarkand branch tuit'] },
  'x-tuiturgench': { short: 'TUIT Urgench', aliases: [] },
  '0363rtq22': { short: 'PTIT Hanoi', aliases: [] },
  '00v416254': { short: 'PTIT Ho Chi Minh City', aliases: ['ptit hcm', 'ptithcm'] },
  '00djv2c17': { short: 'IISER Kolkata', aliases: [] },
  '01vztzd79': { short: 'IISER Mohali', aliases: [] },
  '023vrr657': { short: 'IISER Berhampur', aliases: [] },
  '028qa3n13': { short: 'IISER Pune', aliases: [] },
  '02rb21j89': { short: 'IISER Bhopal', aliases: [] },
  '032d0e990': { short: 'IISER Tirupati', aliases: [] },
  '01pe3t004': { short: 'IISER Thiruvananthapuram', aliases: ['iiser tvm'] },
  'Motilal Nehru National Institute of Technology': {
    short: 'NIT Allahabad',
    aliases: ['mnnit', 'mnnit allahabad', 'nit prayagraj'],
  },
  'Maulana Azad National Institute of Technology': { short: 'NIT Bhopal', aliases: ['manit', 'manit bhopal'] },
  'Malaviya National Institute of Technology Jaipur': { short: 'NIT Jaipur', aliases: ['mnit', 'mnit jaipur'] },
  'Visvesvaraya National Institute of Technology': { short: 'NIT Nagpur', aliases: ['vnit', 'vnit nagpur'] },
  'Sardar Vallabhbhai National Institute of Technology Surat': {
    short: 'NIT Surat',
    aliases: ['svnit', 'svnit surat'],
  },
  'Dr. B. R. Ambedkar National Institute of Technology Jalandhar': { short: 'NIT Jalandhar', aliases: ['nitj'] },
  'National Institute of Technology Karnataka': {
    short: 'NIT Karnataka',
    aliases: ['nitk', 'nitk surathkal', 'nit surathkal'],
  },
  'National Institute of Technology Tiruchirappalli': { short: 'NIT Trichy', aliases: ['nitt', 'nit tiruchirappalli'] },
  'National Institute of Technology Calicut': { short: 'NIT Calicut', aliases: ['nitc', 'nit kozhikode'] },
  'National Institute Of Technology Silchar': { short: 'NIT Silchar', aliases: ['nits'] },
  'Atal Bihari Vajpayee Indian Institute of Information Technology and Management': {
    short: 'IIIT Gwalior',
    aliases: ['iiitm gwalior', 'abv iiitm', 'abv iiitm gwalior'],
  },
  'Indian Institute of Information Technology Design and Manufacturing Jabalpur': {
    short: 'IIIT Jabalpur',
    aliases: ['iiitdm jabalpur', 'iiitdmj'],
  },
  'Indian Institute of Information Technology, Design and Manufacturing, Kancheepuram': {
    short: 'IIIT Kancheepuram',
    aliases: ['iiitdm kancheepuram', 'iiitdm chennai'],
  },
  'Indian Institute of Information Technology Design and Manufacturing, Kurnool': {
    short: 'IIIT Kurnool',
    aliases: ['iiitdm kurnool'],
  },
  'Indian Institute of Information Technology Senapati, Manipur': { short: 'IIIT Manipur', aliases: ['iiit senapati'] },
  'Indraprastha Institute of Information Technology Delhi': { short: 'IIIT Delhi', aliases: ['iiitd'] },
  'International Institute of Information Technology, Hyderabad': { short: 'IIIT Hyderabad', aliases: ['iiith'] },
  'International Institute of Information Technology Bangalore': { short: 'IIIT Bangalore', aliases: ['iiitb'] },
  'Indian Institute of Technology Dhanbad': { short: 'IIT Dhanbad', aliases: ['iit ism', 'ism dhanbad'] },
  'Indian Institute of Technology BHU': { short: 'IIT BHU', aliases: ['iit varanasi', 'iitbhu'] },
  '00qryer39': { short: 'IIIT Bhubaneswar', aliases: ['iiit bh', 'iiit bhubaneswar'] },
  '016kfyg29': { short: 'IIIT Naya Raipur', aliases: ['iiit nr', 'iiit raipur'] },
  Q17056179: { short: 'IIIT Trichy', aliases: ['iiit tiruchirappalli', 'iiitt'] },
  '001p3jz28': { short: 'BITS Pilani', aliases: [] },
  '046sh6j17': { short: 'BITS Goa', aliases: ['bits pilani goa'] },
  '014ctt859': { short: 'BITS Hyderabad', aliases: ['bits pilani hyderabad'] },
  '05jnbme07': { short: 'BITS Dubai', aliases: ['bits pilani dubai'] },
};
