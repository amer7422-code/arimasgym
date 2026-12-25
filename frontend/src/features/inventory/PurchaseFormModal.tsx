import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { formatCurrency } from "../../shared/formatters";
import {
  fieldRequired,
  fieldShown,
  type ScreenLayout,
} from "../../shared/screenLayout/screenLayouts";
import { askText } from "../../shared/ui/ConfirmDialog";
import {
  Button,
  SelectField,
  TextAreaField,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { notify } from "../../shared/ui/Toast";
import {
  MONEY,
  QUANTITY,
  inventoryError,
  lineTotal,
  loadStock,
  send,
  stepKeys,
  unitText,
  type Purchase,
  type StockOverview,
  type Supplier,
  type SupplierRow,
} from "./inventoryShared";

// INV-01: goods bought for the branch in view. Saving puts them on the shelf at once and moves each product's average
// cost; paying the supplier is the next step, on the purchase itself.

type Line = {
  key: number;
  productId: string;
  unitId: string;
  quantity: string;
  unitCost: string;
  openingQuantity: string;
};
type Props = {
  isArabic: boolean;
  branchId: string;
  layout: ScreenLayout;
  canAddSupplier: boolean;
  /** The product whose "buy" button opened the form. */
  productId?: string;
  onClose: () => void;
  onSaved: (purchase: Purchase) => void;
};

const today = () => new Date().toLocaleDateString("en-CA");

export default function PurchaseFormModal({
  isArabic,
  branchId,
  layout,
  canAddSupplier,
  productId,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const nextKey = useRef(1);
  const blank = (id = ""): Line => ({
    key: nextKey.current++,
    productId: id,
    unitId: "",
    quantity: "",
    unitCost: "",
    openingQuantity: "",
  });
  const [stock, setStock] = useState<StockOverview | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [purchasedOn, setPurchasedOn] = useState(today);
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<Line[]>(() => [blank(productId)]);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keyFor = useRef(stepKeys());

  useEffect(() => {
    let active = true;
    Promise.all([loadStock(branchId), apiRequest<SupplierRow[]>("/suppliers")])
      .then(([overview, list]) => {
        if (!active) return;
        setStock(overview);
        setSuppliers(list.filter((supplier) => supplier.isActive));
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            inventoryError(
              reason,
              isArabic,
              p("تعذر تحميل نموذج الشراء.", "Could not load the form."),
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [branchId, isArabic]);

  // A product priced in another currency cannot be on this purchase, so it is not offered.
  const products = (stock?.rows ?? []).filter(
    (row) => row.currency === stock?.currency,
  );
  const productOf = (line: Line) =>
    products.find((row) => row.productId === line.productId);
  const change = (key: number, patch: Partial<Line>) =>
    setLines((all) =>
      all.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  const problemOf = (line: Line) => {
    const product = productOf(line);
    return {
      productId: product ? "" : p("اختر المنتج.", "Choose a product."),
      quantity:
        QUANTITY.test(line.quantity) && Number(line.quantity) > 0
          ? ""
          : p("اكتب الكمية.", "Enter the quantity."),
      unitCost: MONEY.test(line.unitCost)
        ? ""
        : p("اكتب سعر الشراء.", "Enter the price."),
      openingQuantity:
        product && !product.stock && !QUANTITY.test(line.openingQuantity)
          ? p("اكتب الموجود الآن، أو 0.", "Enter what is there now, or 0.")
          : "",
    };
  };
  const missing = {
    supplier:
      fieldRequired(layout, "supplier") && !supplierId
        ? p("اختر المورد.", "Choose the supplier.")
        : "",
    invoiceNo:
      fieldRequired(layout, "supplierInvoiceNo") && !invoiceNo.trim()
        ? p("اكتب رقم فاتورة المورد.", "Write the supplier's invoice number.")
        : "",
    purchasedOn: purchasedOn ? "" : p("اختر التاريخ.", "Choose the date."),
    note:
      fieldRequired(layout, "note") && !note.trim()
        ? p("اكتب ملاحظة.", "Write a note.")
        : "",
  };
  const complete =
    Object.values(missing).every((text) => !text) &&
    lines.every((line) =>
      Object.values(problemOf(line)).every((text) => !text),
    );
  const total = lines.reduce(
    (sum, line) => sum + (lineTotal(line.quantity, line.unitCost) ?? 0),
    0,
  );
  const money = (value: number) =>
    formatCurrency(
      value.toFixed(2),
      stock?.currency ?? "",
      isArabic ? "ar-EG" : "en-GB",
    );

  async function addSupplier() {
    const name = await askText({
      title: p("مورد جديد", "New supplier"),
      label: p("اسم المورد", "Supplier's name"),
      required: true,
      maxLength: 120,
      confirmLabel: p("إضافة", "Add"),
    });
    if (name === null) return;
    try {
      const supplier = await apiRequest<Supplier>("/suppliers", {
        method: "POST",
        body: { name: name.trim() },
      });
      setSuppliers((all) => [...all, supplier]);
      setSupplierId(supplier.id);
    } catch (reason) {
      notify(
        inventoryError(
          reason,
          isArabic,
          p("تعذر إضافة المورد.", "Could not add the supplier."),
        ),
        { tone: "error" },
      );
    }
  }

  async function save() {
    setChecked(true);
    if (!complete || saving) return;
    const body = {
      branchId,
      ...(supplierId ? { supplierId } : {}),
      ...(invoiceNo.trim() ? { supplierInvoiceNo: invoiceNo.trim() } : {}),
      purchasedOn,
      ...(note.trim() ? { note: note.trim() } : {}),
      lines: lines.map((line) => {
        const product = productOf(line);
        return {
          productId: line.productId,
          unitId: line.unitId || (product?.unit.id ?? ""),
          quantity: line.quantity,
          unitCost: line.unitCost,
          ...(product && !product.stock
            ? { openingQuantity: line.openingQuantity }
            : {}),
        };
      }),
    };
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await send<Purchase>(
          "/purchases",
          body,
          keyFor.current("purchase", body),
        ),
      );
    } catch (reason) {
      setError(
        inventoryError(
          reason,
          isArabic,
          p("تعذر تسجيل الشراء.", "Could not record the purchase."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const shown = (text: string) => (checked && text ? text : undefined);

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("شراء جديد", "New purchase")}
      wide
    >
      <form
        className="space-y-5"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {error && <InlineAlert message={error} />}
        {!stock && !error && (
          <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
        )}
        {stock && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              {fieldShown(layout, "supplier") && (
                <div className="space-y-2">
                  <SelectField
                    error={shown(missing.supplier)}
                    label={p("المورد", "Supplier")}
                    name="supplierId"
                    onChange={(event) => setSupplierId(event.target.value)}
                    required={fieldRequired(layout, "supplier")}
                    value={supplierId}
                  >
                    <option value="">
                      {p("اختر المورد", "Choose a supplier")}
                    </option>
                    {suppliers.map((supplier) => (
                      <option key={supplier.id} value={supplier.id}>
                        {supplier.name}
                      </option>
                    ))}
                  </SelectField>
                  {canAddSupplier && (
                    <Button
                      onClick={() => void addSupplier()}
                      size="sm"
                      variant="tertiary"
                    >
                      {p("مورد جديد", "New supplier")}
                    </Button>
                  )}
                </div>
              )}
              <TextField
                error={shown(missing.purchasedOn)}
                label={p("تاريخ الشراء", "Purchase date")}
                max={today()}
                name="purchasedOn"
                onChange={(event) => setPurchasedOn(event.target.value)}
                required
                type="date"
                value={purchasedOn}
              />
              {fieldShown(layout, "supplierInvoiceNo") && (
                <TextField
                  error={shown(missing.invoiceNo)}
                  label={p("رقم فاتورة المورد", "Supplier's invoice number")}
                  maxLength={80}
                  name="supplierInvoiceNo"
                  onChange={(event) => setInvoiceNo(event.target.value)}
                  required={fieldRequired(layout, "supplierInvoiceNo")}
                  value={invoiceNo}
                />
              )}
            </div>

            <div className="space-y-3">
              {lines.map((line, index) => {
                const product = productOf(line);
                const problem = problemOf(line);
                const sum = lineTotal(line.quantity, line.unitCost);
                return (
                  <fieldset
                    className="space-y-3 rounded-xl border border-slate-200 p-3"
                    key={line.key}
                  >
                    <legend className="px-1 text-sm font-bold text-slate-700">
                      {p(`المنتج ${index + 1}`, `Product ${index + 1}`)}
                    </legend>
                    <SelectField
                      error={shown(problem.productId)}
                      label={p("المنتج", "Product")}
                      onChange={(event) =>
                        change(line.key, {
                          productId: event.target.value,
                          unitId: "",
                          openingQuantity: "",
                        })
                      }
                      required
                      value={product ? line.productId : ""}
                    >
                      <option value="">
                        {p("اختر المنتج", "Choose a product")}
                      </option>
                      {products
                        .filter(
                          (row) =>
                            row.productId === line.productId ||
                            !lines.some(
                              (other) => other.productId === row.productId,
                            ),
                        )
                        .map((row) => (
                          <option key={row.productId} value={row.productId}>
                            {row.code ? `${row.name} (${row.code})` : row.name}
                          </option>
                        ))}
                    </SelectField>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <SelectField
                        disabled={!product}
                        label={p("الوحدة", "Unit")}
                        onChange={(event) =>
                          change(line.key, { unitId: event.target.value })
                        }
                        value={line.unitId || (product?.unit.id ?? "")}
                      >
                        {(product?.purchaseUnits ?? []).map((unit) => (
                          <option key={unit.unitId} value={unit.unitId}>
                            {unit.factor === "1"
                              ? unitText(unit, isArabic)
                              : `${unitText(unit, isArabic)} (${unit.factor} ${product ? unitText(product.unit, isArabic) : ""})`}
                          </option>
                        ))}
                      </SelectField>
                      <TextField
                        error={shown(problem.quantity)}
                        inputMode="decimal"
                        label={p("الكمية", "Quantity")}
                        onChange={(event) =>
                          change(line.key, {
                            quantity: event.target.value.trim(),
                          })
                        }
                        required
                        value={line.quantity}
                      />
                      <TextField
                        error={shown(problem.unitCost)}
                        inputMode="decimal"
                        label={p(
                          `سعر الوحدة (${stock.currency})`,
                          `Price per unit (${stock.currency})`,
                        )}
                        onChange={(event) =>
                          change(line.key, {
                            unitCost: event.target.value.trim(),
                          })
                        }
                        required
                        value={line.unitCost}
                      />
                    </div>
                    {product && !product.stock && (
                      <TextField
                        error={shown(problem.openingQuantity)}
                        helpText={p(
                          "مخزون هذا المنتج لم يُتتبَّع بعد، فيبدأ التتبع من هنا.",
                          "This product's stock is not tracked yet. Tracking starts here.",
                        )}
                        inputMode="decimal"
                        label={p(
                          `الموجود على الرف قبل هذا الشراء (${unitText(product.unit, true)})`,
                          `Already on the shelf (${unitText(product.unit, false)})`,
                        )}
                        onChange={(event) =>
                          change(line.key, {
                            openingQuantity: event.target.value.trim(),
                          })
                        }
                        required
                        value={line.openingQuantity}
                      />
                    )}
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm tabular-nums text-slate-600">
                        {sum === null ? "" : money(sum)}
                      </span>
                      {lines.length > 1 && (
                        <Button
                          onClick={() =>
                            setLines((all) =>
                              all.filter((other) => other.key !== line.key),
                            )
                          }
                          size="sm"
                          variant="tertiary"
                        >
                          {p("إزالة", "Remove")}
                        </Button>
                      )}
                    </div>
                  </fieldset>
                );
              })}
              <Button
                disabled={lines.length >= 100}
                onClick={() => setLines((all) => [...all, blank()])}
                variant="secondary"
              >
                {p("إضافة منتج آخر", "Add another product")}
              </Button>
            </div>

            {fieldShown(layout, "note") && (
              <TextAreaField
                error={shown(missing.note)}
                label={p("ملاحظة", "Note")}
                maxLength={500}
                name="note"
                onChange={(event) => setNote(event.target.value)}
                required={fieldRequired(layout, "note")}
                value={note}
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-bold tabular-nums" role="status">
                {p("المجموع: ", "Total: ")}
                {money(total)}
              </p>
              <div className="flex gap-2">
                <Button onClick={onClose} variant="secondary">
                  {p("إلغاء", "Cancel")}
                </Button>
                <Button loading={saving} type="submit">
                  {p("تسجيل الشراء", "Record the purchase")}
                </Button>
              </div>
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}
