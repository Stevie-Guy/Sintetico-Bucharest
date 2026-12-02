import type { MatchAgeCategory } from "../../generated/prisma/enums";
import { AppError } from "../../errors/app-error";
import { AgeCategory, calculateAgeCategory } from "../profile/age-category";

const categories: Record<AgeCategory, MatchAgeCategory> = {
  [AgeCategory.U12]: "U12", [AgeCategory.U15]: "U15", [AgeCategory.U18]: "U18",
  [AgeCategory.Seniori]: "SENIOR", [AgeCategory.Veterani35Plus]: "VETERANS_35_PLUS",
};

export function validateMatchTime(startsAt: Date, reservation: { startsAtUtc: Date; endsAtUtc: Date }, now = new Date()) {
  if (startsAt <= now) throw new AppError(400, "MATCH_IN_PAST", "Meciul trebuie să înceapă în viitor.");
  if (startsAt < reservation.startsAtUtc || startsAt >= reservation.endsAtUtc) {
    throw new AppError(400, "OUTSIDE_RESERVATION", "Ora meciului trebuie să fie în intervalul rezervat.");
  }
}

export function requireMatchingAge(dateOfBirth: Date | null, category: MatchAgeCategory, now = new Date()) {
  if (!dateOfBirth) throw new AppError(400, "DATE_OF_BIRTH_REQUIRED", "Completează data nașterii în profil înainte de înscriere.");
  if (categories[calculateAgeCategory(dateOfBirth, now)] !== category) {
    throw new AppError(403, "AGE_CATEGORY_MISMATCH", "Categoria ta de vârstă nu corespunde meciului.");
  }
}

/**
 * US-09: filtrele de ocupare ale listei de meciuri.
 * - FREE: are cel puțin un loc liber;
 * - ALMOST_FULL: are 1–2 locuri libere;
 * - ALMOST_EMPTY: are 1–2 participanți și nu e plin.
 */
export const MATCH_OCCUPANCIES = ["FREE", "ALMOST_FULL", "ALMOST_EMPTY"] as const;
export type MatchOccupancy = (typeof MATCH_OCCUPANCIES)[number];
export const ALMOST_FULL_MAX_FREE_PLACES = 2;
export const ALMOST_EMPTY_MAX_PARTICIPANTS = 2;

/** Literele românești cu diacritice și echivalentul lor fără; aceeași listă e folosită în SQL (`translate`). */
export const DIACRITICS_FROM = "ăâîșşțţĂÂÎȘŞȚŢ";
export const DIACRITICS_TO = "aaissttaaisstt";

/**
 * Textul căutat devine un model `LIKE`: litere mici, fără diacritice, cu `%`, `_` și `\` escapate
 * (caută textul literal), încadrat de `%` (oriunde în nume sau adresă).
 */
export function searchPattern(text: string) {
  const plain = [...text.toLowerCase()].map((c) => {
    const index = DIACRITICS_FROM.indexOf(c);
    return index === -1 ? c : DIACRITICS_TO[index];
  }).join("");
  return `%${plain.replace(/[\\%_]/g, "\\$&")}%`;
}
