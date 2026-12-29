// Run after npm run worker:build. PDFKit ships with pdfmake.
const assert = require("node:assert/strict");
const test = require("node:test");
const PDFDocument = require("@foliojs-fork/pdfkit");
const { extractText, renderPdfPages } = require("../worker/dist/lib/extract");

test("sender-specific PDF extraction and vision rendering", async () => {
  const pdf = new PDFDocument({ userPassword: "sample" });
  const chunks = [];
  pdf.on("data", chunk => chunks.push(chunk));
  const done = new Promise(resolve => pdf.on("end", resolve));
  pdf.text("Example bank statement for December").addPage().rect(20, 20, 50, 50).fill().end();
  await done;
  const bytes = Buffer.concat(chunks);
  const input = { bytes, sourceExt: "pdf" };
  process.env.DOCUMAX_PDF_PASSWORDS = JSON.stringify({
    "@bank.example": ["old", "sample"],
    "excluded@bank.example": [],
  });
  for (const senderEmail of [undefined, "a@fakebank.example", "excluded@bank.example"]) {
    await assert.rejects(extractText({ ...input, senderEmail }), /Locked PDF/);
  }
  const senderEmail = "a@BANK.example";
  const result = await extractText({ ...input, senderEmail });
  assert.match(result.text, /Example bank statement/);
  const pages = await renderPdfPages(bytes, 2, senderEmail);
  assert.equal(pages.length, 2);
  assert.ok(pages.every(page => page.startsWith("data:image/")));
});
