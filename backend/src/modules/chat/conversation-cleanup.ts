import { deleteExpiredConversations } from "./chat.service";

const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

/** US-18: șterge conversațiile expirate la pornirea serverului și apoi din oră în oră. */
export function startConversationCleanup(): NodeJS.Timeout {
  const run = () =>
    deleteExpiredConversations()
      .then((count) => {
        if (count) console.log(`Conversații de meci șterse: ${count}`);
      })
      // O eroare (ex. baza de date indisponibilă) nu oprește serverul; se reîncearcă la următoarea rulare.
      .catch((err) => console.error("Ștergerea conversațiilor expirate a eșuat:", err));
  void run();
  return setInterval(run, CLEANUP_INTERVAL_MS).unref();
}
