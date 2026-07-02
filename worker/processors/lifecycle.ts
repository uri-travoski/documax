// Daily lifecycle sweep. Pass order is deliberate — "expire now, archive
// later": archiving PRIOR-expired documents runs BEFORE expiring current
// ones, so a document crossing expiry today lands on `expired` and is only
// swept to `archived` on a later run. NOT idempotent across re-runs — each
// run advances state one step (docs/gotchas.md). Expiry is factual: it
// applies regardless of reviewed_at. "Today" is the configured timezone.
import { and, eq, lt, sql } from "drizzle-orm";
import { db } from "../../lib/db";
import { documents } from "../../lib/db/schema";
import { getSection } from "../../lib/settings";

type GeneralSettings = {
  timezone?: string;
  archiveExpired?: boolean;
  archiveReceiptsOlderThanYears?: number;
};

export type LifecycleResult = { archivedPrior: number; archivedReceipts: number; expired: number };

export async function runLifecycleOnce(): Promise<LifecycleResult> {
  const general = await getSection<GeneralSettings>("general");
  const tz = general.timezone ?? "UTC";
  const archiveExpired = general.archiveExpired ?? true;
  const years = general.archiveReceiptsOlderThanYears ?? 2;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  const receiptCutoff = `${Number(today.slice(0, 4)) - years}${today.slice(4)}`;

  // pass 1: documents already expired on an earlier run -> archived
  let archivedPrior = 0;
  if (archiveExpired) {
    const rows = await db
      .update(documents)
      .set({ lifecycleStatus: "archived", updatedAt: new Date() })
      .where(eq(documents.lifecycleStatus, "expired"))
      .returning({ id: documents.id });
    archivedPrior = rows.length;
  }

  // pass 2: old receipts (type name "Receipt", case-insensitive) -> archived
  const receiptRows = await db.execute(sql`
    UPDATE documents SET lifecycle_status = 'archived', updated_at = now()
    WHERE lifecycle_status IN ('current', 'expired')
      AND document_date < ${receiptCutoff}
      AND id IN (
        SELECT dtl.document_id FROM document_type_links dtl
        JOIN document_types dt ON dt.id = dtl.type_id
        WHERE lower(dt.name) = 'receipt'
      )
    RETURNING id
  `);
  const archivedReceipts = receiptRows.rows.length;

  // pass 3: current documents past their expiry -> expired
  const expiredRows = await db
    .update(documents)
    .set({ lifecycleStatus: "expired", updatedAt: new Date() })
    .where(and(eq(documents.lifecycleStatus, "current"), lt(documents.expiryDate, today)))
    .returning({ id: documents.id });
  const expired = expiredRows.length;

  console.log(
    `[lifecycle] archived-prior ${archivedPrior}, archived-receipts ${archivedReceipts}, expired ${expired}`,
  );
  return { archivedPrior, archivedReceipts, expired };
}
