import { Router, Response } from "express";
import { prisma } from "../lib/prisma";
import { requireAuth, AuthRequest } from "../middleware/auth";

export const assetTypesRouter = Router();

// Trimmed, non-empty, de-duplicated field names; undefined when the body has none
function parseFields(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const names = raw.map((f) => String(f).trim()).filter(Boolean);
  return Array.from(new Set(names));
}

assetTypesRouter.use(requireAuth);

assetTypesRouter.get("/", async (_req: AuthRequest, res: Response) => {
  const types = await prisma.assetType.findMany({ orderBy: { type: "asc" } });
  res.json(types);
});

assetTypesRouter.post("/", async (req: AuthRequest, res: Response) => {
  const { type } = req.body;
  const fields = parseFields(req.body.fields) ?? [];

  if (!type) {
    res.status(400).json({ error: "type is required" });
    return;
  }

  try {
    const assetType = await prisma.assetType.create({ data: { type, fields } });
    res.status(201).json(assetType);
  } catch {
    res.status(409).json({ error: "Asset type already exists" });
  }
});

assetTypesRouter.put("/:id", async (req: AuthRequest, res: Response) => {
  const id = String(req.params.id);
  const { type } = req.body;
  const fields = parseFields(req.body.fields);

  if (type !== undefined && !type) {
    res.status(400).json({ error: "type cannot be empty" });
    return;
  }
  if (type === undefined && fields === undefined) {
    res.status(400).json({ error: "No fields to update" });
    return;
  }

  try {
    const assetType = await prisma.assetType.update({
      where: { id },
      data: { ...(type !== undefined && { type }), ...(fields !== undefined && { fields }) },
    });
    res.json(assetType);
  } catch {
    res.status(404).json({ error: "Asset type not found" });
  }
});

assetTypesRouter.delete("/:id", async (req: AuthRequest, res: Response) => {
  const id = String(req.params.id);

  try {
    await prisma.assetType.delete({ where: { id } });
    res.json({ success: true });
  } catch {
    res.status(404).json({ error: "Asset type not found" });
  }
});
