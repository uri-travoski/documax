import { fileTypeColor, normalizeExt } from "@/lib/file-types";

// Rounded document glyph filled by file type, with a calm uppercase extension
// label. The label uses the UI sans at a medium weight and is sized to its
// length (never stretched to fill the width) with light letter-spacing — so it
// reads as a considered badge, not stretched mono. A soft dog-ear fold gives
// the paper depth. Files with no extension show a neutral document motif.
export function FileTypeIcon({ ext, className }: { ext: string | null; className?: string }) {
  const { bg, fg } = fileTypeColor(ext);
  const label = normalizeExt(ext).toUpperCase();
  const fontSize = label.length <= 3 ? 26 : label.length === 4 ? 22 : 14;
  return (
    <svg
      className={className}
      viewBox="0 0 100 120"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      {/* page body with the top-right corner cut for the fold */}
      <path
        d="M20 4 H68 L94 30 V102 Q94 116 80 116 H20 Q6 116 6 102 V18 Q6 4 20 4 Z"
        fill={bg}
      />
      {/* dog-ear fold: a soft shadowed flap rather than a bright highlight */}
      <path d="M68 4 V30 H94 Z" fill="#000000" fillOpacity="0.15" />
      {label ? (
        <text
          x="50"
          y="80"
          textAnchor="middle"
          dominantBaseline="central"
          fontFamily="var(--font-ui)"
          fontWeight="600"
          fontSize={fontSize}
          letterSpacing="1.2"
          fill={fg}
          fillOpacity="1"
        >
          {label}
        </text>
      ) : (
        <g fill={fg} fillOpacity="0.9">
          <rect x="28" y="60" width="44" height="6" rx="3" />
          <rect x="28" y="76" width="44" height="6" rx="3" />
          <rect x="28" y="92" width="28" height="6" rx="3" />
        </g>
      )}
    </svg>
  );
}
