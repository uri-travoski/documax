// Phase 5 smoke: one generated fixture per format-matrix row, plus thumbnails.
// Usage: npx tsx scripts/extract-smoke.ts   (no env needed)
import JSZip from "jszip";
import sharp from "sharp";
import * as XLSX from "xlsx";
import { extractText } from "../lib/extract";
import { makeThumbnail } from "../lib/thumbs";

// minimal valid single-page PDF with a Helvetica text op (empty content
// stream when text is "")
function buildPdf(text: string): Buffer {
  const content = text ? `BT /F1 24 Tf 72 700 Td (${text}) Tj ET` : "";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(Buffer.byteLength(body));
    body += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xrefAt = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) body += `${String(off).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF`;
  return Buffer.from(body, "latin1");
}

async function buildDocx(text: string): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`,
  );
  return zip.generateAsync({ type: "nodebuffer" });
}

async function buildPptx(slideTexts: string[]): Promise<Buffer> {
  const zip = new JSZip();
  slideTexts.forEach((t, i) => {
    zip.file(
      `ppt/slides/slide${i + 1}.xml`,
      `<?xml version="1.0"?><p:sld xmlns:p="ns" xmlns:a="ns2"><p:txBody><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:txBody></p:sld>`,
    );
  });
  return zip.generateAsync({ type: "nodebuffer" });
}

function buildXlsx(): Buffer {
  const wb = XLSX.utils.book_new();
  const rows = [["Item", "Amount"], ["Vacuum cleaner", "949.00"], ["Extended warranty", "99.00"]];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Receipt");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

async function expectText(
  label: string,
  outcome: Awaited<ReturnType<typeof extractText>>,
  method: string,
  contains: string,
) {
  if (outcome.kind !== "text" || outcome.method !== method || !outcome.text.includes(contains)) {
    throw new Error(`${label}: expected ${method} text containing "${contains}", got ${JSON.stringify(outcome).slice(0, 200)}`);
  }
  console.log(`${label}: ok (${method}, ${outcome.text.length} chars)`);
}

async function main() {
  await expectText(
    "pdf-with-text",
    await extractText({ bytes: buildPdf("Passport renewal notice 2036"), sourceExt: "pdf" }),
    "pdf-text",
    "Passport renewal",
  );

  const scanned = await extractText({ bytes: buildPdf(""), sourceExt: "pdf" });
  if (scanned.kind !== "needs-vision" || scanned.source !== "pdf") {
    throw new Error(`scanned-pdf: expected needs-vision/pdf, got ${JSON.stringify(scanned)}`);
  }
  console.log("scanned-pdf: ok (needs-vision)");

  await expectText(
    "docx",
    await extractText({ bytes: await buildDocx("Employment contract for Maya Chen"), sourceExt: "docx" }),
    "docx",
    "Employment contract",
  );

  await expectText("xlsx", await extractText({ bytes: buildXlsx(), sourceExt: "xlsx" }), "xlsx", "Vacuum cleaner\t949.00");

  await expectText(
    "pptx",
    await extractText({ bytes: await buildPptx(["Quarterly review", "Revenue up 12%"]), sourceExt: "pptx" }),
    "pptx",
    "Revenue up 12%",
  );

  const png = await sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 12, g: 133, b: 153 } } })
    .png()
    .toBuffer();
  const image = await extractText({ bytes: png, sourceExt: "png", mimeType: "image/png" });
  if (image.kind !== "needs-vision" || image.source !== "image") {
    throw new Error(`png: expected needs-vision/image, got ${JSON.stringify(image)}`);
  }
  console.log("png: ok (needs-vision)");

  await expectText(
    "unknown-text",
    await extractText({ bytes: Buffer.from("2026-07-02 INFO deploy finished in 42s\n"), sourceExt: "log" }),
    "text-sniff",
    "deploy finished",
  );

  const binary = await extractText({
    bytes: Buffer.concat([Buffer.from([0, 1, 2, 255, 254]), Buffer.from("garbage")]),
    sourceExt: "bin",
  });
  if (binary.kind !== "none") throw new Error(`binary: expected none, got ${JSON.stringify(binary)}`);
  console.log(`binary: ok (none — ${binary.reason})`);

  // thumbnails
  const imgThumb = await makeThumbnail({ bytes: png, sourceExt: "png", mimeType: "image/png" });
  if (!imgThumb) throw new Error("image thumbnail failed");
  const meta = await sharp(imgThumb).metadata();
  if (meta.format !== "webp" || (meta.width ?? 0) > 480) {
    throw new Error(`image thumb wrong: ${meta.format} ${meta.width}`);
  }
  console.log(`image thumb: ok (${meta.width}px webp)`);

  const pdfThumb = await makeThumbnail({ bytes: buildPdf("Thumbnail render check"), sourceExt: "pdf" });
  if (!pdfThumb) throw new Error("pdf thumbnail failed");
  const pmeta = await sharp(pdfThumb).metadata();
  console.log(`pdf thumb: ok (${pmeta.width}x${pmeta.height} ${pmeta.format})`);

  const officeThumb = await makeThumbnail({ bytes: buildXlsx(), sourceExt: "xlsx" });
  if (officeThumb !== null) throw new Error("office files should fall back to typed tile (null)");
  console.log("office thumb: ok (null -> typed tile)");

  console.log("extract smoke passed");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
