import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { AppState } from "react-native";
import { io } from "socket.io-client";
import { ApiError } from "@/api/client";
import { resolveApiUrl } from "@/api/api-url";
import { errorMessage } from "@/lib/use-resource";
import { listMessages, sendMessage, type ChatMessage } from "./api";

/** Un mesaj scris aici, care încă nu a fost confirmat de server. */
export interface PendingMessage {
  clientId: string;
  text: string;
  createdAt: string;
  /** Motivul pentru care nu s-a trimis; null cât timp e pe drum. */
  error: string | null;
}

const RETRY_MS = 3000;

const newClientId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;

/** Adaugă mesaje fără dubluri (același mesaj poate veni și prin HTTP, și prin socket), ordonate după id. */
function merge(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

const isTemporary = (err: unknown) => !(err instanceof ApiError) || err.status === 0 || err.status >= 500;

/**
 * US-18: conversația unui meci, la zi cât timp ecranul e deschis.
 *
 * Mesajele noi vin prin socket. La fiecare conectare (și reconectare, ex. după ce telefonul a fost blocat) se cer
 * prin HTTP mesajele apărute între timp, ca să nu lipsească nimic din perioada fără conexiune.
 * Cu `token` null nu se conectează (ex. perspectiva nu are acces la conversație).
 */
export function useConversation(token: string | null, matchId: string) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  /**
   * Până la ce id avem sigur toate mesajele; null înainte de prima încărcare. Avansează doar la citirile prin HTTP,
   * nu la mesajele din socket: acelea pot veni înainte să fie recuperate cele pierdute dinaintea lor.
   */
  const syncedId = useRef<number | null>(null);
  const loadingOlderRef = useRef(false);
  // Mesajele se trimit pe rând, ca să ajungă în ordinea în care au fost scrise.
  const sendQueue = useRef<Promise<void>>(Promise.resolve());

  const add = useCallback((incoming: ChatMessage[]) => {
    const ids = new Set(incoming.map((m) => m.clientId));
    setMessages((current) => merge(current, incoming));
    setPending((current) => (current.some((p) => ids.has(p.clientId)) ? current.filter((p) => !ids.has(p.clientId)) : current));
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!token) return;
      let active = true;
      let syncing = false;
      let syncAgain = false;
      let retryTimer: ReturnType<typeof setTimeout> | undefined;

      async function sync() {
        if (!token) return;
        if (syncing) {
          syncAgain = true;
          return;
        }
        syncing = true;
        clearTimeout(retryTimer);
        try {
          do {
            syncAgain = false;
            let more = true;
            while (more) {
              const from = syncedId.current;
              const page = await listMessages(token, matchId, from === null ? {} : { after: from });
              if (!active) return;
              add(page.messages);
              syncedId.current = page.messages.at(-1)?.id ?? from ?? 0;
              if (from === null) setHasOlder(page.hasMore);
              more = from !== null && page.hasMore;
            }
          } while (syncAgain);
          setLoaded(true);
          setError(null);
        } catch (err) {
          if (!active) return;
          setError(errorMessage(err));
          if (isTemporary(err)) retryTimer = setTimeout(sync, RETRY_MS);
        } finally {
          syncing = false;
        }
      }

      const url = resolveApiUrl();
      const socket = url
        ? io(url, { auth: { token }, transports: ["websocket"], forceNew: true, reconnectionDelayMax: RETRY_MS })
        : null;
      socket?.on("connect", () => {
        setConnected(true);
        void sync();
      });
      socket?.on("disconnect", () => setConnected(false));
      socket?.on("connect_error", () => {
        setConnected(false);
        // Conexiune refuzată de server (ex. sesiune expirată): citirea prin HTTP arată motivul.
        // La erorile de rețea, Socket.IO reîncearcă singur (`active`).
        if (!socket.active) void sync();
      });
      socket?.on("match:message", (message: ChatMessage) => {
        if (message.matchId === matchId) add([message]);
      });

      // În fundal, telefonul oprește conexiunea; la revenire nu așteptăm să observe singură.
      const appState = AppState.addEventListener("change", (state) => {
        if (state !== "active") return;
        if (socket && !socket.connected) socket.connect();
        void sync();
      });

      // Istoricul nu așteaptă conexiunea în timp real.
      void sync();

      return () => {
        active = false;
        clearTimeout(retryTimer);
        appState.remove();
        socket?.removeAllListeners();
        socket?.disconnect();
        setConnected(false);
      };
    }, [token, matchId, add]),
  );

  const loadOlder = useCallback(async () => {
    const oldest = messages[0];
    if (!token || !oldest || !hasOlder || loadingOlderRef.current) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const page = await listMessages(token, matchId, { before: oldest.id });
      add(page.messages);
      setHasOlder(page.hasMore);
    } catch {
      // Se reîncearcă la următoarea derulare.
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }, [token, matchId, messages, hasOlder, add]);

  const deliver = useCallback(
    (clientId: string, text: string) => {
      if (!token) return;
      sendQueue.current = sendQueue.current.then(async () => {
        try {
          add([await sendMessage(token, matchId, { text, clientId })]);
        } catch (err) {
          setPending((current) => current.map((p) => (p.clientId === clientId ? { ...p, error: errorMessage(err) } : p)));
        }
      });
    },
    [token, matchId, add],
  );

  /** Mesajul apare imediat în conversație, ca „se trimite”, și e confirmat când răspunde serverul. */
  const send = useCallback(
    (text: string) => {
      const clientId = newClientId();
      setPending((current) => [...current, { clientId, text, createdAt: new Date().toISOString(), error: null }]);
      deliver(clientId, text);
    },
    [deliver],
  );

  const retry = useCallback(
    (message: PendingMessage) => {
      setPending((current) => current.map((p) => (p.clientId === message.clientId ? { ...p, error: null } : p)));
      deliver(message.clientId, message.text);
    },
    [deliver],
  );

  return { messages, pending, loaded, connected, error, hasOlder, loadingOlder, loadOlder, send, retry };
}
