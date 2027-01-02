import { useEffect, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { apiRequest } from "../../api/client";
import { Button } from "../../shared/ui/Controls";
import { InlineAlert } from "../../shared/ui/Primitives";
import { Printer } from "../../shared/ui/solidGlyphs";
import { accountingError } from "../accounting/accountingShared";
import InvoicePaper from "./InvoicePaper";
import {
  plainTemplate,
  type InvoiceDetail,
  type InvoiceTemplate,
} from "./invoiceShared";

// FIN-PAGES-01: prints an invoice from a screen that only knows its id, such as an order of the store. The paper is drawn beside the
// app and not inside the window that asked for it, so nothing of that window cuts it.
type Props = { invoiceId: string; branchId: string; isArabic: boolean };
type Ready = { invoice: InvoiceDetail; template: InvoiceTemplate };

export default function PrintInvoice({ invoiceId, branchId, isArabic }: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [paper, setPaper] = useState<Ready | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPaper(null);
    setError(null);
  }, [invoiceId]);

  async function print() {
    setBusy(true);
    setError(null);
    try {
      const [invoice, template] = await Promise.all([
        apiRequest<InvoiceDetail>(`/invoices/${encodeURIComponent(invoiceId)}`),
        apiRequest<InvoiceTemplate>(
          `/invoice-templates?branchId=${encodeURIComponent(branchId)}`,
        ).catch(() => null),
      ]);
      const ready = {
        invoice,
        template: template ?? plainTemplate(invoice.branch),
      };
      // The picture on the paper has to be there before the print window opens.
      if (ready.template.showLogo && ready.template.logo) {
        const logo = new Image();
        logo.src = ready.template.logo;
        await logo.decode?.().catch(() => undefined);
      }
      flushSync(() => setPaper(ready));
      window.print();
    } catch (reason) {
      setError(
        accountingError(
          reason,
          isArabic,
          p("تعذرت طباعة الفاتورة.", "Could not print the invoice."),
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button loading={busy} onClick={() => void print()} variant="secondary">
        <Printer aria-hidden="true" className="h-4 w-4" />
        {p("طباعة الفاتورة", "Print invoice")}
      </Button>
      {error && <InlineAlert message={error} />}
      {paper &&
        createPortal(
          <div
            className="hidden"
            data-paper={paper.template.paper}
            id="invoice-print-view"
          >
            <InvoicePaper
              invoice={paper.invoice}
              isArabic={isArabic}
              template={paper.template}
            />
          </div>,
          document.body,
        )}
    </>
  );
}
