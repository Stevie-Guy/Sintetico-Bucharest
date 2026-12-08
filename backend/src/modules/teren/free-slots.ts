/**
 * Calculul intervalelor libere ale unui teren într-o zi (US-06, US-07), fără acces la baza de date.
 *
 * Intervalele libere nu se salvează: o oră de început e liberă dacă intervalul
 * [început, început + durată) se încadrează în programul terenului și nu se suprapune
 * cu niciun interval ocupat (blocare a administratorului sau rezervare PENDING/APPROVED).
 * Orele de început sunt din 15 în 15 minute, aliniate la ceas (09:00, 09:15, 09:30…).
 * Toate valorile sunt minute de la miezul nopții, ora locală a terenului.
 */

/** Duratele în care se poate rezerva un teren: 1h, 1h30, 2h, 3h. */
export const RESERVATION_DURATIONS = [60, 90, 120, 180] as const;
export type ReservationDuration = (typeof RESERVATION_DURATIONS)[number];

/** Pasul dintre două ore de început posibile. */
export const SLOT_STEP_MINUTES = 15;

export interface MinuteRange {
  startsAt: number;
  endsAt: number;
}

/** Intervale semi-deschise [start, end): un interval care se termină la 10:00 nu ocupă 10:00. */
export function rangesOverlap(a: MinuteRange, b: MinuteRange): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt;
}

export function freeStartTimes(input: {
  opensAt: number;
  closesAt: number;
  durationMinutes: number;
  busy: MinuteRange[];
}): number[] {
  const { opensAt, closesAt, durationMinutes, busy } = input;
  const first = Math.ceil(opensAt / SLOT_STEP_MINUTES) * SLOT_STEP_MINUTES;
  const starts: number[] = [];
  for (let startsAt = first; startsAt + durationMinutes <= closesAt; startsAt += SLOT_STEP_MINUTES) {
    const candidate = { startsAt, endsAt: startsAt + durationMinutes };
    if (!busy.some((range) => rangesOverlap(candidate, range))) starts.push(startsAt);
  }
  return starts;
}
