import { apiRequest } from "../../api/client";
import Modal from "../../shared/ui/Modal";
import ContactForm from "./ContactForm";

// FOLLOW-UP-01: a contact with a member: the one a follow-up planned, or one that nobody had planned.

type Props<Saved> = {
  isArabic: boolean;
  member: { id: string; name: string; phone: string | null };
  /** The open follow-up it closes. Left out for a contact that nobody had planned. */
  followUp?: {
    id: string;
    channel: string;
    step?: { templateId: string | null } | null;
  };
  inSteps?: boolean;
  onSaved: (saved: Saved) => void;
  onClose: () => void;
};

export default function MemberContactDialog<Saved>({
  isArabic,
  member,
  followUp,
  inSteps = false,
  onSaved,
  onClose,
}: Props<Saved>) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return (
    // Its own box, so that the space between the parts of a page never moves the window.
    <div className="contents">
      <Modal
        closeLabel={p("إغلاق", "Close")}
        onClose={onClose}
        title={p(`تواصل مع ${member.name}`, `Contact ${member.name}`)}
      >
        <ContactForm
          inSteps={inSteps}
          isArabic={isArabic}
          mayBeEmpty={followUp !== undefined}
          onCancel={onClose}
          onSave={async ({ channel, result, note, next }) => {
            const shared = {
              ...(result ? { result } : {}),
              ...(next ? { nextDueAt: next } : {}),
            };
            onSaved(
              followUp
                ? await apiRequest<Saved>(
                    `/member-follow-ups/${encodeURIComponent(followUp.id)}`,
                    {
                      method: "PATCH",
                      body: {
                        status: "DONE",
                        ...(channel ? { channel } : {}),
                        ...(note ? { outcome: note } : {}),
                        ...shared,
                      },
                    },
                  )
                : await apiRequest<Saved>(
                    `/members/${encodeURIComponent(member.id)}/contacts`,
                    {
                      method: "POST",
                      body: {
                        channel: channel ?? "CALL",
                        ...(note ? { note } : {}),
                        ...shared,
                      },
                    },
                  ),
            );
          }}
          person={member.name}
          phone={member.phone}
          planned={
            followUp
              ? {
                  channel: followUp.channel,
                  templateId: followUp.step?.templateId,
                }
              : undefined
          }
        />
      </Modal>
    </div>
  );
}
