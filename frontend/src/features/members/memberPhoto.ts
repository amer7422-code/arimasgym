// MEM-ADD-004: the member photo is kept as a small data URL. The screen shrinks the picture before it is sent, so
// the server only ever stores a few dozen kilobytes per member.

export const PHOTO_MAX_CHARS = 120_000;
export const PHOTO_MAX_SIDE = 480;
export const PHOTO_SOURCE_MAX_BYTES = 10 * 1024 * 1024;
const PHOTO_PATTERN = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function isStorablePhoto(value: string): boolean {
  return value.length <= PHOTO_MAX_CHARS && PHOTO_PATTERN.test(value);
}

// The size the picture is drawn at: its longest side brought down to `max`, never enlarged.
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 };
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export type PhotoProblem = 'notImage' | 'tooLarge' | 'unreadable';

export function sourceProblem(file: { type: string; size: number }): PhotoProblem | null {
  if (!file.type.startsWith('image/')) return 'notImage';
  if (file.size > PHOTO_SOURCE_MAX_BYTES) return 'tooLarge';
  return null;
}

// Draws the source on a canvas and lowers the JPEG quality, then the size, until the data URL fits.
export function shrinkToDataUrl(source: CanvasImageSource, width: number, height: number): string | null {
  for (const side of [PHOTO_MAX_SIDE, 360, 240]) {
    const size = fitWithin(width, height, side);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.drawImage(source, 0, 0, size.width, size.height);
    for (const quality of [0.85, 0.7, 0.55]) {
      const url = canvas.toDataURL('image/jpeg', quality);
      if (isStorablePhoto(url)) return url;
    }
  }
  return null;
}

export function fileToPhoto(file: File): Promise<string> {
  const problem = sourceProblem(file);
  if (problem) return Promise.reject(new Error(problem));
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const result = shrinkToDataUrl(img, img.naturalWidth, img.naturalHeight);
      URL.revokeObjectURL(url);
      if (result) resolve(result);
      else reject(new Error('unreadable'));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('unreadable'));
    };
    img.src = url;
  });
}
