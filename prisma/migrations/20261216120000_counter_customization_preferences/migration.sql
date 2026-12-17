-- Counter layout preferences are per staff user and never change source records.
CREATE TABLE "counter_customization_preferences" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "page" VARCHAR(32) NOT NULL,
    "settings" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "counter_customization_preferences_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "counter_customization_preferences_user_id_page_key"
    ON "counter_customization_preferences"("user_id", "page");
CREATE INDEX "counter_customization_preferences_page_idx"
    ON "counter_customization_preferences"("page");

ALTER TABLE "counter_customization_preferences"
    ADD CONSTRAINT "counter_customization_preferences_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
