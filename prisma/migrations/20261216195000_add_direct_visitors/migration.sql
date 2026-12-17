-- CreateEnum
CREATE TYPE "DirectVisitorStatus" AS ENUM ('ACTIVE', 'RETURNED');

-- CreateTable
CREATE TABLE "DirectVisitor" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customerName" TEXT NOT NULL,
    "phoneNumber" TEXT NOT NULL DEFAULT '',
    "personalId" TEXT NOT NULL DEFAULT '',
    "visitDate" DATE NOT NULL,
    "days" INTEGER NOT NULL DEFAULT 1,
    "numberOfPeople" INTEGER NOT NULL DEFAULT 1,
    "items" JSONB NOT NULL,
    "totalPrice" DOUBLE PRECISION NOT NULL,
    "status" "DirectVisitorStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "createdAt" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(6) NOT NULL,

    CONSTRAINT "DirectVisitor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DirectVisitor_visitDate_status_idx" ON "DirectVisitor"("visitDate", "status");

-- CreateIndex
CREATE INDEX "DirectVisitor_createdAt_idx" ON "DirectVisitor"("createdAt");
