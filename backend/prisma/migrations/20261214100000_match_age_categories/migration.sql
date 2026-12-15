-- Meciurile pot avea mai multe categorii de vârstă. Categoria existentă devine primul element din listă.
ALTER TABLE "matches" ADD COLUMN "age_categories" "MatchAgeCategory"[];
UPDATE "matches" SET "age_categories" = ARRAY["age_category"];
ALTER TABLE "matches" ALTER COLUMN "age_categories" SET NOT NULL;
ALTER TABLE "matches" DROP COLUMN "age_category";
