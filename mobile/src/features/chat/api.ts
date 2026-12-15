import { apiRequest } from "@/api/client";

// US-18: conversația unui meci. Mesajele se trimit și se citesc prin HTTP; cele noi vin prin Socket.IO.

export const MESSAGE_MAX_LENGTH = 1000;
/** Mesajul trimis de butonul de like; în conversație apare mare, fără balon. */
export const LIKE = "👍";
/** Conversația se șterge la atâtea zile după încheierea meciului (regula e aplicată de server). */
export const CONVERSATION_DAYS = 5;
const PAGE_SIZE = 30;

export interface ChatMessage {
  /** Crescător în ordinea trimiterii. */
  id: number;
  matchId: string;
  /** Id-ul ales de aplicația care l-a trimis (vezi `sendMessage`). */
  clientId: string;
  text: string;
  /** ISO UTC. */
  createdAt: string;
  author: { id: string; name: string | null };
}

export interface MessagesPage {
  /** În ordine cronologică. */
  messages: ChatMessage[];
  hasMore: boolean;
}

/** Ultimele mesaje sau, cu un cursor, cele dinainte (`before`) ori de după (`after`) mesajul cu id-ul dat. */
export function listMessages(
  token: string,
  matchId: string,
  cursor: { before?: number; after?: number } = {},
): Promise<MessagesPage> {
  const params = [`limit=${PAGE_SIZE}`, ...Object.entries(cursor).map(([key, id]) => `${key}=${id}`)];
  return apiRequest<MessagesPage>(`/api/matches/${matchId}/conversation/messages?${params.join("&")}`, { token });
}

/** Retrimis cu același `clientId`, mesajul nu se dublează: serverul îl întoarce pe cel deja salvat. */
export async function sendMessage(
  token: string,
  matchId: string,
  input: { text: string; clientId: string },
): Promise<ChatMessage> {
  const { message } = await apiRequest<{ message: ChatMessage }>(`/api/matches/${matchId}/conversation/messages`, {
    method: "POST",
    token,
    body: input,
  });
  return message;
}
