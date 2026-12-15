import { expiredMatchesEndedBy, isConversationExpired } from "../../src/modules/chat/chat.rules";
import { messagesQuerySchema, sendMessageSchema } from "../../src/modules/chat/chat.schemas";

describe("expirarea conversației", () => {
  const endsAt = new Date("2026-12-10T18:00:00Z");

  it("expiră la exact 5 zile după ora de final", () => {
    expect(isConversationExpired(endsAt, new Date("2026-12-15T17:59:59.999Z"))).toBe(false);
    expect(isConversationExpired(endsAt, new Date("2026-12-15T18:00:00Z"))).toBe(true);
    expect(expiredMatchesEndedBy(new Date("2026-12-15T18:00:00Z"))).toEqual(endsAt);
  });
});

describe("validarea mesajelor", () => {
  const clientId = "abcd-1234";

  it("curăță spațiile de la capete și păstrează rândurile și emoji-urile", () => {
    expect(sendMessageSchema.parse({ text: "  Salut ⚽\npe mâine ", clientId }).text).toBe("Salut ⚽\npe mâine");
  });

  it("respinge mesajul gol, prea lung, fără clientId valid sau cu câmpuri în plus", () => {
    for (const input of [
      { text: "   ", clientId }, { text: "a".repeat(1001), clientId }, { clientId }, { text: "a" },
      { text: "a", clientId: "scurt" }, { text: "a", clientId, authorId: "x" },
    ]) expect(sendMessageSchema.safeParse(input).success).toBe(false);
    expect(sendMessageSchema.safeParse({ text: "a".repeat(1000), clientId }).success).toBe(true);
  });

  it("acceptă un singur cursor", () => {
    expect(messagesQuerySchema.parse({})).toEqual({ limit: 30 });
    expect(messagesQuerySchema.parse({ after: "0" }).after).toBe(0);
    for (const query of [{ before: "1", after: "2" }, { before: "x" }, { after: "-1" }, { limit: "101" }]) {
      expect(messagesQuerySchema.safeParse(query).success).toBe(false);
    }
  });
});
