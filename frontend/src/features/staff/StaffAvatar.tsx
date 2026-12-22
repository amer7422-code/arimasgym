import { useEffect, useState } from 'react';
import { UserRound } from '../../shared/ui/solidGlyphs';
import { apiRequest } from '../../api/client';

// HR-STAFF-02: a staff member's photo in the staff list. Photos are loaded one by one, only for staff who have one,
// and kept for the page's lifetime; `version` changes after the photo is replaced.
const cache = new Map<string, string>();

type Props = { userId: string; hasPhoto: boolean; name: string; version?: number; size?: 'sm' | 'lg' };

export default function StaffAvatar({ userId, hasPhoto, name, version = 0, size = 'sm' }: Props) {
  const key = `${userId}:${version}`;
  const [image, setImage] = useState<string | null>(() => cache.get(key) ?? null);

  useEffect(() => {
    if (!hasPhoto) { setImage(null); return; }
    const cached = cache.get(key);
    if (cached) { setImage(cached); return; }
    let alive = true;
    apiRequest<{ image: string }>(`/staff/${userId}/photo`)
      .then((photo) => { cache.set(key, photo.image); if (alive) setImage(photo.image); })
      .catch(() => { if (alive) setImage(null); });
    return () => { alive = false; };
  }, [hasPhoto, key, userId]);

  const box = size === 'lg' ? 'h-20 w-20' : 'h-10 w-10';
  if (image) return <img alt={name} className={`${box} shrink-0 rounded-xl object-cover`} src={image} />;
  return <span aria-hidden="true" className={`${box} flex shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400`}><UserRound className="h-5 w-5" /></span>;
}
