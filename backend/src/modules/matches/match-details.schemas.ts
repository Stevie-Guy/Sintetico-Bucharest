import { z } from "zod";

/**
 * US-08: detaliile meciului alese de jucător. Se trimit odată cu rezervarea (`createReservationSchema`), pentru că
 * fiecare rezervare are un meci; ora meciului este intervalul rezervat.
 */
export const matchAgeCategorySchema = z.enum(["UNDER_12", "AGE_12_15", "AGE_15_18", "AGE_18_21", "SENIOR", "VETERANS_35_PLUS"]);
export const matchDetailsShape = {
  maxPlayers: z.number().int().positive().max(2147483647),
  // Una sau mai multe categorii; duplicatele se elimină.
  ageCategories: z.array(matchAgeCategorySchema).min(1, "Alege cel puțin o categorie de vârstă.")
    .transform((values) => [...new Set(values)]),
};
const matchDetailsSchema = z.object(matchDetailsShape);
export type MatchDetailsInput = z.infer<typeof matchDetailsSchema>;
