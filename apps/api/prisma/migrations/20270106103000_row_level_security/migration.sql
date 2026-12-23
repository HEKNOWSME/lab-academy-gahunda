-- The API sees and changes the rows of one business: the one its transaction works for.
-- (SELECT ...) is computed once per query, not once per row.
ALTER TABLE "bookings" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own_business" ON "bookings" USING ("business_id" = (SELECT current_business()));
ALTER TABLE "idempotency_keys" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own_business" ON "idempotency_keys" USING ("business_id" = (SELECT current_business()));
-- Everybody may see a pitch; only its own business may lock or rename it.
ALTER TABLE "resources" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "everybody_reads" ON "resources" FOR SELECT USING (true);
CREATE POLICY "own_business_changes" ON "resources" FOR UPDATE USING ("business_id" = (SELECT current_business()));
