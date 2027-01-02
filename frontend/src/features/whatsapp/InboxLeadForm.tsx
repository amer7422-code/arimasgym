import { useState, type FormEvent } from "react";
import { apiRequest } from "../../api/client";
import { Button, TextField } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { messageFor } from "../leads/leadsShared";

// WA-010: whoever asks on WhatsApp becomes a lead with one name. The rest is written on the leads page.
type Props = {
  branchId: string;
  phone: string;
  name: string;
  isArabic: boolean;
  onClose: () => void;
  onSaved: () => void;
};

export default function InboxLeadForm({
  branchId,
  phone,
  name,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [fullName, setFullName] = useState(name);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const short = fullName.trim().length < 2;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setChecked(true);
    if (short) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest("/leads", {
        method: "POST",
        body: {
          branchId,
          fullName: fullName.trim(),
          phone,
          source: p("واتساب", "WhatsApp"),
        },
      });
      onSaved();
    } catch (reason) {
      setError(
        messageFor(
          reason,
          p("تعذرت إضافة العميل المحتمل.", "Could not add the lead."),
        ),
      );
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("إضافة عميل محتمل", "Add as a lead")}
    >
      <form className="space-y-4" noValidate onSubmit={(e) => void save(e)}>
        {error && <InlineAlert message={error} />}
        <TextField
          error={
            checked && short ? p("اكتب الاسم.", "Write the name.") : undefined
          }
          helpText={p(
            "يُضاف برقمه ومصدره «واتساب» إلى العملاء المحتملين.",
            'Added to the leads with their number and "WhatsApp" as the source.',
          )}
          label={p("الاسم", "Name")}
          maxLength={120}
          onChange={(event) => setFullName(event.target.value)}
          required
          value={fullName}
        />
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("إضافة", "Add")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
