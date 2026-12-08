import { Request, Response } from "express";
import { Prisma, UserRole } from "../../generated/prisma/client";
import { AppError } from "../../errors/app-error";
import { parseInput } from "../../middleware/parse-input";
import { prisma } from "../../lib/prisma";
import { getAuth } from "../../middleware/require-auth";
import { hasRole } from "../auth/roles";
import { championshipEligibility, type IneligibilityCode } from "./championship.rules";
import { championshipIdSchema, championshipInputSchema, championshipListQuerySchema } from "./championship.schemas";

/**
 * GET /api/championships - Lista campionatelor (US-19/US-20).
 * Filtre opționale: `ageCategory` (campionatele care acceptă categoria) și `eligibility`
 * (`AVAILABLE`: la care utilizatorul se poate înscrie sau e deja înscris; `UNAVAILABLE`: celelalte).
 * Fiecare campionat are `participantCount` și `eligibility` (cu motivul, dacă nu poate participa).
 */
export async function listChampionships(req: Request, res: Response) {
  const { user } = getAuth(res);
  const query = parseInput(championshipListQuerySchema, req.query);

  const [viewer, championships] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { dateOfBirth: true } }),
    prisma.championship.findMany({
      where: query.ageCategory ? { ageCategories: { has: query.ageCategory } } : undefined,
      orderBy: [{ startDate: "asc" }, { id: "asc" }],
      include: {
        organizer: { select: { id: true, name: true } },
        _count: { select: { participants: true } },
        // Doar înscrierea utilizatorului curent, nu lista tuturor participanților.
        participants: { where: { userId: user.id }, select: { userId: true } },
      },
    }),
  ]);

  const now = new Date();
  const presented = championships.map(({ _count, participants, ...championship }) => ({
    ...championship,
    participantCount: _count.participants,
    eligibility: championshipEligibility(
      {
        championship,
        participantCount: _count.participants,
        viewer: { role: user.role, dateOfBirth: viewer.dateOfBirth, isEnrolled: participants.length > 0 },
      },
      now,
    ),
  }));

  const filtered = query.eligibility
    ? presented.filter((c) => (c.eligibility.status === "UNAVAILABLE") === (query.eligibility === "UNAVAILABLE"))
    : presented;
  res.json({ championships: filtered });
}

/** POST /api/championships - Creare campionat (doar Organizator sau Admin) */
export async function createChampionship(req: Request, res: Response) {
  const { user } = getAuth(res);
  // ADMIN trece și el (hasRole), ca să poată crea campionate din perspectiva organizatorului.
  if (!hasRole(user.role, [UserRole.CHAMPIONSHIP_ORGANIZER])) {
    throw new AppError(403, "FORBIDDEN", "Doar organizatorii de campionate pot crea un campionat.");
  }
  // Validarea e în afara `try`, ca erorile ei să ajungă la errorHandler ca 400, cu erorile pe câmpuri.
  const data = parseInput(championshipInputSchema, req.body);

  try {

    const championship = await prisma.championship.create({
      data: {
        ...data,
        organizerId: user.id,
      },
      include: {
        organizer: { select: { id: true, name: true } },
        participants: { select: { userId: true } },
      },
    });

    res.status(201).json({ championship });
  } catch (err) {
    console.error("Eroare la crearea campionatului:", err);
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Nu s-a putut crea campionatul." } });
  }
}

/** GET /api/championships/:id - Detalii campionat */
export async function getChampionship(req: Request, res: Response) {
  try {
    const id = String(req.params.id);
    const championship = await prisma.championship.findUnique({
      where: { id },
      include: { organizer: { select: { id: true, name: true } } },
    });
    if (!championship) {
      res.status(404).json({ error: { code: "NOT_FOUND", message: "Campionatul nu a fost gasit." } });
      return;
    }
    res.json({ championship });
  } catch (err) {
    console.error("Eroare la incarcarea campionatului:", err);
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Nu s-a putut incarca campionatul." } });
  }
}

