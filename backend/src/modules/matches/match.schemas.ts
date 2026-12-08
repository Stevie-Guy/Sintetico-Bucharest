import { z } from "zod";
import { paginationShape } from "../reservations/reservation.schemas";
import { calendarDate } from "../teren/schedule.schemas";
import { MATCH_OCCUPANCIES } from "./match.rules";

export const matchPaginationSchema = z.strictObject(paginationShape);
export const matchIdSchema = z.object({ id: z.uuid() });
/** Un participant anume al unui meci (`/api/matches/:id/participants/:userId`). */
export const matchParticipantParamsSchema = z.object({ id: z.uuid(), userId: z.uuid() });
export const joinMatchSchema = z.strictObject({}).default({});
export const matchAgeCategorySchema = z.enum(["UNDER_12", "AGE_12_15", "AGE_15_18", "AGE_18_21", "SENIOR", "VETERANS_35_PLUS"]);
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
/** US-14: maximul de goluri al unei echipe, ca să prindă greșelile de tastare. */
export const MAX_SCORE = 99;
const score = z.number().int("Scorul trebuie să fie un număr întreg.").min(0, "Scorul nu poate fi negativ.")
  .max(MAX_SCORE, `Scorul poate fi cel mult ${MAX_SCORE}.`);
const team = z.array(z.uuid()).max(200);

/** US-14: rezultatul meciului; aceeași formă la introducere și la corectarea Administratorului. */
export const matchResultSchema = z.strictObject({ scoreA: score, scoreB: score, teamA: team, teamB: team });

/** US-14: meciurile încheiate. `mine`: create sau jucate de mine; `all`: toate (doar Administrator). */
export const endedMatchesQuerySchema = z.strictObject({
  ...paginationShape,
  scope: z.enum(["mine", "all"]).default("mine"),
});

export type CreateMatchInput = z.infer<typeof createMatchSchema>;
export type MatchPagination = z.infer<typeof matchPaginationSchema>;
export type MatchListQuery = z.infer<typeof matchListQuerySchema>;
export type MatchResultInput = z.infer<typeof matchResultSchema>;
export type EndedMatchesQuery = z.infer<typeof endedMatchesQuerySchema>;
