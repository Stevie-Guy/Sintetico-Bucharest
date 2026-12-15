import { Prisma } from "../../generated/prisma/client";
import { AppError } from "../../errors/app-error";
import { prisma } from "../../lib/prisma";
import { expiredMatchesEndedBy, isConversationExpired } from "./chat.rules";
import type { MessagesQuery, SendMessageInput } from "./chat.schemas";

// US-18: conversația unui meci. Membrii ei sunt participanții înscriși la meci.

const messageFields = {
  id: true, matchId: true, clientId: true, text: true, createdAt: true,
  author: { select: { id: true, name: true } },
} satisfies Prisma.MatchMessageSelect;

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * Blochează conversația. Trimiterea mesajelor și înscrierile trec pe rând prin ea, deci mesajele devin vizibile
 * în ordinea id-ului, iar fiecare mesaj e clar înainte sau după o înscriere.
 */
export async function lockConversation(tx: Prisma.TransactionClient, matchId: string): Promise<void> {
  await tx.$queryRaw`SELECT match_id FROM match_conversations WHERE match_id = ${matchId}::uuid FOR UPDATE`;
}

/** Verifică accesul și întoarce momentul înscrierii, de la care jucătorul vede mesajele. */
async function requireMember(db: Db, matchId: string, userId: string): Promise<Date> {
  const match = await db.match.findUnique({
    where: { id: matchId },
    select: {
      endsAt: true,
      conversation: { select: { matchId: true } },
      participants: { where: { userId }, select: { joinedAt: true } },
    },
  });
  if (!match) throw new AppError(404, "MATCH_NOT_FOUND", "Meciul nu există.");
  const [member] = match.participants;
  if (!member) {
    throw new AppError(403, "NOT_JOINED", "Doar jucătorii înscriși la meci au acces la conversație.");
  }
  // Expirarea se verifică și aici: curățarea rulează periodic, deci poate șterge conversația puțin mai târziu.
  if (!match.conversation || isConversationExpired(match.endsAt)) {
    throw new AppError(410, "CONVERSATION_DELETED", "Conversația acestui meci a fost ștearsă.");
  }
  return member.joinedAt;
}

/** Mesajele trimise după înscrierea utilizatorului, mereu în ordine cronologică. */
export async function listMessages(matchId: string, userId: string, { before, after, limit }: MessagesQuery) {
  const joinedAt = await requireMember(prisma, matchId, userId);
  const forward = after !== undefined;
  const records = await prisma.matchMessage.findMany({
    where: { matchId, createdAt: { gte: joinedAt }, id: { gt: after, lt: before } },
    select: messageFields,
    orderBy: { id: forward ? "asc" : "desc" },
    take: limit + 1,
  });
  const page = records.slice(0, limit);
  return { messages: forward ? page : page.reverse(), hasMore: records.length > limit };
}

/** Salvează mesajul și întoarce și cui trebuie livrat. Același `clientId` trimis din nou întoarce mesajul deja salvat. */
export async function sendMessage(matchId: string, userId: string, { text, clientId }: SendMessageInput) {
  return prisma.$transaction(async (tx) => {
    await lockConversation(tx, matchId);
    await requireMember(tx, matchId, userId);
    const existing = await tx.matchMessage.findUnique({
      where: { matchId_authorId_clientId: { matchId, authorId: userId, clientId } }, select: messageFields,
    });
    const message = existing ?? await tx.matchMessage.create({
      // Ora se ia după blocare, ca ordinea orelor să fie aceeași cu ordinea id-urilor.
      data: { matchId, authorId: userId, clientId, text, createdAt: new Date() }, select: messageFields,
    });
    const recipients = await tx.matchParticipant.findMany({
      where: { matchId, joinedAt: { lte: message.createdAt } }, select: { userId: true },
    });
    return { message, recipientIds: recipients.map((r) => r.userId) };
  });
}

/** Șterge conversațiile expirate, cu mesajele lor; meciul și rezultatul rămân. Întoarce câte a șters. */
export async function deleteExpiredConversations(now = new Date()): Promise<number> {
  const { count } = await prisma.matchConversation.deleteMany({
    where: { match: { endsAt: { lte: expiredMatchesEndedBy(now) } } },
  });
  return count;
}
