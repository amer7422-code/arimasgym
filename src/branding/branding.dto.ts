import { Transform } from 'class-transformer';
import { IsISO8601, IsIn, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

export const ACCENT_MODES = ['current', 'functional', 'liquid', 'club'] as const;
export type ClubAccentMode = (typeof ACCENT_MODES)[number];

// The logo is a small image the browser has already shrunk (about 160 px). Only raster images are taken,
// so the logo can never carry a script; the length keeps the row small.
export const LOGO_PATTERN = /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
export const LOGO_MAX_LENGTH = 80_000;
export const HEX_COLOUR = /^#[0-9a-f]{6}$/;

const trimOrNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};
const lowerOrNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

// PUT replaces the whole branding. A null field clears it.
export class UpdateBrandingDto {
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(60)
  clubName?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(LOGO_MAX_LENGTH)
  @Matches(LOGO_PATTERN, { message: 'logo must be a PNG, WebP or JPEG data URL' })
  logo?: string | null;

  @IsOptional()
  @Transform(lowerOrNull)
  @ValidateIf((_, value) => value !== null)
  @Matches(HEX_COLOUR, { message: 'primaryColor must be a colour like #2c888b' })
  primaryColor?: string | null;

  @IsOptional()
  @Transform(lowerOrNull)
  @ValidateIf((_, value) => value !== null)
  @Matches(HEX_COLOUR, { message: 'secondaryColor must be a colour like #f53433' })
  secondaryColor?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsIn(ACCENT_MODES)
  accentMode?: ClubAccentMode | null;

  // The updatedAt the editor last read (null when nothing was saved yet). When it no longer matches, another
  // device saved in between, and the save is refused rather than writing over the newer branding.
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsISO8601({ strict: true })
  expectedUpdatedAt?: string | null;
}

export interface BrandingResponse {
  /** The club identity, or null until the owner saves two colours. */
  identity: { name: string; logo: string | null; primary: string; secondary: string } | null;
  /** The colour style for every staff member, or null until one is chosen (each person then keeps their own). */
  accentMode: ClubAccentMode | null;
  updatedAt: string | null;
}
