-- UI-KIT-02: screen layouts (owner's rule of Dec 17 that every button and field is customisable; owner's
-- "ابدأ الدفعة الثانية", 2026-12-22). Adds one table and nothing else:
--   * screen_layouts: one row per screen with a JSON object of which fields, buttons and table columns show and
--     which fields are required. The app holds each screen's items and defaults, so an empty table is today's
--     screens. No permission is added: each screen's layout is changed with the settings permission that already
--     guards that screen.
-- No existing row or table changes.
--
-- Rollback: DROP TABLE "screen_layouts"; after the code rollback is deployed (the previous release does not read it).

-- CreateTable
CREATE TABLE "screen_layouts" (
    "screen_key" VARCHAR(64) NOT NULL,
    "layout" JSONB NOT NULL DEFAULT '{}',
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "screen_layouts_pkey" PRIMARY KEY ("screen_key")
);
