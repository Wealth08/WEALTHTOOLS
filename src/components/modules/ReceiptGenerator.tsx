import React, { useEffect, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import { motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Building2,
  Clock,
  Download,
  FileImage,
  FileText,
  ImagePlus,
  Lock,
  ReceiptText,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
} from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import {
  BANK_RECEIPT_PRESETS,
  formatNGN,
  getReceiptFieldsForType,
  RECEIPT_PLATFORMS,
  SERVICE_PRICES,
  validateWalletBalance,
} from '../../lib/domain';
import {
  computeDraftSignature,
  drawWealthDataWatermark,
  isDownloadUnlocked,
  WATERMARK_TEXT,
} from '../../lib/watermark';
import type { ReceiptTemplate, ReceiptTemplateType, ServicePricesConfig } from '../../types/wealthtools';
import { ReceiptPlatformIcon } from '../BrandIcons';
import { InsufficientFundsBanner } from '../InsufficientFundsBanner';

interface ReceiptGeneratorProps {
  walletBalance: number;
  servicePrices?: ServicePricesConfig;
  onBalanceChange: (nextBalance: number) => void;
  onGoToFundWallet: () => void;
}

function buildDefaults(type: ReceiptTemplateType): Record<string, string> {
  const initial: Record<string, string> = {};
  for (const f of getReceiptFieldsForType(type)) {
    initial[f.key] = f.defaultValue;
  }
  return initial;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/**
 * Draw authentic Binance diamond mark in gold (#F0B90B)
 */
function drawBinanceCanvasMark(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#F0B90B';

  const drawDiamond = (x: number, y: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.fill();
  };

  // Top chevron arms
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.lineTo(10, -6);
  ctx.lineTo(6, -2);
  ctx.lineTo(0, -8);
  ctx.lineTo(-6, -2);
  ctx.lineTo(-10, -6);
  ctx.closePath();
  ctx.fill();

  // Bottom chevron arms
  ctx.beginPath();
  ctx.moveTo(0, 16);
  ctx.lineTo(10, 6);
  ctx.lineTo(6, 2);
  ctx.lineTo(0, 8);
  ctx.lineTo(-6, 2);
  ctx.lineTo(-10, 6);
  ctx.closePath();
  ctx.fill();

  // Left, Center, Right diamonds
  drawDiamond(-12, 0, 4);
  drawDiamond(0, 0, 4.5);
  drawDiamond(12, 0, 4);
  ctx.restore();
}

export const ReceiptGenerator: React.FC<ReceiptGeneratorProps> = ({
  walletBalance,
  servicePrices = SERVICE_PRICES,
  onBalanceChange,
  onGoToFundWallet,
}) => {
  const [templates, setTemplates] = useState<ReceiptTemplate[]>([]);
  const [step, setStep] = useState<'picker' | 'editor'>('picker');
  const [searchQuery, setSearchQuery] = useState('');
  const [receiptType, setReceiptType] = useState<ReceiptTemplateType>('binance');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [txMode, setTxMode] = useState<'send' | 'receive'>('send');
  const [customDateEnabled, setCustomDateEnabled] = useState(false);
  const [formValues, setFormValues] = useState<Record<string, string>>(() => buildDefaults('binance'));
  const [customBankLogoDataUrl, setCustomBankLogoDataUrl] = useState<string | null>(null);
  const [bankLogoFileName, setBankLogoFileName] = useState('');
  const [bankAccentColor, setBankAccentColor] = useState('#40196D');

  const [exporting, setExporting] = useState<'png' | 'pdf' | null>(null);
  const [paidSignature, setPaidSignature] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [insufficientFunds, setInsufficientFunds] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    api.orders
      .templates()
      .then((res) => {
        setTemplates(res.templates);
        const match = res.templates.find((t) => t.templateType === receiptType) || res.templates[0];
        if (match) setSelectedTemplateId(match.id);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectPlatform = (nextType: ReceiptTemplateType) => {
    setReceiptType(nextType);
    setFormValues(buildDefaults(nextType));
    setCustomBankLogoDataUrl(null);
    setBankLogoFileName('');
    setBankAccentColor('#40196D');
    setError(null);
    setSuccessMsg(null);
    setInsufficientFunds(false);
    setTxMode(nextType === 'coinbase' || nextType === 'venmo' ? 'receive' : 'send');
    const match = templates.find((t) => t.templateType === nextType);
    if (match) setSelectedTemplateId(match.id);
    else setSelectedTemplateId('');
    setStep('editor');
  };

  const handleBankLogoUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomBankLogoDataUrl(reader.result);
        setBankLogoFileName(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const activeTemplate =
    templates.find((t) => t.id === selectedTemplateId) ||
    templates.find((t) => t.templateType === receiptType);

  const dynamicFields = getReceiptFieldsForType(receiptType);
  const platformMeta = RECEIPT_PLATFORMS.find((p) => p.id === receiptType)!;
  const filteredPlatforms = RECEIPT_PLATFORMS.filter(
    (p) =>
      p.name.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
      p.subtitle.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  const currentDraftSignature = computeDraftSignature({
    receiptType,
    txMode,
    customDateEnabled,
    templateId: activeTemplate?.id || receiptType,
    bankAccentColor: receiptType === 'bank_transfer' ? bankAccentColor : '',
    customBankLogoSig:
      receiptType === 'bank_transfer' && customBankLogoDataUrl
        ? `${customBankLogoDataUrl.length}:${customBankLogoDataUrl.slice(0, 64)}`
        : '',
    ...formValues,
  });
  const cleanUnlocked = isDownloadUnlocked({
    paidSignature,
    currentSignature: currentDraftSignature,
  });

  const renderReceiptToCanvas = async (
    canvas: HTMLCanvasElement,
    includeWatermark: boolean
  ): Promise<void> => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 760;
    const H = 1020;
    canvas.width = W;
    canvas.height = H;

    // Custom admin-uploaded blank background support (no unrequested Wealthtools banner overlay)
    if (activeTemplate?.backgroundDataUrl) {
      await new Promise<void>((resolve) => {
        ctx.clearRect(0, 0, W, H);
        const img = new Image();
        img.onload = () => {
          ctx.drawImage(img, 0, 0, W, H);
          activeTemplate.coordinateMap.forEach((field) => {
            ctx.fillStyle = field.color || '#0A0A0A';
            ctx.font = `${field.fontWeight || '600'} ${field.fontSize || 15}px "Plus Jakarta Sans", sans-serif`;
            ctx.textAlign = field.align || 'right';
            ctx.fillText(formValues[field.key] ?? '', field.x, field.y);
          });
          if (includeWatermark) {
            drawWealthDataWatermark(ctx, W, H);
          }
          resolve();
        };
        img.onerror = () => resolve();
        img.src = activeTemplate.backgroundDataUrl!;
      });
      return;
    }

    ctx.clearRect(0, 0, W, H);

    if (receiptType === 'binance') {
      // Matches Binance_recipt_a0ebdb81.jpg in authentic dark slate, #2EBD85 check, #F0B90B Binance gold
      ctx.fillStyle = '#1B2028';
      ctx.fillRect(0, 0, W, H);

      // Subtle gold & slate confetti dots around check badge
      const confetti: Array<[number, number, number, string]> = [
        [286, 118, 4.5, '#475569'],
        [312, 102, 3.5, '#F0B90B'],
        [272, 152, 3.5, '#475569'],
        [298, 180, 4.5, '#64748B'],
        [468, 116, 4.5, '#475569'],
        [492, 144, 3.5, '#64748B'],
        [454, 174, 5, '#F0B90B'],
        [486, 174, 3.5, '#475569'],
      ];
      confetti.forEach(([dx, dy, dr, col]) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(dx, dy, dr, 0, Math.PI * 2);
        ctx.fill();
      });

      // Outer emerald glow halo + Binance #2EBD85 check circle
      ctx.beginPath();
      ctx.arc(380, 146, 54, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(46, 189, 133, 0.20)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(380, 146, 36, 0, Math.PI * 2);
      ctx.fillStyle = '#2EBD85';
      ctx.fill();

      ctx.strokeStyle = '#1B2028';
      ctx.lineWidth = 5.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(364, 147);
      ctx.lineTo(375, 158);
      ctx.lineTo(397, 134);
      ctx.stroke();

      ctx.fillStyle = '#EAECEF';
      ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(txMode === 'receive' ? 'Deposit Successful' : 'Payment Successful', 380, 260);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 54px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${formValues.amount || '2000'} ${formValues.asset || 'USDT'}`, 380, 336);

      ctx.fillStyle = '#848E9C';
      ctx.font = '400 18px "DM Sans", sans-serif';
      ctx.fillText('The recipient can check the balance in the Funding', 380, 392);
      ctx.fillText('Account', 380, 418);

      // Divider
      ctx.strokeStyle = '#2B3139';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(52, 464);
      ctx.lineTo(W - 52, 464);
      ctx.stroke();

      const drawDarkRow = (label: string, val: string, subVal: string | null, accentText: string | null, y: number) => {
        ctx.fillStyle = '#848E9C';
        ctx.font = '400 19px "DM Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(label, 52, y);

        ctx.fillStyle = '#EAECEF';
        ctx.font = '600 19px "DM Sans", sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(val, W - 52, y);

        if (subVal) {
          ctx.fillStyle = '#EAECEF';
          ctx.font = '500 18px "JetBrains Mono", monospace';
          ctx.fillText(subVal, W - 52, y + 32);
        }
        if (accentText) {
          ctx.fillStyle = '#F0B90B';
          ctx.font = '600 17px "DM Sans", sans-serif';
          ctx.fillText(accentText, W - 52, y + 66);
        }
      };

      drawDarkRow('To', formValues.recipientName || 'royal urban store', formValues.recipientId || '993891536', 'Add Alias', 518);
      drawDarkRow('Order ID', formValues.orderId || '319843815840526489', null, null, 636);
      drawDarkRow('Payment Method', formValues.paymentMethod || 'Funding Account', null, null, 704);
      drawDarkRow('Paid With', `${formValues.amount || '2000'} ${formValues.asset || 'USDT'}`, null, null, 772);
      drawDarkRow('Network Fee', formValues.networkFee || '0.80 USDT', null, null, 834);

      // Authentic Binance Promo Footer Box matching screenshot
      ctx.strokeStyle = '#2B3139';
      ctx.fillStyle = '#1E2329';
      roundRect(ctx, 52, 886, W - 104, 92, 16);
      ctx.fill();
      ctx.stroke();

      drawBinanceCanvasMark(ctx, 92, 932, 1.0);
      ctx.fillStyle = '#EAECEF';
      ctx.font = '600 19px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Enjoy Up to 50% Off in Hot Deals', 132, 928);
      ctx.fillStyle = '#848E9C';
      ctx.font = '400 14px "JetBrains Mono", monospace';
      ctx.fillText(formValues.timestamp || '2026-11-13 14:22:08', 132, 954);

      // Gold badge ticket icon on right
      ctx.fillStyle = '#F0B90B';
      roundRect(ctx, W - 134, 912, 54, 38, 8);
      ctx.fill();
      ctx.fillStyle = '#1B2028';
      ctx.font = '800 18px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('%', W - 107, 937);
    } else if (receiptType === 'okx') {
      // Matches WhatsApp_Image_2026-11-14_at_6.05.35_PM_d6b319ac.jpeg (OKX Wallet Buy/Order Receipt)
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, W, H);

      // Top-left back chevron (<)
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(68, 48);
      ctx.lineTo(54, 62);
      ctx.lineTo(68, 76);
      ctx.stroke();

      // Top-center Token Circle Icon (USDC blue #2775CA with brackets & $, or coin-specific official color)
      const asset = (formValues.asset || 'USDC').toUpperCase();
      const coinColors: Record<string, string> = {
        USDC: '#2775CA',
        USDT: '#26A17B',
        BTC: '#F7931A',
        ETH: '#627EEA',
        SOL: '#9945FF',
      };
      const badgeColor = coinColors[asset] || '#2775CA';

      ctx.beginPath();
      ctx.arc(380, 118, 36, 0, Math.PI * 2);
      ctx.fillStyle = badgeColor;
      ctx.fill();

      if (asset === 'USDC') {
        // Inner white segmented ring brackets + $ mark characteristic of USDC emblem
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(380, 118, 22, 0.45, Math.PI - 0.45);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(380, 118, 22, Math.PI + 0.45, Math.PI * 2 - 0.45);
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('$', 380, 120);
        ctx.textBaseline = 'alphabetic';
      } else {
        const coinGlyph = asset === 'USDT' ? '₮' : asset === 'BTC' ? '₿' : asset === 'ETH' ? 'Ξ' : asset.charAt(0);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 28px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(coinGlyph, 380, 120);
        ctx.textBaseline = 'alphabetic';
      }

      // Main Title: "Buy $10 of USDC"
      const actionLabel = formValues.action || 'Buy';
      const usdVal = (formValues.amountUsd || '10').replace(/^\$/, '');
      const tokenAmt = formValues.tokenAmount || '10';

      ctx.fillStyle = '#111827';
      ctx.font = '700 44px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${actionLabel} $${usdVal} of ${asset}`, 380, 214);

      ctx.fillStyle = '#6B7280';
      ctx.font = '500 22px "DM Sans", sans-serif';
      ctx.fillText(`${tokenAmt} ${asset}`, 380, 256);

      // Status row with OKX Green check circle (#3C8C2E)
      ctx.beginPath();
      ctx.arc(76, 332, 22, 0, Math.PI * 2);
      ctx.fillStyle = '#3C8C2E';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(67, 332);
      ctx.lineTo(73, 339);
      ctx.lineTo(86, 325);
      ctx.stroke();

      ctx.fillStyle = '#111827';
      ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Status', 114, 340);

      ctx.fillStyle = '#374151';
      ctx.font = '500 22px "DM Sans", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(formValues.status || 'Completed', W - 54, 340);

      ctx.fillStyle = '#6B7280';
      ctx.font = '400 19px "DM Sans", sans-serif';
      ctx.fillText('Your assets have been added to', W - 54, 384);
      ctx.fillText('your account.', W - 54, 412);

      // Divider 1
      ctx.strokeStyle = '#E5E7EB';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(54, 462);
      ctx.lineTo(W - 54, 462);
      ctx.stroke();

      const drawOkxRow = (label: string, val: string, y: number, opts?: { paymentDot?: boolean; copyIcon?: boolean }) => {
        ctx.fillStyle = '#111827';
        ctx.font = '500 22px "DM Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(label, 54, y);

        const rightEdge = opts?.copyIcon ? W - 88 : W - 54;
        ctx.fillStyle = '#4B5563';
        ctx.font = '500 22px "DM Sans", sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(val, rightEdge, y);

        if (opts?.paymentDot) {
          const textWidth = ctx.measureText(val).width;
          const dotX = rightEdge - textWidth - 20;
          const dotY = y - 7;
          ctx.beginPath();
          ctx.arc(dotX, dotY, 12, 0, Math.PI * 2);
          ctx.fillStyle = '#2563EB';
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('$', dotX, dotY + 1);
          ctx.textBaseline = 'alphabetic';
        }

        if (opts?.copyIcon) {
          // Crisp double-square copy icon matching the screenshot
          ctx.strokeStyle = '#111827';
          ctx.lineWidth = 1.8;
          roundRect(ctx, W - 74, y - 18, 13, 15, 2);
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          roundRect(ctx, W - 69, y - 13, 13, 15, 2);
          ctx.fill();
          ctx.stroke();
        }
      };

      drawOkxRow(`${asset} price`, formValues.tokenPrice || '$1', 524);
      drawOkxRow('Fee', formValues.networkFee || '$0', 592);
      drawOkxRow('Total paid', `$${usdVal}`, 660);
      drawOkxRow('Payment method', formValues.paymentMethod || 'USD balance', 728, { paymentDot: true });

      // Divider 2
      ctx.strokeStyle = '#E5E7EB';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(54, 784);
      ctx.lineTo(W - 54, 784);
      ctx.stroke();

      drawOkxRow('Order ID', formValues.orderId || '226111313491810160212', 846, { copyIcon: true });
      drawOkxRow('Submitted', formValues.timestamp || '11/13/2026, 06:49:19', 914);
    } else if (receiptType === 'cashapp') {
      // Matches cashapp_recipt_25391d7b.jpg with signature CashApp Green #00D632
      ctx.fillStyle = '#F3F4F6';
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#E5E7EB';
      ctx.lineWidth = 2;
      roundRect(ctx, 44, 44, W - 88, H - 88, 28);
      ctx.fill();
      ctx.stroke();

      // CashApp green badge at top + recipient initials ring
      const nameStr = formValues.recipientName || 'Gabriel Jordan';
      ctx.beginPath();
      ctx.arc(380, 128, 42, 0, Math.PI * 2);
      ctx.fillStyle = '#00D632';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(nameStr.charAt(0).toUpperCase(), 380, 130);
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = '#111827';
      ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(nameStr, 380, 210);

      ctx.fillStyle = '#6B7280';
      ctx.font = '500 19px "DM Sans", sans-serif';
      ctx.fillText(`Payment to ${formValues.cashtag || '$gabriel'}`, 380, 244);

      ctx.fillStyle = '#111827';
      ctx.font = '700 64px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`$${formValues.amount || '100,000.00'}`, 380, 355);

      ctx.fillStyle = '#6B7280';
      ctx.font = '400 19px "DM Sans", sans-serif';
      ctx.fillText(formValues.timestamp || 'Today at 9:24 PM', 380, 400);

      // CashApp bright green #00D632 completed circle
      ctx.beginPath();
      ctx.arc(380, 492, 26, 0, Math.PI * 2);
      ctx.fillStyle = '#00D632';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(369, 492);
      ctx.lineTo(377, 501);
      ctx.lineTo(392, 483);
      ctx.stroke();

      ctx.fillStyle = '#111827';
      ctx.font = '700 21px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Completed', 380, 548);

      // Divider
      ctx.strokeStyle = '#E5E7EB';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(44, 608);
      ctx.lineTo(W - 44, 608);
      ctx.stroke();

      const drawLightRow = (label: string, val: string, y: number) => {
        ctx.fillStyle = '#6B7280';
        ctx.font = '500 20px "DM Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(label, 92, y);
        ctx.fillStyle = '#111827';
        ctx.font = '500 20px "DM Sans", sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(val, W - 92, y);
      };

      drawLightRow('Amount', `$${formValues.amount || '100,000.00'}`, 672);
      drawLightRow('Source', formValues.source || 'Cash', 730);
      drawLightRow('Identifier', formValues.identifier || '#RdRyJH8', 788);
      drawLightRow('To', nameStr, 846);
      drawLightRow('From', formValues.senderName || 'Smartbit Operations', 904);
    } else if (receiptType === 'trustwallet') {
      // Matches trustwallet_recipt_bdd8be34.jpg: #1A5FA8 / #0500FF Blue banner + #34C77B green milestone circles
      ctx.fillStyle = '#F3F4F6';
      ctx.fillRect(0, 0, W, H);

      const twGrad = ctx.createLinearGradient(0, 0, W, 200);
      twGrad.addColorStop(0, '#0F54A6');
      twGrad.addColorStop(1, '#1D70CE');
      ctx.fillStyle = twGrad;
      ctx.fillRect(0, 0, W, 200);

      // White rounded badge with blue Trust Shield icon
      ctx.fillStyle = '#FFFFFF';
      roundRect(ctx, 186, 64, 72, 72, 18);
      ctx.fill();

      // Drawn vector Shield outline in Trust Wallet Blue
      ctx.strokeStyle = '#1D70CE';
      ctx.lineWidth = 4.5;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(222, 78);
      ctx.lineTo(242, 86);
      ctx.lineTo(242, 102);
      ctx.quadraticCurveTo(242, 118, 222, 126);
      ctx.quadraticCurveTo(202, 118, 202, 102);
      ctx.lineTo(202, 86);
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 40px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Trust Wallet', 278, 114);

      // Sending to section
      ctx.fillStyle = '#111827';
      ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Sending to', 48, 260);

      ctx.fillStyle = '#1F2937';
      ctx.font = '500 22px "JetBrains Mono", monospace';
      ctx.fillText(formValues.recipientAddress || 'bc1qg5shlrn7s8x757v6dqvsxv2ql3es63z0xtl6h5', 48, 304);

      // Summary section
      ctx.fillStyle = '#111827';
      ctx.font = '700 21px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Summary', 48, 396);

      ctx.fillStyle = '#4B5563';
      ctx.font = '400 20px "DM Sans", sans-serif';
      ctx.fillText('You got', 48, 452);
      ctx.fillText('Base cost', 48, 504);
      ctx.fillText('Total', 48, 568);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#111827';
      ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`$${formValues.amount || '200,000.00'}`, W - 48, 452);
      ctx.fillText(formValues.networkFee || '$12.40', W - 48, 504);
      ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`$ ${formValues.amount || '200,000.00'} ${formValues.asset || 'BTC'}`, W - 48, 568);

      // Dotted vertical line + 4 #53C67C green milestone circles
      const steps = ['Ordered', 'Transaction verified', 'Transaction processed', 'Crypto delivered'];
      ctx.save();
      ctx.strokeStyle = '#9CA3AF';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(86, 666);
      ctx.lineTo(86, 936);
      ctx.stroke();
      ctx.restore();

      steps.forEach((st, idx) => {
        const cy = 666 + idx * 90;
        ctx.beginPath();
        ctx.arc(86, cy, 24, 0, Math.PI * 2);
        ctx.fillStyle = '#53C67C';
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(76, cy);
        ctx.lineTo(83, cy + 7);
        ctx.lineTo(97, cy - 7);
        ctx.stroke();

        ctx.fillStyle = '#111827';
        ctx.font = '600 21px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(st, 138, cy + 7);
      });
    } else if (receiptType === 'coinbase') {
      // Matches coinbase_wallet_3d07c085.jpg: Periwinkle blue #7C92FF matte, white 'coinbase', #141517 card, #2E86DE blue outline check & button
      ctx.fillStyle = '#7C92FF';
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 42px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('coinbase', 380, 108);

      // Dark center card
      ctx.fillStyle = '#141517';
      roundRect(ctx, 44, 152, W - 88, 700, 10);
      ctx.fill();

      // Coinbase Blue outline circle checkmark
      ctx.beginPath();
      ctx.arc(380, 266, 56, 0, Math.PI * 2);
      ctx.strokeStyle = '#1E70B8';
      ctx.lineWidth = 4.5;
      ctx.stroke();
      ctx.strokeStyle = '#2980B9';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(356, 266);
      ctx.lineTo(372, 282);
      ctx.lineTo(405, 249);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 32px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(txMode === 'receive' ? 'You just received' : 'You just sent', 380, 380);

      ctx.fillStyle = '#9CA3AF';
      ctx.font = '500 24px "DM Sans", sans-serif';
      ctx.fillText(`${formValues.amount || '35,000.00'} USD ($${(formValues.amount || '35000').replace(/,/g, '')} USD)`, 380, 424);

      // Divider
      ctx.strokeStyle = '#26292E';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(116, 466);
      ctx.lineTo(W - 116, 466);
      ctx.stroke();

      ctx.fillStyle = '#E5E7EB';
      ctx.font = '400 20px "DM Sans", sans-serif';
      ctx.fillText(
        `You just ${txMode === 'receive' ? 'received' : 'sent'} ${formValues.amount || '35,000.00'} USD`,
        380,
        526
      );
      ctx.fillText(
        `from an ${formValues.sourceLabel || 'external Bitcoin account'}. It may take`,
        380,
        560
      );
      ctx.fillText(
        `up to ${formValues.confirmations || '3'} network confirmations before your`,
        380,
        594
      );
      ctx.fillText(
        `${formValues.asset || 'Bitcoin'} is available to trade.`,
        380,
        628
      );

      // Blue rectangular CTA inside card
      ctx.fillStyle = '#2072B8';
      roundRect(ctx, 116, 696, W - 232, 76, 8);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Sign in to view transaction', 380, 742);

      // Bottom tagline
      ctx.fillStyle = '#0F172A';
      ctx.font = '600 18px "DM Sans", sans-serif';
      ctx.fillText('Get the latest Coinbase App for your phone', 380, 932);
    } else if (receiptType === 'paypal') {
      // Matches paypal_recipt_9c9531d9.jpg: #3B66F5 avatar, #2F5AF6 Completed pill, outlined #10B981 Web Receipt
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, W, H);

      const recName = formValues.recipientName || 'Brandon Lewis';
      ctx.beginPath();
      ctx.arc(380, 86, 44, 0, Math.PI * 2);
      ctx.fillStyle = '#3B66F5';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(recName.charAt(0).toUpperCase(), 380, 88);
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = '#111827';
      ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(recName, 380, 178);

      ctx.fillStyle = '#6B7280';
      ctx.font = '400 22px "DM Sans", sans-serif';
      ctx.fillText(`Payment to ${formValues.recipientHandle || '$BLew1926'}`, 380, 218);

      ctx.fillStyle = '#262626';
      ctx.font = '700 72px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`$${formValues.amount || '5,000.00'}`, 380, 444);

      ctx.fillStyle = '#6B7280';
      ctx.font = '400 22px "DM Sans", sans-serif';
      ctx.fillText(formValues.timestamp || 'Today at 6:58 PM', 380, 496);

      // Solid PayPal Blue Completed pill button
      ctx.fillStyle = '#2F5AF6';
      roundRect(ctx, 56, 780, W - 112, 74, 37);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`✓  ${formValues.status || 'Completed'}`, 380, 825);

      // Emerald outlined Web Receipt pill button
      ctx.strokeStyle = '#D1D5DB';
      ctx.lineWidth = 2;
      roundRect(ctx, 56, 876, W - 112, 74, 37);
      ctx.stroke();
      ctx.fillStyle = '#10B981';
      ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Web Receipt', 380, 921);
    } else if (receiptType === 'venmo') {
      // Matches vemo_recipt_17b90b24.png: #008CFF Venmo blue header & wordmark, #1E5CE6 button
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, W, H);

      // Email header bar with Venmo Blue avatar badge
      ctx.beginPath();
      ctx.arc(76, 72, 26, 0, Math.PI * 2);
      ctx.fillStyle = '#008CFF';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'italic 800 24px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('V', 76, 73);
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = '#111827';
      ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Venmo ✓', 120, 68);
      ctx.fillStyle = '#6B7280';
      ctx.font = '400 16px "DM Sans", sans-serif';
      ctx.fillText(`to me · ${formValues.timestamp || '12:40 PM'}`, 120, 92);

      // Bright Venmo Blue Italic Wordmark
      ctx.fillStyle = '#008CFF';
      ctx.font = 'italic 800 38px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('venmo', 380, 198);

      // Framed card with subtle blue shadow
      ctx.fillStyle = '#EEF5FC';
      roundRect(ctx, 108, 250, W - 196, 560, 20);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      roundRect(ctx, 94, 240, W - 196, 560, 20);
      ctx.fill();
      ctx.stroke();

      const sender = formValues.senderName || 'Frankie Myers';
      ctx.beginPath();
      ctx.arc(380, 344, 48, 0, Math.PI * 2);
      ctx.fillStyle = '#008CFF';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(sender.charAt(0).toUpperCase(), 380, 346);
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = '#1F2937';
      ctx.font = '400 24px "DM Sans", sans-serif';
      ctx.fillText(`${sender} paid you`, 380, 444);

      ctx.fillStyle = '#111827';
      ctx.font = '600 68px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`$${formValues.amountWhole || '2555'}.${formValues.amountCents || '55'}`, 380, 540);

      ctx.fillStyle = '#4B5563';
      ctx.font = '400 24px "DM Sans", sans-serif';
      ctx.fillText(formValues.note || 'Couch', 380, 608);

      // Royal blue See transaction button
      ctx.fillStyle = '#1E5CE6';
      roundRect(ctx, 148, 658, W - 296, 74, 37);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('See transaction', 380, 703);

      ctx.fillStyle = '#1F2937';
      ctx.font = '400 20px "DM Sans", sans-serif';
      ctx.fillText('Money credited to your Venmo account.', 380, 878);
    } else if (receiptType === 'zelle') {
      // Matches zele_bbfed98b.jpeg: Credit Union header, Zelle® bar, "$5,000 Sent", sky-blue initials circle, Confirmation pill, orange BACK button
      ctx.fillStyle = '#F5F6F8';
      ctx.fillRect(0, 0, W, H);

      // Subtle institution header strip matching CREDIT UNION top bar
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, W, 128);
      ctx.fillStyle = '#6B7280';
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText((formValues.institutionHeader || 'CREDIT UNION').toUpperCase(), 380, 32);

      // Decorative subtle cyan-to-orange bay curve above CREDIT UNION
      ctx.strokeStyle = '#0EA5E9';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(316, 16);
      ctx.quadraticCurveTo(360, 6, 404, 16);
      ctx.stroke();

      // Zelle® header wordmark
      ctx.fillStyle = '#111827';
      ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Zelle®', 56, 98);

      ctx.strokeStyle = '#E5E7EB';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 128);
      ctx.lineTo(W, 128);
      ctx.stroke();

      // White card body
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(24, 138, W - 48, 760);

      ctx.fillStyle = '#1F2937';
      ctx.font = '500 26px "DM Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Payment Details', 72, 200);

      // Centered "$5,000 Sent" (or Received)
      const zelleAction = txMode === 'receive' ? 'Received' : 'Sent';
      ctx.fillStyle = '#1F2937';
      ctx.font = '700 48px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`$${formValues.amount || '5,000'} ${zelleAction}`, 380, 294);

      // Sky-blue circular initials avatar (#0BA5EC)
      const recName = (formValues.recipientName || 'Francisco Casanova').trim();
      const autoInitials = recName
        .split(/\s+/)
        .map((p) => p.charAt(0).toUpperCase())
        .slice(0, 2)
        .join('');
      const initials = (formValues.recipientInitials || autoInitials || 'FC').toUpperCase().slice(0, 3);

      ctx.beginPath();
      ctx.arc(380, 386, 56, 0, Math.PI * 2);
      ctx.fillStyle = '#0BA5EC';
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 34px "Plus Jakarta Sans", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(initials, 380, 388);
      ctx.textBaseline = 'alphabetic';

      // Confirmation # pill
      const confText = `Confirmation #: ${formValues.confirmationNumber || '2551288280'}`;
      ctx.font = '500 20px "DM Sans", sans-serif';
      const pillW = Math.max(320, ctx.measureText(confText).width + 52);
      ctx.fillStyle = '#E5E7EB';
      roundRect(ctx, 380 - pillW / 2, 466, pillW, 40, 20);
      ctx.fill();
      ctx.fillStyle = '#1F2937';
      ctx.fillText(confText, 380, 493);

      // Left-aligned key: value lines
      const drawZelleLine = (label: string, value: string, y: number, wrapTwoLines = false) => {
        ctx.textAlign = 'left';
        ctx.font = '400 23px "DM Sans", sans-serif';
        ctx.fillStyle = '#6B7280';
        ctx.fillText(`${label}: `, 76, y);
        const labelW = ctx.measureText(`${label}: `).width;

        ctx.font = '600 23px "DM Sans", sans-serif';
        ctx.fillStyle = '#111827';
        if (wrapTwoLines && labelW + ctx.measureText(value).width > W - 140) {
          const words = value.split(' ');
          let line1 = '';
          let line2 = '';
          for (const w of words) {
            if (labelW + ctx.measureText(`${line1} ${w}`.trim()).width <= W - 140 && !line2) {
              line1 = `${line1} ${w}`.trim();
            } else {
              line2 = `${line2} ${w}`.trim();
            }
          }
          ctx.fillText(line1, 76 + labelW, y);
          if (line2) ctx.fillText(line2, 76, y + 32);
          return y + 32;
        }
        ctx.fillText(value, 76 + labelW, y);
        return y;
      };

      drawZelleLine('To', recName, 586);
      const afterFromY = drawZelleLine(
        'From',
        formValues.fromAccount || 'Texas Bay Credit Union, Simply Checking, #####8639',
        642,
        true
      );
      drawZelleLine('Sent', formValues.sentDate || 'Today', afterFromY + 46);
      drawZelleLine('Deposited', formValues.depositedDate || 'Today', afterFromY + 94);
      drawZelleLine('Speed', formValues.speed || 'Within Minutes', afterFromY + 142);
      drawZelleLine('Payment ID', formValues.paymentId || '20M0HZKBHB10', afterFromY + 190);

      // Bottom bright Zelle Bank Orange "BACK" button (#F59223)
      ctx.fillStyle = '#F59223';
      roundRect(ctx, 56, 916, W - 112, 72, 8);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('BACK', 380, 960);
    } else if (receiptType === 'gcash') {
      // Matches gcash_b379374d.jpeg: Royal blue #0044EC outer frame, serrated white receipt card, blue top checkmark, PHP amount & Ref No., green 279g eco card
      ctx.fillStyle = '#0044EC';
      ctx.fillRect(0, 0, W, H);

      // White card top + body down to serrated bottom edge
      const cardX = 36;
      const cardW = W - 72;
      const cardTop = 64;
      const toothBottom = 906;

      ctx.fillStyle = '#FFFFFF';
      roundRect(ctx, cardX, cardTop, cardW, 760, 28);
      ctx.fill();

      // Extend straight white sides down to serrated bottom teeth
      ctx.fillRect(cardX, cardTop + 40, cardW, toothBottom - (cardTop + 40) - 18);

      // Draw crisp white triangular serrated bottom teeth
      const teethCount = 24;
      const toothW = cardW / teethCount;
      ctx.beginPath();
      ctx.moveTo(cardX, toothBottom - 18);
      for (let i = 0; i < teethCount; i++) {
        const tx = cardX + i * toothW;
        ctx.lineTo(tx + toothW / 2, toothBottom);
        ctx.lineTo(tx + toothW, toothBottom - 18);
      }
      ctx.closePath();
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();

      // Top circular blue checkmark badge straddling top border
      ctx.beginPath();
      ctx.arc(380, cardTop, 42, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(380, cardTop, 35, 0, Math.PI * 2);
      ctx.fillStyle = '#0066FF';
      ctx.fill();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(366, cardTop + 1);
      ctx.lineTo(376, cardTop + 11);
      ctx.lineTo(395, cardTop - 9);
      ctx.stroke();

      // Recipient Masked Name
      ctx.fillStyle = '#111B47';
      ctx.font = '700 34px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(formValues.recipientMaskedName || 'J....R C.', 380, 174);

      // Phone Pill
      const phoneStr = formValues.recipientPhone || '+63 997 101 8465';
      ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
      const phonePillW = Math.max(270, ctx.measureText(phoneStr).width + 52);
      ctx.fillStyle = '#F1F5F9';
      roundRect(ctx, 380 - phonePillW / 2, 198, phonePillW, 46, 23);
      ctx.fill();
      ctx.fillStyle = '#111B47';
      ctx.fillText(phoneStr, 380, 229);

      ctx.fillStyle = '#6B7280';
      ctx.font = '500 18px "DM Sans", sans-serif';
      ctx.fillText('Sent via GCash', 380, 276);

      // Horizontal Divider 1
      ctx.strokeStyle = '#E5E7EB';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(72, 316);
      ctx.lineTo(W - 72, 316);
      ctx.stroke();

      // Amount Row
      const phpAmt = formValues.amount || '2,100.00';
      ctx.fillStyle = '#111B47';
      ctx.font = '500 22px "DM Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Amount', 72, 366);
      ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(phpAmt, W - 72, 366);

      // Horizontal Divider 2
      ctx.strokeStyle = '#E5E7EB';
      ctx.beginPath();
      ctx.moveTo(72, 404);
      ctx.lineTo(W - 72, 404);
      ctx.stroke();

      // Total Amount Sent Row
      ctx.fillStyle = '#111B47';
      ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Total Amount Sent', 72, 462);
      ctx.font = '700 34px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`₱${phpAmt}`, W - 72, 464);

      // Divider 3 above Ref No.
      ctx.strokeStyle = '#F3F4F6';
      ctx.beginPath();
      ctx.moveTo(72, 594);
      ctx.lineTo(W - 72, 594);
      ctx.stroke();

      // Ref No. & Timestamp
      ctx.fillStyle = '#6B7280';
      ctx.font = '500 18px "DM Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Ref No.', 72, 644);
      const refOffset = ctx.measureText('Ref No. ').width;
      ctx.fillStyle = '#111B47';
      ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(formValues.referenceNo || '7032 840 673772', 72 + refOffset, 644);

      ctx.fillStyle = '#6B7280';
      ctx.font = '500 17px "DM Sans", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(formValues.timestamp || 'Nov 5, 2025 5:56 PM', W - 72, 644);

      // Mint-green Eco Footprint Banner (#A7E9CA)
      ctx.fillStyle = '#A7E9CA';
      roundRect(ctx, 72, 706, W - 144, 146, 12);
      ctx.fill();

      // Left green accent stripe on eco banner matching gcash_b379374d.jpeg
      ctx.fillStyle = '#34D399';
      roundRect(ctx, 72, 706, 8, 146, 4);
      ctx.fill();

      ctx.fillStyle = '#065F46';
      ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`✦  ${formValues.ecoGrams || '279g'}`, 100, 750);
      const gW = ctx.measureText(`✦  ${formValues.ecoGrams || '279g'} `).width;
      ctx.font = '500 15px "DM Sans", sans-serif';
      ctx.fillText('(gCO2e)', 100 + gW, 749);

      ctx.fillStyle = '#064E3B';
      ctx.font = '500 17px "DM Sans", sans-serif';
      ctx.fillText('By going digital, you reduce your carbon footprint from', 100, 792);
      ctx.fillText('transportation, paper, and plastic.', 100, 818);
    } else {
      // Customizable Bank Transfer Receipt (Custom Bank Logo, Bank Name, Brand Color & Currency)
      let loadedBankLogo: HTMLImageElement | null = null;
      if (customBankLogoDataUrl) {
        loadedBankLogo = await new Promise<HTMLImageElement | null>((resolve) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = customBankLogoDataUrl;
        });
      }

      const accent = /^#[0-9A-Fa-f]{6}$/.test(bankAccentColor) ? bankAccentColor : '#40196D';
      const bankTitle = (formValues.senderBankName || 'Kuda Bank').trim();
      const headerSubtitle = (formValues.receiptTitle || 'NIP Electronic Transfer Receipt').trim();
      const currencyCode = (formValues.currency || 'NGN').trim();
      const statusText = (formValues.status || 'Successful').trim();

      ctx.fillStyle = '#F3F4F6';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#E5E7EB';
      ctx.lineWidth = 2;
      roundRect(ctx, 40, 40, W - 80, H - 80, 24);
      ctx.fill();
      ctx.stroke();

      // Bank header banner in user-selected brand accent color
      ctx.fillStyle = accent;
      roundRect(ctx, 40, 40, W - 80, 154, 24);
      ctx.fill();
      ctx.fillRect(40, 146, W - 80, 48);

      // White rounded Bank Logo / Crest Container
      ctx.fillStyle = '#FFFFFF';
      roundRect(ctx, 76, 80, 74, 74, 18);
      ctx.fill();

      if (loadedBankLogo && loadedBankLogo.naturalWidth > 0 && loadedBankLogo.naturalHeight > 0) {
        ctx.save();
        roundRect(ctx, 82, 86, 62, 62, 12);
        ctx.clip();
        const scale = Math.min(62 / loadedBankLogo.naturalWidth, 62 / loadedBankLogo.naturalHeight);
        const drawW = loadedBankLogo.naturalWidth * scale;
        const drawH = loadedBankLogo.naturalHeight * scale;
        const drawX = 82 + (62 - drawW) / 2;
        const drawY = 86 + (62 - drawH) / 2;
        ctx.drawImage(loadedBankLogo, drawX, drawY, drawW, drawH);
        ctx.restore();
      } else {
        const initials = bankTitle
          .split(/\s+/)
          .filter(Boolean)
          .map((part) => part.charAt(0).toUpperCase())
          .slice(0, 2)
          .join('') || 'BK';
        ctx.fillStyle = accent;
        ctx.font = '800 28px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(initials, 113, 118);
        ctx.textBaseline = 'alphabetic';
      }

      // Bank Name + Receipt Header Title
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 27px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(bankTitle, 170, 114, W - 246);

      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = '500 16px "DM Sans", sans-serif';
      ctx.fillText(headerSubtitle, 170, 144, W - 246);

      // Amount Display
      ctx.fillStyle = '#111827';
      ctx.font = '700 44px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${currencyCode} ${formValues.amount || '250,000.00'}`, 380, 268, W - 140);

      // Dynamic Status Pill
      const isPending = statusText.toLowerCase() === 'pending';
      ctx.fillStyle = isPending ? '#FEF3C7' : '#ECFDF5';
      const pillLabel = `● ${statusText}`;
      ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
      const statusPillW = Math.max(150, ctx.measureText(pillLabel).width + 44);
      roundRect(ctx, 380 - statusPillW / 2, 290, statusPillW, 34, 17);
      ctx.fill();
      ctx.fillStyle = isPending ? '#B45309' : '#059669';
      ctx.fillText(pillLabel, 380, 312);

      const drawBankRow = (label: string, val: string, y: number) => {
        ctx.fillStyle = '#6B7280';
        ctx.font = '500 16px "DM Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(label, 84, y);
        ctx.fillStyle = '#111827';
        ctx.font = '600 16px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(val, W - 84, y, W - 300);
        ctx.strokeStyle = '#F3F4F6';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(84, y + 18);
        ctx.lineTo(W - 84, y + 18);
        ctx.stroke();
      };

      const rows: Array<[string, string]> = [
        ['Recipient Name', formValues.recipientName || ''],
        ['Destination Bank', formValues.recipientBank || ''],
        ['Account Number', formValues.recipientAccount || ''],
        ['Sender Name', formValues.senderName || ''],
        ...((formValues.senderAccount || '').trim()
          ? ([['Sender Account', formValues.senderAccount.trim()]] as Array<[string, string]>)
          : []),
        ['Narration', formValues.narration || ''],
        ['Reference ID', formValues.referenceId || ''],
        ['Timestamp', formValues.timestamp || ''],
      ];

      const rowStartY = rows.length >= 8 ? 380 : 390;
      const rowStep = rows.length >= 8 ? 58 : 64;
      rows.forEach(([lbl, val], idx) => {
        drawBankRow(lbl, val, rowStartY + idx * rowStep);
      });

      // Verified Footer Banner
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      roundRect(ctx, 76, 856, W - 152, 82, 14);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(104, 897, 7, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();

      ctx.fillStyle = '#334155';
      ctx.font = '500 14px "DM Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(
        (formValues.footerNote || 'Electronic receipt generated via internet banking').trim(),
        124,
        892,
        W - 224
      );
      ctx.fillStyle = '#64748B';
      ctx.font = '500 12px "JetBrains Mono", monospace';
      ctx.fillText(
        `${bankTitle.toUpperCase()} · REF ${formValues.referenceId || ''}`,
        124,
        916,
        W - 224
      );
    }

    if (includeWatermark) {
      drawWealthDataWatermark(ctx, W, H);
    }
  };

  // Keep live canvas preview strictly synchronized with current fields & payment lock state
  useEffect(() => {
    if (step !== 'editor') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    void renderReceiptToCanvas(canvas, !cleanUnlocked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    step,
    activeTemplate,
    formValues,
    receiptType,
    txMode,
    cleanUnlocked,
    customBankLogoDataUrl,
    bankAccentColor,
  ]);

  const triggerFileDownload = (canvas: HTMLCanvasElement, format: 'png' | 'pdf', suffix: string) => {
    const dataUrl = canvas.toDataURL('image/png', 1.0);
    const fileSlug = `${receiptType}-receipt-${suffix}-${Date.now()}`;
    if (format === 'png') {
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${fileSlug}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } else {
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'px',
        format: [canvas.width, canvas.height],
      });
      pdf.addImage(dataUrl, 'PNG', 0, 0, canvas.width, canvas.height);
      pdf.save(`${fileSlug}.pdf`);
    }
  };

  const handleExport = async (format: 'png' | 'pdf') => {
    setError(null);
    setSuccessMsg(null);
    setInsufficientFunds(false);

    // If this exact draft has already been paid & unlocked, download clean file directly
    if (cleanUnlocked) {
      const cleanCanvas = document.createElement('canvas');
      await renderReceiptToCanvas(cleanCanvas, false);
      triggerFileDownload(cleanCanvas, format, 'clean');
      setSuccessMsg(`${platformMeta.name} watermark-free .${format.toUpperCase()} downloaded.`);
      return;
    }

    const check = validateWalletBalance(walletBalance, servicePrices.receipt);
    if (!check.ok) {
      setInsufficientFunds(true);
      setError(check.error || 'Insufficient Funds');
      return;
    }

    setExporting(format);
    try {
      const res = await api.orders.createReceipt({
        templateId: activeTemplate?.id || receiptType,
        templateName:
          receiptType === 'bank_transfer'
            ? `${formValues.senderBankName || 'Bank'} Transfer Receipt`
            : `${platformMeta.name} Receipt`,
        formValues: {
          ...formValues,
          txMode,
          ...(receiptType === 'bank_transfer'
            ? {
                bankAccentColor,
                hasCustomLogo: customBankLogoDataUrl ? 'yes' : 'no',
              }
            : {}),
        },
      });
      onBalanceChange(res.walletBalance);
      setPaidSignature(currentDraftSignature);

      const cleanCanvas = document.createElement('canvas');
      await renderReceiptToCanvas(cleanCanvas, false);
      triggerFileDownload(cleanCanvas, format, 'clean');

      setSuccessMsg(
        `${platformMeta.name} clean watermark-free receipt unlocked & exported as .${format.toUpperCase()} (${formatNGN(servicePrices.receipt)} deducted).`
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INSUFFICIENT_FUNDS') {
        setInsufficientFunds(true);
      }
      setError(err instanceof ApiError ? err.message : 'Unable to generate receipt.');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-6">
      {(insufficientFunds || (step === 'editor' && !cleanUnlocked && !validateWalletBalance(walletBalance, servicePrices.receipt).ok)) && (
        <InsufficientFundsBanner
          requiredAmount={servicePrices.receipt}
          currentBalance={walletBalance}
          onFundWallet={onGoToFundWallet}
        />
      )}

      {error && !insufficientFunds && (
        <div role="alert" className="p-3.5 border border-[#FCA5A5] bg-[#FEF2F2] rounded-xl text-xs text-[#991B1B]">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 border border-[#A7F3D0] bg-[#ECFDF5] rounded-xl text-xs font-medium text-[#065F46]">
          {successMsg}
        </div>
      )}

      {/* STEP 1: PLATFORM PICKER GRID matching dw10 with official platform logos */}
      {step === 'picker' ? (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#0A0A0A]">
                Generate Receipts
              </h1>
              <p className="text-sm text-[#6B7280] mt-0.5">
                Select a platform to generate realistic full-color receipt · <span className="font-mono font-semibold text-[#5B46F6]">{formatNGN(servicePrices.receipt)}</span> per export
              </p>
            </div>

            <div className="inline-flex items-center gap-3 px-4 py-2.5 bg-[#5B46F6] text-white rounded-xl shadow-[0_8px_20px_rgba(91,70,246,0.25)] self-start sm:self-auto">
              <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center">
                <ReceiptText className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-semibold leading-tight">Generate Receipts</p>
                <p className="text-[11px] text-white/85">100% Realistic Design</p>
              </div>
            </div>
          </div>

          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-3" />
            <input
              type="text"
              aria-label="Search wallets and platforms"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search wallets & platforms (Binance, CashApp, PayPal...)"
              className="w-full h-10 pl-10 pr-4 border border-[#E5E5E5] bg-white rounded-xl text-sm shadow-xs focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {filteredPlatforms.map((platform) => (
              <motion.button
                key={platform.id}
                type="button"
                whileHover={{ y: -3 }}
                transition={{ duration: 0.14 }}
                onClick={() => selectPlatform(platform.id)}
                className="p-6 bg-white border border-[#EBEBEB] hover:border-[#5B46F6] rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex flex-col items-center justify-center gap-4 text-center cursor-pointer transition-colors"
              >
                <div
                  className="w-14 h-14 rounded-2xl flex items-center justify-center shadow-xs"
                  style={{ backgroundColor: platform.surfaceTint }}
                >
                  <ReceiptPlatformIcon type={platform.id} size={34} />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#0A0A0A]">{platform.name}</h2>
                  <p className="text-[11px] text-[#6B7280] mt-0.5">{platform.subtitle}</p>
                </div>
              </motion.button>
            ))}
          </div>
        </div>
      ) : (
        /* STEP 2: STRUCTURED RECEIPT EDITOR + LIVE TRUE-COLOR CANVAS PREVIEW */
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                title="Back to platforms"
                aria-label="Back to platforms"
                onClick={() => setStep('picker')}
                className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg border border-[#E5E5E5] bg-white hover:border-[#5B46F6] hover:text-[#5B46F6] text-xs font-semibold text-[#0A0A0A] cursor-pointer shadow-xs transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <div>
                <h1 className="font-display text-xl font-bold text-[#0A0A0A]">
                  Generate {platformMeta.name} Receipt
                </h1>
                <p className="text-xs text-[#6B7280]">
                  <span className="font-mono font-semibold text-[#5B46F6]">{formatNGN(servicePrices.receipt)}</span> · Saved to your account
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 px-4 py-2 bg-white border border-[#EBEBEB] rounded-xl shadow-xs">
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center"
                style={{ backgroundColor: platformMeta.surfaceTint }}
              >
                <ReceiptPlatformIcon type={receiptType} size={22} />
              </div>
              <div className="text-left">
                <p className="text-xs font-semibold text-[#0A0A0A]">{platformMeta.name}</p>
                <p className="text-[11px] text-[#6B7280]">Receipt Generator</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left: Structured Form Cards matching dw10 */}
            <div className="xl:col-span-6 space-y-4">
              {receiptType === 'bank_transfer' && (
                <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-6 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-white"
                        style={{ backgroundColor: bankAccentColor }}
                      >
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div>
                        <h2 className="text-sm font-semibold text-[#0A0A0A]">
                          Bank Logo &amp; Brand Customization
                        </h2>
                        <p className="text-xs text-[#6B7280]">
                          Upload your own bank logo, choose a bank preset, or pick your brand color
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Quick Bank Presets */}
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-[#0A0A0A]">
                      Quick Bank Presets
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {BANK_RECEIPT_PRESETS.map((preset) => {
                        const active =
                          (formValues.senderBankName || '').trim().toLowerCase() ===
                          preset.bankName.toLowerCase();
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              setBankAccentColor(preset.accentColor);
                              setFormValues((prev) => ({
                                ...prev,
                                senderBankName: preset.bankName,
                                receiptTitle: preset.receiptTitle,
                              }));
                            }}
                            className={`px-2.5 py-2 rounded-xl border text-left flex items-center gap-2 transition-all cursor-pointer ${
                              active
                                ? 'border-[#5B46F6] bg-[#F5F3FF]'
                                : 'border-[#E5E7EB] bg-[#FAFAFC] hover:border-[#5B46F6]/60'
                            }`}
                          >
                            <span
                              className="w-6 h-6 rounded-md text-white text-[10px] font-bold flex items-center justify-center shrink-0"
                              style={{ backgroundColor: preset.accentColor }}
                            >
                              {preset.shortCode}
                            </span>
                            <span className="text-[11px] font-semibold text-[#0A0A0A] truncate">
                              {preset.bankName.split(' (')[0]}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Custom Logo Uploader + Accent Color */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1 items-center">
                    <div className="sm:col-span-8 flex items-center gap-3 p-3 border border-dashed border-[#D1D5DB] rounded-xl bg-[#FAFAFC]">
                      {customBankLogoDataUrl ? (
                        <img
                          src={customBankLogoDataUrl}
                          alt="Uploaded bank logo"
                          className="w-11 h-11 rounded-lg object-contain bg-white border border-[#E5E7EB] p-1 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-lg bg-white border border-[#E5E7EB] flex items-center justify-center text-[#9CA3AF] shrink-0">
                          <ImagePlus className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#0A0A0A] truncate">
                          {bankLogoFileName || 'Upload Custom Bank Logo'}
                        </p>
                        <p className="text-[11px] text-[#6B7280]">
                          PNG, JPG or SVG · shown on receipt header
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <label
                          htmlFor="bank-logo-upload"
                          className="px-3 py-1.5 bg-white border border-[#E5E7EB] hover:border-[#5B46F6] rounded-lg text-xs font-semibold text-[#0A0A0A] cursor-pointer"
                        >
                          {customBankLogoDataUrl ? 'Replace' : 'Upload'}
                        </label>
                        <input
                          id="bank-logo-upload"
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleBankLogoUpload(f);
                          }}
                          className="sr-only"
                        />
                        {customBankLogoDataUrl && (
                          <button
                            type="button"
                            aria-label="Remove custom bank logo"
                            onClick={() => {
                              setCustomBankLogoDataUrl(null);
                              setBankLogoFileName('');
                            }}
                            className="p-1.5 border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] rounded-lg hover:bg-[#FEE2E2] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="sm:col-span-4 p-3 border border-[#E5E7EB] rounded-xl bg-[#FAFAFC] space-y-1">
                      <label htmlFor="bank-accent-color" className="block text-[11px] font-medium text-[#525252]">
                        Header Color
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="bank-accent-color"
                          type="color"
                          value={bankAccentColor}
                          onChange={(e) => setBankAccentColor(e.target.value)}
                          className="w-8 h-8 rounded border border-[#E5E7EB] bg-white cursor-pointer p-0.5"
                        />
                        <span className="font-mono text-xs font-semibold text-[#0A0A0A] uppercase">
                          {bankAccentColor}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Transaction Details Card */}
              <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center"
                    style={{ backgroundColor: platformMeta.surfaceTint }}
                  >
                    <ReceiptPlatformIcon type={receiptType} size={22} />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#0A0A0A]">Transaction Details</h2>
                    <p className="text-xs text-[#6B7280]">{platformMeta.name} transaction info</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                  {dynamicFields
                    .filter((f) => f.key !== 'timestamp' && f.key !== 'networkFee')
                    .map((field) => (
                      <div
                        key={field.key}
                        className={
                          field.key === 'recipientAddress' ||
                          field.key === 'orderId' ||
                          field.key === 'narration' ||
                          field.key === 'footerNote'
                            ? 'sm:col-span-2 space-y-1'
                            : 'space-y-1'
                        }
                      >
                        <label htmlFor={`rcpt-${field.key}`} className="block text-xs font-medium text-[#0A0A0A]">
                          {field.label}
                        </label>
                        {field.type === 'select' && field.options ? (
                          <select
                            id={`rcpt-${field.key}`}
                            value={formValues[field.key] || field.defaultValue}
                            onChange={(e) =>
                              setFormValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                            }
                            className="w-full h-10 px-3 border border-[#E5E7EB] bg-white rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
                          >
                            {field.options.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            id={`rcpt-${field.key}`}
                            type="text"
                            value={formValues[field.key] ?? ''}
                            onChange={(e) =>
                              setFormValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                            }
                            className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm font-mono focus:outline-none focus:border-[#5B46F6]"
                          />
                        )}
                      </div>
                    ))}
                </div>
              </div>

              {/* Network Fee Card */}
              {dynamicFields.some((f) => f.key === 'networkFee') && (
                <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-6 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-[#FEF9E7] text-[#D97706] flex items-center justify-center">
                      <ReceiptText className="w-4 h-4" />
                    </div>
                    <h2 className="text-sm font-semibold text-[#0A0A0A]">Network Fee</h2>
                  </div>
                  <input
                    type="text"
                    aria-label="Network Fee"
                    value={formValues.networkFee ?? ''}
                    onChange={(e) =>
                      setFormValues((prev) => ({ ...prev, networkFee: e.target.value }))
                    }
                    className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm font-mono focus:outline-none focus:border-[#5B46F6]"
                  />
                  <p className="text-[11px] text-[#6B7280]">
                    Automatically prefilled for the selected network; editable before export.
                  </p>
                </div>
              )}

              {/* Transaction Mode Card matching dw10 (#EF4444 Send / #10B981 Receive) */}
              <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-6 space-y-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#0A0A0A]">Transaction Mode</h2>
                  <p className="text-xs text-[#6B7280]">Send or receive</p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setTxMode('send')}
                    className={`p-4 rounded-xl border transition-all flex flex-col items-center justify-center gap-2 text-xs font-semibold cursor-pointer ${
                      txMode === 'send'
                        ? 'border-[#EF4444] bg-[#FEF2F2] text-[#991B1B]'
                        : 'border-[#E5E5E5] bg-white text-[#525252] hover:border-[#EF4444]/60'
                    }`}
                  >
                    <span
                      className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                        txMode === 'send' ? 'bg-[#EF4444] text-white' : 'bg-[#FEF2F2] text-[#EF4444]'
                      }`}
                    >
                      <ArrowUpRight className="w-4 h-4" />
                    </span>
                    <span>Send</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTxMode('receive')}
                    className={`p-4 rounded-xl border transition-all flex flex-col items-center justify-center gap-2 text-xs font-semibold cursor-pointer ${
                      txMode === 'receive'
                        ? 'border-[#10B981] bg-[#ECFDF5] text-[#065F46]'
                        : 'border-[#E5E5E5] bg-white text-[#525252] hover:border-[#10B981]/60'
                    }`}
                  >
                    <span
                      className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                        txMode === 'receive' ? 'bg-[#10B981] text-white' : 'bg-[#ECFDF5] text-[#10B981]'
                      }`}
                    >
                      <ArrowDownLeft className="w-4 h-4" />
                    </span>
                    <span>Receive</span>
                  </button>
                </div>
              </div>

              {/* Custom Date & Time Toggle Card */}
              <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-5 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-[#FFF7ED] text-[#EA580C] flex items-center justify-center">
                      <Clock className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-[#0A0A0A]">Custom Date &amp; Time</h2>
                      <p className="text-xs text-[#6B7280]">Set a custom timestamp</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={customDateEnabled}
                    aria-label="Enable custom date and time"
                    onClick={() => setCustomDateEnabled((v) => !v)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                      customDateEnabled ? 'bg-[#5B46F6]' : 'bg-[#D4D4D8]'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                        customDateEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
                {customDateEnabled && (
                  <input
                    type="text"
                    aria-label="Custom timestamp"
                    value={formValues.timestamp ?? ''}
                    onChange={(e) =>
                      setFormValues((prev) => ({ ...prev, timestamp: e.target.value }))
                    }
                    className="w-full h-10 px-3 border border-[#E5E7EB] rounded-lg text-sm font-mono focus:outline-none focus:border-[#5B46F6]"
                  />
                )}
              </div>

              {/* Export Actions */}
              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    type="button"
                    disabled={exporting !== null}
                    onClick={() => handleExport('png')}
                    className="flex-1 h-12 px-4 bg-[#5B46F6] text-white text-xs font-semibold rounded-xl hover:bg-[#4A35E2] shadow-[0_8px_20px_rgba(91,70,246,0.22)] transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {cleanUnlocked ? <Download className="w-4 h-4" /> : <FileImage className="w-4 h-4" />}
                    <span>
                      {exporting === 'png'
                        ? 'Unlocking Clean PNG...'
                        : cleanUnlocked
                          ? 'Download Clean PNG (Unlocked)'
                          : `Pay ${formatNGN(servicePrices.receipt)} & Download Clean PNG`}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={exporting !== null}
                    onClick={() => handleExport('pdf')}
                    className="flex-1 h-12 px-4 border border-[#5B46F6] bg-white text-[#5B46F6] text-xs font-semibold rounded-xl hover:bg-[#5B46F6] hover:text-white transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {cleanUnlocked ? <Download className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                    <span>
                      {exporting === 'pdf'
                        ? 'Unlocking Clean PDF...'
                        : cleanUnlocked
                          ? 'Download Clean PDF (Unlocked)'
                          : `Pay ${formatNGN(servicePrices.receipt)} & Download Clean PDF`}
                    </span>
                  </button>
                </div>

              </div>
            </div>

            {/* Right: Live True-Color Canvas Preview */}
            <div className="xl:col-span-6 border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-5 space-y-3 xl:sticky xl:top-24">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280]">
                <span className="font-semibold text-[#0A0A0A]">
                  Live {platformMeta.name} Preview (Official Colors)
                </span>
                <div className="flex items-center gap-2">
                  <span
                    data-testid="receipt-watermark-status"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                      cleanUnlocked
                        ? 'bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]'
                        : 'bg-[#EFF6FF] text-[#2563EB] border border-[#BFDBFE]'
                    }`}
                  >
                    {cleanUnlocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                    <span>{cleanUnlocked ? 'Paid · Watermark-Free' : `${WATERMARK_TEXT} Watermarked Preview`}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[#5B46F6]">
                    <RefreshCw className="w-3 h-3" />
                    760×1020
                  </span>
                </div>
              </div>
              <div className="bg-[#FAFAFB] border border-[#F0F0F2] rounded-xl overflow-hidden flex justify-center p-3">
                <canvas
                  ref={canvasRef}
                  data-testid="receipt-canvas"
                  data-watermarked={cleanUnlocked ? 'false' : 'true'}
                  onContextMenu={(e) => {
                    if (!cleanUnlocked) e.preventDefault();
                  }}
                  className="w-full max-w-[420px] h-auto block rounded-lg shadow-sm select-none"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
