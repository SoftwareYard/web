-- AlterTable
ALTER TABLE "asset_types" ADD COLUMN "fields" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "assets" ADD COLUMN "specs" JSONB NOT NULL DEFAULT '{}';

-- Give the existing Laptop and Monitor types their usual spec fields
UPDATE "asset_types" SET "fields" = ARRAY['RAM', 'CPU', 'Screen (inches)'] WHERE "type" = 'Laptop';
UPDATE "asset_types" SET "fields" = ARRAY['Screen (inches)', 'Resolution'] WHERE "type" = 'Monitor';
