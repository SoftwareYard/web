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
  // e.g. INV-01, SB-01: each client has its own prefix
  invoiceNumber: string | null;
  clientName: string;
  billTo: string | null;
  total: number;
  issueDate: string;
  // Status: false = Pending, true = Paid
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

// Next number after a client's previous ones, keeping their prefix and zero padding:
// ["INV-01", "INV-02"] -> "INV-03", ["SB-09"] -> "SB-10". Null when there is nothing to go on.
export function nextInvoiceNumber(previous: (string | null)[]): string | null {
  let best: { prefix: string; n: number; width: number } | null = null;
  for (const num of previous) {
    const match = num?.trim().match(/^(.*?)(\d+)$/);
    if (!match) continue;
    const n = Number(match[2]);
    if (!best || n > best.n) best = { prefix: match[1], n, width: match[2].length };
  }
  if (!best) return null;
  return `${best.prefix}${String(best.n + 1).padStart(best.width, "0")}`;
}

export function formatLongDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
