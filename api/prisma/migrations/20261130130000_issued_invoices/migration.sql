-- Undo 20261130120000_invoice_items: "invoices" are bills SoftwareYard pays and stay a plain total
DROP TABLE IF EXISTS "invoice_items";
ALTER TABLE "invoices" DROP COLUMN IF EXISTS "bill_to";

-- Invoices SoftwareYard issues to clients
CREATE TABLE "issued_invoices" (
    "id" TEXT NOT NULL,
    "client_name" TEXT NOT NULL,
    "bill_to" TEXT,
    "due_date" TIMESTAMP(3) NOT NULL,
    "total" DOUBLE PRECISION NOT NULL,
    "paid" BOOLEAN NOT NULL DEFAULT false,
    "paid_date" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "issued_invoices_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "issued_invoice_items" (
    "id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "amount" DOUBLE PRECISION NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "issued_invoice_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "issued_invoice_items_invoice_id_idx" ON "issued_invoice_items"("invoice_id");

ALTER TABLE "issued_invoice_items" ADD CONSTRAINT "issued_invoice_items_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "issued_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
