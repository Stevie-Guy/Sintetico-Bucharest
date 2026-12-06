import { z } from "zod";
import { paginationShape } from "../reservations/reservation.schemas";

export const leaderboardQuerySchema = z.strictObject({
  ...paginationShape,
  ageCategory: z.enum(["U12", "U15", "U18", "SENIOR", "VETERANS_35_PLUS"]).optional(),
});

export type LeaderboardAgeCategory = NonNullable<z.infer<typeof leaderboardQuerySchema>["ageCategory"]>;
export type LeaderboardQuery = z.infer<typeof leaderboardQuerySchema>;
