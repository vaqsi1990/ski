-- CreateEnum
CREATE TYPE "AgreementStatus" AS ENUM ('PENDING', 'SIGNED');

-- CreateTable
CREATE TABLE "RentalAgreement" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "token" TEXT NOT NULL,
    "bookingId" UUID,
    "directVisitorId" UUID,
    "status" "AgreementStatus" NOT NULL DEFAULT 'PENDING',
    "locale" TEXT NOT NULL DEFAULT 'en',
    "contractVersion" TEXT NOT NULL DEFAULT 'v1',
    "snapshot" JSONB NOT NULL,
    "termsText" TEXT,
    "signerName" TEXT,
    "signerPersonalId" TEXT,
    "signatureDataUrl" TEXT,
    "signedAt" TIMESTAMP(6),
    "signerIp" TEXT,
    "signerUserAgent" TEXT,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RentalAgreement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RentalAgreement_token_key" ON "RentalAgreement"("token");

-- CreateIndex
CREATE UNIQUE INDEX "RentalAgreement_bookingId_key" ON "RentalAgreement"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "RentalAgreement_directVisitorId_key" ON "RentalAgreement"("directVisitorId");

-- CreateIndex
CREATE INDEX "RentalAgreement_status_createdAt_idx" ON "RentalAgreement"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "RentalAgreement" ADD CONSTRAINT "RentalAgreement_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RentalAgreement" ADD CONSTRAINT "RentalAgreement_directVisitorId_fkey" FOREIGN KEY ("directVisitorId") REFERENCES "DirectVisitor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
