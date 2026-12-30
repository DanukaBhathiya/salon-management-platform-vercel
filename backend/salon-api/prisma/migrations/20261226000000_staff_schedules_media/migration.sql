-- CreateEnum
CREATE TYPE "FilePurpose" AS ENUM ('SALON_LOGO', 'SALON_GALLERY', 'EMPLOYEE_PHOTO');

-- CreateEnum
CREATE TYPE "FileStatus" AS ENUM ('PENDING', 'READY', 'DELETED');

-- AlterTable
ALTER TABLE "tenant_memberships" ADD COLUMN     "all_branches" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "membership_branches" (
    "tenant_id" UUID NOT NULL,
    "membership_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,

    CONSTRAINT "membership_branches_pkey" PRIMARY KEY ("membership_id","branch_id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "membership_id" UUID,
    "full_name" TEXT NOT NULL,
    "job_title" TEXT,
    "phone" TEXT,
    "status" "RecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "is_public" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_branches" (
    "tenant_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,

    CONSTRAINT "employee_branches_pkey" PRIMARY KEY ("employee_id","branch_id")
);

-- CreateTable
CREATE TABLE "employee_services" (
    "tenant_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,

    CONSTRAINT "employee_services_pkey" PRIMARY KEY ("employee_id","service_id")
);

-- CreateTable
CREATE TABLE "employee_working_hours" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "weekday" SMALLINT NOT NULL,
    "starts_at" SMALLINT NOT NULL,
    "ends_at" SMALLINT NOT NULL,

    CONSTRAINT "employee_working_hours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_breaks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "working_hours_id" UUID NOT NULL,
    "starts_at" SMALLINT NOT NULL,
    "ends_at" SMALLINT NOT NULL,

    CONSTRAINT "employee_breaks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_leaves" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_leaves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "TenantRole" NOT NULL,
    "all_branches" BOOLEAN NOT NULL,
    "branch_ids" UUID[],
    "employee_id" UUID,
    "token_hash" TEXT,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "file_objects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "purpose" "FilePurpose" NOT NULL,
    "employee_id" UUID,
    "object_key" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "status" "FileStatus" NOT NULL DEFAULT 'PENDING',
    "upload_cleared" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "file_objects_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "membership_branches_tenant_id_branch_id_idx" ON "membership_branches"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "employees_membership_id_key" ON "employees"("membership_id");

-- CreateIndex
CREATE UNIQUE INDEX "employees_tenant_id_id_key" ON "employees"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "employees_tenant_id_membership_id_key" ON "employees"("tenant_id", "membership_id");

-- CreateIndex
CREATE INDEX "employee_branches_tenant_id_branch_id_idx" ON "employee_branches"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "employee_branches_tenant_id_employee_id_branch_id_key" ON "employee_branches"("tenant_id", "employee_id", "branch_id");

-- CreateIndex
CREATE INDEX "employee_services_tenant_id_service_id_idx" ON "employee_services"("tenant_id", "service_id");

-- CreateIndex
CREATE INDEX "employee_working_hours_tenant_id_employee_id_branch_id_idx" ON "employee_working_hours"("tenant_id", "employee_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "employee_working_hours_tenant_id_id_key" ON "employee_working_hours"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "employee_working_hours_employee_id_weekday_starts_at_key" ON "employee_working_hours"("employee_id", "weekday", "starts_at");

-- CreateIndex
CREATE INDEX "employee_breaks_tenant_id_working_hours_id_idx" ON "employee_breaks"("tenant_id", "working_hours_id");

-- CreateIndex
CREATE INDEX "employee_leaves_tenant_id_employee_id_ends_at_idx" ON "employee_leaves"("tenant_id", "employee_id", "ends_at");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_token_hash_key" ON "invitations"("token_hash");

-- CreateIndex
CREATE INDEX "invitations_tenant_id_email_idx" ON "invitations"("tenant_id", "email");

-- CreateIndex
CREATE INDEX "invitations_tenant_id_employee_id_idx" ON "invitations"("tenant_id", "employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "file_objects_object_key_key" ON "file_objects"("object_key");

-- CreateIndex
CREATE INDEX "file_objects_tenant_id_purpose_status_idx" ON "file_objects"("tenant_id", "purpose", "status");

-- CreateIndex
CREATE INDEX "file_objects_tenant_id_employee_id_idx" ON "file_objects"("tenant_id", "employee_id");

-- CreateIndex
CREATE INDEX "file_objects_created_at_idx" ON "file_objects"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_memberships_tenant_id_id_key" ON "tenant_memberships"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "membership_branches" ADD CONSTRAINT "membership_branches_tenant_id_membership_id_fkey" FOREIGN KEY ("tenant_id", "membership_id") REFERENCES "tenant_memberships"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_branches" ADD CONSTRAINT "membership_branches_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_tenant_id_membership_id_fkey" FOREIGN KEY ("tenant_id", "membership_id") REFERENCES "tenant_memberships"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_branches" ADD CONSTRAINT "employee_branches_tenant_id_employee_id_fkey" FOREIGN KEY ("tenant_id", "employee_id") REFERENCES "employees"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_branches" ADD CONSTRAINT "employee_branches_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_services" ADD CONSTRAINT "employee_services_tenant_id_employee_id_fkey" FOREIGN KEY ("tenant_id", "employee_id") REFERENCES "employees"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_services" ADD CONSTRAINT "employee_services_tenant_id_service_id_fkey" FOREIGN KEY ("tenant_id", "service_id") REFERENCES "services"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_working_hours" ADD CONSTRAINT "employee_working_hours_tenant_id_employee_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "employee_id", "branch_id") REFERENCES "employee_branches"("tenant_id", "employee_id", "branch_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_breaks" ADD CONSTRAINT "employee_breaks_tenant_id_working_hours_id_fkey" FOREIGN KEY ("tenant_id", "working_hours_id") REFERENCES "employee_working_hours"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_leaves" ADD CONSTRAINT "employee_leaves_tenant_id_employee_id_fkey" FOREIGN KEY ("tenant_id", "employee_id") REFERENCES "employees"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_tenant_id_employee_id_fkey" FOREIGN KEY ("tenant_id", "employee_id") REFERENCES "employees"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file_objects" ADD CONSTRAINT "file_objects_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file_objects" ADD CONSTRAINT "file_objects_tenant_id_employee_id_fkey" FOREIGN KEY ("tenant_id", "employee_id") REFERENCES "employees"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "employee_working_hours"
  ADD CONSTRAINT "employee_working_hours_weekday" CHECK ("weekday" BETWEEN 1 AND 7),
  ADD CONSTRAINT "employee_working_hours_period" CHECK ("starts_at" >= 0 AND "starts_at" < "ends_at" AND "ends_at" <= 1440);
ALTER TABLE "employee_breaks"
  ADD CONSTRAINT "employee_breaks_period" CHECK ("starts_at" >= 0 AND "starts_at" < "ends_at" AND "ends_at" <= 1440);
ALTER TABLE "employee_leaves"
  ADD CONSTRAINT "employee_leaves_period" CHECK ("starts_at" < "ends_at");
ALTER TABLE "invitations"
  ADD CONSTRAINT "invitations_email_lowercase" CHECK ("email" = lower("email")),
  ADD CONSTRAINT "invitations_not_owner" CHECK ("role" <> 'SALON_OWNER');
ALTER TABLE "file_objects"
  ADD CONSTRAINT "file_objects_size" CHECK ("size_bytes" > 0),
  ADD CONSTRAINT "file_objects_employee" CHECK (("purpose" = 'EMPLOYEE_PHOTO') = ("employee_id" IS NOT NULL));

-- Defence in depth: blocks the Supabase Data API. See docs/SECURITY.md.
ALTER TABLE "membership_branches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employees" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_branches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_services" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_working_hours" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_breaks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "employee_leaves" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invitations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "file_objects" ENABLE ROW LEVEL SECURITY;
