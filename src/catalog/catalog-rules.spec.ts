import { generateInStoreEan13, gs1CheckDigit, normalizeBarcode } from './barcodes';
import { decodeImage, MAX_IMAGE_BYTES } from './images';

describe('catalog barcode rules', () => {
  it('validates EAN-13 and UPC-A check digits and keeps leading zeros', () => {
    expect(normalizeBarcode('EAN13', ' 4006381333931 ')).toEqual({ ok: true, value: '4006381333931' });
    expect(normalizeBarcode('EAN13', '4006381333932')).toMatchObject({ ok: false });
    expect(normalizeBarcode('UPCA', '036000291452')).toEqual({ ok: true, value: '036000291452' });
    expect(normalizeBarcode('UPCA', '36000291452')).toMatchObject({ ok: false });
    expect(normalizeBarcode('EAN13', '40063813339A1')).toMatchObject({ ok: false });
  });

  it('keeps Code 128 case and QR payloads exactly as entered', () => {
    expect(normalizeBarcode('CODE128', '  Abc-123  ')).toEqual({ ok: true, value: 'Abc-123' });
    expect(normalizeBarcode('CODE128', 'كود')).toMatchObject({ ok: false });
    expect(normalizeBarcode('QR', '  https://x.example/a?b=1  ')).toEqual({ ok: true, value: '  https://x.example/a?b=1  ' });
    expect(normalizeBarcode('QR', '   ')).toMatchObject({ ok: false });
    expect(normalizeBarcode('QR', 'x'.repeat(513))).toMatchObject({ ok: false });
  });

  it('generates valid in-store EAN-13 values with prefix 2', () => {
    const digits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0];
    let i = 0;
    const value = generateInStoreEan13(() => digits[i++ % digits.length] ?? 0);
    expect(value).toMatch(/^2\d{12}$/);
    expect(value.slice(0, 12)).toBe('201234567890');
    expect(Number(value.at(-1))).toBe(gs1CheckDigit(value.slice(0, 12)));
    expect(normalizeBarcode('EAN13', generateInStoreEan13())).toMatchObject({ ok: true });
  });
});

describe('catalog image rules', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);

  it('accepts an image whose bytes match its declared type', () => {
    const result = decodeImage('image/png', png.toString('base64'));
    expect(result.ok).toBe(true);
    expect(decodeImage('image/jpeg', jpeg.toString('base64')).ok).toBe(true);
  });

  it('refuses mismatched types, other formats, bad base64 and oversized files', () => {
    expect(decodeImage('image/jpeg', png.toString('base64'))).toMatchObject({ ok: false });
    expect(decodeImage('image/gif', png.toString('base64'))).toMatchObject({ ok: false });
    expect(decodeImage('image/png', 'not base64!')).toMatchObject({ ok: false });
    const big = Buffer.concat([jpeg, Buffer.alloc(MAX_IMAGE_BYTES)]);
    expect(decodeImage('image/jpeg', big.toString('base64'))).toMatchObject({ ok: false });
  });
});
