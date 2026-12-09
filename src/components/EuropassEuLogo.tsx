import React from 'react';

interface EuropassEuLogoProps {
  compact?: boolean;
  className?: string;
}

const STAR_ANGLES = Array.from({ length: 12 }, (_, i) => (i * 30 - 90) * (Math.PI / 180));

function buildFivePointStarPoints(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * 36 - 90) * (Math.PI / 180);
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return pts.join(' ');
}

/**
 * Official-style European Union 12-star flag emblem paired with the `europass` wordmark.
 * Rendered as pure inline SVG for crystal-clear print, preview, and thumbnail sharpness.
 */
export function EuropassEuLogo({ compact = false, className = '' }: EuropassEuLogoProps) {
  const flagWidth = compact ? 22 : 42;
  const flagHeight = compact ? 15 : 28;

  return (
    <div
      className={`inline-flex items-center ${compact ? 'gap-1' : 'gap-2'} select-none ${className}`}
      aria-label="European Union Europass"
    >
      <svg
        width={flagWidth}
        height={flagHeight}
        viewBox="0 0 90 60"
        role="img"
        aria-label="European Union Flag"
        className="shrink-0 rounded-[1.5px]"
      >
        <rect x="0" y="0" width="90" height="60" fill="#003399" />
        {STAR_ANGLES.map((rad, idx) => {
          const sx = 45 + 19.5 * Math.cos(rad);
          const sy = 30 + 19.5 * Math.sin(rad);
          return (
            <polygon
              key={idx}
              points={buildFivePointStarPoints(sx, sy, 3.6, 1.45)}
              fill="#FFCC00"
            />
          );
        })}
      </svg>
      <span
        className={`font-sans font-extrabold tracking-[-0.03em] leading-none ${
          compact ? 'text-[9px]' : 'text-[19px]'
        }`}
        style={{ color: '#003399' }}
      >
        europass
      </span>
    </div>
  );
}
