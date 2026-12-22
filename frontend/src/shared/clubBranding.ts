import { apiRequest } from '../api/client';
import { DEFAULT_ACCENT_MODE, type AccentMode } from './accentPreference';
import type { ClubIdentity } from './clubIdentity';
import { readClubIdentity } from './clubIdentity';

/** The club's branding as the server keeps it: one for the whole organization, the same on every device. */
export type ClubBranding = {
  identity: ClubIdentity | null;
  /** The colour style for every staff member; null until one is chosen, and each person keeps their own. */
  accentMode: AccentMode | null;
  /** When the server copy was last saved; sent back with a save so a newer copy is never written over. */
  updatedAt: string | null;
};

type BrandingResponse = ClubBranding;
type BrandingStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const ACCENT_MODES: readonly AccentMode[] = ['current', 'functional', 'liquid', 'club'];
// A copy of what the server last said, so the sidebar shows the club name before the request returns.
// The server stays the source: the copy is replaced on every load.
const CACHE_KEY = 'arimas.club-branding.v1';

export const EMPTY_BRANDING: ClubBranding = { identity: null, accentMode: null, updatedAt: null };

function cleanBranding(value: Partial<ClubBranding> | null | undefined): ClubBranding {
  const identity = value?.identity ? readClubIdentity({ getItem: () => JSON.stringify(value.identity) }) : null;
  const accentMode = ACCENT_MODES.find((mode) => mode === value?.accentMode) ?? null;
  const updatedAt = typeof value?.updatedAt === 'string' ? value.updatedAt : null;
  return { identity, accentMode: accentMode === 'club' && !identity ? null : accentMode, updatedAt };
}

export function readBrandingCache(storage: Pick<BrandingStorage, 'getItem'>): ClubBranding {
  try {
    return cleanBranding(JSON.parse(storage.getItem(CACHE_KEY) ?? 'null') as Partial<ClubBranding> | null);
  } catch {
    return EMPTY_BRANDING;
  }
}

export function writeBrandingCache(branding: ClubBranding, storage: BrandingStorage): void {
  try {
    if (!branding.identity && !branding.accentMode && !branding.updatedAt) storage.removeItem(CACHE_KEY);
    else storage.setItem(CACHE_KEY, JSON.stringify(branding));
  } catch {
    // A full or blocked storage only costs the early paint; the server copy still applies.
  }
}

export async function fetchBranding(): Promise<ClubBranding> {
  return cleanBranding(await apiRequest<BrandingResponse>('/settings/branding'));
}

/** Saves the whole branding (needs branding.manage) and returns what the server kept. next.updatedAt is the copy the
 * editor read: the server refuses with 409 when another device saved since. */
export async function saveBranding(next: ClubBranding): Promise<ClubBranding> {
  const accentMode = next.accentMode === 'club' && !next.identity ? DEFAULT_ACCENT_MODE : next.accentMode;
  const saved = await apiRequest<BrandingResponse>('/settings/branding', {
    method: 'PUT',
    body: {
      clubName: next.identity?.name ?? null,
      logo: next.identity?.logo ?? null,
      primaryColor: next.identity?.primary ?? null,
      secondaryColor: next.identity?.secondary ?? null,
      accentMode,
      expectedUpdatedAt: next.updatedAt,
    },
  });
  return cleanBranding(saved);
}
