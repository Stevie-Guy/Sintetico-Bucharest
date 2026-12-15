import { Router } from "express";
import { getAuth } from "../../middleware/require-auth";
import { requireCompleteProfile } from "../../middleware/require-complete-profile";
import { requireRole } from "../../middleware/require-role";
import { parseInput } from "../../middleware/parse-input";
import { validateBody } from "../../middleware/validate-body";
import { emitToUsers } from "../../realtime/realtime";
import { matchIdSchema } from "../matches/match.schemas";
import { messagesQuerySchema, sendMessageSchema, type SendMessageInput } from "./chat.schemas";
import { listMessages, sendMessage } from "./chat.service";

/** US-18: montat în `matchRouter` (deci după `requireAuth`), la `/api/matches/:id/conversation`. */
export const chatRouter = Router({ mergeParams: true });

chatRouter.get("/messages", async (req, res) => {
  const { id } = parseInput(matchIdSchema, req.params);
  res.json(await listMessages(id, getAuth(res).user.id, parseInput(messagesQuerySchema, req.query)));
});

chatRouter.post("/messages", requireRole("PLAYER"), requireCompleteProfile, validateBody(sendMessageSchema), async (req, res) => {
  const { id } = parseInput(matchIdSchema, req.params);
  const { message, recipientIds } = await sendMessage(id, getAuth(res).user.id, req.body as SendMessageInput);
  // După salvare, deci nimeni nu primește un mesaj care nu există în istoric.
  emitToUsers(recipientIds, "match:message", message);
  res.status(201).json({ message });
});
