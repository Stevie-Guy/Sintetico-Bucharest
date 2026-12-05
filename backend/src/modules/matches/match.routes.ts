import { Router } from "express";
import { getAuth, requireAuth } from "../../middleware/require-auth";
import { requireCompleteProfile } from "../../middleware/require-complete-profile";
import { requireRole } from "../../middleware/require-role";
import { validateBody } from "../../middleware/validate-body";
import { parseInput } from "../../middleware/parse-input";
import { AppError } from "../../errors/app-error";
import {
  createMatchSchema, endedMatchesQuerySchema, joinMatchSchema, matchIdSchema, matchListQuerySchema, matchPaginationSchema,
  matchParticipantParamsSchema,
  matchResultSchema, type CreateMatchInput, type MatchResultInput,
} from "./match.schemas";
import {
  cancelMatchParticipation, correctResult, createMatch, getMatch, getParticipantDetails, joinMatch, listEligibleReservations, listEndedMatches, listMatches, listParticipants,
  submitResult,
} from "./match.service";

export const matchRouter = Router();
matchRouter.use(requireAuth);

matchRouter.get("/eligible-reservations", requireRole("PLAYER"), async (req, res) => {
  res.json(await listEligibleReservations(getAuth(res).user.id, parseInput(matchPaginationSchema, req.query)));
});
// US-14: meciurile încheiate; toate (`scope=all`) doar pentru Administrator.
matchRouter.get("/ended", async (req, res) => {
  const query = parseInput(endedMatchesQuerySchema, req.query);
  const { user } = getAuth(res);
  if (query.scope === "all" && user.role !== "ADMIN") throw new AppError(403, "FORBIDDEN", "Nu ai acces la această acțiune.");
  res.json(await listEndedMatches(user.id, query));
});
matchRouter.get("/", async (req, res) => {
  res.json(await listMatches(parseInput(matchListQuerySchema, req.query)));
});
matchRouter.post("/", requireRole("PLAYER"), requireCompleteProfile, validateBody(createMatchSchema), async (req, res) => {
  res.status(201).json(await createMatch(getAuth(res).user.id, req.body as CreateMatchInput));
});
matchRouter.get("/:id", async (req, res) => {
  const { id } = parseInput(matchIdSchema, req.params);
  res.json({ match: await getMatch(id) });
});
matchRouter.get("/:id/participants", async (req, res) => {
  const { id } = parseInput(matchIdSchema, req.params);
  res.json(await listParticipants(id, parseInput(matchPaginationSchema, req.query)));
});
// Detaliile unui participant; telefonul doar pentru creatorul meciului și Administrator.
matchRouter.get("/:id/participants/:userId", async (req, res) => {
  const { id, userId } = parseInput(matchParticipantParamsSchema, req.params);
  res.json({ player: await getParticipantDetails(id, userId, getAuth(res).user) });
});
matchRouter.post("/:id/participants", requireRole("PLAYER"), requireCompleteProfile, validateBody(joinMatchSchema), async (req, res) => {
  const { id } = parseInput(matchIdSchema, req.params);
  res.status(201).json({ match: await joinMatch(getAuth(res).user.id, id) });
});
matchRouter.delete("/:id/participants", requireRole("PLAYER"), requireCompleteProfile, async (req, res) => {
  const { id } = parseInput(matchIdSchema, req.params);
  res.json({ match: await cancelMatchParticipation(getAuth(res).user.id, id) });
});
// US-14: introducerea rezultatului (creator sau participant) și corectarea lui (doar Administrator).
matchRouter.post("/:id/result", requireRole("PLAYER"), requireCompleteProfile, validateBody(matchResultSchema), async (req, res) => {
  const { id } = parseInput(matchIdSchema, req.params);
  res.status(201).json({ match: await submitResult(getAuth(res).user.id, id, req.body as MatchResultInput) });
});
matchRouter.put("/:id/result", requireRole("ADMIN"), validateBody(matchResultSchema), async (req, res) => {
  const { id } = parseInput(matchIdSchema, req.params);
  res.json({ match: await correctResult(getAuth(res).user.id, id, req.body as MatchResultInput) });
});
