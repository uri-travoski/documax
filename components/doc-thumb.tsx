import { FileTypeIcon } from "@/components/file-type-icon";

// List / Cmd-K thumbnail: a coloured file-type icon (no raster thumbnails).
export function DocThumb({ ext }: { ext: string | null }) {
  return (
    <span className="doc-thumb">
      <FileTypeIcon ext={ext} className="filetype-icon" />
    </span>
  );
}
