import { Router, Response } from "express";
import { prisma } from "../lib/prisma";
import { requireAuth, requireSuperAdmin, AuthRequest } from "../middleware/auth";

// Invoices SoftwareYard issues to its clients (bills we pay live in invoices.ts). SuperAdmin only.
export const issuedInvoicesRouter = Router();

issuedInvoicesRouter.use(requireAuth, requireSuperAdmin);

const withItems = { items: { orderBy: { sortOrder: "asc" as const } } };

interface ItemInput {
  description: string;
  quantity: number;
  amount: number;
}

// Validates the posted items; returns an error message or the cleaned list
function parseItems(raw: unknown): ItemInput[] | string {
  if (!Array.isArray(raw) || raw.length === 0) return "Add at least one item";
  const items: ItemInput[] = [];
  for (const it of raw) {
    const description = String(it?.description ?? "").trim();
    const quantity = Number(it?.quantity);
    const amount = Number(it?.amount);
    if (!description) return "Every item needs a description";
    if (!Number.isFinite(quantity) || quantity <= 0) return "Quantity must be greater than 0";
    if (!Number.isFinite(amount)) return "Amount must be a number";
    items.push({ description, quantity, amount });
  }
  return items;
}

function totalOf(items: ItemInput[]): number {
  return Math.round(items.reduce((sum, it) => sum + it.quantity * it.amount, 0) * 100) / 100;
}

// Prisma's unique-constraint error: the number is already used for this client
function isDuplicateNumber(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002";
}

function duplicateMessage(invoiceNumber: string | undefined): string {
  return invoiceNumber
    ? `Invoice number ${invoiceNumber} is already used for this client`
    : "This invoice number is already used for this client";
}

function parseDate(value: unknown): Date | null {
  if (!value) return null;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}

issuedInvoicesRouter.get("/", async (_req: AuthRequest, res: Response) => {
  const invoices = await prisma.issuedInvoice.findMany({
    orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
    include: withItems,
  });
  res.json(invoices);
});

issuedInvoicesRouter.get("/:id", async (req: AuthRequest, res: Response) => {
  const invoice = await prisma.issuedInvoice.findUnique({
    where: { id: String(req.params.id) },
    include: withItems,
  });
  if (!invoice) {
    res.status(404).json({ error: "Invoice not found" });
    return;
  }
  res.json(invoice);
});

issuedInvoicesRouter.post("/", async (req: AuthRequest, res: Response) => {
  const { clientName, billTo, issueDate, dueDate, paid, paidDate } = req.body;
  const invoiceNumber = String(req.body.invoiceNumber ?? "").trim();

  if (!invoiceNumber) {
    res.status(400).json({ error: "Invoice number is required" });
    return;
  }
  if (!clientName || !String(clientName).trim()) {
    res.status(400).json({ error: "Client name is required" });
    return;
  }
  const items = parseItems(req.body.items);
  if (typeof items === "string") {
    res.status(400).json({ error: items });
    return;
  }
  const due = parseDate(dueDate);
  if (!due) {
    res.status(400).json({ error: "Invoice due date is required" });
    return;
  }
  const issued = issueDate ? parseDate(issueDate) : new Date();
  if (!issued) {
    res.status(400).json({ error: "Invalid issued date" });
    return;
  }

  const isPaid = Boolean(paid);
  try {
    const invoice = await prisma.issuedInvoice.create({
      data: {
        invoiceNumber,
        clientName: String(clientName).trim(),
        billTo: billTo ? String(billTo) : null,
        issueDate: issued,
        dueDate: due,
        total: totalOf(items),
        paid: isPaid,
        paidDate: isPaid ? parseDate(paidDate) ?? new Date() : null,
        items: { create: items.map((it, i) => ({ ...it, sortOrder: i })) },
      },
      include: withItems,
    });
    res.status(201).json(invoice);
  } catch (err) {
    if (isDuplicateNumber(err)) {
      res.status(409).json({ error: duplicateMessage(invoiceNumber) });
      return;
    }
    throw err;
  }
});

issuedInvoicesRouter.put("/:id", async (req: AuthRequest, res: Response) => {
  const id = String(req.params.id);
  const { clientName, billTo, issueDate, dueDate, paid, paidDate } = req.body;

  const data: {
    invoiceNumber?: string;
    clientName?: string;
    billTo?: string | null;
    issueDate?: Date;
    dueDate?: Date;
    total?: number;
    paid?: boolean;
    paidDate?: Date | null;
  } = {};
  if (req.body.invoiceNumber !== undefined) {
    const invoiceNumber = String(req.body.invoiceNumber ?? "").trim();
    if (!invoiceNumber) {
      res.status(400).json({ error: "Invoice number is required" });
      return;
    }
    data.invoiceNumber = invoiceNumber;
  }
  if (clientName !== undefined) {
    if (!String(clientName).trim()) {
      res.status(400).json({ error: "Client name is required" });
      return;
    }
    data.clientName = String(clientName).trim();
  }
  if (billTo !== undefined) data.billTo = billTo ? String(billTo) : null;
  if (issueDate !== undefined) {
    const d = parseDate(issueDate);
    if (!d) {
      res.status(400).json({ error: "Invalid issued date" });
      return;
    }
    data.issueDate = d;
  }
  if (dueDate !== undefined) {
    const d = parseDate(dueDate);
    if (!d) {
      res.status(400).json({ error: "Invalid due date" });
      return;
    }
    data.dueDate = d;
  }
  if (paid !== undefined) {
    const isPaid = Boolean(paid);
    data.paid = isPaid;
    data.paidDate = isPaid ? parseDate(paidDate) ?? new Date() : null;
  }

  let items: ItemInput[] | undefined;
  if (req.body.items !== undefined) {
    const parsed = parseItems(req.body.items);
    if (typeof parsed === "string") {
      res.status(400).json({ error: parsed });
      return;
    }
    items = parsed;
    data.total = totalOf(items);
  }

  if (Object.keys(data).length === 0) {
    res.status(400).json({ error: "No fields to update" });
    return;
  }

  try {
    const invoice = await prisma.$transaction(async (tx) => {
      if (items) {
        await tx.issuedInvoiceItem.deleteMany({ where: { invoiceId: id } });
        await tx.issuedInvoiceItem.createMany({
          data: items.map((it, i) => ({ ...it, invoiceId: id, sortOrder: i })),
        });
      }
      return tx.issuedInvoice.update({ where: { id }, data, include: withItems });
    });
    res.json(invoice);
  } catch (err) {
    if (isDuplicateNumber(err)) {
      res.status(409).json({ error: duplicateMessage(data.invoiceNumber) });
      return;
    }
    res.status(404).json({ error: "Invoice not found" });
  }
});

issuedInvoicesRouter.delete("/:id", async (req: AuthRequest, res: Response) => {
  try {
    await prisma.issuedInvoice.delete({ where: { id: String(req.params.id) } });
    res.json({ success: true });
  } catch {
    res.status(404).json({ error: "Invoice not found" });
  }
});
