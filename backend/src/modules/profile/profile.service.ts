import { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { getRankStanding } from "../rank/rank.service";
import { calculateAgeCategory, type AgeCategory } from "./age-category";
import { buildDisplayName } from "./display-name";
import type { UpdateProfileInput } from "./profile.schemas";

export const playerProfileFields = {
  id: true,
  email: true,
  role: true,
  name: true,
  firstName: true,
  lastName: true,
  nickname: true,
  dateOfBirth: true,
  preferredPosition: true,
  dominantFoot: true,
  phoneNumber: true,
  rankPoints: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

type PlayerProfileRecord = Prisma.UserGetPayload<{ select: typeof playerProfileFields }>;

export type PlayerProfile = Omit<PlayerProfileRecord, "rankPoints"> & {
  ageCategory: AgeCategory | null;
  // US-12: punctele și locul printre toți jucătorii platformei.
  rank: Awaited<ReturnType<typeof getRankStanding>>;
};

async function presentProfile({ rankPoints, ...profile }: PlayerProfileRecord): Promise<PlayerProfile> {
  return {
    ...profile,
    ageCategory: profile.dateOfBirth ? calculateAgeCategory(profile.dateOfBirth) : null,
    rank: await getRankStanding({ role: profile.role, rankPoints }),
  };
}

export async function getPlayerProfile(userId: string): Promise<PlayerProfile | null> {
  const profile = await prisma.user.findUnique({
    where: { id: userId },
    select: playerProfileFields,
  });
  return profile ? presentProfile(profile) : null;
}

export async function updatePlayerProfile(userId: string, input: UpdateProfileInput): Promise<PlayerProfile> {
  // Numele afișat depinde și de câmpurile netrimise, deci se calculează din rândul actualizat, în aceeași tranzacție.
  const profile = await prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: userId },
      data: {
        firstName: input.firstName,
        lastName: input.lastName,
        nickname: input.nickname,
        dateOfBirth:
          input.dateOfBirth === undefined
            ? undefined
            : input.dateOfBirth === null
              ? null
              : new Date(`${input.dateOfBirth}T00:00:00.000Z`),
        preferredPosition: input.preferredPosition,
        dominantFoot: input.dominantFoot,
        phoneNumber: input.phoneNumber,
      },
      select: playerProfileFields,
    });
    const name = buildDisplayName(updated);
    if (name === updated.name) return updated;
    return tx.user.update({ where: { id: userId }, data: { name }, select: playerProfileFields });
  });
  return presentProfile(profile);
}
