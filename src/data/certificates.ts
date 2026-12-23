// The thumbnail and full scan keep the same framing, including landscape SAA.
function scan<Code extends string>(code: Code, w: number, h: number) {
  const key = code.toLowerCase() as Lowercase<Code>;
  return {
    key, code, w, h,
    thumbnail: `/certificates/${key}-thumb.webp`,
    url: `/certificates/${key}.webp`,
  };
}

export const PRODUCT_CERTIFICATES = [
  scan('CE', 1280, 1824),
  scan('ROHS', 1312, 1792),
  scan('IP44', 1344, 1888),
  scan('UKCA', 1312, 1792),
  scan('CB', 1280, 1760),
  scan('SAA', 1888, 1344),
];

// The supplied "CCC&ISO9001" scan is an ISO 9001 registration for 2019–2022.
// The accompanying text covers CCC separately.
export const SUPPLIER_DOCUMENTS = [
  scan('BSCI', 1344, 1792),
  scan('ISO9001', 1280, 1824),
];

export type Certificate = (typeof PRODUCT_CERTIFICATES | typeof SUPPLIER_DOCUMENTS)[number];
