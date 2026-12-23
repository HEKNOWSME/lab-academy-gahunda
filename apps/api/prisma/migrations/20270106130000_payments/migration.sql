-- AlterEnum
ALTER TYPE "JobKind" ADD VALUE 'PAYMENT_CHECK';
ALTER TYPE "JobKind" ADD VALUE 'PAYMENT_REFUND';

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('STARTED', 'PAID', 'FAILED', 'REFUNDING', 'REFUNDED');

-- CreateEnum
CREATE TYPE "LedgerKind" AS ENUM ('DEPOSIT', 'REFUND');

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "phone" VARCHAR(16) NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" "Currency" NOT NULL,
    "status" "PaymentStatus" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_entries" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "kind" "LedgerKind" NOT NULL,
    "amount" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payments_booking_id_idx" ON "payments"("booking_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_id_business_id_key" ON "payments"("id", "business_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_entries_payment_id_business_id_kind_key" ON "ledger_entries"("payment_id", "business_id", "kind");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_booking_id_business_id_fkey" FOREIGN KEY ("booking_id", "business_id") REFERENCES "bookings"("id", "business_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_payment_id_business_id_fkey" FOREIGN KEY ("payment_id", "business_id") REFERENCES "payments"("id", "business_id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "payments" ADD CONSTRAINT "payments_amount" CHECK ("amount" > 0);
-- One question on the customer's phone at a time. Not "one paid": money that arrived twice is written down twice, and
-- one of the two goes back.
ALTER TABLE "payments" ADD CONSTRAINT "payments_one_question" EXCLUDE ("booking_id" WITH =) WHERE ("status" = 'STARTED');
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_sign" CHECK (("kind" = 'DEPOSIT' AND "amount" > 0) OR ("kind" = 'REFUND' AND "amount" < 0));

GRANT SELECT, INSERT, UPDATE ON "payments" TO gahunda_app;
-- The ledger only grows: a mistake is corrected with a new line, never by changing an old one.
GRANT SELECT, INSERT ON "ledger_entries" TO gahunda_app;
ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own_business" ON "payments" USING ("business_id" = (SELECT current_business()));
ALTER TABLE "ledger_entries" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own_business" ON "ledger_entries" USING ("business_id" = (SELECT current_business()));
