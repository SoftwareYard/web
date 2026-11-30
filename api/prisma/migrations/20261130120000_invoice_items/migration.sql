-- Invoices get a "To" block and line items
ALTER TABLE "invoices" ADD COLUMN "bill_to" TEXT;

CREATE TABLE "invoice_items" (
    "id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "amount" DOUBLE PRECISION NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "invoice_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "invoice_items_invoice_id_idx" ON "invoice_items"("invoice_id");

ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Existing invoices only had a total: keep it as a single line so totals stay the same
INSERT INTO "invoice_items" ("id", "invoice_id", "description", "quantity", "amount", "sort_order")
SELECT gen_random_uuid()::text, "id", "issuer_title", 1, "amount", 0 FROM "invoices";

UPDATE "invoices" SET "bill_to" = "issuer_title" WHERE "bill_to" IS NULL;
