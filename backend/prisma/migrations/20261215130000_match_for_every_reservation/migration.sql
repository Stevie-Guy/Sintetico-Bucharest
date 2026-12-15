-- Fiecare rezervare are un meci. Rezervările existente fără meci primesc unul pe tot intervalul, cu numărul de
-- jucători recomandat de teren și categoria de vârstă a celui care a rezervat (Seniori, dacă nu are data nașterii).
-- De acum, API-ul creează rezervarea și meciul în aceeași tranzacție.
INSERT INTO "matches" ("id", "reservation_id", "creator_id", "starts_at", "ends_at", "max_players", "age_categories")
SELECT gen_random_uuid(), r."id", r."player_id", r."starts_at_utc", r."ends_at_utc", t."numar_jucatori",
  ARRAY[CASE
    WHEN a.years IS NULL THEN 'SENIOR'
    WHEN a.years < 12 THEN 'UNDER_12'
    WHEN a.years < 15 THEN 'AGE_12_15'
    WHEN a.years < 18 THEN 'AGE_15_18'
    WHEN a.years < 21 THEN 'AGE_18_21'
    WHEN a.years < 35 THEN 'SENIOR'
    ELSE 'VETERANS_35_PLUS'
  END]::"MatchAgeCategory"[]
FROM "reservations" r
JOIN "terenuri" t ON t."id" = r."field_id"
JOIN "users" u ON u."id" = r."player_id"
CROSS JOIN LATERAL (
  SELECT date_part('year', age((now() AT TIME ZONE 'Europe/Bucharest')::date, u."date_of_birth")) AS years
) a
WHERE NOT EXISTS (SELECT 1 FROM "matches" m WHERE m."reservation_id" = r."id");

-- US-18: conversațiile meciurilor adăugate mai sus.
INSERT INTO "match_conversations" ("match_id")
SELECT m."id" FROM "matches" m
WHERE m."ends_at" > now() - INTERVAL '5 days'
  AND NOT EXISTS (SELECT 1 FROM "match_conversations" c WHERE c."match_id" = m."id");
