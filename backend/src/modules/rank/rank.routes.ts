import { Router } from "express";
import { requireAuth } from "../../middleware/require-auth";
import { parseInput } from "../../middleware/parse-input";
import { leaderboardQuerySchema, playerIdSchema } from "./rank.schemas";
import { getPlayerProfile, listLeaderboard } from "./rank.service";

export const rankRouter = Router();

rankRouter.use(requireAuth);

rankRouter.get("/", async (req, res) => {
  const query = parseInput(leaderboardQuerySchema, req.query);
  res.json(await listLeaderboard(query));
});

// Profilul public al unui jucător, deschis din clasament.
rankRouter.get("/players/:id", async (req, res) => {
  const { id } = parseInput(playerIdSchema, req.params);
  res.json({ player: await getPlayerProfile(id) });
});
