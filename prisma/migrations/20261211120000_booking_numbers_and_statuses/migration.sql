-- 1. Add new rental statuses to BookingStatus enum
ALTER TYPE "BookingStatus" ADD VALUE IF NOT EXISTS 'PICKED_UP';
ALTER TYPE "BookingStatus" ADD VALUE IF NOT EXISTS 'RETURNED';
ALTER TYPE "BookingStatus" ADD VALUE IF NOT EXISTS 'NO_SHOW';

-- 2. Create sequences for human-readable booking numbers
CREATE SEQUENCE IF NOT EXISTS booking_number_seq START WITH 1001;
CREATE SEQUENCE IF NOT EXISTS lesson_number_seq START WITH 1001;

-- 3. Add nullable bookingNumber columns
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "bookingNumber" TEXT;
ALTER TABLE "Lesson" ADD COLUMN IF NOT EXISTS "bookingNumber" TEXT;

-- 4. Backfill existing Booking rows in chronological order
WITH ordered_bookings AS (
  SELECT id FROM "Booking" WHERE "bookingNumber" IS NULL ORDER BY "createdAt" ASC, id ASC
)
UPDATE "Booking" b
SET "bookingNumber" = ('SKI-' || lpad(nextval('booking_number_seq')::text, 4, '0'))
FROM ordered_bookings ob
WHERE b.id = ob.id;

-- 5. Backfill existing Lesson rows in chronological order
WITH ordered_lessons AS (
  SELECT id FROM "Lesson" WHERE "bookingNumber" IS NULL ORDER BY "createdAt" ASC, id ASC
)
UPDATE "Lesson" l
SET "bookingNumber" = ('LSN-' || lpad(nextval('lesson_number_seq')::text, 4, '0'))
FROM ordered_lessons ol
WHERE l.id = ol.id;

-- 6. Set defaults, NOT NULL, and unique indexes
ALTER TABLE "Booking"
  ALTER COLUMN "bookingNumber" SET DEFAULT ('SKI-' || lpad(nextval('booking_number_seq')::text, 4, '0')),
  ALTER COLUMN "bookingNumber" SET NOT NULL;

ALTER TABLE "Lesson"
  ALTER COLUMN "bookingNumber" SET DEFAULT ('LSN-' || lpad(nextval('lesson_number_seq')::text, 4, '0')),
  ALTER COLUMN "bookingNumber" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "Booking_bookingNumber_key" ON "Booking"("bookingNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "Lesson_bookingNumber_key" ON "Lesson"("bookingNumber");

-- 7. Operational query indexes
CREATE INDEX IF NOT EXISTS "Booking_startDate_endDate_status_idx" ON "Booking"("startDate", "endDate", "status");
CREATE INDEX IF NOT EXISTS "Lesson_date_status_idx" ON "Lesson"("date", "status");
