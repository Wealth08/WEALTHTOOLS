import React from 'react';

interface BrandLogoProps {
  size?: number;
  withWordmark?: boolean;
  siteName?: string;
  className?: string;
}

/**
 * Wealthtools Brand Logo:
 * Clean corporate blue (#2563EB) rounded-square containing a crisp geometric white "W".
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 32,
  withWordmark = true,
  siteName = 'Wealthtools',
  className = '',
}) => {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="64" height="64" rx="15" fill="#2563EB" />
        <path
          d="M15.5 19.5L23.2 44.5H27.8L32 30.2L36.2 44.5H40.8L48.5 19.5H43.1L38.3 36.8L34.1 22.8H29.9L25.7 36.8L20.9 19.5H15.5Z"
          fill="#FFFFFF"
        />
      </svg>
      {withWordmark && (
        <span className="font-display text-[17px] font-bold tracking-tight text-[#0A0A0A] whitespace-nowrap">
          {siteName || 'Wealthtools'}
        </span>
      )}
    </span>
  );
};

/**
 * Draws the identical blue rounded-square "W" logo onto an HTML5 Canvas
 * for exported PNG and PDF receipts.
 */
export function drawBrandLogoOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
) {
  const radius = size * 0.23;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + size - radius, y);
  ctx.quadraticCurveTo(x + size, y, x + size, y + radius);
  ctx.lineTo(x + size, y + size - radius);
  ctx.quadraticCurveTo(x + size, y + size, x + size - radius, y + size);
  ctx.lineTo(x + radius, y + size);
  ctx.quadraticCurveTo(x, y + size, x, y + size - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
  ctx.fillStyle = '#2563EB';
  ctx.fill();

  const scale = size / 64;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(15.5, 19.5);
  ctx.lineTo(23.2, 44.5);
  ctx.lineTo(27.8, 44.5);
  ctx.lineTo(32, 30.2);
  ctx.lineTo(36.2, 44.5);
  ctx.lineTo(40.8, 44.5);
  ctx.lineTo(48.5, 19.5);
  ctx.lineTo(43.1, 19.5);
  ctx.lineTo(38.3, 36.8);
  ctx.lineTo(34.1, 22.8);
  ctx.lineTo(29.9, 22.8);
  ctx.lineTo(25.7, 36.8);
  ctx.lineTo(20.9, 19.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
