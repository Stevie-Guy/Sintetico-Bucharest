import type { MatchAgeCategory } from "../../generated/prisma/enums";
import { AppError } from "../../errors/app-error";
import { AgeCategory, calculateAgeCategory } from "../profile/age-category";

const categories: Record<AgeCategory, MatchAgeCategory> = {
  [AgeCategory.Under12]: "UNDER_12", [AgeCategory.Age12To15]: "AGE_12_15", [AgeCategory.Age15To18]: "AGE_15_18",
  [AgeCategory.Age18To21]: "AGE_18_21",
  [AgeCategory.Seniori]: "SENIOR", [AgeCategory.Veterani35Plus]: "VETERANS_35_PLUS",
};

/** Categoria de meci (și de campionat) corespunzătoare datei nașterii. */
export function matchCategoryFromBirth(dateOfBirth: Date, now = new Date()): MatchAgeCategory {
  return categories[calculateAgeCategory(dateOfBirth, now)];
}

/** Textul afișat pentru o categorie (ex. `AGE_18_21` → „18-21”). */
export function matchCategoryLabel(category: MatchAgeCategory): string {
  return (Object.keys(categories) as AgeCategory[]).find((label) => categories[label] === category) ?? category;
}

export function requireMatchingAge(dateOfBirth: Date | null, allowed: readonly MatchAgeCategory[], now = new Date()) {
  if (!dateOfBirth) throw new AppError(400, "DATE_OF_BIRTH_REQUIRED", "Completează data nașterii în profil înainte de înscriere.");
  // Meciul poate avea mai multe categorii: jucătorul trebuie să fie în oricare dintre ele.
  const category = matchCategoryFromBirth(dateOfBirth, now);
  if (!allowed.includes(category)) {
    throw new AppError(403, "AGE_CATEGORY_MISMATCH",
      `Categoria ta de vârstă (${matchCategoryLabel(category)}) nu corespunde. ` +
        `${allowed.length === 1 ? "Categoria" : "Categoriile"} meciului: ${allowed.map(matchCategoryLabel).join(", ")}.`);
  }
}

interface JoinableMatch {
  startsAt: Date; endsAt: Date; maxPlayers: number; participantCount: number; ageCategories: readonly MatchAgeCategory[];
}

/** US-10: condițiile de înscriere pentru un jucător neînscris la un meci cu rezervarea aprobată. */
export function requireCanJoin(match: JoinableMatch, dateOfBirth: Date | null, now = new Date()) {
  if (match.endsAt <= now) throw new AppError(409, "MATCH_ENDED", "Meciul s-a încheiat.");
  if (match.startsAt <= now) throw new AppError(409, "MATCH_STARTED", "Meciul a început deja.");
  if (match.participantCount >= match.maxPlayers) throw new AppError(409, "MATCH_FULL", "Meciul nu mai are locuri libere.");
  requireMatchingAge(dateOfBirth, match.ageCategories, now);
}

/** De ce nu se poate înscrie jucătorul (aceleași reguli și mesaje ca la înscriere); null dacă se poate. */
export function joinBlock(match: JoinableMatch, dateOfBirth: Date | null, now = new Date()) {
  try {
    requireCanJoin(match, dateOfBirth, now);
    return null;
  } catch (err) {
    if (err instanceof AppError) return { code: err.code, message: err.message };
    throw err;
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

/**
 * US-14: după ora de final, creatorul are prioritate la introducerea rezultatului timp de
 * `CREATOR_RESULT_PRIORITY_MS`; după aceea îl poate introduce și oricare participant.
 */
export const CREATOR_RESULT_PRIORITY_MS = 2 * 60 * 60 * 1000;

/** Momentul de la care și participanții (nu doar creatorul) pot introduce rezultatul. */
export function participantsCanSubmitFrom(endsAt: Date): Date {
  return new Date(endsAt.getTime() + CREATOR_RESULT_PRIORITY_MS);
}

/**
 * US-14: cine și când poate introduce rezultatul.
 * - doar o dată (apoi îl poate corecta doar Administratorul);
 * - doar după ora de final;
 * - creatorul oricând după final, chiar dacă nu e înscris; participanții după perioada de prioritate a creatorului.
 */
export function requireCanSubmitResult(
  match: { endsAt: Date; status: "SCHEDULED" | "FINISHED" },
  user: { isCreator: boolean; isParticipant: boolean },
  now = new Date(),
) {
  if (match.status === "FINISHED") {
    throw new AppError(409, "RESULT_ALREADY_SUBMITTED", "Rezultatul a fost deja introdus. Doar un administrator îl mai poate corecta.");
  }
  if (!user.isCreator && !user.isParticipant) {
    throw new AppError(403, "NOT_MATCH_MEMBER", "Doar creatorul meciului sau un participant poate introduce rezultatul.");
  }
  if (now < match.endsAt) throw new AppError(409, "MATCH_NOT_ENDED", "Rezultatul se poate introduce doar după ora de final a meciului.");
  if (!user.isCreator && now < participantsCanSubmitFrom(match.endsAt)) {
    throw new AppError(403, "CREATOR_PRIORITY", "În primele 2 ore după final, doar creatorul meciului poate introduce rezultatul.");
  }
}

/**
 * US-14: echipele din rezultat. Fiecare participant înscris e în exact una dintre echipe, nimeni
 * altcineva nu apare, iar fiecare echipă are cel puțin un jucător (deci meciul are minimum 2 participanți).
 */
export function validateTeams(participantIds: readonly string[], teamA: readonly string[], teamB: readonly string[]) {
  if (participantIds.length < 2) {
    throw new AppError(409, "NOT_ENOUGH_PARTICIPANTS", "Rezultatul se poate introduce doar pentru un meci cu cel puțin 2 participanți.");
  }
  if (teamA.length === 0 || teamB.length === 0) {
    throw new AppError(400, "INVALID_TEAMS", "Fiecare echipă trebuie să aibă cel puțin un jucător.");
  }
  const registered = new Set(participantIds);
  const seen = new Set<string>();
  for (const id of [...teamA, ...teamB]) {
    if (!registered.has(id)) throw new AppError(400, "INVALID_TEAMS", "În echipe pot fi doar participanții înscriși la meci.");
    if (seen.has(id)) throw new AppError(400, "INVALID_TEAMS", "Un jucător poate fi într-o singură echipă.");
    seen.add(id);
  }
  if (seen.size !== registered.size) {
    throw new AppError(400, "INVALID_TEAMS", "Toți participanții trebuie împărțiți în cele două echipe.");
  }
}
