-- Add ski & snowboard repair, edge sharpening and waxing service product type
ALTER TYPE "ProductType" ADD VALUE IF NOT EXISTS 'REPAIR_SERVICE';

-- Store chosen unit price for variable-price products (e.g. Snowboard Professional Set 90-150 GEL)
ALTER TABLE "BookingProduct" ADD COLUMN IF NOT EXISTS "unitPrice" DOUBLE PRECISION;
