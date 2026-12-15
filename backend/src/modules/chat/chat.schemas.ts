import { z } from "zod";
import { MESSAGE_MAX_LENGTH } from "./chat.rules";

export const sendMessageSchema = z.strictObject({
  text: z
    .string("Scrie un mesaj.")
    .trim()
    .min(1, "Mesajul nu poate fi gol.")
    .max(MESSAGE_MAX_LENGTH, `Mesajul poate avea cel mult ${MESSAGE_MAX_LENGTH} de caractere.`),
  /** Id ales de aplicație, același la retrimiterea aceluiași mesaj. */
  clientId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/, "Identificatorul mesajului nu este valid."),
});
export type SendMessageInput = z.infer<typeof sendMessageSchema>;

const cursor = z.coerce.number().int().min(0).max(2_147_483_647).optional();

/**
 * Paginare după cursor, nu după număr de pagină: mesajele noi ar muta paginile în timp ce utilizatorul citește.
 * `before` = mesajele mai vechi decât id-ul dat, `after` = cele mai noi; fără ele, ultimele mesaje.
 */
export const messagesQuerySchema = z
  .strictObject({ before: cursor, after: cursor, limit: z.coerce.number().int().min(1).max(100).default(30) })
  .refine((q) => q.before === undefined || q.after === undefined, {
    path: ["after"],
    error: "Folosește fie before, fie after.",
  });
export type MessagesQuery = z.infer<typeof messagesQuerySchema>;
