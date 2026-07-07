// Response headers for streaming a stored (untrusted) user file. Files arrive
// from any channel with an attacker-influenced mime type and filename, so:
//  - only a strict allowlist of non-executable types is served `inline`;
//    everything else (html, svg, xml, scripts, unknown) is forced to download
//    as application/octet-stream so it can never render/execute in our origin;
//  - `nosniff` stops the browser second-guessing the declared type;
//  - the filename is stripped of CR/LF/quote/backslash (header-injection) and
//    length-bounded;
//  - `no-referrer` keeps the signed URL out of any Referer.
const INLINE_OK = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
]);

export function fileServeHeaders(
  mime: string | null | undefined,
  filename: string | null | undefined,
): Record<string, string> {
  const m = (mime ?? "application/octet-stream").toLowerCase().split(";")[0].trim();
  const inline = INLINE_OK.has(m);
  const safeName =
    (filename ?? "file").replace(/[\r\n"\\]/g, "").slice(0, 200).trim() || "file";
  return {
    "Content-Type": inline ? m : "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${safeName}"`,
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "private, no-store",
  };
}
