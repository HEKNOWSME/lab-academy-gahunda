-- AlterEnum
ALTER TYPE "JobKind" ADD VALUE 'FILE_SWEEP';
ALTER TYPE "JobKind" ADD VALUE 'FILE_EXPIRE';

-- CreateTable
CREATE TABLE "booking_files" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "size" INTEGER NOT NULL,
    "key" VARCHAR(200),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "booking_files_booking_id_idx" ON "booking_files"("booking_id");

-- AddForeignKey
ALTER TABLE "booking_files" ADD CONSTRAINT "booking_files_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_files" ADD CONSTRAINT "booking_files_booking_id_business_id_fkey" FOREIGN KEY ("booking_id", "business_id") REFERENCES "bookings"("id", "business_id") ON DELETE CASCADE ON UPDATE CASCADE;


GRANT SELECT, INSERT, UPDATE, DELETE ON "booking_files" TO gahunda_app;
ALTER TABLE "booking_files" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own_business" ON "booking_files" USING ("business_id" = (SELECT current_business()));
