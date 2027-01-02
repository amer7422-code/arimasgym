import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { AppIcon } from "../../shared/ui/AppIcon";
import {
  Button,
  SelectField,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { SettingToggleRow } from "../../shared/ui/SettingToggleRow";
import { notify } from "../../shared/ui/Toast";
import { accountingError } from "../accounting/accountingShared";
import { query } from "../hr/hrShared";
import InvoicePaper from "../invoices/InvoicePaper";
import type { InvoiceDetail, InvoiceTemplate } from "../invoices/invoiceShared";

// FIN-PAGES-01: Settings → Finance → Printed invoice (invoice.template.manage). Per branch: the paper, its language, the numbers and
// words on it and what it shows. The example beside it is drawn by the same part that prints, from a made-up invoice.

type Props = { isArabic: boolean };
type Switch = {
  key:
    | "showLogo"
    | "showAddress"
    | "showPhone"
    | "showMemberPhone"
    | "showDiscount"
    | "showPayments"
    | "showBalance";
  label: string;
  description: string;
};

/** Made up, so no member's data shows on a settings page. */
function example(isArabic: boolean, currency: string): InvoiceDetail {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  return {
    id: "example",
    invoiceNo: "INV-0000",
    issueDate: "2027-01-01",
    status: "ISSUED",
    currency,
    subtotal: "12500.00",
    discountTotal: "500.00",
    taxTotal: "0.00",
    total: "12000.00",
    allocated: "10000.00",
    credited: "0.00",
    outstanding: "2000.00",
    member: {
      memberNo: 1000,
      fullName: p("عضو للتجربة", "Example member"),
      phone: "000 000 0000",
    },
    branch: { name: "", code: "" },
    lines: [
      {
        lineNo: 1,
        description: p("اشتراك شهري", "Monthly package"),
        quantity: 1,
        unitPrice: "10000.00",
        discount: "500.00",
        lineTotal: "9500.00",
      },
      {
        lineNo: 2,
        description: p("مياه", "Water"),
        quantity: 2,
        unitPrice: "1250.00",
        discount: "0.00",
        lineTotal: "2500.00",
      },
    ],
    allocations: [
      {
        receiptNo: "RCT-0000",
        method: "CASH",
        paidAt: "2027-01-01T10:00:00.000Z",
        amount: "10000.00",
      },
    ],
    creditNotes: [],
  };
}

export default function InvoiceTemplatePanel({ isArabic }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const auth = useAuth();
  const [branchId, setBranchId] = useState<string | null>(
    auth.branchId ?? auth.branches[0]?.id ?? null,
  );
  const [draft, setDraft] = useState<InvoiceTemplate | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!branchId) return;
    let active = true;
    setDraft(null);
    setError(null);
    apiRequest<InvoiceTemplate>(`/invoice-templates${query({ branchId })}`)
      .then((loaded) => {
        if (active) setDraft(loaded);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            accountingError(
              reason,
              isArabic,
              p(
                "تعذر تحميل شكل الفاتورة.",
                "Could not load the printed invoice.",
              ),
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [branchId, isArabic]);

  const change = (next: Partial<InvoiceTemplate>) =>
    setDraft((d) => (d ? { ...d, ...next } : d));

  async function save() {
    if (!draft || !branchId || saving) return;
    setSaving(true);
    setError(null);
    try {
      setDraft(
        await apiRequest<InvoiceTemplate>("/invoice-templates", {
          method: "PUT",
          body: {
            branchId,
            paper: draft.paper,
            language: draft.language,
            legalName: draft.legalName ?? "",
            taxNumber: draft.taxNumber ?? "",
            registrationNo: draft.registrationNo ?? "",
            footer: draft.footer ?? "",
            showLogo: draft.showLogo,
            showAddress: draft.showAddress,
            showPhone: draft.showPhone,
            showMemberPhone: draft.showMemberPhone,
            showDiscount: draft.showDiscount,
            showPayments: draft.showPayments,
            showBalance: draft.showBalance,
          },
        }),
      );
      notify(p("حُفظ شكل الفاتورة.", "Printed invoice saved."), {
        tone: "success",
      });
    } catch (reason) {
      setError(
        accountingError(
          reason,
          isArabic,
          p("تعذر حفظ شكل الفاتورة.", "Could not save the printed invoice."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const switches: Switch[] = [
    {
      key: "showLogo",
      label: p("شعار النادي", "The club's logo"),
      description: p(
        "الشعار المحفوظ في العلامة التجارية والهوية.",
        "The one saved in brand and identity.",
      ),
    },
    {
      key: "showAddress",
      label: p("عنوان الفرع", "The branch's address"),
      description: p(
        "يُكتب في إعدادات الفروع.",
        "Written in the branch settings.",
      ),
    },
    {
      key: "showPhone",
      label: p("هاتف الفرع", "The branch's phone"),
      description: p(
        "يُكتب في إعدادات الفروع.",
        "Written in the branch settings.",
      ),
    },
    {
      key: "showMemberPhone",
      label: p("هاتف العميل", "The customer's phone"),
      description: p(
        "يظهر لكل من يرى الورقة.",
        "Anyone who sees the paper can read it.",
      ),
    },
    {
      key: "showDiscount",
      label: p("الخصم", "Discounts"),
      description: p(
        "خصم كل بند ومجموع الخصم.",
        "The discount of each line and in total.",
      ),
    },
    {
      key: "showPayments",
      label: p("المدفوعات", "Payments"),
      description: p(
        "رقم كل إيصال وطريقة دفعه.",
        "Each receipt's number and how it was paid.",
      ),
    },
    {
      key: "showBalance",
      label: p("المدفوع والمتبقي", "Paid and left to pay"),
      description: p(
        "كما هما وقت الطباعة.",
        "As they stand when it is printed.",
      ),
    },
  ];
  const currency =
    auth.branches.find((branch) => branch.id === branchId)?.currency ?? "";

  return (
    <section
      aria-labelledby="invoice-template"
      className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <header className="flex items-center gap-3 border-b border-slate-100 pb-4">
        <AppIcon
          className="settings-card-icon grid h-10 w-10 place-items-center rounded-xl"
          iconClassName="h-5 w-5"
          name="invoices"
          variant="badge"
        />
        <div>
          <h2 className="text-lg font-black" id="invoice-template">
            {p("الفاتورة المطبوعة", "Printed invoice")}
          </h2>
          <p className="text-sm text-slate-500">
            {p(
              "شكل الورقة فقط. رقم الفاتورة وبنودها ومبالغها لا تتغير.",
              "Only the look of the paper. The invoice's number, lines and amounts do not change.",
            )}
          </p>
        </div>
      </header>

      {auth.branches.length > 1 && (
        <SelectField
          label={p("الفرع", "Branch")}
          name="branchId"
          onChange={(event) => setBranchId(event.target.value)}
          value={branchId ?? ""}
        >
          {auth.branches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </SelectField>
      )}
      {error && <InlineAlert message={error} />}
      {branchId && !draft && !error && (
        <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
      )}

      {draft && (
        <div className="space-y-6">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label={p("الورق", "Paper")}
                name="paper"
                onChange={(event) =>
                  change({
                    paper: event.target.value as InvoiceTemplate["paper"],
                  })
                }
                value={draft.paper}
              >
                <option value="A4">
                  {p("صفحة كاملة A4", "Full page, A4")}
                </option>
                <option value="RECEIPT">
                  {p("إيصال ضيق 80 مم", "Narrow receipt, 80 mm")}
                </option>
              </SelectField>
              <SelectField
                label={p("لغة الفاتورة", "Language")}
                name="language"
                onChange={(event) =>
                  change({
                    language: event.target.value as InvoiceTemplate["language"],
                  })
                }
                value={draft.language}
              >
                <option value="SCREEN">
                  {p("لغة شاشة من يطبع", "The screen of whoever prints")}
                </option>
                <option value="AR">
                  {p("العربية دائماً", "Always Arabic")}
                </option>
                <option value="EN">
                  {p("الإنجليزية دائماً", "Always English")}
                </option>
              </SelectField>
            </div>
            <TextField
              helpText={p(
                "يُطبع بدل اسم النادي. اتركه فارغاً لطباعة اسم النادي.",
                "Printed in place of the club's name. Leave it empty to print that.",
              )}
              label={p("الاسم القانوني", "Legal name")}
              maxLength={120}
              name="legalName"
              onChange={(event) => change({ legalName: event.target.value })}
              value={draft.legalName ?? ""}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label={p("الرقم الضريبي", "Tax number")}
                maxLength={40}
                name="taxNumber"
                onChange={(event) => change({ taxNumber: event.target.value })}
                value={draft.taxNumber ?? ""}
              />
              <TextField
                label={p("السجل التجاري", "Registration number")}
                maxLength={40}
                name="registrationNo"
                onChange={(event) =>
                  change({ registrationNo: event.target.value })
                }
                value={draft.registrationNo ?? ""}
              />
            </div>
            <TextAreaField
              helpText={p(
                "مثل الشكر وسياسة الاسترداد.",
                "Like a thank-you and the refund policy.",
              )}
              label={p("نص أسفل الفاتورة", "Words at the bottom")}
              maxLength={500}
              name="footer"
              onChange={(event) => change({ footer: event.target.value })}
              value={draft.footer ?? ""}
            />
            <div>
              {switches.map((one) => (
                <SettingToggleRow
                  checked={draft[one.key]}
                  description={one.description}
                  isArabic={isArabic}
                  key={one.key}
                  label={one.label}
                  onChange={(value) => change({ [one.key]: value })}
                />
              ))}
            </div>
            <Button loading={saving} onClick={() => void save()}>
              {p("حفظ", "Save")}
            </Button>
          </div>
          <div className="space-y-2">
            <h3 className="font-extrabold">{p("مثال", "Example")}</h3>
            <p className="text-xs text-slate-500">
              {p(
                "فاتورة غير حقيقية، تتغير مع اختياراتك قبل الحفظ.",
                "Not a real invoice. It follows your choices before you save.",
              )}
            </p>
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4">
              <div className={draft.paper === "A4" ? "min-w-[34rem]" : ""}>
                <InvoicePaper
                  invoice={example(
                    draft.language === "SCREEN"
                      ? isArabic
                      : draft.language === "AR",
                    currency,
                  )}
                  isArabic={isArabic}
                  template={draft}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
