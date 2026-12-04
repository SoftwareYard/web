import { Router, Response } from "express";
import { Resend } from "resend";
import { prisma } from "../lib/prisma";
import { Prisma } from "../generated/prisma/client";
import { sendSlackDM } from "../lib/slack";
import { requireAuth, requireSuperAdmin, AuthRequest } from "../middleware/auth";
import { requireTeamMemberAuth, PortalAuthRequest } from "../middleware/portal-auth";
import {
  countWorkingDays,
  isSameCalendarYear,
  computeRemainingBalance,
  getHolidayDatesForYear,
  getOrCreateBalance,
} from "../lib/time-off";

const resend = new Resend(process.env.RESEND_API_KEY);
export const timeOffRouter = Router();

function parseDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return isNaN(date.getTime()) ? null : date;
}

const requestSelect = {
  id: true,
  startDate: true,
  endDate: true,
  workingDays: true,
  reason: true,
  type: true,
  status: true,
  reviewNote: true,
  createdAt: true,
  updatedAt: true,
  employee: { select: { id: true, name: true, email: true } },
  reviewedBy: { select: { id: true, name: true } },
};

function formatRange(startDate: Date, endDate: Date): string {
  return startDate.getTime() === endDate.getTime()
    ? startDate.toDateString()
    : `${startDate.toDateString()} - ${endDate.toDateString()}`;
}

async function notifySuperAdminsOfNewRequest(
  requests: {
    startDate: Date;
    endDate: Date;
    workingDays: number;
    reason: string | null;
    type: "Annual" | "Special";
  }[],
  employee: { name: string; email: string | null }
) {
  const superAdmins = await prisma.adminUser.findMany({
    where: { role: { name: "SuperAdmin" } },
  });
  if (superAdmins.length === 0 || requests.length === 0) return;

  const first = requests[0];
  const totalDays = requests.reduce((sum, r) => sum + r.workingDays, 0);
  const dates =
    requests.length === 1
      ? formatRange(first.startDate, first.endDate)
      : `<ul>${requests
          .map((r) => `<li>${formatRange(r.startDate, r.endDate)} (${r.workingDays} working day${r.workingDays === 1 ? "" : "s"})</li>`)
          .join("")}</ul>`;

  const { error } = await resend.emails.send({
    from: "SoftwareYard <noreply@softwareyard.co>",
    to: superAdmins.map((a) => a.email),
    subject:
      requests.length === 1
        ? `New time off request from ${employee.name}`
        : `New time off request from ${employee.name} (${requests.length} date ranges)`,
    html: `
      <h2>New Time Off Request</h2>
      <p><strong>Employee:</strong> ${employee.name} (${employee.email ?? "no email on file"})</p>
      <p><strong>Dates:</strong> ${dates}</p>
      <p><strong>Type:</strong> ${first.type}</p>
      <p><strong>Working days:</strong> ${totalDays}</p>
      <p><strong>Reason:</strong> ${first.reason || "N/A"}</p>
    `,
  });
  if (error) console.error("[time-off] Resend error:", error);
}

async function notifyEmployeeOfDecision(
  request: { startDate: Date; endDate: Date; reviewNote: string | null },
  employee: { name: string; email: string | null },
  decision: "Approved" | "Rejected"
) {
  if (!employee.email) return;

  const { error } = await resend.emails.send({
    from: "SoftwareYard <noreply@softwareyard.co>",
    to: employee.email,
    subject: `Your time off request was ${decision.toLowerCase()}`,
    html: `
      <h2>Time Off Request ${decision}</h2>
      <p>Hi ${employee.name},</p>
      <p>Your time off request for <strong>${request.startDate.toDateString()} - ${request.endDate.toDateString()}</strong> has been <strong>${decision.toLowerCase()}</strong>.</p>
      ${request.reviewNote ? `<p><strong>Note:</strong> ${request.reviewNote}</p>` : ""}
    `,
  });
  if (error) console.error("[time-off] Resend error:", error);
}

