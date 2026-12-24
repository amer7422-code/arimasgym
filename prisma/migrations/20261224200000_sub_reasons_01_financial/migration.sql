-- SUB-REASONS-01: Subscription settings → 10. Reasons for financial changes (owner said «نعم» on 2026-12-24).
-- Ready-made reasons staff pick from when money changes, and when the discount and instalment-reschedule reasons are
-- asked. The modes keep today's behaviour: no reason on a discount (HIDDEN), an optional one on a reschedule. Refunds,
-- credit notes, cancelled point-of-sale sales and seller changes keep their required reason; their lists only suggest.
-- subscriptions.discount_reason keeps the reason given for a discount at sale.
--
-- Rollback (owner's yes first):
--   ALTER TABLE "subscriptions" DROP COLUMN "discount_reason";
--   ALTER TABLE "subscription_settings" DROP CONSTRAINT "subscription_settings_reason_modes_chk",
--     DROP COLUMN "discount_reason_mode", DROP COLUMN "discount_reasons", DROP COLUMN "refund_reasons",
--     DROP COLUMN "credit_note_reasons", DROP COLUMN "sale_cancel_reasons", DROP COLUMN "seller_change_reasons",
--     DROP COLUMN "reschedule_reason_mode", DROP COLUMN "reschedule_reasons";

ALTER TABLE "subscription_settings"
  ADD COLUMN "discount_reason_mode" VARCHAR(10) NOT NULL DEFAULT 'HIDDEN',
  ADD COLUMN "discount_reasons" VARCHAR(60)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(60)[],
  ADD COLUMN "refund_reasons" VARCHAR(60)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(60)[],
  ADD COLUMN "credit_note_reasons" VARCHAR(60)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(60)[],
  ADD COLUMN "sale_cancel_reasons" VARCHAR(60)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(60)[],
  ADD COLUMN "seller_change_reasons" VARCHAR(60)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(60)[],
  ADD COLUMN "reschedule_reason_mode" VARCHAR(10) NOT NULL DEFAULT 'OPTIONAL',
  ADD COLUMN "reschedule_reasons" VARCHAR(60)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(60)[],
  ADD CONSTRAINT "subscription_settings_reason_modes_chk" CHECK (
    "discount_reason_mode" IN ('HIDDEN', 'OPTIONAL', 'REQUIRED')
    AND "reschedule_reason_mode" IN ('HIDDEN', 'OPTIONAL', 'REQUIRED')
  );

-- The suggested reasons, so the lists are not empty; the owner edits them in the section.
UPDATE "subscription_settings" SET
  "discount_reasons" = ARRAY['عرض ترويجي', 'عضو قديم', 'موظف أو قريب موظف', 'موافقة الإدارة']::VARCHAR(60)[],
  "refund_reasons" = ARRAY['إلغاء الاشتراك', 'دفع بالخطأ', 'دفع مكرر', 'ظروف صحية']::VARCHAR(60)[],
  "credit_note_reasons" = ARRAY['خطأ في الفاتورة', 'خصم بعد البيع', 'إرجاع']::VARCHAR(60)[],
  "sale_cancel_reasons" = ARRAY['خطأ في الطلب', 'إرجاع المنتج', 'عدول العميل']::VARCHAR(60)[],
  "seller_change_reasons" = ARRAY['سُجل باسم موظف آخر بالخطأ', 'تحويل العميل لموظف آخر']::VARCHAR(60)[],
  "reschedule_reasons" = ARRAY['ظروف مالية', 'طلب العضو', 'تعديل موعد الراتب']::VARCHAR(60)[]
WHERE "id" = 1;

ALTER TABLE "subscriptions" ADD COLUMN "discount_reason" VARCHAR(500);
