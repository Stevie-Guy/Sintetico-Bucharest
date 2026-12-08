import { Request, Response } from "express";
import { MatchAgeCategory, UserRole } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma"; // Verifica sa fie aceeasi cale ca in teren.controller.ts
import { getAuth } from "../../middleware/require-auth";
const VALID_AGE_CATEGORIES = Object.values(MatchAgeCategory);

function validateChampionshipPayload(body: any) {
  const errors: string[] = [];

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 3 || name.length > 128) {
    errors.push("Numele competitiei trebuie sa aiba intre 3 si 128 de caractere.");
  }

  if (!VALID_AGE_CATEGORIES.includes(body.ageCategory)) {
    errors.push(`Categoria de varsta invalida. Valori permise: ${VALID_AGE_CATEGORIES.join(", ")}.`);
  }

  const startDate = new Date(body.startDate);
  const endDate = new Date(body.endDate);
  if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
    errors.push("Perioada (startDate si endDate) trebuie sa contina date valide (ex: YYYY-MM-DD).");
  } else if (endDate < startDate) {
    errors.push("Data de final nu poate fi inaintea datei de inceput.");
  }

  const maxParticipants = Number(body.maxParticipants);
  if (!Number.isInteger(maxParticipants) || maxParticipants < 2 || maxParticipants > 256) {
    errors.push("Numarul maxim de participanti trebuie sa fie un numar intreg intre 2 si 256.");
  }

  const rules = typeof body.rules === "string" ? body.rules.trim() : "";
  if (rules.length < 10) {
    errors.push("Regulamentul trebuie sa aiba cel putin 10 caractere.");
  }

  const prizes = typeof body.prizes === "string" ? body.prizes.trim() : "";
  if (prizes.length < 3) {
    errors.push("Premiile trebuie sa aiba cel putin 3 caractere.");
  }

  return {
    errors,
    data: {
      name,
      ageCategory: body.ageCategory as MatchAgeCategory,
      startDate,
      endDate,
      maxParticipants,
      rules,
      prizes,
    },
  };
}

/** GET /api/championships - Lista tuturor campionatelor */
export async function listChampionships(_req: Request, res: Response) {
  try {
    const championships = await prisma.championship.findMany({
      orderBy: { startDate: "asc" },
      include: {
        organizer: {
          select: { id: true, name: true, email: true },
        },
        participants: { select: { userId: true } },
      },
    });
    res.json({ championships });
  } catch (err) {
    console.error("Eroare la listarea campionatelor:", err);
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Nu s-au putut incarca campionatele." } });
  }
}

