/* eslint-disable @next/next/no-img-element */
import {
  INVOICE_FROM,
  IssuedInvoice,
  formatEur,
  formatLongDate,
  formatQuantity,
  invoiceTotal,
} from "@/lib/issued-invoice";

// The invoice as sent to the client: used by the print / PDF page
export function IssuedInvoiceDocument({ invoice }: { invoice: IssuedInvoice }) {
  const total = invoiceTotal(invoice.items);
  const toLines = (invoice.billTo?.trim() || invoice.clientName).split("\n");

  return (
    <div className="bg-white text-neutral-900 text-sm leading-relaxed">
      <div className="flex items-start justify-between gap-8">
        <h1 className="text-3xl font-semibold tracking-tight">Invoice</h1>
        <img src="/logo-black@2x.png" alt="SoftwareYard" className="h-10 w-auto" />
      </div>

      <div className="mt-12 grid grid-cols-2 gap-8">
        <div className="space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">From</p>
            {INVOICE_FROM.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">To</p>
            {toLines.map((line, i) => (
              <p key={i} className={i === 0 ? "font-medium" : undefined}>
                {line || " "}
              </p>
            ))}
          </div>
        </div>
        <div className="space-y-6 text-right">
          {invoice.invoiceNumber && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Invoice No.</p>
              <p className="font-medium">{invoice.invoiceNumber}</p>
            </div>
          )}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Issued Date</p>
            <p>{formatLongDate(invoice.issueDate)}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Invoice Due</p>
            <p>{formatLongDate(invoice.dueDate)}</p>
          </div>
        </div>
      </div>

      <table className="mt-12 w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-neutral-300 text-left text-xs uppercase tracking-wide text-neutral-500">
            <th className="py-2 font-semibold">Description</th>
            <th className="py-2 w-24 text-right font-semibold">Quantity</th>
            <th className="py-2 w-36 text-right font-semibold">Amount</th>
          </tr>
        </thead>
        <tbody>
          {invoice.items.map((item, i) => (
            <tr key={item.id ?? i} className="border-b border-neutral-200 align-top">
              <td className="py-3 pr-4 whitespace-pre-line">{item.description}</td>
              <td className="py-3 text-right tabular-nums">{formatQuantity(item.quantity)}</td>
              <td className="py-3 text-right tabular-nums">{formatEur(item.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-6 flex justify-end">
        <div className="flex w-72 items-baseline justify-between border-t-2 border-neutral-900 pt-3">
          <span className="font-semibold">Total (EUR)</span>
          <span className="text-lg font-semibold tabular-nums">{formatEur(total)}</span>
        </div>
      </div>
    </div>
  );
}
