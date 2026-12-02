-- AlterTable
ALTER TABLE "users" ALTER COLUMN "rank_points" SET DEFAULT 0;

-- Toată lumea pornește de la 0 puncte. Conturile care au primit 1000 din migrația anterioară și nu au jucat
-- încă un meci cu rezultat revin la 0.
UPDATE "users" u SET "rank_points" = 0
WHERE NOT EXISTS (SELECT 1 FROM "match_participants" mp WHERE mp."user_id" = u."id" AND mp."rank_change" IS NOT NULL);
