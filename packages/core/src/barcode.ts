/** Barcode helpers: validation and Open Food Facts image URLs. Pure, no I/O. */

/** True when `code` is a well-formed EAN-8, UPC-A, EAN-13 or GTIN-14 with a valid check digit. */
export function isValidBarcode(code: string): boolean {
  if (!/^\d+$/.test(code) || ![8, 12, 13, 14].includes(code.length)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop() as number;
  const sum = digits
    .reverse()
    .reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/**
 * Folder of a product on images.openfoodfacts.org.
 * Codes longer than 8 digits are left-padded to 13 and split 3/3/3/rest.
 */
export function offImageFolder(code: string): string {
  if (code.length <= 8) return code;
  const padded = code.padStart(13, '0');
  return [padded.slice(0, 3), padded.slice(3, 6), padded.slice(6, 9), padded.slice(9)].join('/');
}

export type ImageSize = 100 | 200 | 400 | 'full';

/** `beauty`: photos of cosmetics live on the sister site, with the same folders. */
export function offImageUrl(code: string, key: string, rev: number, size: ImageSize = 400, site: 'food' | 'beauty' = 'food'): string {
  const suffix = size === 'full' ? '' : `.${size}`;
  return `https://images.open${site}facts.org/images/products/${offImageFolder(code)}/${key}.${rev}${suffix}.jpg`;
}
