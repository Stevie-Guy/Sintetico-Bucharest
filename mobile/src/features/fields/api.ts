import { apiRequest } from "@/api/client";
import type { Sector } from "@/lib/labels";

// US-05: terenuri. US-06: programul și intervalele indisponibile. US-07: intervalele libere, calculate de server.

export interface Field {
  id: string;
  nume: string;
  adresa: string;
  sector: Sector;
  numarJucatori: number;
  adminId: string;
  /** Administratorul terenului; doar numele, fără date de contact. */
  admin: { id: string; name: string | null };
}

export interface FieldInput {
  nume: string;
  adresa: string;
  sector: Sector;
  numarJucatori: number;
}

export interface Page {
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface OperatingHours {
  fieldId: string;
  opensAt: string;
  closesAt: string;
}

/** Duratele în care se poate rezerva un teren, în minute. */
export const RESERVATION_DURATIONS = [60, 90, 120, 180] as const;
export type ReservationDuration = (typeof RESERVATION_DURATIONS)[number];

/** Un interval liber: începe la `startsAt` și durează cât s-a cerut. Nu se salvează pe server. */
export interface FreeSlot {
  date: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: ReservationDuration;
}

/** Interval indisponibil, marcat de administratorul terenului (ex. mentenanță). */
export interface FieldBlock {
  id: string;
  fieldId: string;
  date: string;
  startsAt: string;
  endsAt: string;
}

export interface BlockInput {
  date: string;
  startsAt: string;
  endsAt: string;
}

export function listFields(token: string, params: { page?: number; pageSize?: number; sector?: Sector } = {}) {
  const query = new URLSearchParams();
  if (params.page) query.set("page", String(params.page));
  if (params.pageSize) query.set("pageSize", String(params.pageSize));
  if (params.sector) query.set("sector", params.sector);
  return apiRequest<Page & { fields: Field[] }>(`/api/terenuri?${query}`, { token });
}

/**
 * Terenurile administratorului autentificat. API-ul nu are încă un filtru după proprietar,
 * așa că parcurgem lista (100 pe pagină) și păstrăm doar terenurile proprii.
 */
export async function listOwnFields(token: string, adminId: string): Promise<Field[]> {
  const own: Field[] = [];
  for (let page = 1; page <= 20; page++) {
    const result = await listFields(token, { page, pageSize: 100 });
    own.push(...result.fields.filter((f) => f.adminId === adminId));
    if (!result.hasMore) break;
  }
  return own;
}

export async function getField(token: string, id: string): Promise<Field> {
  const { field } = await apiRequest<{ field: Field }>(`/api/terenuri/${id}`, { token });
  return field;
}

export async function createField(token: string, input: FieldInput): Promise<Field> {
  const { field } = await apiRequest<{ field: Field }>("/api/terenuri", { method: "POST", token, body: input });
  return field;
}

export async function updateField(token: string, id: string, input: FieldInput): Promise<Field> {
  const { field } = await apiRequest<{ field: Field }>(`/api/terenuri/${id}`, { method: "PUT", token, body: input });
  return field;
}

export async function getOperatingHours(token: string, fieldId: string): Promise<OperatingHours | null> {
  const { operatingHours } = await apiRequest<{ operatingHours: OperatingHours | null }>(
    `/api/terenuri/${fieldId}/operating-hours`,
    { token },
  );
  return operatingHours;
}

export async function setOperatingHours(token: string, fieldId: string, input: { opensAt: string; closesAt: string }) {
  const { operatingHours } = await apiRequest<{ operatingHours: OperatingHours }>(
    `/api/terenuri/${fieldId}/operating-hours`,
    { method: "PUT", token, body: input },
  );
  return operatingHours;
}

/** Orele de început libere dintr-o zi pentru durata aleasă (din 15 în 15 minute, încă neîncepute). */
export async function listAvailability(token: string, fieldId: string, date: string, duration: ReservationDuration) {
  const { slots } = await apiRequest<{ slots: FreeSlot[] }>(
    `/api/terenuri/${fieldId}/availability?date=${date}&duration=${duration}`,
    { token },
  );
  return slots;
}

export async function listBlocks(token: string, fieldId: string, date: string) {
  const { blocks } = await apiRequest<{ blocks: FieldBlock[] }>(`/api/terenuri/${fieldId}/blocks?date=${date}`, { token });
  return blocks;
}

export async function addBlock(token: string, fieldId: string, input: BlockInput) {
  const { block } = await apiRequest<{ block: FieldBlock }>(`/api/terenuri/${fieldId}/blocks`, {
    method: "POST",
    token,
    body: input,
  });
  return block;
}

export function deleteBlock(token: string, fieldId: string, blockId: string) {
  return apiRequest<void>(`/api/terenuri/${fieldId}/blocks/${blockId}`, { method: "DELETE", token });
}
