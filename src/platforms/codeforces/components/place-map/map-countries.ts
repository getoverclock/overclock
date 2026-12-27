// Written by tools/maps/build.ts. Do not edit by hand.

/** The countries with a map file. */
export const MAP_COUNTRIES: ReadonlySet<string> = new Set(
  'AE AF AM AO AR AT AU AZ BA BD BE BG BH BO BR BY CA CH CL CN CO CR CU CY CZ DE DK DO DZ EE EG ES ET FI FR GB GE GH GR HK HR HU ID IE IL IN IR IS IT JO JP KE KG KP KR KW KZ LB LK LT LU LV LY MA MD MN MO MX MY NG NL NO NP NZ OM PE PH PK PL PS PT PY QA RO RS RU RW SA SD SE SG SI SK SV SY TH TJ TN TR TT TW UA US UY UZ VE VN ZA'.split(
    ' ',
  ),
);

/** Width by height of the cities of each country that has enough of them for a map of all: its band has that size before its file is read. */
export const BAND_ASPECTS: Readonly<Record<string, number>> = {
  BD: 0.76,
  BR: 0.77,
  CA: 3.64,
  CN: 1.23,
  CO: 0.43,
  DE: 0.79,
  EG: 0.52,
  FR: 1.19,
  GB: 0.64,
  ID: 2.26,
  IN: 0.85,
  IR: 1.44,
  IT: 0.94,
  JP: 0.88,
  KR: 0.77,
  MX: 1.6,
  RU: 2.46,
  SY: 0.86,
  US: 1.72,
  VN: 0.37,
};
