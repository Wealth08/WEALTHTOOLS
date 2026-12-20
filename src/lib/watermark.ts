import type { ServiceOrder } from '../types/wealthtools';

export const WATERMARK_TEXT = 'WEALTH DATA' as const;

/**
 * Produces a deterministic signature string for any receipt or ticket draft payload.
 * Changing any field produces a new signature, automatically re-locking clean downloads
 * and restoring the "WEALTH DATA" watermark until the updated draft is paid for.
 */
export function computeDraftSignature(payload: Record<string, unknown>): string {
  const keys = Object.keys(payload).sort();
  const normalized: Record<string, unknown> = {};
  for (const k of keys) {
    normalized[k] = payload[k];
  }
  return JSON.stringify(normalized);
}

/**
 * Pure gate check: clean watermark-free downloads are unlocked ONLY when
 * the current draft signature matches a verified paid signature from wallet deduction.
 */
export function isDownloadUnlocked(params: {
  paidSignature: string | null;
  currentSignature: string;
}): boolean {
  if (!params.paidSignature) return false;
  return params.paidSignature === params.currentSignature;
}

/**
 * Pure gate check for admin-delivered digital products (Consignment Videos,
 * AI Voice Videos, Custom Picture Editing): deliverable download is strictly
 * allowed only when wallet payment was recorded (amountPaid > 0), status is
 * completed, and a deliverable asset exists.
 */
export function isOrderDeliverableUnlocked(
  order: Pick<ServiceOrder, 'amountPaid' | 'status' | 'adminDeliverableDataUrl'>
): boolean {
  return (
    Number.isFinite(order.amountPaid) &&
    order.amountPaid > 0 &&
    order.status === 'completed' &&
    Boolean(order.adminDeliverableDataUrl)
  );
}

/**
 * Draws a prominent, very large "WEALTH DATA" watermark across unpaid previews
 * and unpaid draft canvases. Contrasting outline + fill ensures high visibility
 * across both dark-themed (Binance, Coinbase) and light-themed templates.
 */
export function drawWealthDataWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  const minDim = Math.min(width, height);
  const primarySize = Math.max(54, Math.round(minDim * 0.135));
  const secondarySize = Math.max(38, Math.round(primarySize * 0.56));

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const drawStamp = (cx: number, cy: number, fontSize: number, angleRad: number, opacity: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad);
    ctx.font = `900 ${fontSize}px "Plus Jakarta Sans", Inter, sans-serif`;

    // High-contrast light halo so dark templates (Binance/Coinbase) remain unmistakably watermarked
    ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.065));
    ctx.strokeStyle = `rgba(255, 255, 255, ${(opacity * 0.95).toFixed(2)})`;
    ctx.strokeText(WATERMARK_TEXT, 0, 0);

    // Bold blue watermark core
    ctx.fillStyle = `rgba(37, 99, 235, ${opacity.toFixed(2)})`;
    ctx.fillText(WATERMARK_TEXT, 0, 0);
    ctx.restore();
  };

  // Large central diagonal "WEALTH DATA" stamp
  drawStamp(width * 0.5, height * 0.5, primarySize, -0.52, 0.44);

  // Secondary upper & lower diagonal "WEALTH DATA" stamps covering full slip/ticket area
  drawStamp(width * 0.34, height * 0.22, secondarySize, -0.52, 0.32);
  drawStamp(width * 0.66, height * 0.78, secondarySize, -0.52, 0.32);

  if (width > height * 1.4) {
    // Wide aspect ratio (Boarding Pass + Stub): stamp the right stub too
    drawStamp(width * 0.84, height * 0.32, Math.round(secondarySize * 0.85), -0.52, 0.36);
  }

  ctx.restore();
}
