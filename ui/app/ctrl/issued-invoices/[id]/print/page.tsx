"use client";

import { use, useEffect, useState } from "react";
import { AuthGuard } from "@/components/ctrl/auth-guard";
import { SuperAdminOnly } from "@/components/ctrl/super-admin-only";
import { IssuedInvoiceDocument } from "@/components/ctrl/issued-invoice-document";
import { Button } from "@/components/ui/button";
import { cmsApi } from "@/lib/cms-api";
import { IssuedInvoice } from "@/lib/issued-invoice";
import { Printer } from "lucide-react";

// Clean A4 page of one invoice; opens the print dialog so it can be saved as PDF
function PrintInvoice({ id }: { id: string }) {
  const [invoice, setInvoice] = useState<IssuedInvoice | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    cmsApi<IssuedInvoice>(`/api/issued-invoices/${id}`)
      .then((inv) => {
        setInvoice(inv);
        document.title = `Invoice ${inv.invoiceNumber ?? ""} ${inv.clientName}`.replace(/\s+/g, " ");
      })
      .catch((e) => setError(e.message));
  }, [id]);

  useEffect(() => {
    if (!invoice) return;
    // Let the logo load before opening the print dialog
    const t = setTimeout(() => window.print(), 400);
    return () => clearTimeout(t);
  }, [invoice]);

  if (error) return <p className="p-8 text-destructive">{error}</p>;
  if (!invoice) return null;

  return (
    <div className="min-h-screen bg-neutral-100 py-8 print:bg-white print:py-0">
      <style>{`@page { size: A4; margin: 18mm 16mm; }`}</style>
      <div className="mx-auto mb-4 flex max-w-[210mm] justify-end print:hidden">
        <Button onClick={() => window.print()}>
          <Printer className="mr-2 h-4 w-4" />
          Print / Save as PDF
        </Button>
      </div>
      <div className="mx-auto max-w-[210mm] bg-white p-[16mm] shadow print:max-w-none print:p-0 print:shadow-none">
        <IssuedInvoiceDocument invoice={invoice} />
      </div>
    </div>
  );
}

export default function PrintInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <AuthGuard>
      <SuperAdminOnly>
        <PrintInvoice id={id} />
      </SuperAdminOnly>
    </AuthGuard>
  );
}
