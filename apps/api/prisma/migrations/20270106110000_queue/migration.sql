-- CreateEnum
CREATE TYPE "TicketStatus" AS ENUM ('WAITING', 'CALLED', 'DONE', 'LEFT');

-- AlterTable
ALTER TABLE "businesses" ADD COLUMN "queue" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "queue_days" (
    "business_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "last_number" INTEGER NOT NULL,

    CONSTRAINT "queue_days_pkey" PRIMARY KEY ("business_id","day")
);

-- CreateTable
CREATE TABLE "queue_tickets" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "number" INTEGER NOT NULL,
    "service_id" UUID NOT NULL,
    "resource_id" UUID,
    "booking_id" UUID,
    "name" VARCHAR(80) NOT NULL,
    "status" "TicketStatus" NOT NULL DEFAULT 'WAITING',
    "turn_at" TIMESTAMPTZ(3) NOT NULL,
    "called_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "queue_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bookings_id_business_id_key" ON "bookings"("id", "business_id");

-- CreateIndex
CREATE UNIQUE INDEX "queue_tickets_booking_id_business_id_key" ON "queue_tickets"("booking_id", "business_id");

-- CreateIndex
CREATE UNIQUE INDEX "queue_tickets_business_id_day_number_key" ON "queue_tickets"("business_id", "day", "number");

-- AddForeignKey
ALTER TABLE "queue_days" ADD CONSTRAINT "queue_days_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_tickets" ADD CONSTRAINT "queue_tickets_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_tickets" ADD CONSTRAINT "queue_tickets_service_id_business_id_fkey" FOREIGN KEY ("service_id", "business_id") REFERENCES "services"("id", "business_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_tickets" ADD CONSTRAINT "queue_tickets_resource_id_business_id_fkey" FOREIGN KEY ("resource_id", "business_id") REFERENCES "resources"("id", "business_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_tickets" ADD CONSTRAINT "queue_tickets_booking_id_business_id_fkey" FOREIGN KEY ("booking_id", "business_id") REFERENCES "bookings"("id", "business_id") ON DELETE CASCADE ON UPDATE CASCADE;


-- One person at a time in a room, whoever presses the button and how often.
ALTER TABLE "queue_tickets" ADD CONSTRAINT "queue_tickets_one_in_a_room"
  EXCLUDE ("resource_id" WITH =, "day" WITH =) WHERE ("status" = 'CALLED');
ALTER TABLE "queue_tickets" ADD CONSTRAINT "queue_tickets_called_somewhere" CHECK ("status" <> 'CALLED' OR ("resource_id" IS NOT NULL AND "called_at" IS NOT NULL));

GRANT SELECT, INSERT, UPDATE ON "queue_days", "queue_tickets" TO gahunda_app;
ALTER TABLE "queue_days" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own_business" ON "queue_days" USING ("business_id" = (SELECT current_business()));
ALTER TABLE "queue_tickets" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own_business" ON "queue_tickets" USING ("business_id" = (SELECT current_business()));

-- Tells every API server that a queue changed, when the transaction commits and only then. In the database, so no
-- code path can forget it. The message is an id: whoever hears it reads the news with its own rights.
CREATE FUNCTION announce_queue() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('gahunda_queue', NEW.business_id::text);
  RETURN NULL;
END $$;
CREATE TRIGGER "queue_tickets_announce" AFTER INSERT OR UPDATE ON "queue_tickets" FOR EACH ROW EXECUTE FUNCTION announce_queue();
