import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../../api/client";
import { askText } from "../../shared/ui/ConfirmDialog";
import {
  Button,
  SelectField,
  StatusBadge,
  TextField,
} from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert, LoadingState } from "../../shared/ui/Primitives";
import { notify } from "../../shared/ui/Toast";
import { query } from "../hr/hrShared";
import {
  QUANTITY,
  TRANSFER_WORDS,
  inventoryError,
  loadStock,
  send,
  stepKeys,
  unitText,
  type StockRow,
  type Transfer,
} from "./inventoryShared";

// INV-01: sending goods to another branch, and receiving them there. Each branch has its own product list, so whoever
// receives picks which of theirs each line is; the server suggests the same barcode, code or name.

type SendProps = {
  isArabic: boolean;
  branchId: string;
  onClose: () => void;
  onDone: () => void;
};
type SendLine = { key: number; productId: string; quantity: string };

export function SendTransferModal({
  isArabic,
  branchId,
  onClose,
  onDone,
}: SendProps) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const nextKey = useRef(1);
  const blank = (): SendLine => ({
    key: nextKey.current++,
    productId: "",
    quantity: "",
  });
  const [branches, setBranches] = useState<
    { id: string; name: string }[] | null
  >(null);
  const [products, setProducts] = useState<StockRow[]>([]);
  const [toBranchId, setToBranchId] = useState("");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<SendLine[]>(() => [blank()]);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keyFor = useRef(stepKeys());

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<{ id: string; name: string }[]>(
        `/stock-transfers/branches${query({ branchId })}`,
      ),
      loadStock(branchId),
    ])
      .then(([others, stock]) => {
        if (!active) return;
        setBranches(others);
        setProducts(
          stock.rows.filter((row) => Number(row.stock?.quantity ?? 0) > 0),
        );
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            inventoryError(
              reason,
              isArabic,
              p("تعذر تحميل النموذج.", "Could not load the form."),
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [branchId, isArabic]);

  const productOf = (line: SendLine) =>
    products.find((row) => row.productId === line.productId);
  const change = (key: number, patch: Partial<SendLine>) =>
    setLines((all) =>
      all.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  const quantityOk = (line: SendLine) =>
    QUANTITY.test(line.quantity) &&
    Number(line.quantity) > 0 &&
    Number(line.quantity) <= Number(productOf(line)?.stock?.quantity ?? 0);
  const complete =
    toBranchId !== "" &&
    lines.every((line) => productOf(line) && quantityOk(line));

  async function save() {
    setChecked(true);
    if (!complete || saving) return;
    const body = {
      fromBranchId: branchId,
      toBranchId,
      ...(note.trim() ? { note: note.trim() } : {}),
      lines: lines.map(({ productId, quantity }) => ({ productId, quantity })),
    };
    setSaving(true);
    setError(null);
    try {
      await send("/stock-transfers", body, keyFor.current("send", body));
      onDone();
    } catch (reason) {
      setError(
        inventoryError(
          reason,
          isArabic,
          p("تعذر نقل البضاعة.", "Could not send the goods."),
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={p("نقل بضاعة إلى فرع آخر", "Send goods to another branch")}
      wide
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {error && <InlineAlert message={error} />}
        {!branches && !error && (
          <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
        )}
        {branches?.length === 0 && (
          <InlineAlert
            message={p(
              "لا يوجد فرع آخر نشط للنقل إليه.",
              "There is no other active branch to send to.",
            )}
          />
        )}
        {branches && branches.length > 0 && (
          <>
            <SelectField
              error={
                checked && !toBranchId
                  ? p("اختر الفرع.", "Choose the branch.")
                  : undefined
              }
              label={p("إلى فرع", "To branch")}
              name="toBranchId"
              onChange={(event) => setToBranchId(event.target.value)}
              required
              value={toBranchId}
            >
              <option value="">{p("اختر الفرع", "Choose a branch")}</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </SelectField>
            {lines.map((line, index) => {
              const product = productOf(line);
              return (
                <div
                  className="grid items-start gap-3 sm:grid-cols-[1fr_9rem_auto]"
                  key={line.key}
                >
                  <SelectField
                    error={
                      checked && !product
                        ? p("اختر المنتج.", "Choose a product.")
                        : undefined
                    }
                    label={p(`المنتج ${index + 1}`, `Product ${index + 1}`)}
                    onChange={(event) =>
                      change(line.key, { productId: event.target.value })
                    }
                    required
                    value={line.productId}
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
                          {p(
                            `${row.name} (الموجود ${row.stock?.quantity ?? 0})`,
                            `${row.name} (${row.stock?.quantity ?? 0} in stock)`,
                          )}
                        </option>
                      ))}
                  </SelectField>
                  <TextField
                    error={
                      checked && !quantityOk(line)
                        ? p(
                            "اكتب كمية لا تزيد على الموجود.",
                            "Enter up to what is in stock.",
                          )
                        : undefined
                    }
                    inputMode="decimal"
                    label={
                      product
                        ? p(
                            `الكمية (${unitText(product.unit, true)})`,
                            `Quantity (${unitText(product.unit, false)})`,
                          )
                        : p("الكمية", "Quantity")
                    }
                    onChange={(event) =>
                      change(line.key, { quantity: event.target.value.trim() })
                    }
                    required
                    value={line.quantity}
                  />
                  {lines.length > 1 && (
                    <Button
                      className="sm:mt-6"
                      onClick={() =>
                        setLines((all) =>
                          all.filter((other) => other.key !== line.key),
                        )
                      }
                      variant="tertiary"
                    >
                      {p("إزالة", "Remove")}
                    </Button>
                  )}
                </div>
              );
            })}
            <Button
              disabled={lines.length >= Math.min(100, products.length)}
              onClick={() => setLines((all) => [...all, blank()])}
              variant="secondary"
            >
              {p("إضافة منتج آخر", "Add another product")}
            </Button>
            <TextField
              label={p("ملاحظة", "Note")}
              maxLength={500}
              name="note"
              onChange={(event) => setNote(event.target.value)}
              value={note}
            />
            <p className="text-sm text-slate-600">
              {p(
                "تخرج البضاعة من مخزون هذا الفرع الآن، وتدخل الفرع الآخر عند استلامها.",
                "The goods leave this branch's stock now and enter the other branch's when received.",
              )}
            </p>
            <div className="flex justify-end gap-2">
              <Button onClick={onClose} variant="secondary">
                {p("إلغاء", "Cancel")}
              </Button>
              <Button loading={saving} type="submit">
                {p("إرسال البضاعة", "Send the goods")}
              </Button>
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}

type OpenProps = {
  isArabic: boolean;
  branchId: string;
  id: string;
  onClose: () => void;
  onDone: (text: string) => void;
};
type Choice = { toProductId: string; openingQuantity: string };

export function TransferModal({
  isArabic,
  branchId,
  id,
  onClose,
  onDone,
}: OpenProps) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [products, setProducts] = useState<StockRow[]>([]);
  const [choices, setChoices] = useState<Record<number, Choice>>({});
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keyFor = useRef(stepKeys());
  // Someone who works in both branches sees "receive" only while the receiving branch is the one in view.
  const receiving =
    transfer !== null &&
    transfer.actions.receive &&
    transfer.toBranch.id === branchId;

  useEffect(() => {
    let active = true;
    (async () => {
      const loaded = await apiRequest<Transfer>(
        `/stock-transfers/${encodeURIComponent(id)}`,
      );
      const mine =
        loaded.actions.receive && loaded.toBranch.id === branchId
          ? (await loadStock(branchId)).rows
          : [];
      if (!active) return;
      setTransfer(loaded);
      setProducts(mine);
      setChoices(
        Object.fromEntries(
          loaded.lines.map((line) => [
            line.lineNo,
            {
              toProductId: line.suggestedProductId ?? "",
              openingQuantity: "",
            },
          ]),
        ),
      );
    })().catch((reason: unknown) => {
      if (active)
        setError(
          inventoryError(
            reason,
            isArabic,
            p("تعذر تحميل النقل.", "Could not load the transfer."),
          ),
        );
    });
    return () => {
      active = false;
    };
  }, [id, branchId, isArabic]);

  const choiceOf = (lineNo: number): Choice =>
    choices[lineNo] ?? { toProductId: "", openingQuantity: "" };
  const productOf = (lineNo: number) =>
    products.find((row) => row.productId === choiceOf(lineNo).toProductId);
  const openingOk = (lineNo: number) => {
    const product = productOf(lineNo);
    return (
      !product ||
      product.stock !== null ||
      QUANTITY.test(choiceOf(lineNo).openingQuantity)
    );
  };
  const complete =
    transfer?.lines.every(
      (line) => productOf(line.lineNo) && openingOk(line.lineNo),
    ) ?? false;
  const change = (lineNo: number, patch: Partial<Choice>) =>
    setChoices((all) => ({
      ...all,
      [lineNo]: { ...choiceOf(lineNo), ...patch },
    }));

  async function step(path: "receive" | "cancel", body: object, text: string) {
    setBusy(true);
    try {
      await send(
        `/stock-transfers/${encodeURIComponent(id)}/${path}`,
        body,
        keyFor.current(path, body),
      );
      onDone(text);
    } catch (reason) {
      notify(
        inventoryError(
          reason,
          isArabic,
          p("تعذر تنفيذ العملية.", "Could not do that."),
        ),
        { tone: "error" },
      );
    } finally {
      setBusy(false);
    }
  }

  async function receive() {
    setChecked(true);
    if (!transfer || !complete || busy) return;
    await step(
      "receive",
      {
        lines: transfer.lines.map((line) => {
          const product = productOf(line.lineNo);
          return {
            lineNo: line.lineNo,
            toProductId: choiceOf(line.lineNo).toProductId,
            ...(product && !product.stock
              ? { openingQuantity: choiceOf(line.lineNo).openingQuantity }
              : {}),
          };
        }),
      },
      p(
        "استُلمت البضاعة ودخلت المخزون.",
        "Goods received and added to the stock.",
      ),
    );
  }

  async function cancel() {
    const reason = await askText({
      title: p(
        `إلغاء النقل ${transfer?.transferNo ?? ""}؟`,
        `Cancel transfer ${transfer?.transferNo ?? ""}?`,
      ),
      message: p(
        "تعود البضاعة إلى مخزون الفرع الذي أرسلها.",
        "The goods go back to the sending branch's stock.",
      ),
      label: p("السبب", "Reason"),
      required: true,
      maxLength: 500,
      tone: "danger",
      confirmLabel: p("إلغاء النقل", "Cancel the transfer"),
    });
    if (reason === null) return;
    if (reason.trim().length < 3) {
      notify(
        p(
          "اكتب السبب في ثلاثة أحرف على الأقل.",
          "Write a reason of at least three letters.",
        ),
        { tone: "error" },
      );
      return;
    }
    await step(
      "cancel",
      { reason: reason.trim() },
      p("أُلغي النقل وعادت البضاعة.", "Transfer cancelled. The goods are back."),
    );
  }

  return (
    <Modal
      closeLabel={p("إغلاق", "Close")}
      onClose={onClose}
      title={
        transfer
          ? p(`النقل ${transfer.transferNo}`, `Transfer ${transfer.transferNo}`)
          : p("النقل", "Transfer")
      }
      wide
    >
      <div className="space-y-4">
        {error && <InlineAlert message={error} />}
        {!transfer && !error && (
          <LoadingState label={p("جارٍ التحميل…", "Loading…")} />
        )}
        {transfer && (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
              <div>
                <p className="text-base font-bold text-slate-900">
                  {p(
                    `من ${transfer.fromBranch.name} إلى ${transfer.toBranch.name}`,
                    `From ${transfer.fromBranch.name} to ${transfer.toBranch.name}`,
                  )}
                </p>
                <p className="text-slate-500">
                  {p("أرسله ", "Sent by ")}
                  {transfer.sentBy.name ?? p("غير معروف", "unknown")}
                </p>
                {transfer.note && <p>{transfer.note}</p>}
                {transfer.decisionNote && (
                  <p className="text-rose-700">{transfer.decisionNote}</p>
                )}
              </div>
              <StatusBadge tone={TRANSFER_WORDS[transfer.status].tone}>
                {isArabic
                  ? TRANSFER_WORDS[transfer.status].ar
                  : TRANSFER_WORDS[transfer.status].en}
              </StatusBadge>
            </div>

            <ul className="space-y-3">
              {transfer.lines.map((line) => {
                const product = productOf(line.lineNo);
                return (
                  <li
                    className="space-y-3 rounded-xl border border-slate-200 p-3"
                    key={line.lineNo}
                  >
                    <p className="flex flex-wrap justify-between gap-2 text-sm">
                      <b>{line.productName}</b>
                      <span className="tabular-nums">
                        {line.quantity} {unitText(line.unit, isArabic)}
                      </span>
                    </p>
                    {line.toProductName && (
                      <p className="text-xs text-slate-500">
                        {p("دخل باسم ", "Received as ")}
                        {line.toProductName}
                      </p>
                    )}
                    {receiving && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <SelectField
                          error={
                            checked && !product
                              ? p(
                                  "اختر منتج هذا الفرع المقابل.",
                                  "Choose this branch's product.",
                                )
                              : undefined
                          }
                          helpText={
                            line.suggestedProductId
                              ? undefined
                              : p(
                                  "لم نجد منتجاً بالباركود أو الكود أو الاسم نفسه. أضفه من صفحة المنتجات إن لم يكن موجوداً.",
                                  "No product has the same barcode, code or name. Add it on the products page if it is not there.",
                                )
                          }
                          label={p(
                            "المنتج في هذا الفرع",
                            "Product in this branch",
                          )}
                          onChange={(event) =>
                            change(line.lineNo, {
                              toProductId: event.target.value,
                              openingQuantity: "",
                            })
                          }
                          required
                          value={choiceOf(line.lineNo).toProductId}
                        >
                          <option value="">
                            {p("اختر المنتج", "Choose a product")}
                          </option>
                          {products
                            .filter((row) => row.unit.id === line.unit.id)
                            .map((row) => (
                              <option key={row.productId} value={row.productId}>
                                {row.code
                                  ? `${row.name} (${row.code})`
                                  : row.name}
                              </option>
                            ))}
                        </SelectField>
                        {product && !product.stock && (
                          <TextField
                            error={
                              checked && !openingOk(line.lineNo)
                                ? p(
                                    "اكتب الموجود الآن، أو 0.",
                                    "Enter what is there now, or 0.",
                                  )
                                : undefined
                            }
                            inputMode="decimal"
                            label={p(
                              "الموجود منه على الرف الآن",
                              "Already on the shelf",
                            )}
                            onChange={(event) =>
                              change(line.lineNo, {
                                openingQuantity: event.target.value.trim(),
                              })
                            }
                            required
                            value={choiceOf(line.lineNo).openingQuantity}
                          />
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            <div className="flex flex-wrap justify-end gap-2">
              {transfer.actions.cancel && (
                <Button
                  disabled={busy}
                  onClick={() => void cancel()}
                  variant="tertiary"
                >
                  {p("إلغاء النقل", "Cancel the transfer")}
                </Button>
              )}
              {receiving && (
                <Button loading={busy} onClick={() => void receive()}>
                  {p("استلام البضاعة", "Receive the goods")}
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
