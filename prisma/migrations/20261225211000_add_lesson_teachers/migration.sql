-- CreateTable
CREATE TABLE IF NOT EXISTS "LessonTeacher" (
    "lessonId" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LessonTeacher_pkey" PRIMARY KEY ("lessonId","teacherId")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "LessonTeacher_teacherId_idx" ON "LessonTeacher"("teacherId");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'LessonTeacher_lessonId_fkey'
    ) THEN
        ALTER TABLE "LessonTeacher" ADD CONSTRAINT "LessonTeacher_lessonId_fkey"
            FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'LessonTeacher_teacherId_fkey'
    ) THEN
        ALTER TABLE "LessonTeacher" ADD CONSTRAINT "LessonTeacher_teacherId_fkey"
            FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- Backfill existing single-instructor assignments
INSERT INTO "LessonTeacher" ("lessonId", "teacherId")
SELECT "id", "teacherId"
FROM "Lesson"
WHERE "teacherId" IS NOT NULL
ON CONFLICT ("lessonId", "teacherId") DO NOTHING;