/** POST /api/championships - Creare campionat (doar Organizator sau Admin) */
export async function createChampionship(req: Request, res: Response) {
  try {
    const { user } = getAuth(res);
    if (!user || (user.role !== UserRole.CHAMPIONSHIP_ORGANIZER )) {
      res.status(403).json({
        error: { code: "FORBIDDEN", message: "Doar organizatorii de campionate pot crea un campionat." },
      });
      return;
    }

    const { errors, data } = validateChampionshipPayload(req.body);
    if (errors.length > 0) {
      res.status(400).json({ error: { code: "VALIDATION_ERROR", message: errors[0], details: errors } });
      return;
    }

    const championship = await prisma.championship.create({
      data: {
        ...data,
        organizerId: user.id,
      },
      include: {
        organizer: { select: { id: true, name: true, email: true } },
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
      include: { organizer: { select: { id: true, name: true, email: true } } },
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
  try {
    const user = (req as any).user;
    const  id  = String(req.params.id);

    const existing = await prisma.championship.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: { code: "NOT_FOUND", message: "Campionatul nu a fost gasit." } });
      return;
    }

    if (existing.organizerId !== user.id && user.role !== UserRole.ADMIN) {
      res.status(403).json({
        error: { code: "FORBIDDEN", message: "Doar organizatorul campionatului sau administratorul il poate modifica." },
      });
      return;
    }

    const { errors, data } = validateChampionshipPayload(req.body);
    if (errors.length > 0) {
      res.status(400).json({ error: { code: "VALIDATION_ERROR", message: errors[0], details: errors } });
      return;
    }

    const updated = await prisma.championship.update({
      where: { id },
      data,
      include: {
        organizer: { select: { id: true, name: true, email: true } },
      },
    });

    res.json({ championship: updated });
  } catch (err) {
    console.error("Eroare la actualizarea campionatului:", err);
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Nu s-a putut actualiza campionatul." } });
  }
}

function getAgeCategoryFromDob(dateOfBirth: Date, referenceDate: Date = new Date()): MatchAgeCategory {
  let age = referenceDate.getFullYear() - dateOfBirth.getFullYear();
  const m = referenceDate.getMonth() - dateOfBirth.getMonth();
  if (m < 0 || (m === 0 && referenceDate.getDate() < dateOfBirth.getDate())) {
    age--;
  }
  if (age < 12) return MatchAgeCategory.U12;
  if (age < 15) return MatchAgeCategory.U15;
  if (age < 18) return MatchAgeCategory.U18;
  if (age < 35) return MatchAgeCategory.SENIOR;
  return MatchAgeCategory.VETERANS_35_PLUS;
}

/** POST /api/championships/:id/join - Inscriere jucator la campionat */
export async function joinChampionship(req: Request, res: Response) {
  try {
    const { user } = getAuth(res);
    const id = String(req.params.id);

    if (user.role !== UserRole.PLAYER && user.role !== UserRole.CHAMPIONSHIP_ORGANIZER) {
      res.status(403).json({
        error: { code: "FORBIDDEN", message: "Doar jucatorii se pot inscrie la un campionat." },
      });
      return;
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, dateOfBirth: true },
    });

    if (!dbUser?.dateOfBirth) {
      res.status(400).json({
        error: {
          code: "MISSING_DOB",
          message: "Completeaza data nasterii in profil pentru a te putea inscrie.",
        },
      });
      return;
    }

    const championship = await prisma.championship.findUnique({
      where: { id },
      include: { participants: { select: { userId: true } } },
    });

    if (!championship) {
      res.status(404).json({ error: { code: "NOT_FOUND", message: "Campionatul nu a fost gasit." } });
      return;
    }

    if (new Date() >= championship.startDate) {
      res.status(400).json({
        error: { code: "ALREADY_STARTED", message: "Campionatul a inceput deja." },
      });
      return;
    }

    const alreadyJoined = championship.participants.some((p) => p.userId === user.id);
    if (alreadyJoined) {
      res.status(400).json({
        error: { code: "ALREADY_JOINED", message: "Esti deja inscris la acest campionat." },
      });
      return;
    }

    if (championship.participants.length >= championship.maxParticipants) {
      res.status(400).json({
        error: { code: "FULL", message: "Nu mai sunt locuri disponibile in acest campionat." },
      });
      return;
    }

    const userCategory = getAgeCategoryFromDob(dbUser.dateOfBirth);
    if (userCategory !== championship.ageCategory) {
      res.status(400).json({
        error: {
          code: "AGE_CATEGORY_MISMATCH",
          message: `Inscrierea este permisa doar pentru categoria ${championship.ageCategory}.`,
        },
      });
      return;
    }

    await prisma.championshipParticipant.create({
      data: { championshipId: id, userId: user.id },
    });

    res.status(201).json({ joined: true });
  } catch (err) {
    console.error("Eroare la inscrierea in campionat:", err);
    res.status(500).json({
      error: { code: "INTERNAL_ERROR", message: "Nu s-a putut realiza inscrierea." },
    });
  }
}

/** DELETE /api/championships/:id/join - Retragere jucator inainte de inceperea campionatului */
export async function leaveChampionship(req: Request, res: Response) {
  try {
    const { user } = getAuth(res);
    const id = String(req.params.id);

    const championship = await prisma.championship.findUnique({ where: { id } });
    if (!championship) {
      res.status(404).json({ error: { code: "NOT_FOUND", message: "Campionatul nu a fost gasit." } });
      return;
    }

    if (new Date() >= championship.startDate) {
      res.status(400).json({
        error: {
          code: "ALREADY_STARTED",
          message: "Nu te mai poti retrage dupa inceperea campionatului.",
        },
      });
      return;
    }

    const existing = await prisma.championshipParticipant.findUnique({
      where: { championshipId_userId: { championshipId: id, userId: user.id } },
    });

    if (!existing) {
      res.status(404).json({
        error: { code: "NOT_JOINED", message: "Nu esti inscris la acest campionat." },
      });
      return;
    }

    await prisma.championshipParticipant.delete({
      where: { championshipId_userId: { championshipId: id, userId: user.id } },
    });

    res.json({ left: true });
  } catch (err) {
    console.error("Eroare la retragerea din campionat:", err);
    res.status(500).json({
      error: { code: "INTERNAL_ERROR", message: "Nu s-a putut realiza retragerea." },
    });
  }
}