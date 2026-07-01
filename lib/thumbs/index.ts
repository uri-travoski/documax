// Worker-only module (thumbnails are generated in the pipeline, never in the
// web app). Failure returns null — non-fatal by design; the UI falls back to
// the typed extension tile (DESIGN.md §Format matrix).
//
// PDF pages render via unpdf's bundled pdfjs — do NOT add a standalone
// pdfjs-dist: its global fake-worker registration clashes with unpdf's in the
// same process ("API version X does not match Worker version Y").
import sharp from "sharp";

const THUMB_WIDTH = 480;
const PDF_RENDER_WIDTH = 960; // render 2x, sharp downscales

export type ThumbInput = {
  bytes: Buffer;
  mimeType?: string | null;
  sourceExt?: string | null;
};

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp"]);

function isImage(input: ThumbInput): boolean {
  return (
    IMAGE_EXTS.has(input.sourceExt?.toLowerCase() ?? "") ||
    Boolean(input.mimeType?.toLowerCase().startsWith("image/"))
  );
}

function isPdf(input: ThumbInput): boolean {
  return input.sourceExt?.toLowerCase() === "pdf" || input.mimeType?.toLowerCase() === "application/pdf";
}

async function toWebp(source: Buffer): Promise<Buffer> {
  return sharp(source)
    .resize({ width: THUMB_WIDTH, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
}

async function renderPdfFirstPage(bytes: Buffer): Promise<Buffer> {
  const { renderPageAsImage } = await import("unpdf");
  const png = await renderPageAsImage(new Uint8Array(bytes), 1, {
    canvasImport: () => import("@napi-rs/canvas"),
    width: PDF_RENDER_WIDTH,
  });
  return Buffer.from(png);
}

export async function makeThumbnail(input: ThumbInput): Promise<Buffer | null> {
  try {
    if (isImage(input)) return await toWebp(input.bytes);
    if (isPdf(input)) return await toWebp(await renderPdfFirstPage(input.bytes));
    return null; // office/unknown formats use the typed tile
  } catch (e) {
    console.warn(`[thumbs] generation failed (non-fatal): ${e instanceof Error ? e.message : e}`);
    return null;
  }
}
