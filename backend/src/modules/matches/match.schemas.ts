import { z } from "zod";
import { paginationShape } from "../reservations/reservation.schemas";
import { calendarDate } from "../teren/schedule.schemas";
import { MATCH_OCCUPANCIES } from "./match.rules";

export const matchPaginationSchema = z.strictObject(paginationShape);
export const matchIdSchema = z.object({ id: z.uuid() });
export const joinMatchSchema = z.strictObject({}).default({});
export const matchAgeCategorySchema = z.enum(["U12", "U15", "U18", "SENIOR", "VETERANS_35_PLUS"]);
export const createMatchSchema = z.strictObject({
  reservationId: z.uuid(),
  // Offset explicit, ca ora să nu depindă de fusul orar al clientului/serverului.
  startsAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  maxPlayers: z.number().int().positive().max(2147483647),
  ageCategory: matchAgeCategorySchema,
});

/** US-09: filtrele listei de meciuri; toate sunt opționale și se pot combina. */
export const matchListQuerySchema = z.strictObject({
  ...paginationShape,
  // Text căutat în numele și adresa terenului; textul gol înseamnă „fără căutare”.
  q: z.string().trim().max(100, "Textul căutat poate avea cel mult 100 de caractere.").optional()
    .transform((value) => value || undefined),
  sector: z.enum(["SECTOR_1", "SECTOR_2", "SECTOR_3", "SECTOR_4", "SECTOR_5", "SECTOR_6"]).optional(),
  // Ziua meciului, în ora României.
  date: calendarDate.optional(),
  ageCategory: matchAgeCategorySchema.optional(),
  occupancy: z.enum(MATCH_OCCUPANCIES).optional(),
});
export type CreateMatchInput = z.infer<typeof createMatchSchema>;
export type MatchPagination = z.infer<typeof matchPaginationSchema>;
export type MatchListQuery = z.infer<typeof matchListQuerySchema>;
