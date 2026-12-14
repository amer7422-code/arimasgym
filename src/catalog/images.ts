// Product images arrive as base64 JSON (already resized in the browser) and are stored as bytes.

export const MAX_IMAGE_BYTES = 1_500_000;
export const MAX_IMAGES_PER_PRODUCT = 8;
export const IMAGE_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type ImageContentType = (typeof IMAGE_CONTENT_TYPES)[number];

export type ImageCheck = { ok: true; bytes: Buffer } | { ok: false; reason: string };

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

function hasSignature(bytes: Buffer, contentType: ImageContentType): boolean {
  if (contentType === 'image/jpeg') return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (contentType === 'image/png') {
    return bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  return bytes.length > 12 && bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP';
}

// The declared type must match the file's own signature, so a renamed file of another kind is refused.
export function decodeImage(contentType: string, dataBase64: string): ImageCheck {
  if (!(IMAGE_CONTENT_TYPES as readonly string[]).includes(contentType)) return { ok: false, reason: 'Image must be JPEG, PNG or WebP' };
  if (typeof dataBase64 !== 'string' || dataBase64.length === 0 || dataBase64.length % 4 !== 0 || !BASE64.test(dataBase64)) {
    return { ok: false, reason: 'Image data must be base64' };
  }
  if (dataBase64.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4) return { ok: false, reason: 'Image is larger than 1.5 MB' };
  const bytes = Buffer.from(dataBase64, 'base64');
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return { ok: false, reason: 'Image is larger than 1.5 MB' };
  if (!hasSignature(bytes, contentType as ImageContentType)) return { ok: false, reason: 'Image content does not match its declared type' };
  return { ok: true, bytes };
}
