import type { FieldBlock, FieldOperatingHours, Prisma } from "../../generated/prisma/client";
import { AppError } from "../../errors/app-error";
import { prisma } from "../../lib/prisma";
import { freeStartTimes, type MinuteRange, type ReservationDuration } from "./free-slots";
import { formatTime, toMinutes, type BlockInput, type OperatingHoursInput } from "./schedule.schemas";

import { lockOwnedField } from "./field-lock";
import { FIELD_TIME_ZONE, resolveSlotTimes } from "./slot-time";

const ACTIVE_STATUSES = ["PENDING", "APPROVED"] as const;
type Db = Prisma.TransactionClient | typeof prisma;

function presentHours(hours: FieldOperatingHours) {
  return { fieldId: hours.fieldId, opensAt: formatTime(hours.opensAt), closesAt: formatTime(hours.closesAt), timeZone: FIELD_TIME_ZONE };
}

function presentBlock(block: FieldBlock) {
  return {
    id: block.id, fieldId: block.fieldId, date: block.date.toISOString().slice(0, 10),
    startsAt: formatTime(block.startsAt), endsAt: formatTime(block.endsAt), timeZone: FIELD_TIME_ZONE,
  };
}

export const toDbDate = (date: string) => new Date(`${date}T00:00:00.000Z`);

async function requireField(fieldId: string) {
  const field = await prisma.teren.findUnique({ where: { id: fieldId }, select: { id: true } });
  if (!field) throw new AppError(404, "FIELD_NOT_FOUND", "Terenul nu există.");
}

/** Intervalele ocupate dintr-o zi: blocările administratorului și rezervările PENDING/APPROVED. */
export async function busyRanges(db: Db, fieldId: string, date: Date): Promise<{ blocks: MinuteRange[]; reservations: MinuteRange[] }> {
  const select = { startsAt: true, endsAt: true } as const;
  // Secvențial: în tranzacție, interogările folosesc aceeași conexiune.
  const blocks = await db.fieldBlock.findMany({ where: { fieldId, date }, select });
  const reservations = await db.reservation.findMany({ where: { fieldId, date, status: { in: [...ACTIVE_STATUSES] } }, select });
  return { blocks, reservations };
}

export async function getOperatingHours(fieldId: string) {
  await requireField(fieldId);
  const hours = await prisma.fieldOperatingHours.findUnique({ where: { fieldId } });
  return hours ? presentHours(hours) : null;
}

/** Rezervările active care nu s-au terminat încă; programul nu se poate schimba sub ele. */
function upcomingActiveReservations(fieldId: string) {
  return { fieldId, status: { in: [...ACTIVE_STATUSES] }, endsAtUtc: { gt: new Date() } };
}

export async function setOperatingHours(fieldId: string, userId: string, input: OperatingHoursInput) {
  return prisma.$transaction(async (tx) => {
    await lockOwnedField(tx, fieldId, userId);
    const opensAt = toMinutes(input.opensAt);
    const closesAt = toMinutes(input.closesAt);
    const conflict = await tx.reservation.findFirst({ where: {
      ...upcomingActiveReservations(fieldId), OR: [{ startsAt: { lt: opensAt } }, { endsAt: { gt: closesAt } }],
    } });
    if (conflict) {
      throw new AppError(409, "HOURS_CONFLICT", "Există rezervări viitoare în afara noului program. Programul se poate schimba după ce acestea sunt respinse sau se încheie.");
    }
    const hours = await tx.fieldOperatingHours.upsert({
      where: { fieldId }, create: { fieldId, opensAt, closesAt }, update: { opensAt, closesAt },
    });
    return presentHours(hours);
  });
}

export async function deleteOperatingHours(fieldId: string, userId: string) {
  await prisma.$transaction(async (tx) => {
    await lockOwnedField(tx, fieldId, userId);
    if (await tx.reservation.findFirst({ where: upcomingActiveReservations(fieldId), select: { id: true } })) {
      throw new AppError(409, "HOURS_CONFLICT", "Terenul are rezervări viitoare; programul nu se poate șterge.");
    }
    await tx.fieldOperatingHours.deleteMany({ where: { fieldId } });
  });
}

