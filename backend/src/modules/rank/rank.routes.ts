import { Router } from "express";
import { requireAuth } from "../../middleware/require-auth";
import { parseInput } from "../../middleware/parse-input";
import { leaderboardQuerySchema } from "./rank.schemas";
import { listLeaderboard } from "./rank.service";

export const rankRouter = Router();

rankRouter.use(requireAuth);

rankRouter.get("/", async (req, res) => {
  const query = parseInput(leaderboardQuerySchema, req.query);
  res.json(await listLeaderboard(query));
});
