-- Rules Prisma's schema cannot express. The database keeps them whatever the code does.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- A resource is never in two places at once. Half-open ranges: 9 to 10 and 10 to 11 do not overlap.
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_no_overlap"
  EXCLUDE USING gist ("resource_id" WITH =, tstzrange("starts_at", "ends_at", '[)') WITH &&) WHERE ("status" <> 'CANCELLED');

ALTER TABLE "bookings" ADD CONSTRAINT "bookings_ends_after_start" CHECK ("ends_at" > "starts_at");
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_price" CHECK ("price_amount" >= 0 AND ("deposit_amount" IS NULL OR "deposit_amount" BETWEEN 1 AND "price_amount"));
ALTER TABLE "services" ADD CONSTRAINT "services_minutes" CHECK ("minutes" BETWEEN 5 AND 1440);
ALTER TABLE "services" ADD CONSTRAINT "services_price" CHECK ("price_amount" >= 0 AND ("deposit_amount" IS NULL OR "deposit_amount" BETWEEN 1 AND "price_amount"));
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_slot_minutes" CHECK ("slot_minutes" BETWEEN 5 AND 240 AND "notice_minutes" >= 0);
ALTER TABLE "opening_hours" ADD CONSTRAINT "opening_hours_valid" CHECK (
  "weekday" BETWEEN 1 AND 7 AND "opens" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "closes" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "closes" > "opens"
);
