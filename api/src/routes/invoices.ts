import { Router, Response } from "express";
import { prisma } from "../lib/prisma";
import { requireAuth, AuthRequest } from "../middleware/auth";

export const invoicesRouter = Router();

invoicesRouter.use(requireAuth);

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

function parseDate(value: unknown): Date | null {
  if (!value) return null;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}

invoicesRouter.get("/", async (_req: AuthRequest, res: Response) => {
  const invoices = await prisma.invoice.findMany({
    orderBy: { createdAt: "desc" },
    include: withItems,
  });
  res.json(invoices);
});

invoicesRouter.get("/:id", async (req: AuthRequest, res: Response) => {
  const invoice = await prisma.invoice.findUnique({
    where: { id: String(req.params.id) },
    include: withItems,
  });
  if (!invoice) {
    res.status(404).json({ error: "Invoice not found" });
    return;
  }
  res.json(invoice);
});

invoicesRouter.post("/", async (req: AuthRequest, res: Response) => {
  const { issuerTitle, billTo, dueDate, paid, paidDate } = req.body;

  if (!issuerTitle || !String(issuerTitle).trim()) {
    res.status(400).json({ error: "Client name is required" });
    return;
  }
  const items = parseItems(req.body.items);
  if (typeof items === "string") {
    res.status(400).json({ error: items });
    return;
  }

  const resolvedDue = parseDate(dueDate) ?? (() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d;
  })();

  const isPaid = Boolean(paid);
  const invoice = await prisma.invoice.create({
    data: {
      issuerTitle: String(issuerTitle).trim(),
      billTo: billTo ? String(billTo) : null,
      amount: totalOf(items),
      paid: isPaid,
      paidDate: isPaid ? parseDate(paidDate) ?? new Date() : null,
      dueDate: resolvedDue,
      items: { create: items.map((it, i) => ({ ...it, sortOrder: i })) },
    },
    include: withItems,
  });

  res.status(201).json(invoice);
});

invoicesRouter.put("/:id", async (req: AuthRequest, res: Response) => {
  const id = String(req.params.id);
  const { issuerTitle, billTo, dueDate, paid, paidDate } = req.body;

  const data: {
    issuerTitle?: string;
    billTo?: string | null;
    dueDate?: Date;
    amount?: number;
    paid?: boolean;
    paidDate?: Date | null;
  } = {};
  if (issuerTitle !== undefined) {
    if (!String(issuerTitle).trim()) {
      res.status(400).json({ error: "Client name is required" });
      return;
    }
    data.issuerTitle = String(issuerTitle).trim();
  }
  if (billTo !== undefined) data.billTo = billTo ? String(billTo) : null;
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
  } else if (paidDate !== undefined) {
    data.paidDate = parseDate(paidDate);
  }

  let items: ItemInput[] | undefined;
  if (req.body.items !== undefined) {
    const parsed = parseItems(req.body.items);
    if (typeof parsed === "string") {
      res.status(400).json({ error: parsed });
      return;
    }
    items = parsed;
    data.amount = totalOf(items);
  }

  if (Object.keys(data).length === 0) {
    res.status(400).json({ error: "No fields to update" });
    return;
  }

  try {
    const invoice = await prisma.$transaction(async (tx) => {
      if (items) {
        await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
        await tx.invoiceItem.createMany({
          data: items.map((it, i) => ({ ...it, invoiceId: id, sortOrder: i })),
        });
      }
      return tx.invoice.update({ where: { id }, data, include: withItems });
    });
    res.json(invoice);
  } catch {
    res.status(404).json({ error: "Invoice not found" });
  }
});

invoicesRouter.delete("/:id", async (req: AuthRequest, res: Response) => {
  const id = String(req.params.id);

  try {
    await prisma.invoice.delete({ where: { id } });
    res.json({ success: true });
  } catch {
    res.status(404).json({ error: "Invoice not found" });
  }
});
