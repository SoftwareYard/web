import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma";
import { requestPasswordReset, resetPassword } from "../lib/password-reset";
import { requireAuth, AuthRequest } from "../middleware/auth";

export const authRouter = Router();

authRouter.post("/login", async (req: Request, res: Response) => {
  const { email, username, password } = req.body;
  const loginEmail = email || username;

  if (!loginEmail || !password) {
    res.status(400).json({ error: "Email and password are required" });
    return;
  }

  const admin = await prisma.adminUser.findUnique({
    where: { email: loginEmail },
    include: { role: true },
  });
  if (!admin || !(await bcrypt.compare(password, admin.password))) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  const token = jwt.sign({ adminId: admin.id }, process.env.JWT_SECRET!, {
    expiresIn: "7d",
  });

  res.cookie("token", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });

  res.json({
    success: true,
    admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role.name },
  });
});

authRouter.post("/forgot-password", async (req: Request, res: Response) => {
  const { email } = req.body;
  if (!email || typeof email !== "string") {
    res.status(400).json({ error: "Email is required" });
    return;
  }

  try {
    await requestPasswordReset("admin", email);
  } catch (err) {
    console.error("Password reset email failed:", err);
  }

  // Same answer whether or not the email exists
  res.json({ success: true });
});

authRouter.post("/reset-password", async (req: Request, res: Response) => {
  const { token, password } = req.body;
  const error = await resetPassword("admin", String(token ?? ""), String(password ?? ""));
  if (error) {
    res.status(400).json({ error });
    return;
  }
  res.json({ success: true });
});

authRouter.post("/logout", (_req: Request, res: Response) => {
  res.clearCookie("token", { path: "/" });
  res.json({ success: true });
});

authRouter.get("/me", requireAuth, async (req: AuthRequest, res: Response) => {
  const admin = await prisma.adminUser.findUnique({
    where: { id: req.adminId },
    include: { role: true },
  });

  if (!admin) {
    res.status(404).json({ error: "Admin not found" });
    return;
  }

  res.json({ admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role.name } });
});
