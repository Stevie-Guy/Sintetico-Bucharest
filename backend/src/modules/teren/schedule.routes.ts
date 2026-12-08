import { Router } from "express";
import { z } from "zod";
import { AppError } from "../../errors/app-error";
import { getAuth, requireAuth } from "../../middleware/require-auth";
import { requireCompleteProfile } from "../../middleware/require-complete-profile";
import { requireRole } from "../../middleware/require-role";
import { validateBody } from "../../middleware/validate-body";
import {
  availabilityQuerySchema, blockParamsSchema, blockSchema, blocksQuerySchema, fieldParamsSchema, operatingHoursSchema,
  type BlockInput, type OperatingHoursInput,
} from "./schedule.schemas";
import {
  createBlock, deleteBlock, deleteOperatingHours, getOperatingHours, listAvailability, listBlocks, setOperatingHours,
} from "./schedule.service";

function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) throw new AppError(400, "VALIDATION_ERROR", "Parametrii trimiși nu sunt valizi.",
    z.flattenError(result.error).fieldErrors as Record<string, string[]>);
  return result.data;
}

export const scheduleRouter = Router();
scheduleRouter.use(requireAuth);

scheduleRouter.get("/:id/operating-hours", async (req, res) => {
  const { id } = parseInput(fieldParamsSchema, req.params);
  res.json({ operatingHours: await getOperatingHours(id) });
});

scheduleRouter.put("/:id/operating-hours", requireRole("FIELD_ADMIN"), requireCompleteProfile, validateBody(operatingHoursSchema), async (req, res) => {
  const { id } = parseInput(fieldParamsSchema, req.params);
  res.json({ operatingHours: await setOperatingHours(id, getAuth(res).user.id, req.body as OperatingHoursInput) });
});

scheduleRouter.delete("/:id/operating-hours", requireRole("FIELD_ADMIN"), requireCompleteProfile, async (req, res) => {
  const { id } = parseInput(fieldParamsSchema, req.params);
  await deleteOperatingHours(id, getAuth(res).user.id);
  res.status(204).end();
});

// US-07: orele de început libere dintr-o zi, pentru durata aleasă (60, 90, 120 sau 180 de minute).
scheduleRouter.get("/:id/availability", async (req, res) => {
  const { id } = parseInput(fieldParamsSchema, req.params);
  const { date, duration } = parseInput(availabilityQuerySchema, req.query);
  res.json({ slots: await listAvailability(id, date, duration) });
});

// US-06: intervalele indisponibile, marcate de administratorul terenului.
scheduleRouter.get("/:id/blocks", async (req, res) => {
  const { id } = parseInput(fieldParamsSchema, req.params);
  const { date } = parseInput(blocksQuerySchema, req.query);
  res.json({ blocks: await listBlocks(id, date) });
});

scheduleRouter.post("/:id/blocks", requireRole("FIELD_ADMIN"), requireCompleteProfile, validateBody(blockSchema), async (req, res) => {
  const { id } = parseInput(fieldParamsSchema, req.params);
  res.status(201).json({ block: await createBlock(id, getAuth(res).user.id, req.body as BlockInput) });
});

scheduleRouter.delete("/:id/blocks/:blockId", requireRole("FIELD_ADMIN"), requireCompleteProfile, async (req, res) => {
  const { id, blockId } = parseInput(blockParamsSchema, req.params);
  await deleteBlock(id, getAuth(res).user.id, blockId);
  res.status(204).end();
});
