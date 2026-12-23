-- A time held for an unpaid deposit goes back to everybody after a while.
ALTER TABLE "bookings" ADD COLUMN "expires_at" TIMESTAMPTZ(3);
UPDATE "bookings" SET "expires_at" = "created_at" + interval '30 minutes' WHERE "status" = 'PENDING';
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_pending_expires" CHECK ("status" <> 'PENDING' OR "expires_at" IS NOT NULL);

-- CreateTable
CREATE TABLE "rate_limits" (
    "key" CHAR(64) NOT NULL,
    "full_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rate_limits_pkey" PRIMARY KEY ("key")
);

-- The role the running API signs in with. It owns nothing, so it cannot change tables or switch the rules below off.
-- Roles belong to the whole server, so another database may have made it already. prisma/app-role.ts gives it a password.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'gahunda_app') THEN CREATE ROLE gahunda_app NOLOGIN; END IF;
END $$;
GRANT USAGE ON SCHEMA public TO gahunda_app;

-- Only what the code does today. A table added later is closed until its migration opens it.
GRANT SELECT ON "businesses", "opening_hours", "services", "resources", "service_resources", "users", "memberships" TO gahunda_app;
-- Locking a row (FOR NO KEY UPDATE) needs the right to change one of its columns.
GRANT UPDATE ("name") ON "resources" TO gahunda_app;
GRANT SELECT, INSERT, UPDATE ON "bookings", "idempotency_keys" TO gahunda_app;
GRANT SELECT, INSERT, DELETE ON "sessions" TO gahunda_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "rate_limits" TO gahunda_app;

-- The business the current transaction works for (PrismaService.forTenant). After a transaction the setting is '' and
-- not NULL, and '' is no uuid: nullif turns "nobody said" into NULL, which equals nothing, so no row is shown.
CREATE FUNCTION current_business() RETURNS uuid LANGUAGE sql STABLE
  RETURN nullif(current_setting('app.business_id', true), '')::uuid;