const approvalMessages = [
  (dates: string) => `Yey, your holiday ${dates} has been approved :tada: Enjoy your holiday!`,
  (dates: string) => `Good news! Your time off ${dates} is approved :palm_tree: Time to recharge!`,
  (dates: string) => `Pack your bags :luggage: your holiday ${dates} has been approved. Have a great time!`,
  (dates: string) => `It's official :white_check_mark: your time off ${dates} is approved. Enjoy every minute!`,
  (dates: string) => `Out of office mode: unlocked :sunglasses: Your holiday ${dates} has been approved. Have fun!`,
  (dates: string) => `Woohoo! Your holiday ${dates} is approved :beach_with_umbrella: Relax and enjoy, we've got things covered!`,
];

function formatHolidayDates(startDate: Date, endDate: Date): string {
  const format = (date: Date) =>
    date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return startDate.getTime() === endDate.getTime()
    ? `on ${format(startDate)}`
    : `from ${format(startDate)} to ${format(endDate)}`;
}

async function sendApprovalSlackDM(
  request: { startDate: Date; endDate: Date },
  employee: { email: string | null }
) {
  if (!employee.email) return;
  const message = approvalMessages[Math.floor(Math.random() * approvalMessages.length)];
  await sendSlackDM(employee.email, message(formatHolidayDates(request.startDate, request.endDate)));
}

// --- Employee (portal) routes ---

timeOffRouter.get(
  "/balance",
  requireTeamMemberAuth,
  async (req: PortalAuthRequest, res: Response) => {
    const year = Number(req.query.year) || new Date().getFullYear();
    const balance = await computeRemainingBalance(req.teamMemberId!, year);
    res.json(balance);
  }
);

timeOffRouter.get(
  "/my-requests",
  requireTeamMemberAuth,
  async (req: PortalAuthRequest, res: Response) => {
    const year = req.query.year ? Number(req.query.year) : undefined;

    const requests = await prisma.timeOffRequest.findMany({
      where: {
        employeeId: req.teamMemberId,
        ...(year
          ? {
              startDate: {
                gte: new Date(Date.UTC(year, 0, 1)),
                lt: new Date(Date.UTC(year + 1, 0, 1)),
              },
            }
          : {}),
      },
      select: requestSelect,
      orderBy: { startDate: "desc" },
    });

    res.json(requests);
  }
);

// Team members with approved time off covering today
timeOffRouter.get(
  "/on-leave",
  requireTeamMemberAuth,
  async (_req: PortalAuthRequest, res: Response) => {
    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

    const requests = await prisma.timeOffRequest.findMany({
      where: {
        status: "Approved",
        startDate: { lte: today },
        endDate: { gte: today },
      },
      select: {
        id: true,
        startDate: true,
        endDate: true,
        employee: { select: { id: true, name: true, image: true } },
      },
      orderBy: { endDate: "asc" },
    });

    res.json(requests);
  }
);

