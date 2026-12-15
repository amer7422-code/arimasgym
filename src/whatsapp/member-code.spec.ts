import { crc32, inflateSync } from 'node:zlib';
import QRCode from 'qrcode';
import { CODE128_PATTERNS, CODE128_STOP, MEMBER_CODE_LAYOUT, code128B, memberCodeCard, memberCodePng } from './member-code';

function widthsOf(pattern: string): number[] {
  return pattern.split('').map(Number);
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

// Reads one PNG back: its size and its pixels, after checking every chunk's CRC through zlib's own crc32.
function readPng(png: Buffer): { width: number; height: number; pixels: Uint8Array } {
  expect(png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
  let offset = 8;
  let width = 0;
  let height = 0;
  const idat: Buffer[] = [];
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString('ascii');
    const data = png.subarray(offset + 8, offset + 8 + length);
    expect(png.readUInt32BE(offset + 8 + length)).toBe(crc32(png.subarray(offset + 4, offset + 8 + length)));
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      expect([data[8], data[9]]).toEqual([8, 0]);
    }
    if (type === 'IDAT') idat.push(data);
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    expect(raw[y * (width + 1)]).toBe(0);
    pixels.set(raw.subarray(y * (width + 1) + 1, (y + 1) * (width + 1)), y * width);
  }
  return { width, height, pixels };
}

describe('member code card (WA-006)', () => {
  it('has a well-formed Code 128 table: 106 distinct symbols of 11 modules with an even bar total, and a 13-module stop', () => {
    expect(CODE128_PATTERNS).toHaveLength(106);
    expect(new Set(CODE128_PATTERNS).size).toBe(106);
    for (const pattern of CODE128_PATTERNS) {
      const widths = widthsOf(pattern);
      expect(widths).toHaveLength(6);
      expect(sum(widths)).toBe(11);
      expect(((widths[0] ?? 0) + (widths[2] ?? 0) + (widths[4] ?? 0)) % 2).toBe(0);
    }
    expect(sum(widthsOf(CODE128_STOP))).toBe(13);
  });

  it('encodes set B with start, data, weighted checksum and stop', () => {
    expect(code128B('A').values).toEqual([104, 33, (104 + 33) % 103]);
    const { values, widths } = code128B('100245');
    // '1','0','0','2','4','5' are values 17,16,16,18,20,21.
    const checksum = (104 + 17 * 1 + 16 * 2 + 16 * 3 + 18 * 4 + 20 * 5 + 21 * 6) % 103;
    expect(values).toEqual([104, 17, 16, 16, 18, 20, 21, checksum]);
    expect(sum(widths)).toBe(values.length * 11 + 13);
    expect(() => code128B('é')).toThrow();
  });

  it('draws the same membership number as a QR code and as a Code 128 barcode in one PNG', async () => {
    const code = '100245';
    const card = memberCodeCard(code);
    const read = readPng(await memberCodePng(code));
    expect([read.width, read.height]).toEqual([card.width, card.height]);
    expect(Buffer.from(read.pixels).equals(Buffer.from(card.pixels))).toBe(true);

    // Every QR module in the picture matches the QR code of the number.
    const qr = QRCode.create(code, { errorCorrectionLevel: 'M' }).modules;
    expect(card.qrModules).toBe(qr.size);
    const { QR_SCALE, BAR_MODULE, BAR_HEIGHT } = MEMBER_CODE_LAYOUT;
    for (let row = 0; row < qr.size; row += 1) {
      for (let col = 0; col < qr.size; col += 1) {
        const pixel = read.pixels[(card.qrTop + row * QR_SCALE + 5) * read.width + card.qrLeft + col * QR_SCALE + 5];
        expect(pixel).toBe(qr.get(row, col) ? 0 : 255);
      }
    }

    // One row through the middle of the bars decodes back to the same symbols.
    const y = card.barTop + Math.floor(BAR_HEIGHT / 2);
    const runs: number[] = [];
    let x = card.barLeft;
    while (x < read.width) {
      const colour = read.pixels[y * read.width + x];
      let length = 0;
      while (x < read.width && read.pixels[y * read.width + x] === colour) {
        length += 1;
        x += 1;
      }
      runs.push(length / BAR_MODULE);
    }
    const modules = runs.slice(0, -1); // the last run is the white quiet zone
    const expected = code128B(code);
    expect(modules).toEqual(expected.widths);
    const symbols: number[] = [];
    for (let i = 0; i + 6 <= modules.length - 7; i += 6) symbols.push(CODE128_PATTERNS.indexOf(modules.slice(i, i + 6).join('')));
    expect(symbols).toEqual(expected.values);
    expect(modules.slice(-7).join('')).toBe(CODE128_STOP);
  });

  it('takes only a membership number', async () => {
    await expect(memberCodePng('0123')).rejects.toThrow();
    await expect(memberCodePng('12a')).rejects.toThrow();
    await expect(memberCodePng('1234567890')).rejects.toThrow();
  });
});
