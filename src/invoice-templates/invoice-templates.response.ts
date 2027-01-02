import type { InvoiceLanguage, InvoicePaper } from "./invoice-templates.dto";

// FIN-PAGES-01: how a branch prints its invoices, with the club's and the branch's own details beside it, so a printed page needs
// one read.
export interface InvoiceTemplateResponse {
  branch: {
    id: string;
    code: string;
    name: string;
    address: string | null;
    phone: string | null;
  };
  clubName: string | null;
  /** As the club saved it in Settings; null without one. */
  logo: string | null;
  paper: InvoicePaper;
  language: InvoiceLanguage;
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
}
