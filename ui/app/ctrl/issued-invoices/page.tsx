"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CmsShell } from "@/components/ctrl/cms-shell";
import { SuperAdminOnly } from "@/components/ctrl/super-admin-only";
import { cmsApi } from "@/lib/cms-api";
import { IssuedInvoice, formatEur } from "@/lib/issued-invoice";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Copy, Pencil, Plus, Printer, Trash2 } from "lucide-react";
import { toast } from "sonner";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB");

// Invoices SoftwareYard issues to clients (the Invoices page holds bills we pay)
function IssuedInvoicesList() {
  const [invoices, setInvoices] = useState<IssuedInvoice[]>([]);
  const [search, setSearch] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setInvoices(await cmsApi<IssuedInvoice[]>("/api/issued-invoices"));
  }, []);

  useEffect(() => {
    load().catch((e) => toast.error(e.message));
  }, [load]);

  const filtered = useMemo(
    () =>
      invoices.filter((inv) => {
        const q = search.trim().toLowerCase();
        return (
          inv.clientName.toLowerCase().includes(q) ||
          (inv.invoiceNumber ?? "").toLowerCase().includes(q)
        );
      }),
    [invoices, search]
  );

  const unpaidTotal = useMemo(
    () => filtered.filter((inv) => !inv.paid).reduce((sum, inv) => sum + inv.total, 0),
    [filtered]
  );

  const handleDelete = async () => {
    if (!deleteId) return;
    await cmsApi(`/api/issued-invoices/${deleteId}`, { method: "DELETE" });
    toast.success("Invoice deleted");
    setDeleteId(null);
    load();
  };

  return (
    <>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Issued Invoices</h1>
          <p className="text-sm text-muted-foreground">Invoices we send to our clients</p>
        </div>
        <Button asChild>
          <Link href="/ctrl/issued-invoices/new">
            <Plus className="mr-2 h-4 w-4" />
            New Invoice
          </Link>
        </Button>
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-4">
        <Input
          placeholder="Search client or number..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-56"
        />
        {invoices.length > 0 && (
          <p className="ml-auto text-sm text-muted-foreground">
            {filtered.length} invoice{filtered.length !== 1 ? "s" : ""} — Pending:{" "}
            <span className="font-medium">{formatEur(unpaidTotal)}</span>
          </p>
        )}
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Invoice No.</TableHead>
              <TableHead>Client</TableHead>
              <TableHead>Total</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Issued</TableHead>
              <TableHead>Invoice Due</TableHead>
              <TableHead className="w-40">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((inv) => {
              return (
                <TableRow key={inv.id}>
                  <TableCell className="font-medium">
                    <Link href={`/ctrl/issued-invoices/${inv.id}`} className="hover:underline">
                      {inv.invoiceNumber || "—"}
                    </Link>
                  </TableCell>
                  <TableCell>{inv.clientName}</TableCell>
                  <TableCell className="tabular-nums">{formatEur(inv.total)}</TableCell>
                  <TableCell>
                    <Badge variant={inv.paid ? "default" : "outline"}>
                      {inv.paid ? "Paid" : "Pending"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{fmtDate(inv.issueDate)}</TableCell>
                  <TableCell className="text-muted-foreground">{fmtDate(inv.dueDate)}</TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" title="Edit" asChild>
                        <Link href={`/ctrl/issued-invoices/${inv.id}`}>
                          <Pencil className="h-4 w-4" />
                        </Link>
                      </Button>
                      <Button variant="ghost" size="icon" title="New invoice from this one" asChild>
                        <Link href={`/ctrl/issued-invoices/new?copy=${inv.id}`}>
                          <Copy className="h-4 w-4" />
                        </Link>
                      </Button>
                      <Button variant="ghost" size="icon" title="PDF" asChild>
                        <Link href={`/ctrl/issued-invoices/${inv.id}/print`} target="_blank">
                          <Printer className="h-4 w-4" />
                        </Link>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Delete"
                        onClick={() => setDeleteId(inv.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                  {search ? "No invoices match the search" : "No issued invoices yet"}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <AlertDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete invoice?</AlertDialogTitle>
            <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export default function IssuedInvoicesPage() {
  return (
    <CmsShell>
      <SuperAdminOnly>
        <IssuedInvoicesList />
      </SuperAdminOnly>
    </CmsShell>
  );
}
