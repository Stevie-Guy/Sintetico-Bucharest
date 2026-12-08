-- CreateTable
CREATE TABLE "championship_participants" (
    "championship_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "championship_participants_pkey" PRIMARY KEY ("championship_id","user_id")
);

-- CreateIndex
CREATE INDEX "championship_participants_user_id_idx" ON "championship_participants"("user_id");

-- AddForeignKey
ALTER TABLE "championship_participants" ADD CONSTRAINT "championship_participants_championship_id_fkey" FOREIGN KEY ("championship_id") REFERENCES "championships"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "championship_participants" ADD CONSTRAINT "championship_participants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
