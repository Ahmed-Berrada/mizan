import { describe, expect, it } from 'vitest';
import { isValidBarcode, offImageFolder, offImageUrl } from './barcode';

describe('isValidBarcode', () => {
  it('accepts valid EAN-13, EAN-8 and UPC-A codes', () => {
    expect(isValidBarcode('3017620422003')).toBe(true); // Nutella 400 g
    expect(isValidBarcode('96385074')).toBe(true);
    expect(isValidBarcode('036000291452')).toBe(true);
  });

  it('rejects bad check digits, letters and odd lengths', () => {
    expect(isValidBarcode('3017620422004')).toBe(false);
    expect(isValidBarcode('30176204220a3')).toBe(false);
    expect(isValidBarcode('12345')).toBe(false);
  });
});

describe('offImageUrl', () => {
  it('splits long codes into 3/3/3/rest after padding to 13', () => {
    expect(offImageFolder('3017620422003')).toBe('301/762/042/2003');
    expect(offImageFolder('036000291452')).toBe('003/600/029/1452');
    expect(offImageFolder('96385074')).toBe('96385074');
  });

  it('builds sized and full-size URLs', () => {
    expect(offImageUrl('3017620422003', 'front_fr', 12)).toBe(
      'https://images.openfoodfacts.org/images/products/301/762/042/2003/front_fr.12.400.jpg',
    );
    expect(offImageUrl('96385074', 'front_en', 3, 'full')).toBe(
      'https://images.openfoodfacts.org/images/products/96385074/front_en.3.full.jpg',
    );
    expect(offImageUrl('3600551119922', 'front_fr', 3, 200, 'beauty')).toBe(
      'https://images.openbeautyfacts.org/images/products/360/055/111/9922/front_fr.3.200.jpg',
    );
  });
});
