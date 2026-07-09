// Worker-shared module. Email body -> PDF via pdfmake 0.2's server printer.
// Gotchas honoured: pdfmake@^0.2 only (0.3 dropped the server path); vfs
// export shape varies; pdfkit must be warmed BEFORE any JSDOM exists; strip
// <img>/<script>/<style> before html-to-pdfmake (docs/gotchas.md).
let printerCtor: (new (fonts: Record<string, Record<string, Buffer>>) => {
  createPdfKitDocument(def: object): NodeJS.ReadableStream & { end(): void };
}) | null = null;
let fonts: Record<string, Record<string, Buffer>> | null = null;
let warmed = false;

async function ensureWarm(): Promise<void> {
  if (warmed) return;
  const pdfmakeMod = (await import("pdfmake")) as unknown as { default?: unknown };
  printerCtor = (pdfmakeMod.default ?? pdfmakeMod) as NonNullable<typeof printerCtor>;
  // export shape varies by version AND by ESM interop wrapping: 0.2.23 IS the
  // font map; older builds nested it under .vfs / .pdfMake.vfs; tsx may hide
  // CJS exports behind .default — probe for the actual font key
  // NOTE: the `.js` extension is REQUIRED. The compiled worker resolves this
  // dynamic import with Node's ESM resolver, which does NOT guess extensions,
  // and pdfmake 0.2 ships no `exports` map to resolve the bare subpath — so
  // `pdfmake/build/vfs_fonts` throws ERR_MODULE_NOT_FOUND at runtime even
  // though the file exists (tsx's lenient resolver hides this in dev). See
  // docs/gotchas.md.
  const vfsMod = (await import("pdfmake/build/vfs_fonts.js")) as Record<string, unknown> & {
    vfs?: Record<string, string>;
    pdfMake?: { vfs?: Record<string, string> };
    default?: Record<string, unknown> & { vfs?: Record<string, string> };
  };
  const candidates = [vfsMod.vfs, vfsMod.pdfMake?.vfs, vfsMod.default?.vfs, vfsMod.default, vfsMod];
  const vfs = candidates.find(
    (c): c is Record<string, string> => typeof (c as Record<string, unknown>)?.["Roboto-Regular.ttf"] === "string",
  );
  if (!vfs) throw new Error("pdfmake vfs_fonts: could not locate the Roboto font map");
  // the SERVER printer wants Buffers (or file paths) — data URLs are a
  // browser-pdfmake convention and get treated as filesystem paths here
  const font = (key: string) => Buffer.from(vfs[key], "base64");
  fonts = {
    Roboto: {
      normal: font("Roboto-Regular.ttf"),
      bold: font("Roboto-Medium.ttf"),
      italics: font("Roboto-Italic.ttf"),
      bolditalics: font("Roboto-MediumItalic.ttf"),
    },
  };
  // warm pdfkit's lazy crypto-js require in pure-Node context (pre-JSDOM)
  const throwaway = new printerCtor!(fonts!).createPdfKitDocument({ content: "warm" });
  throwaway.resume();
  throwaway.end();
  warmed = true;
}

function stripUnrenderable(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<img[^>]*>/gi, "");
}

export async function renderEmailBodyToPdf(input: {
  html?: string | null;
  text?: string | null;
  subject?: string | null;
}): Promise<Buffer> {
  await ensureWarm();
  const { JSDOM } = await import("jsdom");
  const htmlToPdfmake = (await import("html-to-pdfmake")).default;

  let content: unknown;
  if (input.html) {
    const dom = new JSDOM("");
    // Drop `font-family` from the email's CSS: the server printer only has
    // Roboto registered, and pdfmake THROWS on any unregistered font name
    // (`Font 'Arial' ... is not defined`). Real email HTML references
    // arbitrary families, so ignore them all and let defaultStyle's Roboto
    // apply everywhere (weights/italics still work — Roboto has all four).
    content = htmlToPdfmake(stripUnrenderable(input.html), {
      window: dom.window,
      ignoreStyles: ["font-family"],
    });
  } else {
    content = [{ text: input.text ?? "(empty message)" }];
  }
  const docDefinition = {
    content: [
      ...(input.subject ? [{ text: input.subject, fontSize: 14, bold: true, margin: [0, 0, 0, 10] }] : []),
      content,
    ],
    defaultStyle: { font: "Roboto", fontSize: 10 },
  };

  const doc = new printerCtor!(fonts!).createPdfKitDocument(docDefinition);
  const chunks: Buffer[] = [];
  return new Promise((resolve, reject) => {
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}
