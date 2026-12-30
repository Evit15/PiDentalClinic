-- CreateEnum
CREATE TYPE "CatalogStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- AlterTable
ALTER TABLE "clinics" ADD COLUMN     "service_sequence" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "service_categories" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "search_name" TEXT NOT NULL,
    "description" TEXT,
    "status" "CatalogStatus" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,
    "archived_by" UUID,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "service_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "services" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "search_name" TEXT NOT NULL,
    "description" TEXT,
    "status" "CatalogStatus" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID NOT NULL,
    "updated_by" UUID NOT NULL,
    "archived_by" UUID,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "category_id" UUID NOT NULL,
    "service_code" TEXT NOT NULL,
    "current_price" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'VND',
    "estimated_duration_minutes" INTEGER,
    "submission_id" UUID,

    CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_price_history" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "previous_price" BIGINT,
    "new_price" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'VND',
    "changed_by" UUID NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL,

    CONSTRAINT "service_price_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog_events" (
    "id" UUID NOT NULL,
    "clinic_id" UUID NOT NULL,
    "entity_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "changed_fields" TEXT[],
    "request_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "previous_price" BIGINT,
    "new_price" BIGINT,
    "version" INTEGER NOT NULL,

    CONSTRAINT "catalog_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "service_categories_clinic_id_status_sort_order_search_name_idx" ON "service_categories"("clinic_id", "status", "sort_order", "search_name");

-- CreateIndex
CREATE UNIQUE INDEX "service_categories_clinic_id_id_key" ON "service_categories"("clinic_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "service_categories_clinic_id_search_name_key" ON "service_categories"("clinic_id", "search_name");

-- CreateIndex
CREATE INDEX "services_clinic_id_status_search_name_id_idx" ON "services"("clinic_id", "status", "search_name", "id");

-- CreateIndex
CREATE INDEX "services_clinic_id_category_id_status_idx" ON "services"("clinic_id", "category_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "services_clinic_id_id_key" ON "services"("clinic_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "services_clinic_id_created_by_submission_id_key" ON "services"("clinic_id", "created_by", "submission_id");

-- CreateIndex
CREATE UNIQUE INDEX "services_clinic_id_service_code_key" ON "services"("clinic_id", "service_code");

-- CreateIndex
CREATE UNIQUE INDEX "service_price_history_clinic_id_service_id_version_key" ON "service_price_history"("clinic_id", "service_id", "version");

-- CreateIndex
CREATE INDEX "catalog_events_clinic_id_entity_id_version_id_idx" ON "catalog_events"("clinic_id", "entity_id", "version", "id");

-- AddForeignKey
ALTER TABLE "service_categories" ADD CONSTRAINT "service_categories_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_clinic_id_category_id_fkey" FOREIGN KEY ("clinic_id", "category_id") REFERENCES "service_categories"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_price_history" ADD CONSTRAINT "service_price_history_clinic_id_service_id_fkey" FOREIGN KEY ("clinic_id", "service_id") REFERENCES "services"("clinic_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_price_history" ADD CONSTRAINT "service_price_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog_events" ADD CONSTRAINT "catalog_events_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog_events" ADD CONSTRAINT "catalog_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE services ADD CHECK (current_price BETWEEN 0 AND 999999999999 AND currency = 'VND'),
 ADD CHECK (estimated_duration_minutes BETWEEN 1 AND 1440),
 ADD CHECK ((status = 'ARCHIVED') = (archived_at IS NOT NULL) AND (archived_at IS NULL) = (archived_by IS NULL));
ALTER TABLE service_categories ADD CHECK (sort_order BETWEEN 0 AND 999999),
 ADD CHECK ((status = 'ARCHIVED') = (archived_at IS NOT NULL) AND (archived_at IS NULL) = (archived_by IS NULL));
ALTER TABLE service_price_history ADD CHECK (currency = 'VND' AND new_price BETWEEN 0 AND 999999999999
 AND (previous_price IS NULL OR (previous_price BETWEEN 0 AND 999999999999 AND previous_price <> new_price)));
