-- AlterEnum
ALTER TYPE "UserStatus" ADD VALUE 'DELETED';

-- A written reason can contain personal data, so it can be removed. Nothing else can change.
CREATE OR REPLACE FUNCTION "reject_history_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."reason" IS NULL AND to_jsonb(NEW) - 'reason' = to_jsonb(OLD) - 'reason' THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'appointment_status_history is append only';
END $$;

-- CreateIndex
CREATE INDEX "notifications_tenant_id_created_at_idx" ON "notifications"("tenant_id", "created_at");
