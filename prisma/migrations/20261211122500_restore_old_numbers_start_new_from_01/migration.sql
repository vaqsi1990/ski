-- 1. Temporarily clear booking numbers to avoid any unique constraint collision
UPDATE "Booking" SET "bookingNumber" = 'TMP-' || id::text;
UPDATE "Lesson" SET "bookingNumber" = 'TMP-' || id::text;

-- 2. Restore historical bookings (before 2026-12-11 Tbilisi) to SKI-1001, SKI-1002, ...
WITH old_bookings AS (
  SELECT id, row_number() OVER (ORDER BY "createdAt" ASC, id ASC) AS rn
  FROM "Booking"
  WHERE "createdAt" < TIMESTAMPTZ '2026-12-11 00:00:00+04'
)
UPDATE "Booking" b
SET "bookingNumber" = ('SKI-' || lpad((1000 + ob.rn)::text, 4, '0'))
FROM old_bookings ob
WHERE b.id = ob.id;

-- 3. Number any bookings created from today onward starting at SKI01
WITH new_bookings AS (
  SELECT id, row_number() OVER (ORDER BY "createdAt" ASC, id ASC) AS rn
  FROM "Booking"
  WHERE "createdAt" >= TIMESTAMPTZ '2026-12-11 00:00:00+04'
)
UPDATE "Booking" b
SET "bookingNumber" = ('SKI' || regexp_replace(nb.rn::text, '^([0-9])$', '0\1'))
FROM new_bookings nb
WHERE b.id = nb.id;

-- 4. Restore historical lessons (before 2026-12-11 Tbilisi) to LSN-1001, LSN-1002, ...
WITH old_lessons AS (
  SELECT id, row_number() OVER (ORDER BY "createdAt" ASC, id ASC) AS rn
  FROM "Lesson"
  WHERE "createdAt" < TIMESTAMPTZ '2026-12-11 00:00:00+04'
)
UPDATE "Lesson" l
SET "bookingNumber" = ('LSN-' || lpad((1000 + ol.rn)::text, 4, '0'))
FROM old_lessons ol
WHERE l.id = ol.id;

-- 5. Number any lessons created from today onward starting at LSN-01
WITH new_lessons AS (
  SELECT id, row_number() OVER (ORDER BY "createdAt" ASC, id ASC) AS rn
  FROM "Lesson"
  WHERE "createdAt" >= TIMESTAMPTZ '2026-12-11 00:00:00+04'
)
UPDATE "Lesson" l
SET "bookingNumber" = ('LSN-' || regexp_replace(nl.rn::text, '^([0-9])$', '0\1'))
FROM new_lessons nl
WHERE l.id = nl.id;

-- 6. Set sequences to continue from today's count (nextval returns 1 -> SKI01 / LSN-01 when count is 0)
SELECT setval(
  'booking_number_seq',
  GREATEST((SELECT COUNT(*) FROM "Booking" WHERE "createdAt" >= TIMESTAMPTZ '2026-12-11 00:00:00+04'), 1),
  (SELECT COUNT(*) > 0 FROM "Booking" WHERE "createdAt" >= TIMESTAMPTZ '2026-12-11 00:00:00+04')
);

SELECT setval(
  'lesson_number_seq',
  GREATEST((SELECT COUNT(*) FROM "Lesson" WHERE "createdAt" >= TIMESTAMPTZ '2026-12-11 00:00:00+04'), 1),
  (SELECT COUNT(*) > 0 FROM "Lesson" WHERE "createdAt" >= TIMESTAMPTZ '2026-12-11 00:00:00+04')
);
