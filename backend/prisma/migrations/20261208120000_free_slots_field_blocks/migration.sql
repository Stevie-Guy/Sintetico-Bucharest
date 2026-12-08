-- Intervalele libere nu se mai salvează: se calculează din program, blocări și rezervările active.
-- Intervalele publicate existente se șterg; rezervările își păstrează data și orele (copiate la rezervare).

-- DropIndex (index unic parțial pe intervalul publicat)
DROP INDEX "reservations_one_active_per_interval";

-- DropForeignKey
ALTER TABLE "reservations" DROP CONSTRAINT "reservations_availability_id_fkey";

-- DropIndex
DROP INDEX "reservations_availability_id_idx";

-- AlterTable
ALTER TABLE "reservations" DROP COLUMN "availability_id";

-- DropTable
DROP TABLE "field_availability";

-- CreateTable: intervalele indisponibile (US-06)
CREATE TABLE "field_blocks" (
    "id" UUID NOT NULL,
    "field_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "starts_at" INTEGER NOT NULL,
    "ends_at" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "field_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "field_blocks_field_id_date_starts_at_idx" ON "field_blocks"("field_id", "date", "starts_at");

-- AddForeignKey
ALTER TABLE "field_blocks" ADD CONSTRAINT "field_blocks_field_id_fkey" FOREIGN KEY ("field_id") REFERENCES "terenuri"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "field_blocks" ADD CONSTRAINT "field_blocks_valid_interval"
  CHECK ("starts_at" >= 0 AND "ends_at" <= 1440 AND "starts_at" < "ends_at");

-- Două rezervări active (PENDING/APPROVED) nu se pot suprapune pe același teren, nici la scriere directă.
-- Cererile respinse păstrează istoricul și nu blochează intervalul.
-- Nu este exprimabil în modelul Prisma; păstrați-l în migrațiile SQL.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_no_active_overlap"
  EXCLUDE USING gist ("field_id" WITH =, tstzrange("starts_at_utc", "ends_at_utc", '[)') WITH &&)
  WHERE ("status" IN ('PENDING', 'APPROVED'));
