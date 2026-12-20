import React, { useEffect, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import { Download, FileImage, FileText, Lock, RefreshCw, Unlock } from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import {
  AIRLINE_BRANDS,
  formatNGN,
  SERVICE_PRICES,
  validateWalletBalance,
} from '../../lib/domain';
import {
  computeDraftSignature,
  drawWealthDataWatermark,
  isDownloadUnlocked,
  WATERMARK_TEXT,
} from '../../lib/watermark';
import type { AirlineBrand, ServiceOrder, ServicePricesConfig } from '../../types/wealthtools';
import { InsufficientFundsBanner } from '../InsufficientFundsBanner';

interface FlightTicketGeneratorProps {
  walletBalance: number;
  servicePrices?: ServicePricesConfig;
  onBalanceChange: (nextBalance: number) => void;
  onGoToFundWallet: () => void;
  onCreatedOrder?: (order: ServiceOrder) => void;
}

function drawContainedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  align: 'center' | 'left' = 'center'
) {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  if (!natW || !natH) return;
  const scale = Math.min(boxW / natW, boxH / natH);
  const drawW = natW * scale;
  const drawH = natH * scale;
  const drawX = align === 'left' ? boxX : boxX + (boxW - drawW) / 2;
  const drawY = boxY + (boxH - drawH) / 2;
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
}

function drawAirlineLogoOnPass(
  ctx: CanvasRenderingContext2D,
  logoImg: HTMLImageElement | undefined,
  airlineName: string,
  brandColor: string,
  iata: string
) {
  ctx.save();

  // Official airline accent strip along the top-left boarding pass header
  ctx.fillStyle = brandColor;
  ctx.beginPath();
  ctx.roundRect(52, 22, 212, 6, [0, 0, 3, 3]);
  ctx.fill();

  // Crisp white badge frame housing the authentic airline logo
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#DCD8CF';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(52, 34, 212, 74, 10);
  ctx.fill();
  ctx.stroke();

  if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
    drawContainedImage(ctx, logoImg, 64, 42, 188, 58, 'center');
  } else {
    ctx.fillStyle = brandColor;
    ctx.font = '700 20px "Plus Jakarta Sans", Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(airlineName || iata, 158, 78);
  }

  ctx.restore();
}

function drawBarcodeVertical(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.fillStyle = '#141414';
  let curY = y;
  let step = 0;
  while (curY < y + h) {
    const barH = ((step * 7 + 3) % 5) + 2;
    const gap = ((step * 11 + 2) % 4) + 2;
    if (curY + barH > y + h) break;
    // Two-column stacked PDF417-like density
    const seg1 = ((step * 13 + 5) % 18) + 8;
    const seg2 = ((step * 17 + 7) % 18) + 8;
    ctx.fillRect(x, curY, seg1, barH);
    ctx.fillRect(x + w - seg2, curY, seg2, barH);
    if (step % 3 !== 0) {
      ctx.fillRect(x + 22, curY, Math.max(4, w - 44), barH);
    }
    curY += barH + gap;
    step += 1;
  }
  ctx.restore();
}

function drawBarcodeHorizontal(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.fillStyle = '#141414';
  let curX = x;
  let step = 0;
  while (curX < x + w) {
    const barW = ((step * 5 + 2) % 4) + 2;
    const gap = ((step * 9 + 1) % 3) + 2;
    if (curX + barW > x + w) break;
    ctx.fillRect(curX, y, barW, h);
    curX += barW + gap;
    step += 1;
  }
  ctx.restore();
}

