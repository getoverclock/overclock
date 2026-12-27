import type { GroupSource, MemberProof } from './groups';

const wiki = (article: string): string => `https://en.wikipedia.org/wiki/${article}`;
/** Technology companies with more than 50 billion dollars of revenue a year. */
const LARGEST_BY_REVENUE = wiki('List_of_largest_technology_companies_by_revenue');
/** Internet companies with more than 1 billion dollars of revenue a year. */
const LARGEST_INTERNET = wiki('List_of_largest_Internet_companies');

/** The company, or its parent, is on one of the two lists above and does not work mainly for other companies. */
const BIG_TECH: readonly MemberProof[] = [
  ['00njsd438', 'Google', LARGEST_BY_REVENUE],
  ['04dbch786', 'Yandex', LARGEST_INTERNET],
  ['04mv4n011', 'Amazon', LARGEST_INTERNET],
  ['00d0nc645', 'Microsoft', LARGEST_BY_REVENUE],
  ['01zbnvs85', 'Meta', LARGEST_BY_REVENUE],
  ['020m7t761', 'Samsung Electronics', LARGEST_BY_REVENUE],
  ['00hhjss72', 'Tencent', LARGEST_BY_REVENUE],
  ['006c77m33', 'Oracle', LARGEST_BY_REVENUE],
  ['059tvcg64', 'Adobe', LARGEST_INTERNET],
  ['04m8av638', 'ByteDance', LARGEST_INTERNET],
  ['00cmhce21', 'Huawei', LARGEST_BY_REVENUE],
  ['Q4035313', 'Booking.com', LARGEST_INTERNET],
  ['Q1885456', 'VK', LARGEST_INTERNET],
  ['05hh8d621', 'IBM', LARGEST_BY_REVENUE],
  ['059hsda18', 'Apple', LARGEST_BY_REVENUE],
  ['Q173395', 'Cisco', LARGEST_BY_REVENUE],
  ['03jdj4y14', 'Nvidia', LARGEST_BY_REVENUE],
  ['Q780442', 'Uber', LARGEST_BY_REVENUE],
  ['01ek73717', 'Intel', LARGEST_BY_REVENUE],
  ['Q483959', 'PayPal', LARGEST_INTERNET],
  ['04nzrnx83', 'Naver', LARGEST_INTERNET],
  ['Q1359568', 'Alibaba', LARGEST_INTERNET],
  ['057315g56', 'Salesforce', LARGEST_INTERNET],
  ['03tarb191', 'Akamai', LARGEST_INTERNET],
];

/** The main business is consulting, outsourcing or building software for other companies. */
const IT_SERVICES: readonly MemberProof[] = [
  ['01b9n8m42', 'Tata Consultancy Services', wiki('Tata_Consultancy_Services')],
  ['03bs18y54', 'Infosys', wiki('Infosys')],
  ['00ywema53', 'EPAM Systems', 'https://www.wikidata.org/wiki/Q1275613'],
  ['013g16z83', 'Accenture', wiki('Accenture')],
  ['01x51st25', 'Cognizant', wiki('Cognizant')],
  ['03qx9tc91', 'Capgemini', wiki('Capgemini')],
  ['Q5629103', 'HCLTech', wiki('HCLTech')],
  ['001ccf545', 'Wipro', wiki('Wipro')],
  ['Q6491815', 'LTM (LTIMindtree)', wiki('LTIMindtree')],
];

/** The main business is trading, investment or banking. */
const TRADING_AND_BANKING: readonly MemberProof[] = [
  ['x-pinely', 'Pinely', 'https://pinely.com/'],
  ['031rnv444', 'Goldman Sachs', wiki('Goldman_Sachs')],
  ['05p5v2j38', 'Jane Street', wiki('Jane_Street_Capital')],
  ['Q4457878', 'T-Bank', wiki('T-Bank')],
  ['01sxmq816', 'J.P. Morgan', wiki('JPMorgan_Chase')],
  ['Q1151402', 'D. E. Shaw', wiki('D._E._Shaw_%26_Co.')],
  ['Q97358429', 'Jump Trading', wiki('Jump_Trading')],
  ['Q205012', 'Sberbank', wiki('Sberbank')],
];

/** The company sells its own software or runs its own online service, and is on neither list of Big Tech. */
const SOFTWARE: readonly MemberProof[] = [
  ['Q1688472', 'JetBrains', wiki('JetBrains')],
  ['Q1381966', 'Flipkart', wiki('Flipkart')],
  ['049xbam82', 'Zoho', wiki('Zoho_Corporation')],
  ['Q16974220', 'Addepar', wiki('Addepar')],
  ['Q24885109', 'Media.net', wiki('Media.net')],
  ['x-directi', 'Directi', 'https://www.directi.com/'],
  ['Q552581', 'SAP', wiki('SAP')],
  ['Q66769115', 'ShareChat', wiki('ShareChat')],
  ['Q19757718', 'Paytm', wiki('Paytm')],
  ['Q30324297', 'PhonePe', wiki('PhonePe')],
  ['Q18636409', 'Sprinklr', wiki('Sprinklr')],
  ['Q4034642', 'Avito', wiki('Avito.ru')],
  ['01mwmh458', 'VMware', wiki('VMware')],
];

const companies = (
  id: string,
  name: string,
  shortName: string,
  proof: readonly MemberProof[],
  country: string | null = null,
): GroupSource => ({
  id,
  name,
  shortName,
  kind: 'companies',
  country,
  members: proof.map(([member]) => member),
  proof,
});

export const COMPANY_GROUPS: readonly GroupSource[] = [
  companies('bigtech', 'Big Tech', 'Big Tech', BIG_TECH),
  companies('itservices', 'IT Services', 'IT Services', IT_SERVICES),
  companies('finance', 'Trading and Banking', 'Trading', TRADING_AND_BANKING),
  companies('software', 'Software Companies', 'Software', SOFTWARE),
];
