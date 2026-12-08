import { z } from "zod";
import { RESERVATION_DURATIONS, SLOT_STEP_MINUTES } from "./free-slots";

const startTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Ora trebuie să fie în formatul HH:mm (00:00–23:59).");
const endTime = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, "Ora trebuie să fie în formatul HH:mm (00:00–24:00).");
export const calendarDate = z.iso.date({ error: "Data trebuie să fie validă, în formatul AAAA-LL-ZZ." })
  .refine((value) => !value.startsWith("0000-"), "Anul trebuie să fie între 0001 și 9999.");

export function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export function formatTime(minutes: number): string {
  return `${Math.floor(minutes / 60).toString().padStart(2, "0")}:${(minutes % 60).toString().padStart(2, "0")}`;
}

/** Ora de început a unei rezervări: din 15 în 15 minute (09:00, 09:15…). */
export const slotStartTime = startTime.refine((value) => toMinutes(value) % SLOT_STEP_MINUTES === 0,
  `Ora de început trebuie să fie din ${SLOT_STEP_MINUTES} în ${SLOT_STEP_MINUTES} minute (ex. 18:00, 18:15, 18:30).`);

export const durationSchema = z.literal(RESERVATION_DURATIONS, {
  error: "Durata trebuie să fie de 60, 90, 120 sau 180 de minute.",
});

export const operatingHoursSchema = z.strictObject({ opensAt: startTime, closesAt: endTime })
  .refine((value) => toMinutes(value.opensAt) < toMinutes(value.closesAt), {
    path: ["closesAt"], error: "Ora închiderii trebuie să fie după ora deschiderii, în aceeași zi.",
  });

/** US-06: un interval indisponibil, marcat de administratorul terenului. */
export const blockSchema = z.strictObject({
  date: calendarDate,
  startsAt: startTime,
  endsAt: endTime,
}).refine((value) => toMinutes(value.startsAt) < toMinutes(value.endsAt), {
  path: ["endsAt"], error: "Sfârșitul intervalului trebuie să fie după început, în aceeași zi.",
});

export const fieldParamsSchema = z.object({ id: z.uuid() });
export const blockParamsSchema = fieldParamsSchema.extend({ blockId: z.uuid() });
export const blocksQuerySchema = z.strictObject({ date: calendarDate });
export const availabilityQuerySchema = z.strictObject({
  date: calendarDate,
  duration: z.coerce.number().pipe(durationSchema),
});

export type OperatingHoursInput = z.infer<typeof operatingHoursSchema>;
export type BlockInput = z.infer<typeof blockSchema>;