timeOffRouter.post("/", requireTeamMemberAuth, async (req: PortalAuthRequest, res: Response) => {
  const { reason, type } = req.body;
  const requestType = type === "Special" ? "Special" : "Annual";

  // Several separate ranges can be requested in one go (e.g. 7–9 and 15–18);
  // a single startDate/endDate pair is still accepted. Each range becomes its own request.
  const rawRanges: unknown[] = Array.isArray(req.body.ranges)
    ? req.body.ranges
    : [{ startDate: req.body.startDate, endDate: req.body.endDate }];

  if (rawRanges.length === 0 || rawRanges.length > 20) {
    res.status(400).json({ error: "Select between 1 and 20 date ranges" });
    return;
  }

  const ranges: { startDate: Date; endDate: Date; workingDays: number }[] = [];
  const holidaysByYear = new Map<number, Set<string>>();

  for (const raw of rawRanges) {
    const r = (raw ?? {}) as { startDate?: unknown; endDate?: unknown };
    const startDate = parseDate(r.startDate);
    const endDate = parseDate(r.endDate);

    if (!startDate || !endDate) {
      res.status(400).json({ error: "Start date and end date are required" });
      return;
    }
    if (endDate.getTime() < startDate.getTime()) {
      res.status(400).json({ error: "End date must be on or after start date" });
      return;
    }
    if (!isSameCalendarYear(startDate, endDate)) {
      res.status(400).json({
        error:
          "Time off requests cannot span multiple calendar years — please split the range at the new year",
      });
      return;
    }

    const year = startDate.getUTCFullYear();
    if (!holidaysByYear.has(year)) holidaysByYear.set(year, await getHolidayDatesForYear(year));
    const workingDays = countWorkingDays(startDate, endDate, holidaysByYear.get(year));
    if (workingDays === 0) {
      res.status(400).json({
        error: `${formatRange(startDate, endDate)} contains no working days`,
      });
      return;
    }
    ranges.push({ startDate, endDate, workingDays });
  }

  ranges.sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i].startDate.getTime() <= ranges[i - 1].endDate.getTime()) {
      res.status(400).json({ error: "The selected date ranges overlap each other" });
      return;
    }
  }

  const overlap = await prisma.timeOffRequest.findFirst({
    where: {
      employeeId: req.teamMemberId,
      status: { in: ["Pending", "Approved"] },
      OR: ranges.map((r) => ({ startDate: { lte: r.endDate }, endDate: { gte: r.startDate } })),
    },
  });
  if (overlap) {
    res.status(409).json({
      error: "This request overlaps an existing pending or approved request",
    });
    return;
  }

  // Special leave (wedding, funeral, etc.) doesn't count against the annual balance.
  // The days of all ranges are added up per year and checked against that year's balance.
  if (requestType === "Annual") {
    const daysByYear = new Map<number, number>();
    for (const r of ranges) {
      const year = r.startDate.getUTCFullYear();
      daysByYear.set(year, (daysByYear.get(year) ?? 0) + r.workingDays);
    }
    for (const [year, days] of daysByYear) {
      const { remainingDays } = await computeRemainingBalance(req.teamMemberId!, year);
      if (days > remainingDays) {
        res.status(400).json({
          error: `Insufficient time off balance for ${year}. You requested ${days} day(s) but have ${remainingDays} remaining.`,
        });
        return;
      }
    }
  }

  const created = await prisma.$transaction(
    ranges.map((r) =>
      prisma.timeOffRequest.create({
        data: {
          employeeId: req.teamMemberId!,
          startDate: r.startDate,
          endDate: r.endDate,
          workingDays: r.workingDays,
          reason: reason || null,
          type: requestType,
        },
        select: requestSelect,
      })
    )
  );

  notifySuperAdminsOfNewRequest(created, created[0].employee).catch((err) =>
    console.error("[time-off] notify error", err)
  );

  // A single range keeps the old response shape (one request object)
  res.status(201).json(Array.isArray(req.body.ranges) ? created : created[0]);
});

timeOffRouter.delete(
  "/:id",
  requireTeamMemberAuth,
  async (req: PortalAuthRequest, res: Response) => {
    const id = String(req.params.id);

    const request = await prisma.timeOffRequest.findUnique({ where: { id } });
    if (!request) {
      res.status(404).json({ error: "Request not found" });
      return;
    }

    if (request.employeeId !== req.teamMemberId) {
      res.status(403).json({ error: "You can only cancel your own requests" });
      return;
    }

    if (request.status !== "Pending") {
      res.status(400).json({ error: "Only pending requests can be cancelled" });
      return;
    }

    await prisma.timeOffRequest.update({
      where: { id },
      data: { status: "Cancelled" },
    });

    res.json({ success: true });
  }
);

// --- Admin (SuperAdmin) routes ---

