-- Issued date printed on the invoice; existing invoices take the day they were created
ALTER TABLE "issued_invoices" ADD COLUMN "issue_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "issued_invoices" SET "issue_date" = "created_at";
