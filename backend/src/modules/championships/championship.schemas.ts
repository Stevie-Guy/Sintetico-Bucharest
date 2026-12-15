import { z } from "zod";
import { matchAgeCategorySchema } from "../matches/match-details.schemas";
import { calendarDate } from "../teren/schedule.schemas";

export const championshipIdSchema = z.object({ id: z.uuid() });

/** Limitele numărului de participanți ai unui campionat. */
export const MIN_CHAMPIONSHIP_PARTICIPANTS = 8;
export const MAX_CHAMPIONSHIP_PARTICIPANTS = 512;

/** US-19: datele unui campionat; aceeași formă la creare și la modificare. */
export const championshipInputSchema = z
  .strictObject({
    name: z.string().trim()
      .min(3, "Numele competiției trebuie să aibă cel puțin 3 caractere.")
      .max(128, "Numele competiției poate avea cel mult 128 de caractere."),
    // Una sau mai multe categorii; duplicatele se elimină.
    ageCategories: z.array(matchAgeCategorySchema)
      .min(1, "Alege cel puțin o categorie de vârstă.")
      .transform((values) => [...new Set(values)]),
    startDate: calendarDate,
    endDate: calendarDate,
    maxParticipants: z.number()
      .int("Numărul de participanți trebuie să fie un număr întreg.")
      .min(MIN_CHAMPIONSHIP_PARTICIPANTS, `Numărul de participanți trebuie să fie cel puțin ${MIN_CHAMPIONSHIP_PARTICIPANTS}.`)
      .max(MAX_CHAMPIONSHIP_PARTICIPANTS, `Numărul de participanți poate fi cel mult ${MAX_CHAMPIONSHIP_PARTICIPANTS}.`),
    rules: z.string().trim().min(10, "Regulamentul trebuie să aibă cel puțin 10 caractere."),
    prizes: z.string().trim().min(3, "Premiile trebuie să aibă cel puțin 3 caractere."),
  })
  // Datele sunt `AAAA-LL-ZZ`, deci se pot compara ca text.
  .refine((value) => value.endDate >= value.startDate, {
    message: "Data de final nu poate fi înaintea datei de început.",
    path: ["endDate"],
  })
  .transform((value) => ({ ...value, startDate: new Date(value.startDate), endDate: new Date(value.endDate) }));

export type ChampionshipInput = z.infer<typeof championshipInputSchema>;

/** Filtrul de eligibilitate din lista de campionate (US-20). */
export const CHAMPIONSHIP_ELIGIBILITY_FILTERS = ["AVAILABLE", "UNAVAILABLE"] as const;

/** Filtrele opționale ale listei de campionate. */
export const championshipListQuerySchema = z.strictObject({
  ageCategory: matchAgeCategorySchema.optional(),
  eligibility: z.enum(CHAMPIONSHIP_ELIGIBILITY_FILTERS).optional(),
});
