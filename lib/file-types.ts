// Pure, client-safe file-type → icon colour. No node/next deps.
// Curated families + reserved-band hash fallback for unknowns + a luminance
// rule that picks black or white for the label. Files with no extension are
// black. (Replaces raster thumbnail generation entirely.)

export type FileTypeColor = { bg: string; fg: string };

const NO_EXT_BG = "#1B1D22";

// slashed families in the proposal share one colour; the label distinguishes
// members. Extensions are matched lowercase without the dot.
const CURATED: Record<string, string> = {
  pdf: "#E5252A",
  doc: "#2B6CB0", docx: "#2B6CB0", odt: "#2B6CB0", pages: "#2B6CB0",
  rtf: "#4E7FB5",
  xls: "#1E8E4E", xlsx: "#1E8E4E", ods: "#1E8E4E", numbers: "#1E8E4E",
  csv: "#0EA06A",
  tsv: "#12A191",
  ppt: "#E1640E", pptx: "#E1640E", odp: "#E1640E", key: "#E1640E",
  jpg: "#7E57C2", jpeg: "#7E57C2",
  heic: "#5E60CE", heif: "#5E60CE",
  png: "#9B59B6",
  tiff: "#8E44AD", tif: "#8E44AD",
  webp: "#6D5ACD",
  avif: "#AE4B9E",
  gif: "#D15FA0",
  svg: "#C2568C",
  txt: "#5B6B7B",
  md: "#3E5C76", markdown: "#3E5C76",
  json: "#C6971A",
  xml: "#0E8FA3",
  html: "#C1502E", htm: "#C1502E",
  yaml: "#7A5CA6", yml: "#7A5CA6",
  log: "#6B7280",
  "7z": "#9C6B3F", zip: "#9C6B3F",
};

function relativeLuminance(hex: string): number {
  const n = hex.replace("#", "");
  const chan = [0, 2, 4].map((i) => {
    const c = parseInt(n.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * chan[0] + 0.7152 * chan[1] + 0.0722 * chan[2];
}

function textColor(bg: string): string {
  // deep fills take white; light fills flip to black (tuned so the reference's
  // saturated colours stay white and only genuinely light fills go black)
  return relativeLuminance(bg) > 0.62 ? "#151515" : "#FFFFFF";
}

function hslToHex(h: number, s: number, l: number): string {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = (x: number) => Math.round(255 * x).toString(16).padStart(2, "0");
  return `#${to(f(0))}${to(f(8))}${to(f(4))}`;
}

// Unknown extensions map to a reserved hue band (52–132: yellow→lime→green)
// that no curated colour uses, so an unknown can never look like a known type.
// Deterministic: same extension always yields the same colour.
function autoBg(ext: string): string {
  let h = 2166136261;
  for (let i = 0; i < ext.length; i++) {
    h ^= ext.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hue = 52 + ((h >>> 0) % 81); // 52..132
  return hslToHex(hue, 47, 46);
}

export function normalizeExt(ext: string | null | undefined): string {
  return (ext ?? "").toLowerCase().replace(/^\.+/, "").trim();
}

export function fileTypeColor(ext: string | null | undefined): FileTypeColor {
  const e = normalizeExt(ext);
  if (!e) return { bg: NO_EXT_BG, fg: "#FFFFFF" };
  const bg = CURATED[e] ?? autoBg(e);
  return { bg, fg: textColor(bg) };
}