/** PUT /api/championships/:id - Modificare campionat (doar creatorul sau Admin) */
export async function updateChampionship(req: Request, res: Response) {
  const { user } = getAuth(res);
  const { id } = parseInput(championshipIdSchema, req.params);
  const data = parseInput(championshipInputSchema, req.body);

  try {

    const existing = await prisma.championship.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: { code: "NOT_FOUND", message: "Campionatul nu a fost gasit." } });
      return;
    }

    // Doar Administratorul (orice campionat) și organizatorul de campionat care l-a creat; jucătorii doar se înscriu.
    const isOwnOrganizer = user.role === UserRole.CHAMPIONSHIP_ORGANIZER && existing.organizerId === user.id;
    if (user.role !== UserRole.ADMIN && !isOwnOrganizer) {
      res.status(403).json({
        error: { code: "FORBIDDEN", message: "Doar organizatorul campionatului sau administratorul il poate modifica." },
      });
      return;
    }

    const updated = await prisma.championship.update({
      where: { id },
      data,
      include: {
        organizer: { select: { id: true, name: true } },
      },
    });

    res.json({ championship: updated });
  } catch (err) {
    console.error("Eroare la actualizarea campionatului:", err);
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Nu s-a putut actualiza campionatul." } });
  }
}

/** Codul HTTP al fiecărui motiv pentru care înscrierea e refuzată. */
const JOIN_ERROR_STATUS: Record<IneligibilityCode, number> = {
  NOT_A_PLAYER: 403,
  ENDED: 409,
  ALREADY_STARTED: 409,
  DATE_OF_BIRTH_REQUIRED: 400,
  AGE_CATEGORY_MISMATCH: 403,
  FULL: 409,
};

/**
 * POST /api/championships/:id/join - Inscriere jucator la campionat (US-20).
 * Numărarea locurilor și inserarea se fac sub blocarea campionatului (`FOR UPDATE`),
 * ca două înscrieri simultane să nu depășească numărul maxim de participanți.
 */
export async function joinChampionship(req: Request, res: Response) {
  const { user } = getAuth(res);
  const { id } = parseInput(championshipIdSchema, req.params);

  // Organizatorul și administratorul trec și ei (hasRole), ca la meciuri.
  if (!hasRole(user.role, [UserRole.PLAYER])) {
    throw new AppError(403, "FORBIDDEN", "Doar jucătorii se pot înscrie la un campionat.");
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM championships WHERE id = ${id}::uuid FOR UPDATE`;
      const championship = await tx.championship.findUnique({
        where: { id },
        include: { _count: { select: { participants: true } } },
      });
      if (!championship) throw new AppError(404, "NOT_FOUND", "Campionatul nu a fost găsit.");
      const existing = await tx.championshipParticipant.findUnique({
        where: { championshipId_userId: { championshipId: id, userId: user.id } },
      });
      const dbUser = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { dateOfBirth: true } });
      // Aceleași reguli și mesaje ca în listă (`eligibility`).
      const eligibility = championshipEligibility({
        championship,
        participantCount: championship._count.participants,
        viewer: { role: user.role, dateOfBirth: dbUser.dateOfBirth, isEnrolled: existing !== null },
      });
      if (eligibility.status === "ENROLLED") {
        throw new AppError(409, "ALREADY_JOINED", "Ești deja înscris la acest campionat.");
      }
      if (eligibility.reason) {
        throw new AppError(JOIN_ERROR_STATUS[eligibility.reason.code], eligibility.reason.code, eligibility.reason.message);
      }

      await tx.championshipParticipant.create({ data: { championshipId: id, userId: user.id } });
    });
  } catch (error) {
    // Plasa de siguranță: cheia primară (campionat, jucător) respinge o înscriere dublă.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError(409, "ALREADY_JOINED", "Ești deja înscris la acest campionat.");
    }
    throw error;
  }

  res.status(201).json({ joined: true });
}

/**
 * DELETE /api/championships/:id/join - Retragere jucator inainte de inceperea campionatului (US-20).
 * Folosește aceeași blocare ca înscrierea, ca locurile să rămână corecte.
 */
export async function leaveChampionship(req: Request, res: Response) {
  const { user } = getAuth(res);
  const { id } = parseInput(championshipIdSchema, req.params);

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM championships WHERE id = ${id}::uuid FOR UPDATE`;
    const championship = await tx.championship.findUnique({ where: { id }, select: { startDate: true } });
    if (!championship) throw new AppError(404, "NOT_FOUND", "Campionatul nu a fost găsit.");
    if (new Date() >= championship.startDate) {
      throw new AppError(409, "ALREADY_STARTED", "Nu te mai poți retrage după începerea campionatului.");
    }
    const { count } = await tx.championshipParticipant.deleteMany({ where: { championshipId: id, userId: user.id } });
    if (count === 0) throw new AppError(404, "NOT_JOINED", "Nu ești înscris la acest campionat.");
  });

  res.json({ left: true });
}
