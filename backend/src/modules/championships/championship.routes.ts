import { Router } from "express";
import { requireAuth } from "../../middleware/require-auth";
import { requireCompleteProfile } from "../../middleware/require-complete-profile";
import {
  createChampionship,
  listChampionships,
  updateChampionship,
  getChampionship,
  joinChampionship,
  leaveChampionship,
} from "./championship.controller";

export const championshipRouter = Router();
// Campionatele se văd doar cu cont; acțiunile care modifică date cer profil complet, ca la meciuri.
championshipRouter.use(requireAuth);

championshipRouter.get("/", listChampionships);
championshipRouter.post("/", requireCompleteProfile, createChampionship);
championshipRouter.put("/:id", requireCompleteProfile, updateChampionship);
championshipRouter.get("/:id", getChampionship);
championshipRouter.post("/:id/join", requireCompleteProfile, joinChampionship);
championshipRouter.delete("/:id/join", requireCompleteProfile, leaveChampionship);
