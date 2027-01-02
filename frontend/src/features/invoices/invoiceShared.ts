import { useEffect, useState } from "react";
import { apiRequest } from "../../api/client";
import { APP_NAME } from "../../shared/windowTitle";

// FIN-PAGES-01: one invoice as it was issued, and the look of its printed copy for a branch (GET /invoice-templates, invoice.read).

export type InvoiceLine = {
  lineNo: number;
  description: string;
  quantity: string | number;
  unitPrice: string;
  discount: string;
  lineTotal: string;
};
export type InvoiceDetail = {
  id: string;
  invoiceNo: string;
  issueDate: string;
  status: string;
  currency: string;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  allocated: string;
  credited: string;
  outstanding: string;
  /** Null for a walk-in sale. */
  member: { memberNo: number; fullName: string; phone: string | null } | null;
  branch: { name: string; code: string };
  lines: InvoiceLine[];
  allocations: {
    receiptNo: string;
    method: string;
    paidAt: string;
    amount: string;
  }[];
  creditNotes: { creditNoteNo: string; reason: string; total: string }[];
};

export type InvoiceTemplate = {
  branch: {
    id: string;
    code: string;
    name: string;
    address: string | null;
    phone: string | null;
  };
  clubName: string | null;
  logo: string | null;
  paper: "A4" | "RECEIPT";
  language: "SCREEN" | "AR" | "EN";
  legalName: string | null;
  taxNumber: string | null;
  registrationNo: string | null;
  footer: string | null;
  showLogo: boolean;
  showAddress: boolean;
  showPhone: boolean;
  showMemberPhone: boolean;
  showDiscount: boolean;
  showPayments: boolean;
  showBalance: boolean;
};

/** What is printed when the branch's own look could not be read: the invoice still has to come out. */
export function plainTemplate(branch: {
  name: string;
  code: string;
}): InvoiceTemplate {
  return {
    branch: { id: "", address: null, phone: null, ...branch },
    clubName: null,
    logo: null,
    paper: "A4",
    language: "SCREEN",
    legalName: null,
    taxNumber: null,
    registrationNo: null,
    footer: null,
    showLogo: true,
    showAddress: true,
    showPhone: true,
    showMemberPhone: true,
    showDiscount: true,
    showPayments: false,
    showBalance: false,
  };
}

/** The name at the top of the paper: the legal one, else the club's, else the app's as before. */
export const headName = (
  template: Pick<InvoiceTemplate, "legalName" | "clubName">,
) => template.legalName || template.clubName || APP_NAME;

/** The language of the paper, whatever the screen is in. */
export const printsArabic = (
  template: Pick<InvoiceTemplate, "language">,
  isArabic: boolean,
) => (template.language === "SCREEN" ? isArabic : template.language === "AR");

export type TemplateRead = {
  template: InvoiceTemplate | null;
  /** The read failed: the plain look is printed instead, and the person is told. */
  failed: boolean;
};

export function useInvoiceTemplate(branchId: string | null): TemplateRead {
  const [read, setRead] = useState<TemplateRead>({
    template: null,
    failed: false,
  });
  useEffect(() => {
    if (!branchId) return;
    let active = true;
    setRead({ template: null, failed: false });
    apiRequest<InvoiceTemplate>(
      `/invoice-templates?branchId=${encodeURIComponent(branchId)}`,
    )
      .then((template) => {
        if (active) setRead({ template, failed: false });
      })
      .catch(() => {
        if (active) setRead({ template: null, failed: true });
      });
    return () => {
      active = false;
    };
  }, [branchId]);
  return read;
}
