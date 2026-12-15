import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { env } from "../config/env";
import { AppError } from "../errors/app-error";
import { authenticateToken } from "../modules/auth/auth.service";

/**
 * Evenimentele în timp real (Socket.IO). Conexiunea doar livrează evenimente de la server la aplicație;
 * modificările se fac prin API-ul HTTP, cu aceleași validări și erori ca restul rutelor.
 *
 * Fiecare conexiune intră în camera utilizatorului. Serverul trimite evenimentele către utilizatori, iar
 * destinatarii se citesc din baza de date la fiecare eveniment, deci nu există abonări de ținut la zi.
 */

// Limita lui setTimeout; peste ea, Node ar rula funcția imediat.
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

const userRoom = (userId: string) => `user:${userId}`;
const sessionRoom = (sessionId: string) => `session:${sessionId}`;

let io: Server | null = null;

/** Pornește Socket.IO pe serverul HTTP. Aplicația trimite token-ul de sesiune în `auth.token`. */
export function attachRealtime(server: HttpServer): Server {
  io = new Server(server, { cors: { origin: env.CORS_ORIGINS }, serveClient: false, maxHttpBufferSize: 10_000 });

  io.use(async (socket, next) => {
    try {
      const token: unknown = socket.handshake.auth.token;
      if (typeof token !== "string" || !token) throw new AppError(401, "UNAUTHENTICATED", "Trebuie să te autentifici.");
      const { sessionId, expiresAt, user } = await authenticateToken(token);
      socket.data = { userId: user.id, sessionId, expiresAt: expiresAt.getTime() };
      next();
    } catch (err) {
      const known = err instanceof AppError;
      if (!known) console.error(err);
      const error = new Error(known ? err.message : "A apărut o eroare neașteptată.");
      next(Object.assign(error, { data: { code: known ? err.code : "INTERNAL_ERROR" } }));
    }
  });

  io.on("connection", (socket) => {
    const { userId, sessionId, expiresAt } = socket.data as { userId: string; sessionId: string; expiresAt: number };
    void socket.join([userRoom(userId), sessionRoom(sessionId)]);
    // O conexiune deschisă nu trebuie să țină mai mult decât sesiunea.
    const timer = setTimeout(() => socket.disconnect(true), Math.min(expiresAt - Date.now(), MAX_TIMEOUT_MS));
    socket.on("disconnect", () => clearTimeout(timer));
  });

  return io;
}

/** Trimite un eveniment tuturor dispozitivelor conectate ale utilizatorilor. Fără Socket.IO pornit, nu face nimic. */
export function emitToUsers(userIds: string[], event: string, payload: unknown): void {
  if (io && userIds.length > 0) io.to(userIds.map(userRoom)).emit(event, payload);
}

/** Închide conexiunile unei sesiuni (la deconectare). */
export function disconnectSession(sessionId: string): void {
  io?.in(sessionRoom(sessionId)).disconnectSockets(true);
}
