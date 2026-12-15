import { z } from "zod";
import { matchDetailsShape } from "../matches/match-details.schemas";
import { calendarDate, durationSchema, slotStartTime, toMinutes } from "../teren/schedule.schemas";

// US-07: jucătorul alege ziua, ora de început (din 15 în 15 minute) și durata, plus detaliile meciului (US-08).
export const createReservationSchema = z.strictObject({
  date: calendarDate,
  startsAt: slotStartTime,
  durationMinutes: durationSchema,
  ...matchDetailsShape,
}).refine((value) => toMinutes(value.startsAt) + value.durationMinutes <= 24 * 60, {
  path: ["durationMinutes"], error: "Rezervarea trebuie să se încheie în aceeași zi.",
});
export const reservationIdSchema = z.object({ id: z.uuid() });
export const decisionSchema = z.strictObject({ status: z.enum(["APPROVED", "REJECTED"]) });
export const paginationShape = {
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};
export const reservationQuerySchema = z.strictObject({
  ...paginationShape,
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
  date: calendarDate.optional(),
});
export type CreateReservationInput = z.infer<typeof createReservationSchema>;
export type ReservationQuery = z.infer<typeof reservationQuerySchema>;
export type ReservationDecision = z.infer<typeof decisionSchema>["status"];
