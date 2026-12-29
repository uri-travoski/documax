import { vendorPasswords } from "./vendor";
// Worker-shared module: relative imports only; ESM-only deps (unpdf) must be
// loaded via dynamic import so the CJS worker build works (docs/gotchas.md).
import JSZip from "jszip";
import * as XLSX from "xlsx";

export type ExtractionOutcome =
  // text extracted locally; method matches the extraction_method enum
  | { kind: "text"; method: "pdf-text" | "docx" | "xlsx" | "pptx" | "text-sniff"; text: string }
  // needs a vision-capable AI provider (images always; PDFs without a text layer)
  | { kind: "needs-vision"; source: "image" | "pdf" }
  // nothing extractable — document still exists, metadata is filled manually
  | { kind: "none"; reason: string };

export type ExtractInput = {
  bytes: Buffer;
  senderEmail?: string | null;
  mimeType?: string | null;
  sourceExt?: string | null;
};

const XLSX_ROW_CAP = 500;
const SNIFF_BYTES = 256 * 1024;
const MIN_PDF_TEXT_CHARS = 20;
// caps to bound memory / AI cost / decompression bombs
const MAX_EXTRACTED_CHARS = 200 * 1024; // final text sent to store/classify/embed
const MAX_CELL_CHARS = 2000;
const MAX_ZIP_ENTRIES = 500;
const MAX_ZIP_ENTRY_BYTES = 50 * 1024 * 1024; // reject an entry declaring a huge uncompressed size

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp"]);
const XLSX_EXTS = new Set(["xlsx", "xls"]);

function kindOf(input: ExtractInput): "pdf" | "docx" | "xlsx" | "pptx" | "image" | "unknown" {
  const ext = input.sourceExt?.toLowerCase() ?? "";
  const mime = input.mimeType?.toLowerCase() ?? "";
  if (ext === "pdf" || mime === "application/pdf") return "pdf";
  if (ext === "docx" || mime.endsWith("wordprocessingml.document")) return "docx";
  if (XLSX_EXTS.has(ext) || mime.endsWith("spreadsheetml.sheet") || mime === "application/vnd.ms-excel") return "xlsx";
  if (ext === "pptx" || mime.endsWith("presentationml.presentation")) return "pptx";
  if (IMAGE_EXTS.has(ext) || mime.startsWith("image/")) return "image";
  return "unknown";
}

async function openPdf(bytes: Buffer, sender?: string | null) {
  const { getDocumentProxy, createIsomorphicCanvasFactory } = await import("unpdf");
  const CanvasFactory = await createIsomorphicCanvasFactory(() => import("@napi-rs/canvas"));
  // PDF.js can transfer the backing buffer. Give each open its own copy.
  for (const password of [undefined, ...vendorPasswords(sender)]) {
    try {
      return await getDocumentProxy(new Uint8Array(bytes), { password, CanvasFactory });
    } catch (error) {
      if ((error as Error).name !== "PasswordException") throw error;
    }
  }
  throw new Error("Locked PDF. Check the sender and configured PDF passwords, then retry.");
}

async function extractPdf(bytes: Buffer, sender?: string | null): Promise<ExtractionOutcome> {
  const { extractText } = await import("unpdf");
  const pdf = await openPdf(bytes, sender);
  const { text } = await extractText(pdf, { mergePages: true });
  const merged = (Array.isArray(text) ? text.join("\n") : text).trim();
  if (merged.length < MIN_PDF_TEXT_CHARS) return { kind: "needs-vision", source: "pdf" };
  return { kind: "text", method: "pdf-text", text: merged };
}

// Rasterize a scanned/image PDF's pages to PNG data URLs so ANY vision model can
// OCR them (generic OpenAI-compatible models reject a raw PDF as an image; only
// a few — e.g. Gemini — accept it). unpdf + @napi-rs/canvas are ESM/native and
// dynamically imported to stay out of the Next bundle. maxPages bounds cost.
export async function renderPdfPages(bytes: Buffer, maxPages = 6, sender?: string | null): Promise<string[]> {
  const { renderPageAsImage } = await import("unpdf");
  const canvasImport = () => import("@napi-rs/canvas");
  const pdf = await openPdf(bytes, sender);
  const pages = Math.min(pdf.numPages, maxPages);
  // Keep the combined image payload under provider limits (some cap the decoded
  // image content at ~20-30MB). Render at a moderate scale and stop once the
  // byte budget is hit — always keep at least page 1.
  const MAX_TOTAL_BYTES = 18 * 1024 * 1024;
  const urls: string[] = [];
  let total = 0;
  for (let i = 1; i <= pages; i++) {
    const url = (await renderPageAsImage(pdf, i, {
      canvasImport,
      scale: 1.5,
      toDataURL: true,
    })) as unknown as string;
    const approxBytes = Math.floor((url.length - url.indexOf(",") - 1) * 0.75);
    if (urls.length > 0 && total + approxBytes > MAX_TOTAL_BYTES) break;
    urls.push(url);
    total += approxBytes;
  }
  return urls;
}

