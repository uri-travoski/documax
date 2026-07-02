import { requireAdminRequest } from "@/lib/api/admin";
import { getSection, mergeSection } from "@/lib/settings";

export type GeneralSettings = {
  instanceName?: string;
  timezone?: string;
  reminderIntervals?: number[];
  archiveExpired?: boolean;
  archiveReceiptsOlderThanYears?: number;
  onboardingComplete?: boolean;
  registrationClosed?: boolean; // first-run flag — preserved by merge, never exposed for writing
};

export async function GET(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const g = await getSection<GeneralSettings>("general");
  return Response.json({
    instanceName: g.instanceName ?? "DocuMax",
    timezone: g.timezone ?? "UTC",
    reminderIntervals: g.reminderIntervals ?? [7, 14, 30, 60, 90],
    archiveExpired: g.archiveExpired ?? true,
    archiveReceiptsOlderThanYears: g.archiveReceiptsOlderThanYears ?? 2,
    onboardingComplete: g.onboardingComplete ?? false,
  });
}

export async function PUT(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") return Response.json({ error: "Invalid body." }, { status: 400 });
  const patch: Partial<GeneralSettings> = {};
  if (typeof b.instanceName === "string" && b.instanceName.trim()) patch.instanceName = b.instanceName.trim();
  if (typeof b.timezone === "string" && b.timezone.trim()) {
    try {
      new Intl.DateTimeFormat("en-CA", { timeZone: b.timezone.trim() });
      patch.timezone = b.timezone.trim();
    } catch {
      return Response.json({ error: `Unknown timezone: ${b.timezone}` }, { status: 400 });
    }
  }
  if (Array.isArray(b.reminderIntervals)) {
    const intervals = b.reminderIntervals.filter((n: unknown) => Number.isInteger(n) && (n as number) > 0);
    if (intervals.length) patch.reminderIntervals = [...new Set(intervals as number[])].sort((a, b2) => a - b2);
  }
  if (typeof b.archiveExpired === "boolean") patch.archiveExpired = b.archiveExpired;
  if (Number.isInteger(b.archiveReceiptsOlderThanYears) && b.archiveReceiptsOlderThanYears > 0) {
    patch.archiveReceiptsOlderThanYears = b.archiveReceiptsOlderThanYears;
  }
  if (b.onboardingComplete === true) patch.onboardingComplete = true;
  await mergeSection<GeneralSettings>("general", patch); // merge preserves registrationClosed
  return Response.json({ ok: true });
}
