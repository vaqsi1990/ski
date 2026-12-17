-- CreateEnum
CREATE TYPE "BookingPhotoPhase" AS ENUM ('PICKUP', 'RETURN');

-- CreateTable
CREATE TABLE "BookingPhoto" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "bookingId" UUID NOT NULL,
    "phase" "BookingPhotoPhase" NOT NULL,
    "url" TEXT,
    "fileKey" TEXT,
    "mimeType" TEXT NOT NULL DEFAULT 'image/jpeg',
    "fileName" TEXT,
    "note" TEXT,
    "data" BYTEA,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BookingPhoto_bookingId_phase_createdAt_idx" ON "BookingPhoto"("bookingId", "phase", "createdAt");

-- AddForeignKey
ALTER TABLE "BookingPhoto" ADD CONSTRAINT "BookingPhoto_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
