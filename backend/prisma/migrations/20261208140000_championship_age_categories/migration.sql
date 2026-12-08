-- Campionatele pot avea mai multe categorii de vârstă. Categoria existentă devine primul element din listă.
ALTER TABLE "championships" ADD COLUMN "age_categories" "MatchAgeCategory"[];
UPDATE "championships" SET "age_categories" = ARRAY["age_category"];
ALTER TABLE "championships" ALTER COLUMN "age_categories" SET NOT NULL;
ALTER TABLE "championships" DROP COLUMN "age_category";
