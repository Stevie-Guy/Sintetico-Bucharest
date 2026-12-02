-- AlterTable
ALTER TABLE "match_participants" ADD COLUMN     "rank_before" INTEGER,
ADD COLUMN     "rank_change" INTEGER;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "rank_points" INTEGER NOT NULL DEFAULT 1000;

-- CreateIndex
CREATE INDEX "users_rank_points_idx" ON "users"("rank_points");

-- US-12/US-16: rank-ul nu poate fi negativ, protejat și la scrieri directe.
ALTER TABLE "users" ADD CONSTRAINT "users_non_negative_rank" CHECK ("rank_points" >= 0);
-- US-16: rank-ul dinainte de meci și variația aplicată se salvează împreună.
ALTER TABLE "match_participants" ADD CONSTRAINT "match_participants_rank_snapshot" CHECK (
  ("rank_before" IS NULL AND "rank_change" IS NULL) OR ("rank_before" >= 0 AND "rank_change" IS NOT NULL)
);
