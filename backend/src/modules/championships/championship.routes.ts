import { Router } from "express";
import { requireAuth } from "../../middleware/require-auth";
import {
  createChampionship,
  listChampionships,
  updateChampionship,
  getChampionship,
  joinChampionship,
  leaveChampionship,
} from "./championship.controller";

export const championshipRouter = Router();

championshipRouter.get("/", listChampionships);
championshipRouter.post("/", requireAuth, createChampionship);
championshipRouter.put("/:id", requireAuth, updateChampionship);
championshipRouter.get("/:id", getChampionship);
championshipRouter.post("/:id/join", requireAuth, joinChampionship);
championshipRouter.delete("/:id/join", requireAuth, leaveChampionship);