timeOffRouter.get(
  "/admin/requests",
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const { status, year, employeeId } = req.query;
    const search = (req.query.search as string) || "";

    const where: Prisma.TimeOffRequestWhereInput = {
      ...(employeeId ? { employeeId: employeeId as string } : {}),
      ...(status ? { status: status as "Pending" | "Approved" | "Rejected" | "Cancelled" } : {}),
      ...(search ? { employee: { name: { contains: search, mode: "insensitive" } } } : {}),
      ...(year
        ? {
            startDate: {
              gte: new Date(Date.UTC(Number(year), 0, 1)),
              lt: new Date(Date.UTC(Number(year) + 1, 0, 1)),
            },
          }
        : {}),
    };

    // Unpaginated (used by the per-employee history dialog)
    if (!req.query.page) {
      const requests = await prisma.timeOffRequest.findMany({
        where,
        select: requestSelect,
        orderBy: { startDate: "desc" },
      });
      res.json(requests);
      return;
    }

    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = [10, 25, 50].includes(Number(req.query.limit))
      ? Number(req.query.limit)
      : 10;
    const skip = (page - 1) * limit;

    // Pending requests first, then everything else; each bucket newest-requested first
    const pendingWhere: Prisma.TimeOffRequestWhereInput = { AND: [where, { status: "Pending" }] };
    const otherWhere: Prisma.TimeOffRequestWhereInput = { AND: [where, { status: { not: "Pending" } }] };

    const [pendingTotal, otherTotal] = await Promise.all([
      prisma.timeOffRequest.count({ where: pendingWhere }),
      prisma.timeOffRequest.count({ where: otherWhere }),
    ]);

    const pending =
      skip < pendingTotal
        ? await prisma.timeOffRequest.findMany({
            where: pendingWhere,
            select: requestSelect,
            orderBy: { createdAt: "desc" },
            skip,
            take: limit,
          })
        : [];

    const otherTake = limit - pending.length;
    const others =
      otherTake > 0
        ? await prisma.timeOffRequest.findMany({
            where: otherWhere,
            select: requestSelect,
            orderBy: { createdAt: "desc" },
            skip: Math.max(0, skip - pendingTotal),
            take: otherTake,
          })
        : [];

    const total = pendingTotal + otherTotal;
    res.json({
      data: [...pending, ...others],
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  }
);

async function validateAdminRange(
  employeeId: string,
  startInput: unknown,
  endInput: unknown,
  excludeId?: string
): Promise<
  | { startDate: Date; endDate: Date; workingDays: number }
  | { status: number; error: string }
> {
  const startDate = parseDate(startInput);
  const endDate = parseDate(endInput);

  if (!startDate || !endDate) {
    return { status: 400, error: "Start date and end date are required" };
  }

  if (endDate.getTime() < startDate.getTime()) {
    return { status: 400, error: "End date must be on or after start date" };
  }

  if (!isSameCalendarYear(startDate, endDate)) {
    return {
      status: 400,
      error: "Time off requests cannot span multiple calendar years — please add separate entries",
    };
  }

  const holidayDates = await getHolidayDatesForYear(startDate.getUTCFullYear());
  const workingDays = countWorkingDays(startDate, endDate, holidayDates);
  if (workingDays === 0) {
    return { status: 400, error: "Selected range contains no working days" };
  }

  const overlap = await prisma.timeOffRequest.findFirst({
    where: {
      employeeId,
      ...(excludeId ? { id: { not: excludeId } } : {}),
      status: { in: ["Pending", "Approved"] },
      startDate: { lte: endDate },
      endDate: { gte: startDate },
    },
  });
  if (overlap) {
    return {
      status: 409,
      error: "This overlaps an existing pending or approved entry for this employee",
    };
  }

  return { startDate, endDate, workingDays };
}

// Admin-entered records (historical backfill, or "Special" leave for weddings,
// funerals, etc.) are created pre-approved and skip the balance check — the
// SuperAdmin is trusting their own judgment, not asking themselves for approval.
timeOffRouter.post(
  "/admin",
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const {
      employeeId,
      startDate: startInput,
      endDate: endInput,
      reason,
      type,
    } = req.body;

    if (!employeeId) {
      res.status(400).json({ error: "Employee is required" });
      return;
    }

    const employee = await prisma.teamMember.findUnique({ where: { id: employeeId } });
    if (!employee) {
      res.status(404).json({ error: "Employee not found" });
      return;
    }

    const requestType = type === "Special" ? "Special" : "Annual";

    const range = await validateAdminRange(employeeId, startInput, endInput);
    if ("error" in range) {
      res.status(range.status).json({ error: range.error });
      return;
    }
    const { startDate, endDate, workingDays } = range;

    const request = await prisma.timeOffRequest.create({
      data: {
        employeeId,
        startDate,
        endDate,
        workingDays,
        reason: reason || null,
        type: requestType,
        status: "Approved",
        reviewedById: req.adminId,
      },
      select: requestSelect,
    });

    res.status(201).json(request);
  }
);

