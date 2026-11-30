-- Invoice number (INV-01, SB-01…), unique per client
ALTER TABLE "issued_invoices" ADD COLUMN "invoice_number" TEXT;
CREATE UNIQUE INDEX "issued_invoices_client_name_invoice_number_key" ON "issued_invoices"("client_name", "invoice_number");