export const FlightTicketGenerator: React.FC<FlightTicketGeneratorProps> = ({
  walletBalance,
  servicePrices = SERVICE_PRICES,
  onBalanceChange,
  onGoToFundWallet,
  onCreatedOrder,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const airlineLogosRef = useRef<Partial<Record<AirlineBrand, HTMLImageElement>>>({});
  const [logoRevision, setLogoRevision] = useState(0);

  const [airline, setAirline] = useState<AirlineBrand>('emirates');
  const [passengerName, setPassengerName] = useState('J. THOMPSON');
  const [flightNumber, setFlightNumber] = useState('EK004');
  const [date, setDate] = useState('15OCT2024');
  const [originCode, setOriginCode] = useState('LHR');
  const [originCity, setOriginCity] = useState('LONDON');
  const [destinationCode, setDestinationCode] = useState('DXB');
  const [destinationCity, setDestinationCity] = useState('DUBAI');
  const [boardingTime, setBoardingTime] = useState('19:15');
  const [gate, setGate] = useState('B22');
  const [seat, setSeat] = useState('01K');
  const [cabinClass, setCabinClass] = useState('FIRST');
  const [group, setGroup] = useState('1');
  const [showStamp, setShowStamp] = useState(true);

  const [exporting, setExporting] = useState<'png' | 'pdf' | null>(null);
  const [paidSignature, setPaidSignature] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [insufficientFunds, setInsufficientFunds] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const airlineMeta = AIRLINE_BRANDS.find((a) => a.id === airline) || AIRLINE_BRANDS[0];

  const ensureAirlineLogoLoaded = (id: AirlineBrand): Promise<HTMLImageElement | undefined> => {
    const cached = airlineLogosRef.current[id];
    if (cached && cached.complete && cached.naturalWidth > 0) {
      return Promise.resolve(cached);
    }
    const meta = AIRLINE_BRANDS.find((a) => a.id === id);
    if (!meta) return Promise.resolve(undefined);
    return new Promise((resolve) => {
      const img = cached || new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        airlineLogosRef.current[id] = img;
        setLogoRevision((r) => r + 1);
        resolve(img);
      };
      img.onerror = () => resolve(undefined);
      if (!cached) {
        airlineLogosRef.current[id] = img;
        img.src = meta.logoUrl;
      }
    });
  };

  useEffect(() => {
    for (const brand of AIRLINE_BRANDS) {
      void ensureAirlineLogoLoaded(brand.id);
    }
  }, []);
  const currentTicketSignature = computeDraftSignature({
    airline,
    passengerName: passengerName.trim().toUpperCase(),
    flightNumber: flightNumber.trim().toUpperCase(),
    date: date.trim().toUpperCase(),
    originCode: originCode.trim().toUpperCase(),
    originCity: originCity.trim().toUpperCase(),
    destinationCode: destinationCode.trim().toUpperCase(),
    destinationCity: destinationCity.trim().toUpperCase(),
    boardingTime: boardingTime.trim(),
    gate: gate.trim().toUpperCase(),
    seat: seat.trim().toUpperCase(),
    cabinClass: cabinClass.trim().toUpperCase(),
    group: group.trim().toUpperCase(),
    showStamp,
  });
  const cleanUnlocked = isDownloadUnlocked({
    paidSignature,
    currentSignature: currentTicketSignature,
  });

  const handleAirlineSelect = (nextAirline: AirlineBrand) => {
    setAirline(nextAirline);
    const meta = AIRLINE_BRANDS.find((a) => a.id === nextAirline);
    if (meta) {
      setFlightNumber(meta.sampleFlight);
    }
  };

  const renderTicketToCanvas = (canvas: HTMLCanvasElement, includeWatermark: boolean) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 1160;
    const H = 500;
    canvas.width = W;
    canvas.height = H;

    // Subtle desk mat backdrop around rounded boarding pass
    ctx.fillStyle = '#EAECEF';
    ctx.fillRect(0, 0, W, H);

    // Cardstock drop shadow + warm off-white pass body matching image_4ae9fe77.png
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.14)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#F3F1EC';
    ctx.beginPath();
    ctx.roundRect(18, 22, W - 36, H - 44, 22);
    ctx.fill();
    ctx.restore();

    // Subtle paper grain border
    ctx.strokeStyle = '#DCD8CF';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(18, 22, W - 36, H - 44, 22);
    ctx.stroke();

    // Vertical perforated tear line separating Boarding Pass from Boarding Ticket Stub
    const tearX = 836;
    ctx.save();
    ctx.strokeStyle = '#B8B3A8';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(tearX, 34);
    ctx.lineTo(tearX, H - 34);
    ctx.stroke();
    ctx.restore();

    // Semi-circular perforation notches at top & bottom of tear line
    ctx.fillStyle = '#EAECEF';
    ctx.beginPath();
    ctx.arc(tearX, 22, 13, 0, Math.PI);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(tearX, H - 22, 13, Math.PI, Math.PI * 2);
    ctx.fill();

    // Airline official logo emblem block
    const activeLogoImg = airlineLogosRef.current[airline];
    drawAirlineLogoOnPass(ctx, activeLogoImg, airlineMeta.name, airlineMeta.brandColor, airlineMeta.iata);

    // Main Boarding Pass Header
    ctx.fillStyle = '#141414';
    ctx.textAlign = 'left';
    ctx.font = '800 38px "Plus Jakarta Sans", Inter, sans-serif';
    ctx.fillText('BOARDING PASS', 286, 86);

    // Left section fields
    const pName = (passengerName || 'J. THOMPSON').toUpperCase();
    const flt = (flightNumber || 'EK004').toUpperCase();
    const dt = (date || '15OCT2024').toUpperCase();
    const oCode = (originCode || 'LHR').toUpperCase();
    const oCity = (originCity || 'LONDON').toUpperCase();
    const dCode = (destinationCode || 'DXB').toUpperCase();
    const dCity = (destinationCity || 'DUBAI').toUpperCase();
    const bTime = boardingTime || '19:15';
    const gt = (gate || 'B22').toUpperCase();
    const st = (seat || '01K').toUpperCase();
    const cls = (cabinClass || 'FIRST').toUpperCase();
    const grp = (group || '1').toUpperCase();

    const drawFieldLabel = (label: string, x: number, y: number) => {
      ctx.fillStyle = '#4A4945';
      ctx.font = '600 17px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(label, x, y);
    };

    const drawFieldVal = (val: string, x: number, y: number, size = 27) => {
      ctx.fillStyle = '#111111';
      ctx.font = `700 ${size}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.fillText(val, x, y);
    };

    // Row 1: NAME / FLIGHT / DATE
    drawFieldLabel('NAME:', 132, 162);
    drawFieldVal(pName, 132, 196, 28);

    drawFieldLabel('FLIGHT:', 416, 162);
    drawFieldVal(flt, 416, 196, 27);

    drawFieldLabel('DATE:', 566, 162);
    drawFieldVal(dt, 566, 196, 27);

    // Row 2: FROM / TO
    drawFieldLabel('FROM:', 132, 240);
    drawFieldVal(`${oCode} (${oCity})`, 132, 276, 28);
    drawFieldVal(`${dCode} (${dCity})`, 132, 314, 28);

    // Row 3: BOARDING / GATE / SEAT / CLASS
    drawFieldLabel('BOARDING:', 132, 352);
    drawFieldVal(bTime, 132, 390, 31);

    drawFieldLabel('GATE:', 302, 352);
    drawFieldVal(gt, 302, 390, 31);

    drawFieldLabel('SEAT:', 422, 352);
    drawFieldVal(st, 422, 390, 31);

    drawFieldLabel('CLASS:', 548, 352);
    drawFieldVal(cls, 548, 390, 31);

    // Bottom footer row: GROUP + optional tilted stamp
    ctx.fillStyle = '#1A1A1A';
    ctx.font = '700 24px "JetBrains Mono", monospace';
    ctx.fillText(`GROUP: ${grp}`, 132, 452);

    if (showStamp) {
      ctx.save();
      ctx.translate(590, 440);
      ctx.rotate(-0.12);
      ctx.fillStyle = '#F3F1EC';
      ctx.strokeStyle = '#3B3A37';
      ctx.lineWidth = 2;
      ctx.fillRect(-100, -20, 200, 40);
      ctx.strokeRect(-100, -20, 200, 40);
      ctx.fillStyle = '#1F1F1D';
      ctx.font = '700 20px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      const stampText = cls.includes('CLASS') ? cls : `${cls} CLASS`;
      ctx.fillText(stampText.slice(0, 15), 0, 7);
      ctx.restore();
    }

    // Vertical PDF417 barcode to the left of the tear perforation
    drawBarcodeVertical(ctx, 746, 152, 56, 288);

    // Right-hand BOARDING TICKET STUB header with real compact logo + IATA badge
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#DCD8CF';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(862, 34, 160, 32, 6);
    ctx.fill();
    ctx.stroke();
    if (activeLogoImg && activeLogoImg.complete && activeLogoImg.naturalWidth > 0) {
      drawContainedImage(ctx, activeLogoImg, 870, 39, 144, 22, 'left');
    } else {
      ctx.fillStyle = airlineMeta.brandColor;
      ctx.font = '700 13px "Plus Jakarta Sans", Inter, sans-serif';
      ctx.fillText(airlineMeta.name.toUpperCase(), 872, 55);
    }
    ctx.fillStyle = airlineMeta.brandColor;
    ctx.beginPath();
    ctx.roundRect(1062, 34, 50, 32, 6);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(airlineMeta.iata, 1087, 55);
    ctx.restore();

    ctx.fillStyle = '#141414';
    ctx.textAlign = 'left';
    ctx.font = '700 20px "Plus Jakarta Sans", Inter, sans-serif';
    ctx.fillText('BOARDING TICKET STUB', 862, 92);

    ctx.fillStyle = '#4A4945';
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillText('NAME:', 862, 124);
    ctx.fillStyle = '#111111';
    ctx.font = '700 23px "JetBrains Mono", monospace';
    ctx.fillText(pName.slice(0, 18), 862, 148);

    ctx.fillStyle = '#4A4945';
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillText('FLIGHT:', 862, 192);
    ctx.fillText('DATE:', 972, 192);
    ctx.fillStyle = '#111111';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(flt, 862, 220);
    ctx.fillText(dt, 972, 220);

    ctx.fillStyle = '#4A4945';
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillText('FROM:', 862, 260);
    ctx.fillText('TO:', 990, 260);
    ctx.fillStyle = '#111111';
    ctx.font = '700 21px "JetBrains Mono", monospace';
    ctx.fillText(oCode, 862, 288);
    ctx.fillText(dCode, 990, 288);
    ctx.font = '600 18px "JetBrains Mono", monospace';
    ctx.fillText(oCity.slice(0, 9), 862, 314);
    ctx.fillText(`(${dCity.slice(0, 8)})`, 990, 314);

    ctx.fillStyle = '#4A4945';
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillText('BOARDING:', 862, 354);
    ctx.fillText('GATE:', 1002, 354);
    ctx.fillStyle = '#111111';
    ctx.font = '700 24px "JetBrains Mono", monospace';
    ctx.fillText(bTime, 862, 382);
    ctx.fillText(gt, 1002, 382);

    // Bottom horizontal stub barcode
    drawBarcodeHorizontal(ctx, 862, 398, 250, 56);

    if (includeWatermark) {
      drawWealthDataWatermark(ctx, W, H);
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderTicketToCanvas(canvas, !cleanUnlocked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    airline,
    airlineMeta,
    passengerName,
    flightNumber,
    date,
    originCode,
    originCity,
    destinationCode,
    destinationCity,
    boardingTime,
    gate,
    seat,
    cabinClass,
    group,
    showStamp,
    cleanUnlocked,
    logoRevision,
  ]);

  const triggerTicketDownload = (canvas: HTMLCanvasElement, format: 'png' | 'pdf', suffix: string) => {
    const dataUrl = canvas.toDataURL('image/png', 1.0);
    const slug = `boarding-pass-${flightNumber.trim().toLowerCase()}-${suffix}-${Date.now()}`;
    if (format === 'png') {
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${slug}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } else {
      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'px',
        format: [canvas.width, canvas.height],
      });
      pdf.addImage(dataUrl, 'PNG', 0, 0, canvas.width, canvas.height);
      pdf.save(`${slug}.pdf`);
    }
  };

  const handleGenerate = async (format: 'png' | 'pdf') => {
    setError(null);
    setSuccessMsg(null);
    setInsufficientFunds(false);

    if (!passengerName.trim() || !flightNumber.trim() || !originCode.trim() || !destinationCode.trim()) {
      setError('Passenger name, flight number, origin code, and destination code are required.');
      return;
    }

    await ensureAirlineLogoLoaded(airline);

    if (cleanUnlocked) {
      const cleanCanvas = document.createElement('canvas');
      renderTicketToCanvas(cleanCanvas, false);
      triggerTicketDownload(cleanCanvas, format, 'clean');
      setSuccessMsg(`Clean watermark-free boarding pass .${format.toUpperCase()} downloaded.`);
      return;
    }

    const check = validateWalletBalance(walletBalance, servicePrices.flight_ticket);
    if (!check.ok) {
      setInsufficientFunds(true);
      setError(check.error || 'Insufficient Funds');
      return;
    }

    setExporting(format);
    try {
      const res = await api.orders.createFlightTicket({
        airline: airlineMeta.name,
        passengerName: passengerName.trim().toUpperCase(),
        flightNumber: flightNumber.trim().toUpperCase(),
        originCode: originCode.trim().toUpperCase(),
        originCity: originCity.trim().toUpperCase(),
        destinationCode: destinationCode.trim().toUpperCase(),
        destinationCity: destinationCity.trim().toUpperCase(),
        date: date.trim().toUpperCase(),
        boardingTime: boardingTime.trim(),
        gate: gate.trim().toUpperCase(),
        seat: seat.trim().toUpperCase(),
        cabinClass: cabinClass.trim().toUpperCase(),
        group: group.trim().toUpperCase(),
      });
      onBalanceChange(res.walletBalance);
      onCreatedOrder?.(res.order);
      setPaidSignature(currentTicketSignature);

      const cleanCanvas = document.createElement('canvas');
      renderTicketToCanvas(cleanCanvas, false);
      triggerTicketDownload(cleanCanvas, format, 'clean');

      setSuccessMsg(
        `Clean watermark-free boarding pass ${flightNumber.trim().toUpperCase()} unlocked & downloaded as .${format.toUpperCase()} (${formatNGN(servicePrices.flight_ticket)} deducted).`
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INSUFFICIENT_FUNDS') {
        setInsufficientFunds(true);
      }
      setError(err instanceof ApiError ? err.message : 'Unable to generate flight ticket.');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-6">
      {(insufficientFunds || (!cleanUnlocked && !validateWalletBalance(walletBalance, servicePrices.flight_ticket).ok)) && (
        <InsufficientFundsBanner
          requiredAmount={servicePrices.flight_ticket}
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

      {/* Live Boarding Pass Preview */}
      <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#737373]">
          <span className="font-semibold text-[#0A0A0A] inline-flex items-center gap-2">
            <img
              src={airlineMeta.logoUrl}
              alt={`${airlineMeta.name} logo`}
              referrerPolicy="no-referrer"
              className="h-5 w-auto max-w-[90px] object-contain"
            />
            <span>Live Boarding Pass Preview ({airlineMeta.name})</span>
          </span>
          <div className="flex items-center gap-2">
            <span
              data-testid="flight-watermark-status"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                cleanUnlocked
                  ? 'bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]'
                  : 'bg-[#EFF6FF] text-[#2563EB] border border-[#BFDBFE]'
              }`}
            >
              {cleanUnlocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
              <span>{cleanUnlocked ? 'Paid · Watermark-Free' : `${WATERMARK_TEXT} Watermarked Preview`}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[#5B46F6]">
              <RefreshCw className="w-3 h-3" />
              1160 × 500 px · {formatNGN(servicePrices.flight_ticket)}
            </span>
          </div>
        </div>
        <div className="bg-[#FAFAFB] border border-[#E5E5E5] rounded-xl p-3 overflow-x-auto flex justify-center">
          <canvas
            ref={canvasRef}
            data-testid="flight-ticket-canvas"
            data-watermarked={cleanUnlocked ? 'false' : 'true'}
            onContextMenu={(e) => {
              if (!cleanUnlocked) e.preventDefault();
            }}
            className="w-full max-w-[820px] h-auto block rounded select-none"
          />
        </div>
      </div>

      {/* Structured Flight Ticket Form */}
      <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E5E5E5]">
          <div>
            <h2 className="font-display text-base font-bold text-[#0A0A0A]">
              Boarding Pass Configuration
            </h2>
            <p className="text-xs text-[#525252] mt-0.5">
              Customize airline, passenger, route, gate, seat, and class stamp before exporting.
            </p>
          </div>
          <span className="font-mono text-sm font-bold text-[#5B46F6] tabular-nums">
            {formatNGN(servicePrices.flight_ticket)} / ticket
          </span>
        </div>

        {/* Visual Airline Carrier Picker with real logos */}
        <div className="space-y-2">
          <span className="block text-xs font-medium text-[#0A0A0A]">Select Official Airline Logo</span>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {AIRLINE_BRANDS.map((brand) => {
              const active = airline === brand.id;
              return (
                <button
                  key={brand.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleAirlineSelect(brand.id)}
                  className={`flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border transition-all cursor-pointer ${
                    active
                      ? 'border-[#5B46F6] bg-[#F5F3FF] ring-2 ring-[#5B46F6]/20'
                      : 'border-[#E5E7EB] bg-white hover:border-[#C7D2FE]'
                  }`}
                >
                  <div className="w-full h-9 flex items-center justify-center px-1 bg-white rounded-lg border border-[#F3F4F6]">
                    <img
                      src={brand.logoUrl}
                      alt={`${brand.name} official logo`}
                      referrerPolicy="no-referrer"
                      className="max-h-7 max-w-full object-contain"
                    />
                  </div>
                  <span className="text-[11px] font-semibold text-[#0A0A0A] truncate w-full text-center">
                    {brand.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="flt-airline" className="block text-xs font-medium text-[#0A0A0A]">
              Airline Carrier
            </label>
            <select
              id="flt-airline"
              value={airline}
              onChange={(e) => handleAirlineSelect(e.target.value as AirlineBrand)}
              className="w-full h-10 px-3 border border-[#E5E5E5] bg-white rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
            >
              {AIRLINE_BRANDS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.iata})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="flt-passenger" className="block text-xs font-medium text-[#0A0A0A]">
              Passenger Name
            </label>
            <input
              id="flt-passenger"
              type="text"
              value={passengerName}
              onChange={(e) => setPassengerName(e.target.value)}
              placeholder="J. THOMPSON"
              className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm font-mono uppercase focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="flt-number" className="block text-xs font-medium text-[#0A0A0A]">
              Flight Number
            </label>
            <input
              id="flt-number"
              type="text"
              value={flightNumber}
              onChange={(e) => setFlightNumber(e.target.value)}
              placeholder="EK004"
              className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm font-mono uppercase focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="flt-date" className="block text-xs font-medium text-[#0A0A0A]">
              Flight Date
            </label>
            <input
              id="flt-date"
              type="text"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              placeholder="15OCT2024"
              className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm font-mono uppercase focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="flt-origin-code" className="block text-xs font-medium text-[#0A0A0A]">
              Origin IATA Code
            </label>
            <input
              id="flt-origin-code"
              type="text"
              maxLength={4}
              value={originCode}
              onChange={(e) => setOriginCode(e.target.value)}
              placeholder="LHR"
              className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm font-mono uppercase focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="flt-origin-city" className="block text-xs font-medium text-[#0A0A0A]">
              Origin City
            </label>
            <input
              id="flt-origin-city"
              type="text"
              value={originCity}
              onChange={(e) => setOriginCity(e.target.value)}
              placeholder="LONDON"
              className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm font-mono uppercase focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="flt-dest-code" className="block text-xs font-medium text-[#0A0A0A]">
              Destination IATA Code
            </label>
            <input
              id="flt-dest-code"
              type="text"
              maxLength={4}
              value={destinationCode}
              onChange={(e) => setDestinationCode(e.target.value)}
              placeholder="DXB"
              className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm font-mono uppercase focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="flt-dest-city" className="block text-xs font-medium text-[#0A0A0A]">
              Destination City
            </label>
            <input
              id="flt-dest-city"
              type="text"
              value={destinationCity}
              onChange={(e) => setDestinationCity(e.target.value)}
              placeholder="DUBAI"
              className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm font-mono uppercase focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="flt-boarding" className="block text-xs font-medium text-[#0A0A0A]">
              Boarding Time
            </label>
            <input
              id="flt-boarding"
              type="text"
              value={boardingTime}
              onChange={(e) => setBoardingTime(e.target.value)}
              placeholder="19:15"
              className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm font-mono focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="flt-gate" className="block text-xs font-medium text-[#0A0A0A]">
              Gate
            </label>
            <input
              id="flt-gate"
              type="text"
              value={gate}
              onChange={(e) => setGate(e.target.value)}
              placeholder="B22"
              className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm font-mono uppercase focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="flt-seat" className="block text-xs font-medium text-[#0A0A0A]">
              Seat
            </label>
            <input
              id="flt-seat"
              type="text"
              value={seat}
              onChange={(e) => setSeat(e.target.value)}
              placeholder="01K"
              className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm font-mono uppercase focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="flt-class" className="block text-xs font-medium text-[#0A0A0A]">
              Cabin Class
            </label>
            <select
              id="flt-class"
              value={cabinClass}
              onChange={(e) => setCabinClass(e.target.value)}
              className="w-full h-10 px-3 border border-[#E5E5E5] bg-white rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
            >
              <option value="FIRST">FIRST</option>
              <option value="BUSINESS">BUSINESS</option>
              <option value="PREMIUM">PREMIUM ECONOMY</option>
              <option value="ECONOMY">ECONOMY</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#F0F0F2]">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <label htmlFor="flt-group" className="text-xs font-medium text-[#0A0A0A]">
                Boarding Group
              </label>
              <input
                id="flt-group"
                type="text"
                maxLength={3}
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                className="w-16 h-9 px-2.5 border border-[#E5E5E5] rounded-lg text-sm font-mono text-center focus:outline-none focus:border-[#5B46F6]"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#0A0A0A] cursor-pointer">
              <input
                type="checkbox"
                checked={showStamp}
                onChange={(e) => setShowStamp(e.target.checked)}
                className="accent-[#5B46F6] rounded"
              />
              <span>Include cabin class stamp</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => handleGenerate('png')}
              className="flex-1 sm:flex-initial h-11 px-5 bg-[#5B46F6] text-white text-xs font-semibold rounded-xl hover:bg-[#4A35E2] shadow-[0_8px_20px_rgba(91,70,246,0.22)] transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {cleanUnlocked ? <Download className="w-4 h-4" /> : <FileImage className="w-4 h-4" />}
              <span>
                {exporting === 'png'
                  ? 'Unlocking...'
                  : cleanUnlocked
                    ? 'Download Clean PNG (Unlocked)'
                    : `Pay ${formatNGN(servicePrices.flight_ticket)} & Download Clean PNG`}
              </span>
            </button>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => handleGenerate('pdf')}
              className="flex-1 sm:flex-initial h-11 px-5 border border-[#5B46F6] bg-white text-[#5B46F6] text-xs font-semibold rounded-xl hover:bg-[#5B46F6] hover:text-white transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {cleanUnlocked ? <Download className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
              <span>
                {exporting === 'pdf'
                  ? 'Unlocking...'
                  : cleanUnlocked
                    ? 'Download Clean PDF (Unlocked)'
                    : `Pay ${formatNGN(servicePrices.flight_ticket)} & Download Clean PDF`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
