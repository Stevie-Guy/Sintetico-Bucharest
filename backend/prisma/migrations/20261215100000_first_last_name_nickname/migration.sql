-- US-03: numele și prenumele separat, plus porecla opțională. Coloana "name" rămâne numele afișat.
ALTER TABLE "users" ADD COLUMN "first_name" VARCHAR(128);
ALTER TABLE "users" ADD COLUMN "last_name" VARCHAR(128);
ALTER TABLE "users" ADD COLUMN "nickname" VARCHAR(30);

-- Numele existente: ultimul cuvânt devine numele de familie, restul prenumele.
-- Un nume dintr-un singur cuvânt devine prenume, iar numele de familie rămâne de completat.
UPDATE "users"
SET "first_name" = regexp_replace(btrim("name"), '\s+\S+$', ''),
    "last_name" = substring(btrim("name") from '\s(\S+)$')
WHERE btrim("name") <> '';
