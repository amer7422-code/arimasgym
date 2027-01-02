import { formatCurrency, formatDate } from "../../shared/formatters";
import { paymentMethod } from "../../shared/ui/statusSymbols";
import { dayText, isZero } from "../accounting/accountingShared";
import {
  headName,
  printsArabic,
  type InvoiceDetail,
  type InvoiceTemplate,
} from "./invoiceShared";

// FIN-PAGES-01: the printed copy of an invoice, in the look its branch chose: a whole page or a narrow receipt. The settings preview
// draws the same part, so what is chosen there is what comes out. Numbers, lines and amounts are always the invoice's own.
type Props = {
  invoice: InvoiceDetail;
  template: InvoiceTemplate;
  isArabic: boolean;
};

export default function InvoicePaper({ invoice, template, isArabic }: Props) {
  const arabic = printsArabic(template, isArabic);
  const p = (ar: string, en: string) => (arabic ? ar : en);
  const narrow = template.paper === "RECEIPT";
  const amount = (value: string) => (
    <bdi dir="ltr">{formatCurrency(value, invoice.currency)}</bdi>
  );
  const { branch } = template;
  const contact = [
    template.showAddress ? branch.address : null,
    template.showPhone && branch.phone ? (
      <bdi dir="ltr" key="phone">
        {branch.phone}
      </bdi>
    ) : null,
  ].filter(Boolean);
  const numbers = [
    template.taxNumber && [
      p("الرقم الضريبي", "Tax number"),
      template.taxNumber,
    ],
    template.registrationNo && [
      p("السجل التجاري", "Registration"),
      template.registrationNo,
    ],
  ].filter((one): one is [string, string] => Boolean(one));
  const totals: [string, string][] = [
    ...(template.showDiscount
      ? ([
          [p("الإجمالي قبل الخصم", "Subtotal"), invoice.subtotal],
          [p("الخصم", "Discount"), invoice.discountTotal],
        ] as [string, string][])
      : []),
    ...(template.taxNumber || !isZero(invoice.taxTotal)
      ? ([[p("الضريبة", "Tax"), invoice.taxTotal]] as [string, string][])
      : []),
  ];
  const balance: [string, string][] = template.showBalance
    ? [
        [p("المدفوع", "Paid"), invoice.allocated],
        [p("المتبقي", "Left to pay"), invoice.outstanding],
      ]
    : [];
  const sums = (
    <>
      {totals.map(([label, value]) => (
        <div className="flex justify-between gap-4" key={label}>
          <dt>{label}</dt>
          <dd>{amount(value)}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-4 border-t-2 border-slate-900 pt-1 font-black">
        <dt>{p("الإجمالي", "Total")}</dt>
        <dd>{amount(invoice.total)}</dd>
      </div>
      {balance.map(([label, value]) => (
        <div className="flex justify-between gap-4" key={label}>
          <dt>{label}</dt>
          <dd>{amount(value)}</dd>
        </div>
      ))}
    </>
  );

  return (
    <div
      className={
        narrow
          ? "mx-auto w-full max-w-[74mm] space-y-3 text-xs text-slate-950"
          : "space-y-5 text-sm text-slate-950"
      }
      dir={arabic ? "rtl" : "ltr"}
      lang={arabic ? "ar" : "en"}
    >
      <header
        className={
          narrow
            ? "space-y-1 border-b border-slate-300 pb-3 text-center"
            : "flex items-start justify-between gap-4 border-b border-slate-300 pb-4"
        }
      >
        <div className={narrow ? "space-y-1" : "flex items-start gap-4"}>
          {template.showLogo && template.logo && (
            <img
              alt=""
              className={
                narrow
                  ? "mx-auto h-12 w-auto object-contain"
                  : "h-16 w-auto max-w-40 object-contain"
              }
              src={template.logo}
            />
          )}
          <div>
            <h1
              className={
                narrow ? "text-base font-black" : "text-2xl font-black"
              }
            >
              {headName(template)}
            </h1>
            <p>
              {branch.name} · <bdi dir="ltr">{branch.code}</bdi>
            </p>
            {contact.map((one, index) => (
              <p key={index}>{one}</p>
            ))}
            {numbers.map(([label, value]) => (
              <p key={label}>
                {label}: <bdi dir="ltr">{value}</bdi>
              </p>
            ))}
          </div>
        </div>
        <div className={narrow ? "pt-2" : "text-end"}>
          <h2 className={narrow ? "font-bold" : "text-xl font-bold"}>
            {p("فاتورة", "INVOICE")}
          </h2>
          <p>
            <bdi dir="ltr">{invoice.invoiceNo}</bdi>
          </p>
          <p>
            {p("تاريخ الإصدار", "Issue date")}:{" "}
            <bdi>{dayText(invoice.issueDate, arabic)}</bdi>
          </p>
        </div>
      </header>

      <section>
        <h3 className="font-bold">{p("العميل", "Customer")}</h3>
        <p>
          {invoice.member ? (
            <bdi>
              {invoice.member.memberNo} — {invoice.member.fullName}
            </bdi>
          ) : (
            p("زبون عابر", "Walk-in customer")
          )}
        </p>
        {template.showMemberPhone && invoice.member?.phone && (
          <p>
            <bdi dir="ltr">{invoice.member.phone}</bdi>
          </p>
        )}
      </section>

      {narrow ? (
        <ul className="space-y-2 border-b border-slate-300 pb-3">
          {invoice.lines.map((line) => (
            <li key={line.lineNo}>
              <p className="font-bold">{line.description}</p>
              <div className="flex justify-between gap-3">
                <span>
                  <bdi dir="ltr">
                    {line.quantity} × {formatCurrency(line.unitPrice, "")}
                  </bdi>
                  {template.showDiscount &&
                    !isZero(line.discount) &&
                    ` · ${p("خصم", "off")} ${formatCurrency(line.discount, "")}`}
                </span>
                {amount(line.lineTotal)}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <table className="w-full text-start">
          <thead>
            <tr>
              <th className="border p-2">#</th>
              <th className="border p-2 text-start">
                {p("الوصف", "Description")}
              </th>
              <th className="border p-2">{p("الكمية", "Quantity")}</th>
              <th className="border p-2">{p("سعر الوحدة", "Unit price")}</th>
              {template.showDiscount && (
                <th className="border p-2">{p("الخصم", "Discount")}</th>
              )}
              <th className="border p-2">{p("الإجمالي", "Line total")}</th>
            </tr>
          </thead>
          <tbody>
            {invoice.lines.map((line) => (
              <tr key={line.lineNo}>
                <td className="border p-2">{line.lineNo}</td>
                <td className="border p-2">{line.description}</td>
                <td className="border p-2">{line.quantity}</td>
                <td className="border p-2">{amount(line.unitPrice)}</td>
                {template.showDiscount && (
                  <td className="border p-2">{amount(line.discount)}</td>
                )}
                <td className="border p-2">{amount(line.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <dl
        className={narrow ? "space-y-1" : "ms-auto w-full max-w-sm space-y-2"}
      >
        {sums}
      </dl>

      {template.showPayments && invoice.allocations.length > 0 && (
        <section>
          <h3 className="font-bold">{p("المدفوعات", "Payments")}</h3>
          <ul>
            {invoice.allocations.map((item, index) => (
              <li
                className="flex flex-wrap justify-between gap-x-3"
                key={`${item.receiptNo}-${index}`}
              >
                <span>
                  <bdi dir="ltr">{item.receiptNo}</bdi> ·{" "}
                  {paymentMethod(item.method, arabic).name} ·{" "}
                  {formatDate(item.paidAt, arabic ? "ar-EG" : "en-GB", {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                  })}
                </span>
                {amount(item.amount)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {invoice.creditNotes.length > 0 && (
        <section>
          <h3 className="font-bold">{p("إشعارات دائنة", "Credit notes")}</h3>
          <ul>
            {invoice.creditNotes.map((note) => (
              <li
                className="flex justify-between gap-3"
                key={note.creditNoteNo}
              >
                <bdi dir="ltr">{note.creditNoteNo}</bdi>
                {amount(note.total)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {template.footer && (
        <p className="whitespace-pre-line text-center font-bold">
          {template.footer}
        </p>
      )}
      <p className="border-t border-slate-200 pt-3 text-xs text-slate-500">
        {p(
          "نسخة مطبوعة من فاتورة صادرة في النظام. لا تُنشئ مستنداً مالياً جديداً.",
          "A printed copy of an invoice issued in the system. It is not a new financial document.",
        )}
      </p>
    </div>
  );
}
