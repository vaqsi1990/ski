-- CreateTable
CREATE TABLE "DirectVisitorPhoto" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "directVisitorId" UUID NOT NULL,
    "phase" "BookingPhotoPhase" NOT NULL,
    "url" TEXT,
    "fileKey" TEXT,
    "mimeType" TEXT NOT NULL DEFAULT 'image/jpeg',
    "fileName" TEXT,
    "note" TEXT,
    "data" BYTEA,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DirectVisitorPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DirectVisitorPhoto_directVisitorId_phase_createdAt_idx" ON "DirectVisitorPhoto"("directVisitorId", "phase", "createdAt");

-- AddForeignKey
ALTER TABLE "DirectVisitorPhoto" ADD CONSTRAINT "DirectVisitorPhoto_directVisitorId_fkey" FOREIGN KEY ("directVisitorId") REFERENCES "DirectVisitor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