// Admin edits keep the entry's status and, like admin-created entries, skip the balance check
timeOffRouter.put(
  "/admin/:id",
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const id = String(req.params.id);
    const { startDate: startInput, endDate: endInput, reason, type } = req.body;

    const existing = await prisma.timeOffRequest.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: "Request not found" });
      return;
    }

    const range = await validateAdminRange(existing.employeeId, startInput, endInput, id);
    if ("error" in range) {
      res.status(range.status).json({ error: range.error });
      return;
    }

    const request = await prisma.timeOffRequest.update({
      where: { id },
      data: {
        startDate: range.startDate,
        endDate: range.endDate,
        workingDays: range.workingDays,
        reason: reason || null,
        type: type === "Special" ? "Special" : "Annual",
      },
      select: requestSelect,
    });

    res.json(request);
  }
);

timeOffRouter.delete(
  "/admin/:id",
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const id = String(req.params.id);

    try {
      await prisma.timeOffRequest.delete({ where: { id } });
      res.json({ success: true });
    } catch {
      res.status(404).json({ error: "Request not found" });
    }
  }
);

timeOffRouter.get(
  "/admin/balances",
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const year = Number(req.query.year) || new Date().getFullYear();

    const employees = await prisma.teamMember.findMany({
      where: { isActive: true },
      orderBy: { createdAt: "asc" },
    });

    const balances = await Promise.all(
      employees.map(async (employee) => ({
        employee: { id: employee.id, name: employee.name, email: employee.email },
        ...(await computeRemainingBalance(employee.id, year)),
      }))
    );

    res.json(balances);
  }
);

// Manually set an employee's base allowance and carried-over days for one year
timeOffRouter.put(
  "/admin/balances/:employeeId",
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    const employeeId = String(req.params.employeeId);
    const year = Number(req.body.year);
    const allowanceDays = Number(req.body.allowanceDays);
    const carriedOverDays = Number(req.body.carriedOverDays);

    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      res.status(400).json({ error: "A valid year is required" });
      return;
    }
    if (!Number.isInteger(allowanceDays) || allowanceDays < 0 || allowanceDays > 365) {
      res.status(400).json({ error: "Base must be a whole number between 0 and 365" });
      return;
    }
    if (!Number.isInteger(carriedOverDays) || carriedOverDays < 0 || carriedOverDays > 365) {
      res.status(400).json({ error: "Carried over must be a whole number between 0 and 365" });
      return;
    }

    const employee = await prisma.teamMember.findUnique({ where: { id: employeeId }, select: { id: true } });
    if (!employee) {
      res.status(404).json({ error: "Employee not found" });
      return;
    }

    await getOrCreateBalance(employeeId, year);
    await prisma.timeOffBalance.update({
      where: { employeeId_year: { employeeId, year } },
      data: { allowanceDays, carriedOverDays },
    });

    res.json(await computeRemainingBalance(employeeId, year));
  }
);

timeOffRouter.put(
  "/admin/:id/approve",
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res: Response) => {
    const id = String(req.params.id);

    const existing = await prisma.timeOffRequest.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: "Request not found" });
      return;
    }
    if (existing.status !== "Pending") {
      res.status(400).json({ error: "Only pending requests can be approved" });
      return;
    }

    const request = await prisma.timeOffRequest.update({
      where: { id },
      data: { status: "Approved", reviewedById: req.adminId },
      select: requestSelect,
    });

    notifyEmployeeOfDecision(request, request.employee, "Approved").catch((err) =>
      console.error("[time-off] notify error", err)
    );
    sendApprovalSlackDM(request, request.employee).catch((err) =>
      console.error("[time-off] Slack DM error", err)
    );

    res.json(request);
  }
);

timeOffRouter.put(
  "/admin/:id/reject",
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res: Response) => {
    const id = String(req.params.id);
    const { note } = req.body;

    const existing = await prisma.timeOffRequest.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: "Request not found" });
      return;
    }
    if (existing.status !== "Pending") {
      res.status(400).json({ error: "Only pending requests can be rejected" });
      return;
    }

    const request = await prisma.timeOffRequest.update({
      where: { id },
      data: { status: "Rejected", reviewedById: req.adminId, reviewNote: note || null },
      select: requestSelect,
    });

    notifyEmployeeOfDecision(request, request.employee, "Rejected").catch((err) =>
      console.error("[time-off] notify error", err)
    );

    res.json(request);
  }
);
