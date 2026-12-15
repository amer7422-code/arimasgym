import QRCode from 'qrcode';

// WA-006: the member's number drawn as a QR code. Reception's scanner reads it as the number typed in, which the
// check-in screen already accepts, so no new entry path is opened. The number is printed nowhere else in the
// image; the welcome text beside it may also show it through {barcode}.
export const MEMBER_CODE_PATTERN = /^[1-9][0-9]{0,8}$/;

export function memberCodePng(code: string): Promise<Buffer> {
  if (!MEMBER_CODE_PATTERN.test(code)) return Promise.reject(new Error('A member code is a member number'));
  return QRCode.toBuffer(code, { type: 'png', errorCorrectionLevel: 'M', margin: 4, width: 480 });
}
