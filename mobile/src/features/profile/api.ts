import { apiRequest } from "@/api/client";
import type { DominantFoot, PlayerPosition } from "@/lib/labels";

// US-03, US-04: profilul jucătorului. Categoria de vârstă o calculează serverul din data nașterii.
// US-12: rank-ul (poziția după puncte printre toți jucătorii platformei) și punctele din spatele lui.

export interface RankStanding {
  /** Punctele, câștigate sau pierdute după fiecare meci; contul nou pornește de la 0. */
  points: number;
  /** Rank-ul: 1 = cele mai multe puncte; aceleași puncte, același rank. null pentru Administratorul de teren. */
  position: number | null;
}

export interface PlayerProfile {
  id: string;
  email: string;
  /** Numele afișat tuturor, calculat de server: porecla sau, fără ea, prenumele și numele. */
  name: string | null;
  firstName: string | null;
  lastName: string | null;
  nickname: string | null;
  /** ISO; ziua e în primele 10 caractere. */
  dateOfBirth: string | null;
  preferredPosition: PlayerPosition | null;
  dominantFoot: DominantFoot | null;
  phoneNumber: string | null;
  /** „Sub 12”, „12-15”, „15-18”, „18-21”, „Seniori”, „Veterani 35+” sau null fără dată de naștere. */
  ageCategory: string | null;
  rank: RankStanding;
}

export interface ProfileUpdate {
  firstName?: string | null;
  lastName?: string | null;
  nickname?: string | null;
  dateOfBirth?: string | null;
  preferredPosition?: PlayerPosition | null;
  dominantFoot?: DominantFoot | null;
  phoneNumber?: string | null;
}

export async function getProfile(token: string): Promise<PlayerProfile> {
  const { user } = await apiRequest<{ user: PlayerProfile }>("/api/profile", { token });
  return user;
}

export async function updateProfile(token: string, input: ProfileUpdate): Promise<PlayerProfile> {
  const { user } = await apiRequest<{ user: PlayerProfile }>("/api/profile", { method: "PATCH", token, body: input });
  return user;
}