/**
 * Orele de început libere dintr-o zi pentru durata aleasă (US-07).
 * Nu se întorc intervalele care au început deja sau care cad pe ore ambigue/inexistente la schimbarea orei.
 */
export async function listAvailability(fieldId: string, date: string, durationMinutes: ReservationDuration) {
  await requireField(fieldId);
  const hours = await prisma.fieldOperatingHours.findUnique({ where: { fieldId } });
  if (!hours) return [];
  const day = toDbDate(date);
  const { blocks, reservations } = await busyRanges(prisma, fieldId, day);
  const now = new Date();
  return freeStartTimes({ opensAt: hours.opensAt, closesAt: hours.closesAt, durationMinutes, busy: [...blocks, ...reservations] })
    .flatMap((startsAt) => {
      const endsAt = startsAt + durationMinutes;
      const times = resolveSlotTimes({ date: day, startsAt, endsAt });
      if (!times || times.startsAtUtc <= now) return [];
      return [{ date, startsAt: formatTime(startsAt), endsAt: formatTime(endsAt), durationMinutes, timeZone: FIELD_TIME_ZONE, ...times }];
    });
}

export async function listBlocks(fieldId: string, date: string) {
  await requireField(fieldId);
  const blocks = await prisma.fieldBlock.findMany({
    where: { fieldId, date: toDbDate(date) }, orderBy: [{ startsAt: "asc" }, { id: "asc" }],
  });
  return blocks.map(presentBlock);
}

export async function createBlock(fieldId: string, userId: string, input: BlockInput) {
  return prisma.$transaction(async (tx) => {
    await lockOwnedField(tx, fieldId, userId);
    const hours = await tx.fieldOperatingHours.findUnique({ where: { fieldId } });
    if (!hours) throw new AppError(409, "HOURS_NOT_SET", "Configurează programul terenului înainte de a marca intervale indisponibile.");
    const startsAt = toMinutes(input.startsAt);
    const endsAt = toMinutes(input.endsAt);
    if (startsAt < hours.opensAt || endsAt > hours.closesAt) {
      throw new AppError(400, "OUTSIDE_OPERATING_HOURS",
        `Intervalul trebuie să fie în programul ${formatTime(hours.opensAt)}–${formatTime(hours.closesAt)}. În afara programului terenul e oricum indisponibil.`,
        { startsAt: ["Verifică încadrarea intervalului în program."], endsAt: ["Verifică încadrarea intervalului în program."] });
    }
    const date = toDbDate(input.date);
    const overlap = { fieldId, date, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } };
    if (await tx.fieldBlock.findFirst({ where: overlap, select: { id: true } })) {
      throw new AppError(409, "BLOCK_OVERLAP", "Intervalul se suprapune cu un interval indisponibil existent.");
    }
    if (await tx.reservation.findFirst({ where: { ...overlap, status: { in: [...ACTIVE_STATUSES] } }, select: { id: true } })) {
      throw new AppError(409, "BLOCK_HAS_RESERVATION", "Intervalul se suprapune cu o rezervare aprobată sau în așteptare. Respinge întâi cererea în așteptare.");
    }
    return presentBlock(await tx.fieldBlock.create({ data: { fieldId, date, startsAt, endsAt } }));
  });
}

export async function deleteBlock(fieldId: string, userId: string, blockId: string) {
  await prisma.$transaction(async (tx) => {
    await lockOwnedField(tx, fieldId, userId);
    const result = await tx.fieldBlock.deleteMany({ where: { id: blockId, fieldId } });
    if (!result.count) throw new AppError(404, "BLOCK_NOT_FOUND", "Intervalul indisponibil nu există pentru acest teren.");
  });
}
