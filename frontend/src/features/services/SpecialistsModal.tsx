import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import Modal from '../../shared/ui/Modal';
import { InlineAlert, LoadingState } from '../../shared/ui/Primitives';
import { errorText, type Service } from './servicesShared';

// SRV-02: who gives a service. With nobody ticked, anyone working at the branch can be chosen on a booking.
type Editor = { serviceId: string; userIds: string[]; candidates: { id: string; fullName: string | null }[] };

export default function SpecialistsModal({ isArabic, service, onClose, onSaved }: { isArabic: boolean; service: Service; onClose: () => void; onSaved: (message: string) => void }) {
  const pick = (ar: string, en: string) => (isArabic ? ar : en);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<Editor>(`/services/${service.id}/specialist-ids`)
      .then((loaded) => { setEditor(loaded); setChosen(new Set(loaded.userIds)); })
      .catch((reason) => setError(errorText(reason, pick('تعذر تحميل الموظفين.', 'Could not load staff.'))));
  }, [service.id]);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/services/${service.id}/specialists`, { method: 'PUT', body: { userIds: [...chosen] } });
      onSaved(pick('حُفظ الأخصائيون.', 'Specialists saved.'));
    } catch (reason) {
      setError(errorText(reason, pick('تعذر الحفظ.', 'Could not save.')));
    } finally {
      setBusy(false);
    }
  }

  const toggle = (id: string, on: boolean) => setChosen((current) => {
    const next = new Set(current);
    if (on) next.add(id); else next.delete(id);
    return next;
  });

  return (
    <Modal closeLabel={pick('إغلاق', 'Close')} onClose={onClose} title={pick(`أخصائيو ${service.name}`, `${service.name} specialists`)}>
      <div className="grid gap-4">
        <p className="text-sm text-slate-600">{pick('بدون اختيار أحد، يمكن اختيار أي موظف يعمل في الفرع عند الحجز.', 'With nobody ticked, anyone working at the branch can be chosen on a booking.')}</p>
        {!editor ? (error ? null : <LoadingState label={pick('جارٍ التحميل', 'Loading')} />) : editor.candidates.length === 0 ? (
          <p className="text-sm text-slate-500">{pick('لا يوجد موظفون نشطون.', 'There is no active staff.')}</p>
        ) : (
          <ul className="grid max-h-80 gap-1 overflow-y-auto">
            {editor.candidates.map((u) => (
              <li key={u.id}>
                <label className="flex items-center gap-2 rounded-xl p-2 text-sm hover:bg-slate-50">
                  <input checked={chosen.has(u.id)} onChange={(e) => toggle(u.id, e.target.checked)} type="checkbox" />
                  {u.fullName ?? u.id.slice(0, 8)}
                </label>
              </li>
            ))}
          </ul>
        )}
        {error && <InlineAlert message={error} />}
        <div className="flex justify-end gap-2">
          <button className="secondary-button" onClick={onClose} type="button">{pick('رجوع', 'Back')}</button>
          <button className="primary-button" disabled={busy || !editor} onClick={() => void save()} type="button">{pick('حفظ', 'Save')}</button>
        </div>
      </div>
    </Modal>
  );
}
