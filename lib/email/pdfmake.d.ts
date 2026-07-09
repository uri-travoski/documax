// pdfmake 0.2 / vfs_fonts / html-to-pdfmake ship no usable types (docs/gotchas.md)
declare module "pdfmake" {
  import type { Readable } from "node:stream";
  type PdfKitDoc = Readable & { end(): void };
  export default class PdfPrinter {
    constructor(fonts: Record<string, Record<string, string | Buffer>>);
    createPdfKitDocument(docDefinition: object): PdfKitDoc;
  }
}
declare module "pdfmake/build/vfs_fonts.js" {
  const mod: Record<string, unknown> & {
    vfs?: Record<string, string>;
    pdfMake?: { vfs?: Record<string, string> };
  };
  export = mod;
}
declare module "html-to-pdfmake" {
  export default function htmlToPdfmake(
    html: string,
    options?: { window?: unknown; ignoreStyles?: string[] },
  ): unknown;
}
