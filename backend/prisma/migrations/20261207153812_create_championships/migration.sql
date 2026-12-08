-- CreateTable
CREATE TABLE "championships" (
    "id" UUID NOT NULL,
    "name" VARCHAR(128) NOT NULL,
    "age_category" "MatchAgeCategory" NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "max_participants" INTEGER NOT NULL,
    "rules" TEXT NOT NULL,
    "prizes" TEXT NOT NULL,
    "organizer_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "championships_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "championships_organizer_id_idx" ON "championships"("organizer_id");

-- CreateIndex
CREATE INDEX "championships_start_date_idx" ON "championships"("start_date");

-- AddForeignKey
ALTER TABLE "championships" ADD CONSTRAINT "championships_organizer_id_fkey" FOREIGN KEY ("organizer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
