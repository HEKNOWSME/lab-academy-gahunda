-- CreateEnum
CREATE TYPE "AnsweredBy" AS ENUM ('MODEL', 'RULES');

-- AlterTable
ALTER TABLE "businesses" ADD COLUMN     "assistant" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "assistant_answers" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "by" "AnsweredBy" NOT NULL,
    "model" VARCHAR(80),
    "tokens" INTEGER NOT NULL DEFAULT 0,
    "ms" INTEGER NOT NULL,
    "helpful" BOOLEAN,
    "question" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assistant_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assistant_days" (
    "day" DATE NOT NULL,
    "tokens" INTEGER NOT NULL,

    CONSTRAINT "assistant_days_pkey" PRIMARY KEY ("day")
);

-- CreateIndex
CREATE INDEX "assistant_answers_business_id_created_at_idx" ON "assistant_answers"("business_id", "created_at");

-- AddForeignKey
ALTER TABLE "assistant_answers" ADD CONSTRAINT "assistant_answers_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;


GRANT SELECT, INSERT, UPDATE, DELETE ON "assistant_answers" TO gahunda_app;
ALTER TABLE "assistant_answers" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own_business" ON "assistant_answers" USING ("business_id" = (SELECT current_business()));

-- One budget for all businesses, so no business owns a row.
GRANT SELECT, INSERT, UPDATE ON "assistant_days" TO gahunda_app;
