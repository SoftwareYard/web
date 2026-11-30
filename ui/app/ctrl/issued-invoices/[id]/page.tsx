"use client";

import { Suspense, use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CmsShell } from "@/components/ctrl/cms-shell";
import { SuperAdminOnly } from "@/components/ctrl/super-admin-only";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DateInput, ISO_DATE_RE } from "@/components/ui/date-input";
import { cmsApi } from "@/lib/cms-api";
import {
  INVOICE_FROM,
  IssuedInvoice,
  formatEur,
  invoiceTotal,
  nextInvoiceNumber,
} from "@/lib/issued-invoice";
import { ArrowLeft, Loader2, Plus, Printer, Trash2 } from "lucide-react";
import { toast } from "sonner";

interface ItemRow {
  key: number;
  description: string;
  quantity: string;
  amount: string;
}

interface ClientOption {
  id: string;
  title: string;
}

let nextKey = 1;
const blankItem = (): ItemRow => ({ key: nextKey++, description: "", quantity: "1", amount: "" });

function toIsoDate(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// `days` after the given ISO date (or after today when it isn't a full date yet)
function inDays(days: number, fromIso?: string): string {
  const d = fromIso && ISO_DATE_RE.test(fromIso) ? new Date(`${fromIso}T00:00:00`) : new Date();
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

function InvoiceEditor({ id }: { id: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const copyFrom = searchParams.get("copy");
  const isNew = id === "new";

  const [loading, setLoading] = useState(!isNew || !!copyFrom);
  const [saving, setSaving] = useState(false);
  const [invoiceNumber, setInvoiceNumber] = useState("");
  // Until the number is typed by hand, a new invoice follows the client's last number
  const [numberTouched, setNumberTouched] = useState(false);
  const [clientName, setClientName] = useState("");
  const [billTo, setBillTo] = useState("");
  const [issueDate, setIssueDate] = useState(inDays(0));
  const [dueDate, setDueDate] = useState(inDays(7));
  const [paid, setPaid] = useState(false);
  const [paidDate, setPaidDate] = useState("");
  const [items, setItems] = useState<ItemRow[]>([blankItem()]);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [pastInvoices, setPastInvoices] = useState<IssuedInvoice[]>([]);

  useEffect(() => {
    cmsApi<ClientOption[]>("/api/clients").then(setClients).catch(() => {});
    cmsApi<IssuedInvoice[]>("/api/issued-invoices").then(setPastInvoices).catch(() => {});
  }, []);

  useEffect(() => {
    const sourceId = isNew ? copyFrom : id;
    if (!sourceId) return;
    cmsApi<IssuedInvoice>(`/api/issued-invoices/${sourceId}`)
      .then((inv) => {
        setClientName(inv.clientName);
        setBillTo(inv.billTo ?? "");
        setItems(
          inv.items.length
            ? inv.items.map((it) => ({
                key: nextKey++,
                description: it.description,
                quantity: String(it.quantity),
                amount: String(it.amount),
              }))
            : [blankItem()]
        );
        if (!isNew) {
          setInvoiceNumber(inv.invoiceNumber ?? "");
          setIssueDate(toIsoDate(inv.issueDate));
          setDueDate(toIsoDate(inv.dueDate));
          setPaid(inv.paid);
          setPaidDate(inv.paidDate ? toIsoDate(inv.paidDate) : "");
        }
      })
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  }, [id, isNew, copyFrom]);

  // Names to pick from: billing clients plus anyone invoiced before
  const nameOptions = useMemo(() => {
    const names = new Set<string>();
    clients.forEach((c) => names.add(c.title));
    pastInvoices.forEach((inv) => names.add(inv.clientName));
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [clients, pastInvoices]);

  useEffect(() => {
    if (!isNew || numberTouched) return;
    const name = clientName.trim();
    const previous = name
      ? pastInvoices.filter((inv) => inv.clientName === name).map((inv) => inv.invoiceNumber)
      : [];
    setInvoiceNumber(nextInvoiceNumber(previous) ?? "");
  }, [isNew, numberTouched, clientName, pastInvoices]);

  const handleClientName = (value: string) => {
    setClientName(value);
    // Picking a client invoiced before fills the "To" block from their latest invoice
    if (!billTo.trim()) {
      const last = pastInvoices.find((inv) => inv.clientName === value && inv.billTo);
      if (last?.billTo) setBillTo(last.billTo);
    }
  };

  const total = useMemo(
    () =>
      invoiceTotal(
        items.map((it) => ({ quantity: Number(it.quantity), amount: Number(it.amount) }))
      ),
    [items]
  );

  const updateItem = (key: number, patch: Partial<ItemRow>) =>
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));

  const removeItem = (key: number) =>
    setItems((prev) => (prev.length > 1 ? prev.filter((it) => it.key !== key) : [blankItem()]));

  const save = async () => {
    if (!invoiceNumber.trim()) {
      toast.error("Enter the invoice number, e.g. INV-01");
      return;
    }
    if (!clientName.trim()) {
      toast.error("Enter the client name");
      return;
    }
    if (!ISO_DATE_RE.test(issueDate)) {
      toast.error("Enter a valid issued date (dd-mm-yyyy)");
      return;
    }
    if (!ISO_DATE_RE.test(dueDate)) {
      toast.error("Enter a valid due date (dd-mm-yyyy)");
      return;
    }
    const filled = items.filter((it) => it.description.trim() || it.amount);
    if (filled.length === 0) {
      toast.error("Add at least one item");
      return;
    }

    setSaving(true);
    try {
      const body = JSON.stringify({
        invoiceNumber: invoiceNumber.trim(),
        clientName: clientName.trim(),
        billTo: billTo.trim() || null,
        issueDate,
        dueDate,
        paid,
        paidDate: paid && ISO_DATE_RE.test(paidDate) ? paidDate : undefined,
        items: filled.map((it) => ({
          description: it.description.trim(),
          quantity: Number(it.quantity),
          amount: Number(it.amount),
        })),
      });
      if (isNew) {
        const created = await cmsApi<IssuedInvoice>("/api/issued-invoices", { method: "POST", body });
        toast.success("Invoice created");
        router.replace(`/ctrl/issued-invoices/${created.id}`);
      } else {
        await cmsApi<IssuedInvoice>(`/api/issued-invoices/${id}`, { method: "PUT", body });
        toast.success("Invoice saved");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the invoice");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" asChild>
          <Link href="/ctrl/issued-invoices">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Issued Invoices
          </Link>
        </Button>
        <div className="flex gap-2">
          {!isNew && (
            <Button variant="outline" asChild>
              <Link href={`/ctrl/issued-invoices/${id}/print`} target="_blank">
                <Printer className="mr-2 h-4 w-4" />
                PDF
              </Link>
            </Button>
          )}
          <Button onClick={save} disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {isNew ? "Create Invoice" : "Save"}
          </Button>
        </div>
      </div>

      <div className="rounded-lg border bg-card p-8 shadow-sm">
        <div className="flex items-start justify-between gap-6">
          <div className="flex items-center gap-3">
            <Badge variant={paid ? "default" : "outline"}>{paid ? "Paid" : "Pending"}</Badge>
            <h1 className="text-2xl font-semibold">Invoice</h1>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-black@2x.png" alt="SoftwareYard" className="h-9 w-auto dark:invert" />
        </div>

        <div className="mt-6 max-w-xs space-y-2">
          <Label htmlFor="invoice-number">Invoice No.</Label>
          <div className="flex">
            <span className="flex items-center rounded-l-md border border-r-0 bg-muted px-3 text-sm text-muted-foreground">
              #
            </span>
            <Input
              id="invoice-number"
              className="rounded-l-none"
              placeholder="e.g. INV-01"
              value={invoiceNumber}
              onChange={(e) => {
                setNumberTouched(true);
                setInvoiceNumber(e.target.value);
              }}
            />
          </div>
          {isNew && !numberTouched && invoiceNumber && (
            <p className="text-xs text-muted-foreground">Next number for this client</p>
          )}
        </div>

        <div className="mt-8 grid gap-8 md:grid-cols-2">
          <div className="space-y-6">
            <div>
              <Label className="mb-2 block font-bold">From</Label>
              <div className="text-sm text-muted-foreground">
                {INVOICE_FROM.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="client-name" className="font-bold">To</Label>
              <Input
                id="client-name"
                list="invoice-client-names"
                placeholder="Client name"
                value={clientName}
                onChange={(e) => handleClientName(e.target.value)}
              />
              <datalist id="invoice-client-names">
                {nameOptions.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
              <Textarea
                placeholder={"Name and address as printed on the invoice\ne.g. Company Ltd\nStreet 1\nCity, Country\nVAT: …"}
                rows={5}
                value={billTo}
                onChange={(e) => setBillTo(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-6 md:pl-12">
            <div className="space-y-2">
              <Label htmlFor="issue-date">Issued Date</Label>
              <DateInput id="issue-date" value={issueDate} onChange={setIssueDate} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="due-date">Invoice Due</Label>
              <DateInput id="due-date" value={dueDate} onChange={setDueDate} />
              <div className="flex gap-1">
                {[0, 7, 15, 30].map((d) => (
                  <Button
                    key={d}
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => setDueDate(inDays(d, issueDate))}
                  >
                    {d === 0 ? "On issue" : `+${d} days`}
                  </Button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label>Currency</Label>
              <p className="text-sm text-muted-foreground">Euro (EUR)</p>
            </div>
            <div className="space-y-2">
              <Label>Status</Label>
              <div className="flex items-center gap-3">
                <Select
                  value={paid ? "paid" : "pending"}
                  onValueChange={(v) => {
                    const isPaid = v === "paid";
                    setPaid(isPaid);
                    setPaidDate(isPaid ? paidDate || toIsoDate(new Date()) : "");
                  }}
                >
                  <SelectTrigger className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="paid">Paid</SelectItem>
                  </SelectContent>
                </Select>
                {paid && (
                  <>
                    <span className="text-sm text-muted-foreground">on</span>
                    <DateInput className="w-36" value={paidDate} onChange={setPaidDate} />
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-10">
          <div className="grid grid-cols-[1fr_7rem_9rem_2.5rem] gap-3 border-b pb-2 text-sm font-medium text-muted-foreground">
            <span>Description</span>
            <span className="text-right">Quantity</span>
            <span className="text-right">Amount (€)</span>
            <span />
          </div>
          {items.map((item) => (
            <div
              key={item.key}
              className="grid grid-cols-[1fr_7rem_9rem_2.5rem] items-start gap-3 border-b py-3"
            >
              <Textarea
                rows={2}
                placeholder="Item description"
                value={item.description}
                onChange={(e) => updateItem(item.key, { description: e.target.value })}
              />
              <Input
                type="number"
                min="0"
                step="any"
                className="text-right"
                value={item.quantity}
                onChange={(e) => updateItem(item.key, { quantity: e.target.value })}
              />
              <Input
                type="number"
                step="0.01"
                placeholder="0.00"
                className="text-right"
                value={item.amount}
                onChange={(e) => updateItem(item.key, { amount: e.target.value })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Remove item"
                onClick={() => removeItem(item.key)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}

          <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setItems((prev) => [...prev, blankItem()])}
            >
              <Plus className="mr-2 h-4 w-4" />
              New Line
            </Button>
            <div className="flex w-72 items-baseline justify-between border-t-2 border-foreground pt-3">
              <span className="font-semibold">Total (EUR)</span>
              <span className="text-lg font-semibold tabular-nums">{formatEur(total)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function InvoiceEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <CmsShell>
      <SuperAdminOnly>
        <Suspense>
          <InvoiceEditor key={id} id={id} />
        </Suspense>
      </SuperAdminOnly>
    </CmsShell>
  );
}
