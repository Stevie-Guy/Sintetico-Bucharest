/** US-18: regulile conversației unui meci, fără bază de date. */

/** Conversația se șterge la atâtea zile după ora de final a meciului. */
export const CONVERSATION_RETENTION_DAYS = 5;

export const MESSAGE_MAX_LENGTH = 1000;

const RETENTION_MS = CONVERSATION_RETENTION_DAYS * 24 * 60 * 60 * 1000;

/** Meciurile încheiate până la acest moment au conversația expirată. */
export function expiredMatchesEndedBy(now: Date): Date {
  return new Date(now.getTime() - RETENTION_MS);
}

export function isConversationExpired(matchEndsAt: Date, now = new Date()): boolean {
  return matchEndsAt <= expiredMatchesEndedBy(now);
}
