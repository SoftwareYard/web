import crypto from "crypto";
import bcrypt from "bcryptjs";
import { Resend } from "resend";
import { prisma } from "./prisma";
import { WEBSITE_SENDER, escapeHtml } from "./email";

const resend = new Resend(process.env.RESEND_API_KEY);

export type ResetUserType = "admin" | "member";

const TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour
export const MIN_PASSWORD_LENGTH = 8;

const resetPaths: Record<ResetUserType, string> = {
  admin: "/ctrl/reset-password",
  member: "/portal/reset-password",
};

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function findUser(userType: ResetUserType, email: string) {
  if (userType === "admin") {
    const admin = await prisma.adminUser.findUnique({ where: { email } });
    return admin ? { id: admin.id, email: admin.email, name: admin.name } : null;
  }
  const member = await prisma.teamMember.findUnique({ where: { email } });
  if (!member || !member.isActive || !member.email) return null;
  return { id: member.id, email: member.email, name: member.name };
}

/**
 * Creates a reset token and emails the link. Does nothing (silently) when the
 * email is unknown, so callers can always answer the same way.
 */
export async function requestPasswordReset(userType: ResetUserType, rawEmail: string) {
  const email = rawEmail.trim();
  const user = await findUser(userType, email);
  if (!user) return;

  // Only the newest link works
  await prisma.passwordResetToken.deleteMany({
    where: { userType, userId: user.id, usedAt: null },
  });

  const token = crypto.randomBytes(32).toString("hex");
  await prisma.passwordResetToken.create({
    data: {
      tokenHash: hashToken(token),
      userType,
      userId: user.id,
      expiresAt: new Date(Date.now() + TOKEN_TTL_MS),
    },
  });

  const link = `${process.env.CORS_ORIGIN}${resetPaths[userType]}?token=${token}`;

  const { error } = await resend.emails.send({
    from: WEBSITE_SENDER,
    to: user.email,
    subject: "Reset your SoftwareYard password",
    html: `
      <p>Hi ${escapeHtml(user.name)},</p>
      <p>We received a request to reset your password. Click the link below to choose a new one:</p>
      <p><a href="${escapeHtml(link)}">Reset password</a></p>
      <p>This link expires in 1 hour. If you didn't request a password reset, you can ignore this email.</p>
    `,
    text: [
      `Hi ${user.name},`,
      "",
      "We received a request to reset your password. Open the link below to choose a new one:",
      link,
      "",
      "This link expires in 1 hour. If you didn't request a password reset, you can ignore this email.",
    ].join("\n"),
  });

  if (error) throw new Error(`Resend error: ${JSON.stringify(error)}`);
}

/** Returns an error message, or null on success. */
export async function resetPassword(
  userType: ResetUserType,
  token: string,
  password: string
): Promise<string | null> {
  if (!token || !password) return "Token and password are required";
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }

  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(token) },
  });
  if (
    !record ||
    record.userType !== userType ||
    record.usedAt ||
    record.expiresAt < new Date()
  ) {
    return "This reset link is invalid or has expired";
  }

  const hashed = await bcrypt.hash(password, 10);

  // Mark used first (conditionally) so the same link can't be redeemed twice in parallel
  const claimed = await prisma.passwordResetToken.updateMany({
    where: { id: record.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (claimed.count === 0) return "This reset link is invalid or has expired";

  if (userType === "admin") {
    await prisma.adminUser.update({ where: { id: record.userId }, data: { password: hashed } });
  } else {
    await prisma.teamMember.update({ where: { id: record.userId }, data: { password: hashed } });
  }

  return null;
}
