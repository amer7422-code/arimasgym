import { deflateSync } from 'node:zlib';
import QRCode from 'qrcode';
import { INVITE_CODE_PATTERN } from '../members/referrals';

// WA-006: the member's code card sent with the welcome message. The member's code is the membership number the
// app gives every member automatically when they are registered (members.member_no); it is the code reception
// scans and the {barcode} value in templates. The card draws that same number twice: as a QR code on top and as a
// Code 128 line barcode under it, so either kind of scanner reads it. Check-in already accepts the number, so no
// new way in is opened. Nothing here is stored: the card is drawn when the message is sent.
export const MEMBER_CODE_PATTERN = /^[1-9][0-9]{0,8}$/;

// Code 128 symbols as module widths (bar, space, bar, space, bar, space), values 0 to 105, then the stop symbol.
export const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232',
];
export const CODE128_STOP = '2331112';
const START_B = 104;

// Code 128 set B: start, one symbol per character, the weighted checksum, stop. Returns module widths.
export function code128B(text: string): { values: number[]; widths: number[] } {
  const values = [START_B];
  for (const char of text) {
    const code = char.charCodeAt(0);
    if (code < 32 || code > 127) throw new Error('Code 128 set B takes printable ASCII only');
    values.push(code - 32);
  }
  const checksum = values.reduce((sum, value, index) => sum + value * (index === 0 ? 1 : index), 0) % 103;
  values.push(checksum);
  const patterns = [...values.map((value) => CODE128_PATTERNS[value] ?? ''), CODE128_STOP];
  return { values, widths: patterns.join('').split('').map(Number) };
}

// ---------- a small grayscale PNG writer (no image library needed) ----------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buffer) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

// pixels: one byte per pixel, 0 black and 255 white, row by row.
export function grayscalePng(width: number, height: number, pixels: Uint8Array): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 0; // grayscale
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width + 1)] = 0; // no filter
    Buffer.from(pixels.buffer, pixels.byteOffset + y * width, width).copy(raw, y * (width + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- the card ----------

const QR_SCALE = 10; // pixels per QR module
const QR_QUIET = 4; // modules of white around the QR code
const BAR_MODULE = 3; // pixels per Code 128 module
const BAR_QUIET = 10; // modules of white on each side of the barcode
const BAR_HEIGHT = 140;
const GAP = 30;
const MARGIN = 30;

export interface MemberCodeCard {
  png: Buffer;
  pixels: Uint8Array;
  width: number;
  height: number;
  qrLeft: number;
  qrTop: number;
  qrModules: number;
  barLeft: number;
  barTop: number;
}

export function memberCodeCard(code: string): MemberCodeCard {
  if (!MEMBER_CODE_PATTERN.test(code)) throw new Error('A member code is a membership number');
  return codeCard(code);
}

// REF-001: an invited friend's pass, drawn the same way from its INV- code.
export function inviteCodePng(code: string): Promise<Buffer> {
  try {
    if (!INVITE_CODE_PATTERN.test(code)) throw new Error('An invitation code looks like INV-ABCD2345');
    return Promise.resolve(codeCard(code).png);
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }
}

function codeCard(code: string): MemberCodeCard {
  const qr = QRCode.create(code, { errorCorrectionLevel: 'M' }).modules;
  const qrSize = (qr.size + QR_QUIET * 2) * QR_SCALE;
  const bars = code128B(code).widths;
  const barWidth = (bars.reduce((sum, width) => sum + width, 0) + BAR_QUIET * 2) * BAR_MODULE;
  const width = Math.max(qrSize, barWidth) + MARGIN * 2;
  const barTop = MARGIN + qrSize + GAP;
  const height = barTop + BAR_HEIGHT + MARGIN;
  const pixels = new Uint8Array(width * height).fill(255);
  const fill = (x0: number, y0: number, w: number, h: number) => {
    for (let y = y0; y < y0 + h; y += 1) pixels.fill(0, y * width + x0, y * width + x0 + w);
  };

  // QR modules start inside the quiet zone.
  const qrLeft = Math.floor((width - qrSize) / 2) + QR_QUIET * QR_SCALE;
  const qrTop = MARGIN + QR_QUIET * QR_SCALE;
  for (let row = 0; row < qr.size; row += 1) {
    for (let col = 0; col < qr.size; col += 1) {
      if (qr.get(row, col)) fill(qrLeft + col * QR_SCALE, qrTop + row * QR_SCALE, QR_SCALE, QR_SCALE);
    }
  }

  // Bars start after the quiet zone; even positions are bars, odd ones spaces.
  const barLeft = Math.floor((width - barWidth) / 2) + BAR_QUIET * BAR_MODULE;
  let x = barLeft;
  bars.forEach((modules, index) => {
    if (index % 2 === 0) fill(x, barTop, modules * BAR_MODULE, BAR_HEIGHT);
    x += modules * BAR_MODULE;
  });

  return { png: grayscalePng(width, height, pixels), pixels, width, height, qrLeft, qrTop, qrModules: qr.size, barLeft, barTop };
}

export function memberCodePng(code: string): Promise<Buffer> {
  try {
    return Promise.resolve(memberCodeCard(code).png);
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }
}

export const MEMBER_CODE_LAYOUT = { QR_SCALE, BAR_MODULE, BAR_HEIGHT } as const;