async function extractDocx(bytes: Buffer): Promise<ExtractionOutcome> {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ buffer: bytes });
  const text = value.trim();
  if (!text) return { kind: "none", reason: "DOCX contained no text" };
  return { kind: "text", method: "docx", text };
}

function extractXlsx(bytes: Buffer): ExtractionOutcome {
  const workbook = XLSX.read(bytes, { type: "buffer" });
  const parts: string[] = [];
  for (const name of workbook.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[name], {
      header: 1,
      raw: false,
      defval: "",
    });
    const capped = rows.slice(0, XLSX_ROW_CAP);
    const body = capped
      .map((row) => row.map((cell) => String(cell ?? "").slice(0, MAX_CELL_CHARS)).join("\t"))
      .join("\n")
      .trim();
    if (body) {
      const truncated = rows.length > XLSX_ROW_CAP ? ` (first ${XLSX_ROW_CAP} of ${rows.length} rows)` : "";
      parts.push(`# Sheet: ${name}${truncated}\n${body}`);
    }
  }
  const text = parts.join("\n\n").trim();
  if (!text) return { kind: "none", reason: "Spreadsheet contained no cell data" };
  return { kind: "text", method: "xlsx", text };
}

async function extractPptx(bytes: Buffer): Promise<ExtractionOutcome> {
  const zip = await JSZip.loadAsync(bytes);
  const slideNames = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))
    .slice(0, MAX_ZIP_ENTRIES);
  const parts: string[] = [];
  for (const name of slideNames) {
    // zip-bomb guard: skip an entry whose declared uncompressed size is absurd,
    // before decompressing it into memory (uncompressedSize is read from the
    // zip directory, no decompression needed).
    const entry = zip.files[name] as JSZip.JSZipObject & { _data?: { uncompressedSize?: number } };
    if ((entry._data?.uncompressedSize ?? 0) > MAX_ZIP_ENTRY_BYTES) continue;
    const xml = await entry.async("string");
    const runs = [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]);
    const slideText = runs.join(" ").replace(/\s+/g, " ").trim();
    if (slideText) parts.push(`# Slide ${name.match(/\d+/)![0]}\n${slideText}`);
  }
  const text = parts.join("\n\n").trim();
  if (!text) return { kind: "none", reason: "Presentation contained no text runs" };
  return { kind: "text", method: "pptx", text };
}

function textSniff(bytes: Buffer): ExtractionOutcome {
  const sample = bytes.subarray(0, SNIFF_BYTES);
  if (sample.includes(0)) return { kind: "none", reason: "Binary content (NUL bytes)" };
  let decoded: string;
  try {
    decoded = new TextDecoder("utf-8", { fatal: true }).decode(sample);
  } catch {
    return { kind: "none", reason: "Not valid UTF-8 text" };
  }
  const printable = decoded.replace(/[^\P{C}\n\r\t]/gu, "");
  if (decoded.length === 0 || printable.length / decoded.length < 0.9) {
    return { kind: "none", reason: "Mostly non-printable content" };
  }
  const text = decoded.trim();
  if (!text) return { kind: "none", reason: "File is empty" };
  return { kind: "text", method: "text-sniff", text };
}

async function selectExtractor(input: ExtractInput): Promise<ExtractionOutcome> {
  switch (kindOf(input)) {
    case "pdf":
      return extractPdf(input.bytes, input.senderEmail);
    case "docx":
      return extractDocx(input.bytes);
    case "xlsx":
      return extractXlsx(input.bytes);
    case "pptx":
      return extractPptx(input.bytes);
    case "image":
      return { kind: "needs-vision", source: "image" };
    case "unknown":
      return textSniff(input.bytes);
  }
}

export async function extractText(input: ExtractInput): Promise<ExtractionOutcome> {
  const outcome = await selectExtractor(input);
  // bound the text that gets stored, classified, and embedded (cost/latency/memory)
  if (outcome.kind === "text" && outcome.text.length > MAX_EXTRACTED_CHARS) {
    return { ...outcome, text: outcome.text.slice(0, MAX_EXTRACTED_CHARS) };
  }
  return outcome;
}
