// Demo seeder: uploads 20 documents of distinct file types (18 common + 2
// unknown) over the HTTP API, waits for the pipeline, and renames each to a
// sensible title. Purely for populating a running instance.
// Usage: SEED_BASE=http://localhost:3998 SEED_EMAIL=... SEED_PASSWORD=... npx tsx scripts/seed-demo.ts
import JSZip from "jszip";
import sharp from "sharp";
import * as XLSX from "xlsx";

const BASE = process.env.SEED_BASE ?? "http://localhost:3998";
const EMAIL = process.env.SEED_EMAIL ?? "admin@documax.test";
const PASSWORD = process.env.SEED_PASSWORD ?? "documax-test-2026";

let cookie = "";

async function login() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`login failed: ${res.status} ${await res.text()}`);
  cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
  if (!cookie) throw new Error("no session cookie returned");
}

// --- content builders -------------------------------------------------------
function pdf(text: string): Buffer {
  const content = `BT /F1 20 Tf 60 720 Td (${text}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const off: number[] = [];
  objs.forEach((o, i) => { off.push(Buffer.byteLength(body)); body += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(body);
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const o of off) body += `${String(o).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(body, "latin1");
}

const image = (rgb: { r: number; g: number; b: number }, fmt: "png" | "jpeg" | "webp") =>
  sharp({ create: { width: 900, height: 1160, channels: 3, background: rgb } })[fmt]().toBuffer();

async function docx(text: string): Promise<Buffer> {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file("word/document.xml", `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`);
  return zip.generateAsync({ type: "nodebuffer" });
}

async function pptx(slides: string[]): Promise<Buffer> {
  const zip = new JSZip();
  slides.forEach((t, i) => zip.file(`ppt/slides/slide${i + 1}.xml`, `<?xml version="1.0"?><p:sld xmlns:p="n" xmlns:a="n2"><p:txBody><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:txBody></p:sld>`));
  return zip.generateAsync({ type: "nodebuffer" });
}

function xlsx(rows: string[][]): Buffer {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Sheet1");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

const txt = (s: string) => Buffer.from(s, "utf8");

// --- the 20 documents -------------------------------------------------------
type Spec = { filename: string; mime: string; title: string; bytes: () => Buffer | Promise<Buffer> };

const SPECS: Spec[] = [
  { filename: "tax-invoice-q2.pdf", mime: "application/pdf", title: "Tax invoice — Q2 2026", bytes: () => pdf("TAX INVOICE Q2 2026 Total AUD 2,480.00 due 2026-08-15") },
  { filename: "warranty-card.png", mime: "image/png", title: "Warranty card (scan)", bytes: () => image({ r: 36, g: 110, b: 148 }, "png") },
  { filename: "passport-photo.jpg", mime: "image/jpeg", title: "Passport photo page", bytes: () => image({ r: 120, g: 60, b: 70 }, "jpeg") },
  { filename: "product-shot.webp", mime: "image/webp", title: "Product photo", bytes: () => image({ r: 70, g: 130, b: 90 }, "webp") },
  { filename: "rental-agreement.docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", title: "Rental agreement", bytes: () => docx("Residential tenancy agreement between landlord and tenant, 12-month term.") },
  { filename: "household-budget.xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", title: "Household budget", bytes: () => xlsx([["Category", "Monthly"], ["Rent", "2300"], ["Utilities", "410"], ["Groceries", "980"]]) },
  { filename: "insurance-overview.pptx", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", title: "Insurance overview deck", bytes: () => pptx(["Home & contents insurance", "Coverage summary 2026", "Premium $1,240/yr"]) },
  { filename: "meter-readings.txt", mime: "text/plain", title: "Meter readings note", bytes: () => txt("Electricity meter 44219 reading 18402 kWh on 2026-06-30.") },
  { filename: "bank-transactions.csv", mime: "text/csv", title: "Bank transactions export", bytes: () => txt("date,description,amount\n2026-06-28,Woolworths,148.20\n2026-06-29,Shell,92.10\n") },
  { filename: "inventory.tsv", mime: "text/tab-separated-values", title: "Inventory export", bytes: () => txt("sku\tname\tqty\nA-1\tDesk\t4\nA-2\tChair\t12\n") },
  { filename: "project-notes.md", mime: "text/markdown", title: "Project notes", bytes: () => txt("# Renovation notes\n- Quote from builder due Friday\n- Permit lodged 2026-06-20\n") },
  { filename: "config-backup.json", mime: "application/json", title: "API config backup", bytes: () => txt('{"service":"documax","retention_days":365,"channels":["email","telegram"]}') },
  { filename: "form-data.xml", mime: "application/xml", title: "Government form data", bytes: () => txt('<?xml version="1.0"?><form id="NAT1432"><field name="tfn">redacted</field></form>') },
  { filename: "order-confirmation.html", mime: "text/html", title: "Order confirmation email", bytes: () => txt("<html><body><h1>Order #55210 confirmed</h1><p>Total $312.90</p></body></html>") },
  { filename: "legal-letter.rtf", mime: "application/rtf", title: "Legal letter", bytes: () => txt("{\\rtf1\\ansi Dear Sir, re: property settlement dated 2026-06-01.\\par}") },
  { filename: "server-config.yaml", mime: "text/yaml", title: "Server config", bytes: () => txt("app:\n  port: 3000\n  timezone: Australia/Perth\n") },
  { filename: "system-log.log", mime: "text/plain", title: "System log excerpt", bytes: () => txt("2026-07-02T01:00:00Z INFO lifecycle sweep complete: 0 expired\n") },
  { filename: "logo-asset.svg", mime: "image/svg+xml", title: "Logo asset", bytes: () => txt('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><text x="10" y="50">DocuMax</text></svg>') },
  { filename: "sensor-dump.dat", mime: "application/octet-stream", title: "Sensor data dump", bytes: () => txt("SENSOR-A 22.4C 41%RH 2026-07-02T00:00Z\nSENSOR-B 21.9C 44%RH 2026-07-02T00:05Z\n") },
  { filename: "mystery-backup.xyz", mime: "application/octet-stream", title: "Unknown backup file", bytes: () => Buffer.concat([Buffer.from([0, 1, 2, 255, 254, 0]), txt("opaque binary blob payload")]) },
];

async function upload(spec: Spec): Promise<string | null> {
  const fd = new FormData();
  fd.set("files", new Blob([new Uint8Array(await spec.bytes())], { type: spec.mime }), spec.filename);
  const res = await fetch(`${BASE}/api/documents`, { method: "POST", headers: { cookie }, body: fd });
  const body = await res.json().catch(() => null);
  return body?.results?.[0]?.publicId ?? null;
}

async function statusOf(publicId: string): Promise<string> {
  const res = await fetch(`${BASE}/api/documents/${publicId}`, { headers: { cookie } });
  return (await res.json().catch(() => ({})))?.processingStatus ?? "unknown";
}

async function rename(publicId: string, name: string) {
  await fetch(`${BASE}/api/documents/${publicId}`, {
    method: "PATCH",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ name }),
  });
}

async function main() {
  await login();
  console.log(`seeding ${SPECS.length} documents into ${BASE}`);
  const ids: { spec: Spec; id: string }[] = [];
  for (const spec of SPECS) {
    const id = await upload(spec);
    if (id) ids.push({ spec, id });
    console.log(`  uploaded ${spec.filename} -> ${id ? id.slice(0, 8) : "FAILED"}`);
  }

  // wait for the pipeline to finish (or give up) so renames land on real docs
  const deadline = Date.now() + 90_000;
  const pending = new Set(ids.map((x) => x.id));
  while (pending.size && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 3000));
    for (const { id } of ids) {
      if (!pending.has(id)) continue;
      const s = await statusOf(id);
      if (s === "ai_processed" || s === "failed_ai" || s === "failed_ingestion") pending.delete(id);
    }
    console.log(`  processing… ${ids.length - pending.size}/${ids.length} settled`);
  }

  for (const { spec, id } of ids) await rename(id, spec.title);
  console.log(`renamed ${ids.length} documents. Done — they are in the Inbox for review.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
