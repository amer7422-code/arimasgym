// Club identity (the fourth colour style): the club's name, logo and two colours, turned into a full
// palette on this device by colour rules (no outside service). The palette is applied as CSS variables
// on the app's root element, so every screen picks it up.

export type ClubIdentity = {
  name: string;
  /** Small PNG data URL (at most LOGO_SIZE px), or null for no logo. */
  logo: string | null;
  primary: string;
  secondary: string;
};

export type ClubPalette = {
  primary: string;
  primaryDeep: string;
  primarySoft: string;
  onPrimary: string;
  secondary: string;
  secondarySoft: string;
  onSecondary: string;
  background: string;
};

export const LOGO_SIZE = 160;
/** The longest logo the server keeps (a data URL), matching its own limit. */
export const LOGO_MAX_CHARS = 80_000;
const STORAGE_KEY = 'arimas.club-identity.v1';

type IdentityStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Rgb = [number, number, number];

export function normalizeHex(value: string): string | null {
  const text = value.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(text)) return `#${text.split('').map((c) => c + c).join('')}`;
  if (/^[0-9a-f]{6}$/.test(text)) return `#${text}`;
  return null;
}

function hexToRgb(hex: string): Rgb {
  const value = normalizeHex(hex) ?? '#000000';
  return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as Rgb;
}

function rgbToHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, '0')).join('')}`;
}

/** Mixes `hex` with `other` (weight 0 = hex, 1 = other) in sRGB. */
export function mix(hex: string, other: string, weight: number): string {
  const [ar, ag, ab] = hexToRgb(hex);
  const [br, bg, bb] = hexToRgb(other);
  return rgbToHex([ar + (br - ar) * weight, ag + (bg - ag) * weight, ab + (bb - ab) * weight]);
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** White or near-black, whichever reads better on `background`. */
export function readableOn(background: string): string {
  return contrastRatio(background, '#ffffff') >= contrastRatio(background, '#0f172a') ? '#ffffff' : '#0f172a';
}

/** Darkens a colour until white text on it reaches `target` contrast (buttons, current page). */
function deepenForWhite(hex: string, target = 4.5): string {
  let colour = hex;
  for (let step = 0; step < 20 && contrastRatio(colour, '#ffffff') < target; step += 1) colour = mix(colour, '#000000', 0.08);
  return colour;
}

export function generateClubPalette(primaryInput: string, secondaryInput: string): ClubPalette {
  const primary = normalizeHex(primaryInput) ?? '#0f172a';
  const secondary = normalizeHex(secondaryInput) ?? primary;
  // Buttons and the current page carry white text, so a brand colour too light for it is deepened until it reads well.
  const buttonPrimary = deepenForWhite(primary);
  return {
    primary: buttonPrimary,
    primaryDeep: mix(buttonPrimary, '#000000', 0.28),
    primarySoft: mix(primary, '#ffffff', 0.88),
    onPrimary: readableOn(buttonPrimary),
    secondary,
    secondarySoft: mix(secondary, '#ffffff', 0.86),
    onSecondary: readableOn(secondary),
    background: mix(primary, '#f8fafc', 0.95),
  };
}

export function paletteCssVariables(palette: ClubPalette): Record<string, string> {
  return {
    '--club-primary': palette.primary,
    '--club-primary-deep': palette.primaryDeep,
    '--club-primary-soft': palette.primarySoft,
    '--club-on-primary': palette.onPrimary,
    '--club-secondary': palette.secondary,
    '--club-secondary-soft': palette.secondarySoft,
    '--club-on-secondary': palette.onSecondary,
    '--club-bg': palette.background,
  };
}

/** Picks up to `count` distinct, colourful shades from image pixels (RGBA bytes), most common first.
 * Near-white, near-black, grey and see-through pixels are skipped, as they are usually background. */
export function dominantColours(pixels: Uint8ClampedArray, count = 2): string[] {
  const buckets = new Map<string, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const r = pixels[i] ?? 0;
    const g = pixels[i + 1] ?? 0;
    const b = pixels[i + 2] ?? 0;
    const a = pixels[i + 3] ?? 0;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (a < 200 || max < 35 || min > 225 || max - min < 40) continue;
    const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
    const bucket = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    bucket.n += 1; bucket.r += r; bucket.g += g; bucket.b += b;
    buckets.set(key, bucket);
  }
  const ranked = [...buckets.values()].sort((x, y) => y.n - x.n).map((v) => rgbToHex([v.r / v.n, v.g / v.n, v.b / v.n]));
  const picked: string[] = [];
  for (const colour of ranked) {
    if (picked.every((other) => colourDistance(colour, other) > 90)) picked.push(colour);
    if (picked.length === count) break;
  }
  return picked;
}

function colourDistance(a: string, b: string): number {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

export function readClubIdentity(storage: Pick<IdentityStorage, 'getItem'>): ClubIdentity | null {
  try {
    const value = JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null') as Partial<ClubIdentity> | null;
    if (!value) return null;
    const primary = normalizeHex(String(value.primary ?? ''));
    const secondary = normalizeHex(String(value.secondary ?? ''));
    if (!primary || !secondary) return null;
    const logo = typeof value.logo === 'string' && value.logo.startsWith('data:image/') ? value.logo : null;
    return { name: String(value.name ?? '').slice(0, 60), logo, primary, secondary };
  } catch {
    return null;
  }
}

export function persistClubIdentity(identity: ClubIdentity | null, storage: IdentityStorage): void {
  if (identity) storage.setItem(STORAGE_KEY, JSON.stringify(identity));
  else storage.removeItem(STORAGE_KEY);
}

/** Reads a chosen image file, shrinks it to LOGO_SIZE and returns a PNG data URL plus its main colours. */
export async function prepareLogo(file: File): Promise<{ logo: string; colours: string[] }> {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('image'));
      element.src = url;
    });
    let colours: string[] | null = null;
    // The server keeps logos up to LOGO_MAX_CHARS; a busy picture is tried smaller, then as WebP.
    for (const size of [LOGO_SIZE, 112, 80]) {
      const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight, 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('canvas');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      colours ??= dominantColours(context.getImageData(0, 0, canvas.width, canvas.height).data);
      for (const encoded of [canvas.toDataURL('image/png'), canvas.toDataURL('image/webp', 0.85)]) {
        if (encoded.length <= LOGO_MAX_CHARS && /^data:image\/(png|webp);base64,/.test(encoded)) return { logo: encoded, colours };
      }
    }
    throw new Error('too large');
  } finally {
    URL.revokeObjectURL(url);
  }
}
