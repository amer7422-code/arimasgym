-- HR-02A: stable employee profile; login identity remains optional and independently managed.
CREATE TABLE "employee_profiles" (
    "id" UUID NOT NULL,
    "employee_no" SERIAL NOT NULL,
    "full_name" TEXT NOT NULL,
    "user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "employee_profiles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "employee_profiles_employee_no_key"
    ON "employee_profiles"("employee_no");
CREATE UNIQUE INDEX "employee_profiles_user_id_key"
    ON "employee_profiles"("user_id");

ALTER TABLE "employee_profiles"
    ADD CONSTRAINT "employee_profiles_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
