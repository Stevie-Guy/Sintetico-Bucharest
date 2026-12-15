/** Textele afișate pentru valorile enum din API (sector, categorie, poziție etc.). */

export type Sector = "SECTOR_1" | "SECTOR_2" | "SECTOR_3" | "SECTOR_4" | "SECTOR_5" | "SECTOR_6";
export const sectors: { value: Sector; label: string }[] = [1, 2, 3, 4, 5, 6].map((n) => ({
  value: `SECTOR_${n}` as Sector,
  label: `Sector ${n}`,
}));
export const sectorLabel = (s: Sector) => sectors.find((x) => x.value === s)?.label ?? s;

export type MatchAgeCategory = "UNDER_12" | "AGE_12_15" | "AGE_15_18" | "AGE_18_21" | "SENIOR" | "VETERANS_35_PLUS";
export const matchCategories: { value: MatchAgeCategory; label: string }[] = [
  { value: "UNDER_12", label: "Sub 12" },
  { value: "AGE_12_15", label: "12-15" },
  { value: "AGE_15_18", label: "15-18" },
  { value: "AGE_18_21", label: "18-21" },
  { value: "SENIOR", label: "Seniori" },
  { value: "VETERANS_35_PLUS", label: "Veterani 35+" },
];
export const matchCategoryLabel = (c: MatchAgeCategory) => matchCategories.find((x) => x.value === c)?.label ?? c;
/** Mai multe categorii într-un singur text, în ordinea vârstei: „18-21 · Seniori”. */
export const matchCategoriesLabel = (list: readonly MatchAgeCategory[]) =>
  matchCategories.filter((x) => list.includes(x.value)).map((x) => x.label).join(" · ");

/** US-09: filtrele de ocupare. „Aproape pline”: 1–2 locuri libere; „aproape goale”: 1–2 participanți. */
export type MatchOccupancy = "FREE" | "ALMOST_FULL" | "ALMOST_EMPTY";
export const matchOccupancies: { value: MatchOccupancy; label: string }[] = [
  { value: "FREE", label: "Cu locuri libere" },
  { value: "ALMOST_FULL", label: "Aproape pline" },
  { value: "ALMOST_EMPTY", label: "Aproape goale" },
];

/** Categoria din profil (texte din API: „Sub 12”, „12-15”, „Seniori”, „Veterani 35+”…) → categoria de meci. */
export const profileCategoryToMatch: Record<string, MatchAgeCategory> = {
  "Sub 12": "UNDER_12",
  "12-15": "AGE_12_15",
  "15-18": "AGE_15_18",
  "18-21": "AGE_18_21",
  Seniori: "SENIOR",
  "Veterani 35+": "VETERANS_35_PLUS",
};

export type PlayerPosition = "PORTAR" | "FUNDAS" | "MIJLOCAS" | "ATACANT";
export const positions: { value: PlayerPosition; label: string }[] = [
  { value: "PORTAR", label: "Portar" },
  { value: "FUNDAS", label: "Fundaș" },
  { value: "MIJLOCAS", label: "Mijlocaș" },
  { value: "ATACANT", label: "Atacant" },
];

export const positionLabel = (p: PlayerPosition) => positions.find((x) => x.value === p)?.label ?? p;

export type DominantFoot = "STANGA" | "DREAPTA" | "AMBIDEXTRU";
export const feet: { value: DominantFoot; label: string }[] = [
  { value: "STANGA", label: "Stâng" },
  { value: "DREAPTA", label: "Drept" },
  { value: "AMBIDEXTRU", label: "Ambidextru" },
];

export const footLabel = (f: DominantFoot) => feet.find((x) => x.value === f)?.label ?? f;

export type ReservationStatus = "PENDING" | "APPROVED" | "REJECTED";
export const reservationStatuses: { value: ReservationStatus; label: string }[] = [
  { value: "PENDING", label: "În așteptare" },
  { value: "APPROVED", label: "Aprobată" },
  { value: "REJECTED", label: "Respinsă" },
];
export const reservationStatusLabel = (s: ReservationStatus) =>
  reservationStatuses.find((x) => x.value === s)?.label ?? s;

/** Număr cu substantiv, după regula din română: „1 jucător”, „5 jucători”, „20 de jucători”, „101 jucători”. */
export function countLabel(count: number, singular: string, plural: string): string {
  if (count === 1) return `1 ${singular}`;
  const lastTwo = count % 100;
  return `${count} ${count === 0 || (lastTwo >= 1 && lastTwo <= 19) ? "" : "de "}${plural}`;
}
