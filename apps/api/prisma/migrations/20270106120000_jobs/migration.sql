-- CreateEnum
CREATE TYPE "JobKind" AS ENUM ('BOOKING_CONFIRMED', 'BOOKING_REMINDER', 'BOOKING_CANCELLED');

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN "customer_email" VARCHAR(254);

-- CreateTable
CREATE TABLE "jobs" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "kind" "JobKind" NOT NULL,
    "booking_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "run_at" TIMESTAMPTZ(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "done_at" TIMESTAMPTZ(3),
    "last_error" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "jobs_done_at_run_at_idx" ON "jobs"("done_at", "run_at");

-- CreateIndex
CREATE UNIQUE INDEX "jobs_subject_id_kind_key" ON "jobs"("subject_id", "kind");

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_booking_id_business_id_fkey" FOREIGN KEY ("booking_id", "business_id") REFERENCES "bookings"("id", "business_id") ON DELETE CASCADE ON UPDATE CASCADE;


GRANT SELECT, INSERT, UPDATE ON "jobs" TO gahunda_app;
ALTER TABLE "jobs" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own_business" ON "jobs" USING ("business_id" = (SELECT current_business()));

-- The worker serves every business, and the wall shows it none. This function is the one door: it runs with its owner's
-- rights, hands out ids and nothing else, and each job is then done as the business it belongs to.
-- Taking a job moves it into the future: if the worker dies, another one finds it there again.
CREATE FUNCTION claim_jobs(now_at timestamptz, how_many integer, lease interval, max_attempts integer)
  RETURNS TABLE (id uuid, business_id uuid, kind "JobKind", booking_id uuid, subject_id uuid, attempts integer)
  LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp
BEGIN ATOMIC
  UPDATE jobs j SET attempts = j.attempts + 1, run_at = now_at + lease
  WHERE j.id IN (
    SELECT d.id FROM jobs d WHERE d.done_at IS NULL AND d.run_at <= now_at AND d.attempts < max_attempts
    ORDER BY d.run_at LIMIT how_many FOR UPDATE SKIP LOCKED
  )
  RETURNING j.id, j.business_id, j.kind, j.booking_id, j.subject_id, j.attempts;
END;
-- Everybody may run a new function unless told otherwise.
REVOKE EXECUTE ON FUNCTION claim_jobs FROM PUBLIC;
GRANT EXECUTE ON FUNCTION claim_jobs TO gahunda_app;
