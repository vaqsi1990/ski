-- 1. Update defaults to start from 1 with zero-padded single digits (SKI01..SKI99, SKI100... and LSN-01..LSN-99, LSN-100...)
ALTER TABLE "Booking"
  ALTER COLUMN "bookingNumber" SET DEFAULT ('SKI' || regexp_replace(nextval('booking_number_seq')::text, '^([0-9])$', '0\1'));

ALTER TABLE "Lesson"
  ALTER COLUMN "bookingNumber" SET DEFAULT ('LSN-' || regexp_replace(nextval('lesson_number_seq')::text, '^([0-9])$', '0\1'));

-- 2. Avoid any unique collisions while renumbering existing rows
UPDATE "Booking" SET "bookingNumber" = 'TMP-' || id::text;
UPDATE "Lesson" SET "bookingNumber" = 'TMP-' || id::text;

-- 3. Reset sequences to 1 (is_called = false so first nextval returns 1)
SELECT setval('booking_number_seq', 1, false);
SELECT setval('lesson_number_seq', 1, false);

-- 4. Renumber existing Booking rows chronologically: SKI01, SKI02, ...
WITH ordered_bookings AS (
  SELECT id, row_number() OVER (ORDER BY "createdAt" ASC, id ASC) AS rn
  FROM "Booking"
)
UPDATE "Booking" b
SET "bookingNumber" = ('SKI' || regexp_replace(ob.rn::text, '^([0-9])$', '0\1'))
FROM ordered_bookings ob
WHERE b.id = ob.id;

-- 5. Renumber existing Lesson rows chronologically: LSN-01, LSN-02, ...
WITH ordered_lessons AS (
  SELECT id, row_number() OVER (ORDER BY "createdAt" ASC, id ASC) AS rn
  FROM "Lesson"
)
UPDATE "Lesson" l
SET "bookingNumber" = ('LSN-' || regexp_replace(ol.rn::text, '^([0-9])$', '0\1'))
FROM ordered_lessons ol
WHERE l.id = ol.id;

-- 6. Advance sequences to match the max assigned number (or stay at 1 if table is empty)
SELECT setval(
  'booking_number_seq',
  GREATEST((SELECT COUNT(*) FROM "Booking"), 1),
  (SELECT COUNT(*) > 0 FROM "Booking")
);

SELECT setval(
  'lesson_number_seq',
  GREATEST((SELECT COUNT(*) FROM "Lesson"), 1),
  (SELECT COUNT(*) > 0 FROM "Lesson")
);
