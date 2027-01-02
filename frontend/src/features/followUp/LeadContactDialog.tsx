import { useState } from "react";
import { apiRequest } from "../../api/client";
import Modal from "../../shared/ui/Modal";
import ContactForm from "./ContactForm";
import PersonSteps from "./PersonSteps";
import type { Run, Situation } from "./followUpShared";

// FOLLOW-UP-01: a contact with a lead, from the list, the stages or the calendar.

type Props = {
  isArabic: boolean;
  branchId: string;
  lead: { id: string; fullName: string; phone: string; status: string };
  onSaved: () => void;
  /** The steps were started or stopped, so the lead's next follow-up moved. */
  onChanged: () => void;
  onClose: () => void;
};

const SITUATION: Record<string, Situation> = {
  NEW: "NEW_LEAD",
  CONTACTED: "NO_ANSWER",
  TRIAL: "TRIAL",
};

export default function LeadContactDialog({
  isArabic,
  branchId,
  lead,
  onSaved,
  onChanged,
  onClose,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [run, setRun] = useState<Run | null>(null);
  return (
    // Its own box, so that the space between the parts of a page never moves the window.
    <div className="contents">
      <Modal
        closeLabel={p("إغلاق", "Close")}
        onClose={onClose}
        title={p(`تواصل مع ${lead.fullName}`, `Contact ${lead.fullName}`)}
      >
        <div className="space-y-5">
          <PersonSteps
            branchId={branchId}
            isArabic={isArabic}
            onChanged={onChanged}
            onRun={setRun}
            person={{ kind: "LEAD", id: lead.id, name: lead.fullName }}
          />
          <ContactForm
            inSteps={run !== null}
            isArabic={isArabic}
            onCancel={onClose}
            onSave={async ({ next, ...contact }) => {
              await apiRequest(`/leads/${lead.id}/follow-ups`, {
                method: "POST",
                body: { ...contact, ...(next ? { nextFollowUpAt: next } : {}) },
              });
              onSaved();
            }}
            person={lead.fullName}
            phone={lead.phone}
            planned={run ?? undefined}
            situation={SITUATION[lead.status]}
          />
        </div>
      </Modal>
    </div>
  );
}
