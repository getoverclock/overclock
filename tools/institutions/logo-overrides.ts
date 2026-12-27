/**
 * Logos chosen by a person, keyed by ROR id; the build tries each one before the automatic ladder in `logos.ts`.
 * Its counterpart is `logo-deny.ts`, which removes a wrong source the ladder picked.
 *
 * To correct a logo, add one line here: `url` is the image to download, `filePage` the Wikimedia file page when the
 * image comes from Wikimedia (its author and license go into the attribution file), and `crop` the emblem's box as
 * fractions of the image (left, top, width, height) when the image is a banner; `[0, 0, 1, 1]` keeps a wide image whole.
 * Then run `tools/institutions/build.ts --curated-logos`. When only the cut of the right image is wrong, add the box to
 * `logo-crops.json` and run `tools/institutions/crop-logos.ts`, which downloads nothing.
 */
export interface LogoOverride {
  readonly url: string;
  readonly filePage?: string;
  readonly crop?: readonly [number, number, number, number];
  readonly reason: string;
}

export const LOGO_OVERRIDES: Readonly<Record<string, LogoOverride>> = {
  '0264cg909': {
    url: 'https://iitpkd.ac.in/sites/default/files/IITWEBLOGO%20%283%29.jpg',
    crop: [0.082, 0.039, 0.111, 0.65],
    reason: 'IIT Palakkad: the emblem from the header banner of iitpkd.ac.in; Wikipedia has no logo',
  },
  '05f11g639': {
    url: 'https://thumb.wikimedia.org/wikipedia/en/thumb/e/e1/International_Institute_of_Information_Technology%2C_Hyderabad_logo.png/250px-International_Institute_of_Information_Technology%2C_Hyderabad_logo.png',
    filePage:
      'https://en.wikipedia.org/wiki/File:International_Institute_of_Information_Technology,_Hyderabad_logo.png',
    crop: [0.352, 0.168, 0.296, 0.366],
    reason: 'IIIT Hyderabad: the tree emblem cut from the Wikipedia wordmark',
  },
  '00qryer39': {
    url: 'https://thumb.wikimedia.org/wikipedia/en/thumb/b/b2/IIIT_Bhubaneswar_Logo.png/250px-IIIT_Bhubaneswar_Logo.png',
    filePage: 'https://en.wikipedia.org/wiki/File:IIIT_Bhubaneswar_Logo.png',
    reason: 'IIIT Bhubaneswar: the Wikipedia infobox logo; its ROR name has no city, so the search step cannot find it',
  },
  '04d4hxn32': {
    url: 'https://www.djsce.ac.in/images/djsce_logo.png',
    crop: [0.889, 0, 0.11, 1],
    reason: 'DJ Sanghvi: the college seal at the right of the djsce.ac.in header; the left mark is the SVKM trust',
  },
  '01k8vtd75': {
    url: 'https://thumb.wikimedia.org/wikipedia/ar/thumb/5/5e/%D8%B4%D8%B9%D8%A7%D8%B1_%D8%AC%D8%A7%D9%85%D8%B9%D8%A9_%D8%A7%D9%84%D9%85%D9%86%D8%B5%D9%88%D8%B1%D8%A9.png/250px-%D8%B4%D8%B9%D8%A7%D8%B1_%D8%AC%D8%A7%D9%85%D8%B9%D8%A9_%D8%A7%D9%84%D9%85%D9%86%D8%B5%D9%88%D8%B1%D8%A9.png',
    filePage:
      'https://ar.wikipedia.org/wiki/%D9%85%D9%84%D9%81:%D8%B4%D8%B9%D8%A7%D8%B1_%D8%AC%D8%A7%D9%85%D8%B9%D8%A9_%D8%A7%D9%84%D9%85%D9%86%D8%B5%D9%88%D8%B1%D8%A9.png',
    reason: 'Mansoura University: the logo of the Arabic Wikipedia article; the English article shows a photo',
  },
  '00wdq3744': {
    url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f0/TIET_New_Mark.png/500px-TIET_New_Mark.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:TIET_New_Mark.png',
    crop: [0.428, 0.01, 0.146, 0.5],
    reason: 'Thapar: the "ti" mark above the name in the Commons file TIET New Mark',
  },
  '001ws2a36': {
    url: 'https://www.nits.ac.in/images/logo-small.png',
    reason: 'NIT Silchar: the emblem in the header of nits.ac.in',
  },
  '04dbch786': {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/58/Yandex_icon.svg/500px-Yandex_icon.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Yandex_icon.svg',
    crop: [0, 0, 1, 1],
    reason: 'Yandex: the round mark; the wide name is unreadable at 20 px',
  },
  '04mv4n011': {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4a/Amazon_icon.svg/500px-Amazon_icon.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Amazon_icon.svg',
    crop: [0, 0, 1, 1],
    reason: 'Amazon: the "a" with the smile; the automatic cut of the wide name left only its last letter',
  },
  '059tvcg64': {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7b/Adobe_Systems_logo_and_wordmark.svg/500px-Adobe_Systems_logo_and_wordmark.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Adobe_Systems_logo_and_wordmark.svg',
    crop: [0, 0, 1, 0.62],
    reason: 'Adobe: the red "A" above the name',
  },
  Q4035313: {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6b/Booking.com_Icon_2022.svg/500px-Booking.com_Icon_2022.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Booking.com_Icon_2022.svg',
    crop: [0, 0, 1, 1],
    reason: 'Booking.com: the square mark',
  },
  Q1885456: {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f3/VK_Compact_Logo_%282021-present%29.svg/500px-VK_Compact_Logo_%282021-present%29.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:VK_Compact_Logo_(2021-present).svg',
    crop: [0, 0, 1, 1],
    reason: 'VK: the square mark',
  },
  '059hsda18': {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fa/Apple_logo_black.svg/500px-Apple_logo_black.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Apple_logo_black.svg',
    crop: [0, 0, 1, 1],
    reason: 'Apple: the mark',
  },
  Q173395: {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/08/Cisco_logo_blue_2016.svg/500px-Cisco_logo_blue_2016.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Cisco_logo_blue_2016.svg',
    crop: [0, 0, 1, 1],
    reason: 'Cisco: the whole logo, without the automatic cut',
  },
  Q780442: {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/79/Uber_App_Icon.svg/500px-Uber_App_Icon.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Uber_App_Icon.svg',
    crop: [0, 0, 1, 1],
    reason: 'Uber: the square mark; the wide name is unreadable at 20 px',
  },
  '01ek73717': {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/85/Intel_logo_2023.svg/500px-Intel_logo_2023.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Intel_logo_2023.svg',
    crop: [0, 0, 1, 1],
    reason: 'Intel: the whole name, without the automatic cut',
  },
  Q483959: {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0e/PayPal_2024_%28Icon%29.svg/500px-PayPal_2024_%28Icon%29.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:PayPal_2024_(Icon).svg',
    crop: [0, 0, 1, 1],
    reason: 'PayPal: the double "P"',
  },
  '057315g56': {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f9/Salesforce.com_logo.svg/500px-Salesforce.com_logo.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Salesforce.com_logo.svg',
    crop: [0, 0, 1, 1],
    reason: 'Salesforce: the cloud',
  },
  '03tarb191': {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2f/Akamai-2025.svg/500px-Akamai-2025.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Akamai-2025.svg',
    crop: [0, 0, 1, 1],
    reason: 'Akamai: the whole logo, without the automatic cut',
  },
  '01b9n8m42': {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/29/Tcs-logo-1.svg/500px-Tcs-logo-1.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Tcs-logo-1.svg',
    crop: [0.08, 0.15, 0.345, 0.7],
    reason: 'TCS: the three letters, without the full name beside them',
  },
  '03bs18y54': {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/95/Infosys_logo.svg/500px-Infosys_logo.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Infosys_logo.svg',
    crop: [0, 0, 1, 1],
    reason: 'Infosys: the whole name, without the automatic cut',
  },
  '013g16z83': {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cd/Accenture.svg/500px-Accenture.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Accenture.svg',
    crop: [0.56, 0, 0.14, 0.42],
    reason: 'Accenture: the ">" above the name',
  },
  '01x51st25': {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/43/Cognizant_logo_2022.svg/500px-Cognizant_logo_2022.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Cognizant_logo_2022.svg',
    crop: [0, 0, 0.215, 1],
    reason: 'Cognizant: the mark at the left of the name',
  },
  '03qx9tc91': {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9d/Capgemini_201x_logo.svg/500px-Capgemini_201x_logo.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Capgemini_201x_logo.svg',
    crop: [0.81, 0, 0.19, 0.75],
    reason: 'Capgemini: the spade at the right of the name',
  },
  '001ccf545': {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a0/Wipro_Primary_Logo_Color_RGB.svg/500px-Wipro_Primary_Logo_Color_RGB.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Wipro_Primary_Logo_Color_RGB.svg',
    crop: [0, 0, 1, 1],
    reason: 'Wipro: the whole logo',
  },
  Q4457878: {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/17/T-Bank_RU_logo.svg/500px-T-Bank_RU_logo.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:T-Bank_RU_logo.svg',
    crop: [0, 0, 0.32, 1],
    reason: 'T-Bank: the shield at the left of the name',
  },
  Q97358429: {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/bd/Jump_Trading_logo.svg/500px-Jump_Trading_logo.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Jump_Trading_logo.svg',
    crop: [0.2, 0, 0.6, 0.68],
    reason: 'Jump Trading: the round mark above the name',
  },
  Q205012: {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9b/Sberbank_Logo_2020.svg/500px-Sberbank_Logo_2020.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Sberbank_Logo_2020.svg',
    crop: [0, 0, 0.17, 1],
    reason: 'Sberbank: the round mark at the left of the name',
  },
  Q1381966: {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e5/Flipkart_logo_%282026%29.svg/500px-Flipkart_logo_%282026%29.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Flipkart_logo_(2026).svg',
    crop: [0.66, 0.3, 0.25, 0.4],
    reason: 'Flipkart: the bag at the right of the name',
  },
  Q552581: {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/59/SAP_2011_logo.svg/500px-SAP_2011_logo.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:SAP_2011_logo.svg',
    crop: [0, 0, 1, 1],
    reason: 'SAP: the whole logo, without the automatic cut',
  },
  Q30324297: {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/71/PhonePe_Logo.svg/500px-PhonePe_Logo.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:PhonePe_Logo.svg',
    crop: [0, 0, 0.285, 1],
    reason: 'PhonePe: the round mark at the left of the name',
  },
  Q4034642: {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a1/Avito_logo.svg/500px-Avito_logo.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Avito_logo.svg',
    crop: [0, 0, 0.28, 1],
    reason: 'Avito: the four dots at the left of the name',
  },
  '04chrp450': {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/41/Nagoya_University_logo%2C_type_1.svg/500px-Nagoya_University_logo%2C_type_1.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Nagoya_University_logo,_type_1.svg',
    crop: [0, 0, 0.37, 1],
    reason: 'Nagoya University: the mark at the left of the name',
  },
  '00p4k0j84': {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4f/Kyushu_University_logo%2C_type_D.svg/500px-Kyushu_University_logo%2C_type_D.svg.png',
    filePage: 'https://commons.wikimedia.org/wiki/File:Kyushu_University_logo,_type_D.svg',
    crop: [0, 0, 0.28, 1],
    reason: 'Kyushu University: the pine mark at the left of the name',
  },
  Q4393623: {
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a6/National_School_of_Physics_and_Math.jpg/500px-National_School_of_Physics_and_Math.jpg',
    filePage: 'https://commons.wikimedia.org/wiki/File:National_School_of_Physics_and_Math.jpg',
    reason: 'National School of Physics and Math: the free file in place of an icon of its site',
  },
};
