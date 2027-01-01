import { useState } from "react";
import { apiRequest } from "../../api/client";
import { Button, SelectField, TextField } from "../../shared/ui/Controls";
import Modal from "../../shared/ui/Modal";
import { InlineAlert } from "../../shared/ui/Primitives";
import { SettingToggleRow } from "../../shared/ui/SettingToggleRow";
import { say } from "../targets/targetsShared";
import {
  ACCOUNT_TYPES,
  TYPE_ORDER,
  accountText,
  accountingError,
  type Account,
  type AccountType,
} from "./accountingShared";

// ACC-02: a new account, or the name and the place of one there is. Its number and its type never change, because what was
// posted to it is read by them.
type Props = {
  /** Null for a new one. */
  account: Account | null;
  accounts: readonly Account[];
  isArabic: boolean;
  onClose: () => void;
  onSaved: () => void;
};

export default function AccountForm({
  account,
  accounts,
  isArabic,
  onClose,
  onSaved,
}: Props) {
  const p = (ar: string, en: string) => (isArabic ? ar : en);
  const [code, setCode] = useState(account?.code ?? "");
  const [type, setType] = useState<AccountType>(account?.type ?? "EXPENSE");
  const [nameAr, setNameAr] = useState(account?.nameAr ?? "");
  const [nameEn, setNameEn] = useState(account?.nameEn ?? "");
  const [parentCode, setParentCode] = useState(account?.parentCode ?? "");
  const [isHeading, setIsHeading] = useState(account?.isHeading ?? false);
  const [isCash, setIsCash] = useState(account?.isCash ?? false);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const headings = accounts.filter(
    (one) => one.isHeading && one.type === type && one.isActive,
  );
  const parent =
    headings.find((one) => one.code === parentCode)?.code ??
    headings[0]?.code ??
    "";
  // The app posts to these by itself, and a heading stays where it is.
  const canMove = !account || (!account.isSystem && !account.isHeading);
  const canBeCash =
    type === "ASSET" && !isHeading && (!account || !account.isSystem);
  const codeProblem = /^\d{3,8}$/.test(code.trim())
    ? undefined
    : p("من ثلاثة إلى ثمانية أرقام.", "Three to eight digits.");
  const nameProblem =
    nameAr.trim().length >= 2
      ? undefined
      : p("اكتب اسم الحساب.", "Write the account's name.");
  const englishProblem =
    account && nameEn.trim().length < 2
      ? p("اكتب الاسم بالإنجليزية.", "Write the English name.")
      : undefined;

  async function save() {
    setChecked(true);
    if (saving || nameProblem || englishProblem || (!account && codeProblem))
      return;
    setSaving(true);
    setError(null);
    try {
      if (account)
        await apiRequest<Account>(
          `/accounting/accounts/${encodeURIComponent(account.code)}`,
          {
            method: "PATCH",
            body: {
              nameAr: nameAr.trim(),
              nameEn: nameEn.trim(),
              ...(canMove ? { parentCode: parent } : {}),
              ...(canBeCash ? { isCash } : {}),
            },
          },
        );
      else
        await apiRequest<Account>("/accounting/accounts", {
          method: "POST",
          body: {
            code: code.trim(),
            type,
            nameAr: nameAr.trim(),
            ...(nameEn.trim() ? { nameEn: nameEn.trim() } : {}),
            parentCode: parent,
            isHeading,
            isCash: canBeCash && isCash,
          },
        });
      onSaved();
    } catch (reason) {
      setError(
        accountingError(
          reason,
          isArabic,
          p("تعذر حفظ الحساب.", "Could not save the account."),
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
      title={
        account
          ? p("تعديل الحساب", "Edit account")
          : p("حساب جديد", "New account")
      }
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
        {account?.isSystem && (
          <p className="text-sm text-text-secondary">
            {p(
              "التطبيق يسجّل في هذا الحساب تلقائياً، فلا يتغير إلا اسمه.",
              "The app posts to this account by itself, so only its name changes.",
            )}
          </p>
        )}
        {!account && (
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label={p("النوع", "Type")}
              name="type"
              onChange={(event) => setType(event.target.value as AccountType)}
              required
              value={type}
            >
              {TYPE_ORDER.map((key) => (
                <option key={key} value={key}>
                  {say(ACCOUNT_TYPES[key], isArabic)}
                </option>
              ))}
            </SelectField>
            <TextField
              dir="ltr"
              error={checked ? codeProblem : undefined}
              inputMode="numeric"
              label={p("رقم الحساب", "Account number")}
              maxLength={8}
              name="code"
              onChange={(event) => setCode(event.target.value)}
              required
              value={code}
            />
          </div>
        )}
        <TextField
          error={checked ? nameProblem : undefined}
          label={p("الاسم بالعربية", "Arabic name")}
          maxLength={120}
          name="nameAr"
          onChange={(event) => setNameAr(event.target.value)}
          required
          value={nameAr}
        />
        <TextField
          dir="ltr"
          error={checked ? englishProblem : undefined}
          label={p("الاسم بالإنجليزية", "English name")}
          maxLength={120}
          name="nameEn"
          onChange={(event) => setNameEn(event.target.value)}
          required={Boolean(account)}
          value={nameEn}
        />
        {canMove && headings.length > 1 && (
          <SelectField
            label={p("تحت عنوان", "Under the heading")}
            name="parentCode"
            onChange={(event) => setParentCode(event.target.value)}
            value={parent}
          >
            {headings.map((one) => (
              <option key={one.code} value={one.code}>
                {`${one.code} · ${accountText(one, isArabic)}`}
              </option>
            ))}
          </SelectField>
        )}
        {!account && (
          <SettingToggleRow
            checked={isHeading}
            description={p(
              "تُجمع تحته حسابات أخرى، ولا يُسجَّل فيه شيء.",
              "Other accounts go under it, and nothing is posted to it.",
            )}
            isArabic={isArabic}
            label={p("عنوان لحسابات تحته", "A heading for other accounts")}
            onChange={setIsHeading}
          />
        )}
        {canBeCash && (
          <SettingToggleRow
            checked={isCash}
            description={p(
              "مثل حساب بنكي ثانٍ. يدخل في قائمة التدفقات النقدية.",
              "Such as a second bank account. The cash flow statement follows it.",
            )}
            isArabic={isArabic}
            label={p("فيه نقد أو رصيد بنكي", "Holds cash or a bank balance")}
            onChange={setIsCash}
          />
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} variant="secondary">
            {p("إلغاء", "Cancel")}
          </Button>
          <Button loading={saving} type="submit">
            {p("حفظ الحساب", "Save account")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
