-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('SCHEDULED', 'FINISHED');

-- CreateEnum
CREATE TYPE "MatchTeam" AS ENUM ('A', 'B');

-- AlterTable
ALTER TABLE "match_participants" ADD COLUMN     "team" "MatchTeam";

-- AlterTable
ALTER TABLE "matches" ADD COLUMN     "result_corrected_at" TIMESTAMPTZ(3),
ADD COLUMN     "result_corrected_by_id" UUID,
ADD COLUMN     "result_submitted_at" TIMESTAMPTZ(3),
ADD COLUMN     "result_submitted_by_id" UUID,
ADD COLUMN     "score_a" INTEGER,
ADD COLUMN     "score_b" INTEGER,
ADD COLUMN     "status" "MatchStatus" NOT NULL DEFAULT 'SCHEDULED';

-- CreateIndex
CREATE INDEX "matches_ends_at_id_idx" ON "matches"("ends_at", "id");

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_result_submitted_by_id_fkey" FOREIGN KEY ("result_submitted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_result_corrected_by_id_fkey" FOREIGN KEY ("result_corrected_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- US-14: scorurile sunt nenegative și există exact când meciul e FINISHED, protejat și la scrieri directe.
ALTER TABLE "matches" ADD CONSTRAINT "matches_non_negative_score" CHECK ("score_a" >= 0 AND "score_b" >= 0);
ALTER TABLE "matches" ADD CONSTRAINT "matches_result_matches_status" CHECK (
  ("status" = 'FINISHED' AND "score_a" IS NOT NULL AND "score_b" IS NOT NULL AND "result_submitted_at" IS NOT NULL)
  OR ("status" = 'SCHEDULED' AND "score_a" IS NULL AND "score_b" IS NULL AND "result_submitted_at" IS NULL)
);
