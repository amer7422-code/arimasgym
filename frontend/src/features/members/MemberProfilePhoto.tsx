import { Monogram } from '../../shared/ui/Shapes';
import { useEffect, useState } from 'react';
import { LoaderCircle, X } from 'lucide-react';
import { UserRound, Camera } from '../../shared/ui/solidGlyphs';
import { ApiError, apiRequest } from '../../api/client';
import MemberPhotoPicker from './MemberPhotoPicker';

// MEM-ADD-004: the member photo on the profile. Anyone who can open the member sees it; staff with member.write can
// add, change or remove it. The picture is fetched on its own so the member list and profile stay light.

type Props = { isArabic: boolean; memberId: string; name: string; hasPhoto: boolean; canWrite: boolean };

export default function MemberProfilePhoto({ isArabic, memberId, name, hasPhoto, canWrite }: Props) {
  const t = text(isArabic);
  const [image, setImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setImage(null);
    setEditing(false);
    setError(null);
    if (!hasPhoto) return;
    let cancelled = false;
    setLoading(true);
    apiRequest<{ image: string }>(`/members/${memberId}/photo`)
      .then((photo) => { if (!cancelled) setImage(photo.image); })
      .catch(() => { if (!cancelled) setImage(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [memberId, hasPhoto]);

  async function change(photo: string) {
    setSaving(true);
    setError(null);
    try {
      if (photo) {
        const saved = await apiRequest<{ image: string }>(`/members/${memberId}/photo`, { method: 'PUT', body: { image: photo } });
        setImage(saved.image);
      } else {
        await apiRequest(`/members/${memberId}/photo`, { method: 'DELETE' });
        setImage(null);
      }
      setEditing(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.failed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-50">
          {loading ? <LoaderCircle className="h-5 w-5 animate-spin text-slate-400" /> : image ? <img alt={t.photo} className="h-full w-full object-cover" src={image} /> : <><Monogram id={memberId} name={name} size="lg" /><UserRound aria-hidden="true" className="monogram-off h-8 w-8 text-slate-300" /></>}
        </div>
        {canWrite && (
          <button className="inline-flex items-center rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold" onClick={() => setEditing((v) => !v)} type="button">
            {editing ? <X className="me-1 h-4 w-4" /> : <Camera className="me-1 h-4 w-4" />}{editing ? t.close : image ? t.change : t.add}
          </button>
        )}
      </div>
      {editing && <MemberPhotoPicker busy={saving} isArabic={isArabic} onChange={(photo) => void change(photo)} value={image ?? ''} />}
      {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}
    </div>
  );
}

function text(ar: boolean) {
  const pick = (a: string, e: string) => (ar ? a : e);
  return {
    photo: pick('صورة العضو', 'Member photo'),
    add: pick('إضافة صورة', 'Add photo'),
    change: pick('تغيير الصورة', 'Change photo'),
    close: pick('إغلاق', 'Close'),
    failed: pick('تعذر حفظ الصورة.', 'Could not save the photo.'),
  };
}
