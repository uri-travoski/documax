import { fileTypeColor, normalizeExt } from "@/lib/file-types";

// Folded-corner file glyph filled by file type, with the extension label on
// top (spanning ~75% of the width via SVG textLength) in an auto black/white
// colour. Files with no extension show a generic document motif on black.
export function FileTypeIcon({ ext, className }: { ext: string | null; className?: string }) {
  const { bg, fg } = fileTypeColor(ext);
  const label = normalizeExt(ext).toUpperCase();
  return (
    <svg
      className={className}
      viewBox="0 0 100 120"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <path
        d="M22 6 H70 L92 28 V100 Q92 114 78 114 H22 Q8 114 8 100 V20 Q8 6 22 6 Z"
        fill={bg}
      />
      {/* folded-corner highlight */}
      <path d="M70 6 V28 H92 Z" fill="#FFFFFF" fillOpacity="0.28" />
      {label ? (
        <text
          x="50"
          y="80"
          textAnchor="middle"
          dominantBaseline="central"
          textLength="75"
          lengthAdjust="spacingAndGlyphs"
          fontFamily="var(--font-mono)"
          fontWeight="700"
          fontSize="26"
          fill={fg}
        >
          {label}
        </text>
      ) : (
        <g fill={fg} fillOpacity="0.92">
          <rect x="30" y="62" width="40" height="6" rx="3" />
          <rect x="30" y="76" width="40" height="6" rx="3" />
          <rect x="30" y="90" width="26" height="6" rx="3" />
        </g>
      )}
    </svg>
  );
}
