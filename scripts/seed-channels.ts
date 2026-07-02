// Populates a few documents that show email / telegram provenance in the UI.
// Uploads real files through the API (so they ingest + process normally), then
// sets each one's ingestion event to the email/telegram channel + sender — the
// UI reads the channel + sender from that event, so this reproduces exactly
// what real IMAP / Telegram ingestion shows. (There is no public local
// email/bot endpoint to hit without a full GreenMail / Bot API setup.)
// Usage: DATABASE_URL=... SEED_BASE=http://localhost:3998 SEED_EMAIL=... SEED_PASSWORD=... npx tsx scripts/seed-channels.ts
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { db } from "../lib/db";
import { documents, ingestionEvents } from "../lib/db/schema";

const BASE = process.env.SEED_BASE ?? "http://localhost:3998";
const EMAIL = process.env.SEED_EMAIL ?? "admin@documax.test";
const PASSWORD = process.env.SEED_PASSWORD ?? "documax-test-2026";
let cookie = "";

function pdf(text: string): Buffer {
  const content = `BT /F1 18 Tf 60 720 Td (${text}${" ".repeat(200)}) Tj ET`;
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
const jpg = (rgb: { r: number; g: number; b: number }) =>
  sharp({ create: { width: 900, height: 1200, channels: 3, background: rgb } }).jpeg().toBuffer();

type Ev = Partial<typeof ingestionEvents.$inferInsert>;
type Spec = { filename: string; mime: string; title: string; bytes: () => Buffer | Promise<Buffer>; event: Ev };

const SPECS: Spec[] = [
  { filename: "electricity-bill.pdf", mime: "application/pdf", title: "Electricity bill — June", bytes: () => pdf("SYNERGY ELECTRICITY account 88421 amount due AUD 214.60 by 2026-07-25"),
    event: { channel: "email", senderEmail: "billing@energyco.example", subject: "Your June electricity bill is ready" } },
  { filename: "flight-itinerary.pdf", mime: "application/pdf", title: "Flight itinerary — PER→SYD", bytes: () => pdf("QANTAS booking QF778 Perth to Sydney 2026-08-14 seat 14C ref ABC123"),
    event: { channel: "email", senderEmail: "bookings@airline.example", subject: "Booking confirmation QF-778 (PER-SYD)" } },
  { filename: "gym-receipt.jpg", mime: "image/jpeg", title: "Gym membership receipt", bytes: () => jpg({ r: 40, g: 90, b: 150 }),
    event: { channel: "email", senderEmail: "receipts@fitzone.example", subject: "Payment received — membership" } },
  { filename: "medicare-card.jpg", mime: "image/jpeg", title: "Medicare card (photo)", bytes: () => jpg({ r: 20, g: 130, b: 90 }),
    event: { channel: "telegram", senderTelegramId: "111", senderTelegramUsername: "maya" } },
  { filename: "insurance-quote.pdf", mime: "application/pdf", title: "Home insurance quote", bytes: () => pdf("NRMA home insurance quote annual premium AUD 1,180 policy HQ-55120"),
    event: { channel: "telegram", senderTelegramId: "222", senderTelegramUsername: "sam" } },
  { filename: "meter-reading.jpg", mime: "image/jpeg", title: "Water meter reading (photo)", bytes: () => jpg({ r: 120, g: 70, b: 140 }),
    event: { channel: "telegram", senderTelegramId: "111", senderTelegramUsername: "maya" } },
];

async function login() {
  const res = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
  if (!res.ok) throw new Error(`login failed: ${res.status}`);
  cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
}
async function upload(s: Spec): Promise<string | null> {
  const fd = new FormData();
  fd.set("files", new Blob([new Uint8Array(await s.bytes())], { type: s.mime }), s.filename);
  const res = await fetch(`${BASE}/api/documents`, { method: "POST", headers: { cookie }, body: fd });
  return (await res.json().catch(() => null))?.results?.[0]?.publicId ?? null;
}

async function main() {
  await login();
  const seeded: { spec: Spec; publicId: string; id: number }[] = [];
  for (const spec of SPECS) {
    const publicId = await upload(spec);
    if (!publicId) { console.log(`  ${spec.filename} -> upload FAILED`); continue; }
    const [doc] = await db.select({ id: documents.id }).from(documents).where(eq(documents.publicId, publicId));
    seeded.push({ spec, publicId, id: doc.id });
    console.log(`  ${spec.event.channel!.padEnd(8)} ${spec.filename} -> ${publicId.slice(0, 8)}`);
  }

  const deadline = Date.now() + 90_000;
  const pending = new Set(seeded.map((x) => x.id));
  while (pending.size && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 3000));
    for (const { id } of seeded) {
      const [d] = await db.select({ s: documents.processingStatus }).from(documents).where(eq(documents.id, id));
      if (d && ["ai_processed", "failed_ai", "failed_ingestion"].includes(d.s)) pending.delete(id);
    }
    console.log(`  processing… ${seeded.length - pending.size}/${seeded.length} settled`);
  }

  // relabel the ingestion event to the email/telegram source, and set a title
  for (const { spec, id } of seeded) {
    await db.update(ingestionEvents)
      .set({ channel: spec.event.channel!, senderEmail: spec.event.senderEmail ?? null, subject: spec.event.subject ?? null,
             senderTelegramId: spec.event.senderTelegramId ?? null, senderTelegramUsername: spec.event.senderTelegramUsername ?? null,
             userId: null, apiKeyId: null, ip: null })
      .where(eq(ingestionEvents.documentId, id));
    await db.update(documents).set({ name: spec.title }).where(eq(documents.id, id));
  }
  console.log(`done — ${seeded.length} email/telegram documents in the Inbox`);
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
