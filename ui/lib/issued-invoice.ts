// Invoices SoftwareYard issues to its clients, billed in EUR

export interface InvoiceItem {
  id?: string;
  description: string;
  quantity: number;
  // Amount per unit in EUR; the line counts quantity × amount towards the total
  amount: number;
}

export interface IssuedInvoice {
  id: string;
  clientName: string;
  billTo: string | null;
  total: number;
  paid: boolean;
  paidDate: string | null;
  dueDate: string;
  createdAt: string;
  updatedAt: string;
  items: InvoiceItem[];
}

export const INVOICE_FROM = [
  "SoftwareYard",
  "Ohridska 135",
  "Bitola, Bitola 7000",
  "North Macedonia",
];

const eur = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });

export function formatEur(value: number): string {
  return eur.format(Number.isFinite(value) ? value : 0);
}

export function formatQuantity(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

export function invoiceTotal(items: Pick<InvoiceItem, "quantity" | "amount">[]): number {
  const sum = items.reduce(
    (acc, it) => acc + (Number(it.quantity) || 0) * (Number(it.amount) || 0),
    0
  );
  return Math.round(sum * 100) / 100;
}

export function formatLongDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
