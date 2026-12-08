-- Categoriile de vârstă: Sub 12, 12-15, 15-18, 18-21, Seniori (21-34), Veterani 35+.
-- Valorile existente se redenumesc (meciurile își păstrează categoria); 18-21 e o categorie nouă.
ALTER TYPE "MatchAgeCategory" RENAME VALUE 'U12' TO 'UNDER_12';
ALTER TYPE "MatchAgeCategory" RENAME VALUE 'U15' TO 'AGE_12_15';
ALTER TYPE "MatchAgeCategory" RENAME VALUE 'U18' TO 'AGE_15_18';
ALTER TYPE "MatchAgeCategory" ADD VALUE 'AGE_18_21' BEFORE 'SENIOR';
