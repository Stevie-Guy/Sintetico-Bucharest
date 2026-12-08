import { z } from "zod";
import { paginationShape } from "../reservations/reservation.schemas";

export const leaderboardQuerySchema = z.strictObject({
  ...paginationShape,
  ageCategory: z.enum(["UNDER_12", "AGE_12_15", "AGE_15_18", "AGE_18_21", "SENIOR", "VETERANS_35_PLUS"]).optional(),
});

export type LeaderboardAgeCategory = NonNullable<z.infer<typeof leaderboardQuerySchema>["ageCategory"]>;
export type LeaderboardQuery = z.infer<typeof leaderboardQuerySchema>;
