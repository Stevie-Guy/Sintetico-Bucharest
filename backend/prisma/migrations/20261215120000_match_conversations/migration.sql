-- US-18: conversația fiecărui meci și mesajele ei.
CREATE TABLE "match_conversations" (
    "match_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_conversations_pkey" PRIMARY KEY ("match_id")
);

CREATE TABLE "match_messages" (
    "id" SERIAL NOT NULL,
    "match_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "client_id" VARCHAR(64) NOT NULL,
    "text" VARCHAR(1000) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "match_messages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "match_messages_match_id_id_idx" ON "match_messages"("match_id", "id");
CREATE INDEX "match_messages_author_id_idx" ON "match_messages"("author_id");
CREATE UNIQUE INDEX "match_messages_match_id_author_id_client_id_key" ON "match_messages"("match_id", "author_id", "client_id");

ALTER TABLE "match_conversations" ADD CONSTRAINT "match_conversations_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "match_messages" ADD CONSTRAINT "match_messages_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "match_conversations"("match_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "match_messages" ADD CONSTRAINT "match_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Meciurile existente primesc conversație, dacă nu au trecut deja cele 5 zile de la încheiere.
INSERT INTO "match_conversations" ("match_id")
SELECT "id" FROM "matches" WHERE "ends_at" > now() - INTERVAL '5 days';
