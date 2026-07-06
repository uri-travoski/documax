import { authenticate, unauthorized } from "@/lib/auth/guards";
import { listDocumentsForExport, type ExportRow, type ListFilters } from "@/lib/documents/list";
import { getSection } from "@/lib/settings";

// GET /api/documents/export?<same filter params as /documents> — the current
// filtered library as a CSV download. Session cookie or Bearer key.

const HEADERS: { key: keyof ExportRow; label: string }[] = [
  { key: "name", label: "Name" },
  { key: "type", label: "Type" },
  { key: "categories", label: "Categories" },
  { key: "owners", label: "Owners" },
  { key: "vendor", label: "Vendor" },
  { key: "documentDate", label: "Document date" },
  { key: "expiryDate", label: "Expiry date" },
  { key: "amount", label: "Amount" },
  { key: "currency", label: "Currency" },
  { key: "channel", label: "Channel" },
  { key: "status", label: "Status" },
  { key: "publicId", label: "ID" },
];

// RFC 4180: quote every field, double interior quotes. Guarding a leading
// =/+/-/@ blocks spreadsheet formula injection from document content.
function cell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

const many = (v: string | null) =>
  (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export async function GET(request: Request) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();

  const sp = new URL(request.url).searchParams;
  const filters: ListFilters = {
    types: many(sp.get("types")),
    categories: many(sp.get("categories")),
    users: many(sp.get("users")),
    vendor: sp.get("vendor") || undefined,
    amountMin: sp.get("amountMin") ? Number(sp.get("amountMin")) : undefined,
    amountMax: sp.get("amountMax") ? Number(sp.get("amountMax")) : undefined,
    dateFrom: sp.get("dateFrom") || undefined,
    dateTo: sp.get("dateTo") || undefined,
  };

  const rows = await listDocumentsForExport("all", filters);

  const lines = [
    HEADERS.map((h) => cell(h.label)).join(","),
    ...rows.map((row) => HEADERS.map((h) => cell(row[h.key])).join(",")),
  ];
  // BOM so Excel reads UTF-8 (accented vendors/names) correctly.
  const body = "﻿" + lines.join("\r\n") + "\r\n";

  const { timezone } = await getSection<{ timezone?: string }>("general");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone ?? "UTC" }).format(new Date());

  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="documents-${today}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
