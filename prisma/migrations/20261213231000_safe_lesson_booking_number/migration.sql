CREATE OR REPLACE FUNCTION next_lesson_booking_number() RETURNS text AS $$
DECLARE
  seq_num bigint;
  candidate text;
BEGIN
  LOOP
    seq_num := nextval('lesson_number_seq');
    candidate := 'LSN-' || regexp_replace(seq_num::text, '^([0-9])$', '0\1');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM "Lesson" WHERE "bookingNumber" = candidate);
  END LOOP;
  RETURN candidate;
END;
$$ LANGUAGE plpgsql;

ALTER TABLE "Lesson" ALTER COLUMN "bookingNumber" SET DEFAULT next_lesson_booking_number();
