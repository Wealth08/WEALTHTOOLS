import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe2,
  Link2,
  MapPin,
  PackageCheck,
  Plane,
  RefreshCw,
  Share2,
  Ticket,
  Truck,
} from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import {
  buildTrackingShareUrl,
  computeShipmentTelemetry,
  copyTextToClipboard,
  FREIGHT_MODE_META,
  generateStandaloneTrackerHtml,
  isPrivateAiStudioDevOrigin,
} from '../../lib/cargo';
import { formatNGN, isWaybillExpired, SERVICE_PRICES, validateWalletBalance } from '../../lib/domain';
import {
  getAllCountries,
  getStatesForCountry,
  resolveGlobalLocation,
} from '../../lib/geography';
import type {
  CargoFreightMode,
  CargoShipment,
  ServiceOrder,
  ServicePricesConfig,
} from '../../types/wealthtools';
import { InsufficientFundsBanner } from '../InsufficientFundsBanner';
import { FlightTicketGenerator } from './FlightTicketGenerator';

interface CargoModuleProps {
  walletBalance: number;
  servicePrices?: ServicePricesConfig;
  trackingBaseUrl?: string;
  onBalanceChange: (nextBalance: number) => void;
  onGoToFundWallet: () => void;
  onOpenTrackingCode: (code: string) => void;
}

export const CargoModule: React.FC<CargoModuleProps> = ({
  walletBalance,
  servicePrices = SERVICE_PRICES,
  trackingBaseUrl,
  onBalanceChange,
  onGoToFundWallet,
  onOpenTrackingCode,
}) => {
  const allCountries = useMemo(() => getAllCountries(), []);

  const [activeTab, setActiveTab] = useState<'tracking' | 'flights' | 'bookings'>('tracking');
  const [flightOrders, setFlightOrders] = useState<ServiceOrder[]>([]);

  const [planType, setPlanType] = useState<'single_use' | 'custom_build'>('single_use');
  const [companyName, setCompanyName] = useState('');
  const [senderName, setSenderName] = useState('');
  const [receiverName, setReceiverName] = useState('');
  const [receiverContact, setReceiverContact] = useState('');
  const [cargoDescription, setCargoDescription] = useState('');
  const [freightMode, setFreightMode] = useState<CargoFreightMode>('air_express');
  const [weightKg, setWeightKg] = useState('24.5');
  const [piecesCount, setPiecesCount] = useState('2');
  const [dimensions, setDimensions] = useState('60 × 45 × 38 cm');
  const [declaredValue, setDeclaredValue] = useState('$2,400 USD (Insured)');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Global cascading Country + State/Province origin & destination
  const [originCountry, setOriginCountry] = useState('NG');
  const [originState, setOriginState] = useState('LA');
  const [destCountry, setDestCountry] = useState('GB');
  const [destState, setDestState] = useState('LND');

  const originStates = useMemo(() => getStatesForCountry(originCountry), [originCountry]);
  const destStates = useMemo(() => getStatesForCountry(destCountry), [destCountry]);

  const handleOriginCountryChange = (iso: string) => {
    setOriginCountry(iso);
    const states = getStatesForCountry(iso);
    setOriginState(states[0]?.isoCode || '');
  };

  const handleDestCountryChange = (iso: string) => {
    setDestCountry(iso);
    const states = getStatesForCountry(iso);
    setDestState(states[0]?.isoCode || '');
  };

  const resolvedOrigin = useMemo(
    () => resolveGlobalLocation(originCountry, originState),
    [originCountry, originState]
  );
  const resolvedDest = useMemo(
    () => resolveGlobalLocation(destCountry, destState),
    [destCountry, destState]
  );

  const [shipments, setShipments] = useState<CargoShipment[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [insufficientFunds, setInsufficientFunds] = useState(false);
  const [createdShipment, setCreatedShipment] = useState<CargoShipment | null>(null);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);

  const loadShipmentsAndFlights = async () => {
    try {
      const [cargoRes, ordersRes] = await Promise.all([api.cargo.list(), api.orders.list()]);
      setShipments(cargoRes.shipments);
      setFlightOrders(ordersRes.orders.filter((o) => o.module === 'flight'));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadShipmentsAndFlights();
  }, []);

  const currentCost =
    planType === 'custom_build'
      ? servicePrices.cargo_custom_build
      : servicePrices.cargo_single_use;

  const showPrivatePreviewNotice =
    isPrivateAiStudioDevOrigin() && !(trackingBaseUrl || '').trim();

  const copyShareUrl = async (shipment: CargoShipment) => {
    const tokenOrCode = shipment.shareToken || shipment.trackingCode;
    const url = buildTrackingShareUrl(tokenOrCode, trackingBaseUrl);
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopiedCode(shipment.trackingCode);
      setTimeout(() => setCopiedCode((prev) => (prev === shipment.trackingCode ? null : prev)), 2200);
    } else {
      setError('Clipboard access was blocked by the browser. Click the URL box and press Ctrl+C / Cmd+C.');
    }
  };

  const handleRegenerateLink = async (shipmentId: string) => {
    setRegeneratingId(shipmentId);
    setError(null);
    try {
      const res = await api.cargo.regenerateLink(shipmentId);
      setShipments((prev) => prev.map((s) => (s.id === shipmentId ? res.shipment : s)));
      if (createdShipment?.id === shipmentId) {
        setCreatedShipment(res.shipment);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to rotate tracking link.');
    } finally {
      setRegeneratingId(null);
    }
  };

  const handleDownloadOfflineTracker = (shipment: CargoShipment) => {
    const telemetry = computeShipmentTelemetry(shipment);
    const html = generateStandaloneTrackerHtml(shipment, telemetry);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `waybill-${shipment.trackingCode}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreatedShipment(null);
    setInsufficientFunds(false);

    const check = validateWalletBalance(walletBalance, currentCost);
    if (!check.ok) {
      setInsufficientFunds(true);
      setError(check.error || 'Insufficient Funds');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.cargo.create({
        planType,
        companyName,
        senderName,
        receiverName,
        receiverContact: receiverContact.trim() || undefined,
        cargoDescription,
        freightMode,
        weightKg: Number(weightKg) || undefined,
        piecesCount: Number(piecesCount) || undefined,
        dimensions: dimensions.trim() || undefined,
        declaredValue: declaredValue.trim() || undefined,
        originLabel: resolvedOrigin.label,
        originLat: resolvedOrigin.lat,
        originLng: resolvedOrigin.lng,
        destinationLabel: resolvedDest.label,
        destinationLat: resolvedDest.lat,
        destinationLng: resolvedDest.lng,
      });
      onBalanceChange(res.walletBalance);
      setCreatedShipment(res.shipment);
      setCompanyName('');
      setSenderName('');
      setReceiverName('');
      setReceiverContact('');
      setCargoDescription('');
      await loadShipmentsAndFlights();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INSUFFICIENT_FUNDS') {
        setInsufficientFunds(true);
      }
      setError(err instanceof ApiError ? err.message : 'Unable to generate waybill.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0A0A0A]">
            Tracking &amp; Flight Tickets
          </h1>
          <p className="text-sm text-[#525252] mt-1">
            Worldwide cargo waybills across {allCountries.length} countries and live Flight Boarding Pass generation.
          </p>
        </div>
        <div className="text-left sm:text-right">
          <span className="block text-xs text-[#737373]">
            {activeTab === 'flights' ? 'Flight Ticket Fee' : 'Selected Waybill Tier'}
          </span>
          <span className="font-mono text-lg font-bold text-[#5B46F6] tabular-nums">
            {formatNGN(activeTab === 'flights' ? servicePrices.flight_ticket : currentCost)}
          </span>
        </div>
      </div>

      {/* Top 3-Tab Switcher matching image_af2983bc.png */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-[#F4F5F7] border border-[#E5E7EB] rounded-2xl p-2">
        <button
          type="button"
          onClick={() => setActiveTab('tracking')}
          className={`flex items-center gap-3 p-3.5 rounded-xl text-left transition-all cursor-pointer ${
            activeTab === 'tracking'
              ? 'bg-white border border-[#E5E7EB] shadow-sm'
              : 'hover:bg-white/70 border border-transparent'
          }`}
        >
          <span
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              activeTab === 'tracking' ? 'bg-[#5B46F6] text-white' : 'bg-[#E5E7EB] text-[#6B7280]'
            }`}
          >
            <Truck className="w-4 h-4" />
          </span>
          <div>
            <p className="text-xs font-bold text-[#0A0A0A]">Shipment Tracking</p>
            <p className="text-[11px] text-[#737373]">Create &amp; share global waybills</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('flights')}
          className={`flex items-center gap-3 p-3.5 rounded-xl text-left transition-all cursor-pointer ${
            activeTab === 'flights'
              ? 'bg-white border border-[#E5E7EB] shadow-sm'
              : 'hover:bg-white/70 border border-transparent'
          }`}
        >
          <span
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              activeTab === 'flights' ? 'bg-[#5B46F6] text-white' : 'bg-[#E5E7EB] text-[#6B7280]'
            }`}
          >
            <Plane className="w-4 h-4" />
          </span>
          <div>
            <p className="text-xs font-bold text-[#0A0A0A]">Flight Ticket Generator</p>
            <p className="text-[11px] text-[#737373]">
              Generate boarding passes · {formatNGN(servicePrices.flight_ticket)}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('bookings')}
          className={`flex items-center gap-3 p-3.5 rounded-xl text-left transition-all cursor-pointer ${
            activeTab === 'bookings'
              ? 'bg-white border border-[#E5E7EB] shadow-sm'
              : 'hover:bg-white/70 border border-transparent'
          }`}
        >
          <span
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              activeTab === 'bookings' ? 'bg-[#5B46F6] text-white' : 'bg-[#E5E7EB] text-[#6B7280]'
            }`}
          >
            <Ticket className="w-4 h-4" />
          </span>
          <div>
            <p className="text-xs font-bold text-[#0A0A0A]">My Flight Tickets</p>
            <p className="text-[11px] text-[#737373]">{flightOrders.length} issued tickets</p>
          </div>
        </button>
      </div>

      {activeTab === 'flights' && (
        <FlightTicketGenerator
          walletBalance={walletBalance}
          servicePrices={servicePrices}
          onBalanceChange={onBalanceChange}
          onGoToFundWallet={onGoToFundWallet}
          onCreatedOrder={() => loadShipmentsAndFlights()}
        />
      )}

      {activeTab === 'bookings' && (
        <div className="border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
          <div className="px-5 py-3.5 bg-[#FAFAFB] border-b border-[#E5E5E5] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0A0A0A]">Issued Flight Tickets</h2>
            <span className="font-mono text-xs text-[#5B46F6] tabular-nums">{flightOrders.length}</span>
          </div>
          {flightOrders.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <Plane className="w-6 h-6 text-[#5B46F6] mx-auto" />
              <p className="text-xs text-[#525252]">No flight tickets generated yet.</p>
              <button
                type="button"
                onClick={() => setActiveTab('flights')}
                className="px-4 py-2 bg-[#5B46F6] text-white text-xs font-semibold rounded-lg hover:bg-[#4A35E2] cursor-pointer"
              >
                Create Flight Boarding Pass
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E5E5E5]">
              {flightOrders.map((ord) => (
                <div key={ord.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                  <div className="space-y-1">
                    <p className="font-semibold text-sm text-[#0A0A0A]">{ord.serviceName}</p>
                    <p className="font-mono text-[#525252]">
                      Passenger: {String(ord.inputPayload.passengerName || '')} · Seat:{' '}
                      {String(ord.inputPayload.seat || '')} · Gate:{' '}
                      {String(ord.inputPayload.gate || '')} · Date:{' '}
                      {String(ord.inputPayload.date || '')}
                    </p>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <p className="font-mono font-bold text-[#5B46F6]">{formatNGN(ord.amountPaid)}</p>
                    <p className="font-mono text-[11px] uppercase text-[#737373]">{ord.id}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'tracking' && (
        <>
          {insufficientFunds && (
            <InsufficientFundsBanner
              requiredAmount={currentCost}
              currentBalance={walletBalance}
              onFundWallet={onGoToFundWallet}
            />
          )}

      {error && !insufficientFunds && (
        <div role="alert" className="p-3 border border-[#FCA5A5] bg-[#FEF2F2] rounded-xl text-xs text-[#991B1B]">
          {error}
        </div>
      )}

      {createdShipment && (() => {
        const shareUrl = buildTrackingShareUrl(
          createdShipment.shareToken || createdShipment.trackingCode,
          trackingBaseUrl
        );
        return (
          <div className="p-5 border border-[#A7F3D0] bg-[#ECFDF5] rounded-2xl space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#065F46]">
                  Waybill Generated: <span className="font-mono">{createdShipment.trackingCode}</span>
                </p>
                <p className="text-xs text-[#047857] mt-0.5">
                  Send this isolated random tracking link to your recipient. It opens directly as a standalone shipment page with no back-to-site buttons.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => copyShareUrl(createdShipment)}
                  className="px-3.5 py-2 bg-white border border-[#A7F3D0] text-[#065F46] text-xs font-semibold rounded-lg hover:bg-[#D1FAE5] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedCode === createdShipment.trackingCode ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Link Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Random Link</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadOfflineTracker(createdShipment)}
                  className="px-3.5 py-2 bg-white border border-[#A7F3D0] text-[#065F46] text-xs font-semibold rounded-lg hover:bg-[#D1FAE5] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Offline HTML</span>
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `Track shipment ${createdShipment.trackingCode} live: ${shareUrl}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 bg-white border border-[#A7F3D0] text-[#065F46] text-xs font-semibold rounded-lg hover:bg-[#D1FAE5] inline-flex items-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={() =>
                    onOpenTrackingCode(createdShipment.shareToken || createdShipment.trackingCode)
                  }
                  className="px-4 py-2 bg-[#059669] text-white text-xs font-medium rounded-lg hover:bg-[#047857] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <span>Preview Tracker</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="px-3 py-2 bg-white/90 border border-[#A7F3D0] rounded-lg flex items-center gap-2 text-xs">
              <Link2 className="w-3.5 h-3.5 text-[#059669] shrink-0" />
              <input
                type="text"
                readOnly
                aria-label="Shareable tracking URL"
                value={shareUrl}
                onClick={(e) => e.currentTarget.select()}
                className="w-full bg-transparent font-mono text-[#064E3B] focus:outline-none select-all"
              />
            </div>
            {showPrivatePreviewNotice && (
              <p className="text-[11px] text-[#065F46]">
                Note: You are in the private dev preview. Publish/Share the app (or set a custom tracking domain in Admin CMS) for external recipients to open this URL online, or send the <strong>Offline HTML</strong> file.
              </p>
            )}
          </div>
        );
      })()}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-6 border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-6 space-y-5"
        >
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setPlanType('single_use')}
              className={`p-3.5 border rounded-xl text-left transition-colors cursor-pointer ${
                planType === 'single_use'
                  ? 'border-[#5B46F6] bg-[#F5F3FF] text-[#0A0A0A]'
                  : 'border-[#E5E5E5] bg-white text-[#0A0A0A] hover:border-[#5B46F6]'
              }`}
            >
              <span className="block text-xs font-semibold">Single-Use Waybill</span>
              <span className={`block font-mono text-sm font-bold mt-1 ${planType === 'single_use' ? 'text-[#5B46F6]' : 'text-[#0A0A0A]'}`}>
                {formatNGN(servicePrices.cargo_single_use)}
              </span>
              <span className="block text-[11px] mt-1 text-[#6B7280]">
                Expires once delivered
              </span>
            </button>
            <button
              type="button"
              onClick={() => setPlanType('custom_build')}
              className={`p-3.5 border rounded-xl text-left transition-colors cursor-pointer ${
                planType === 'custom_build'
                  ? 'border-[#5B46F6] bg-[#F5F3FF] text-[#0A0A0A]'
                  : 'border-[#E5E5E5] bg-white text-[#0A0A0A] hover:border-[#5B46F6]'
              }`}
            >
              <span className="block text-xs font-semibold">Custom Tracking Site</span>
              <span className={`block font-mono text-sm font-bold mt-1 ${planType === 'custom_build' ? 'text-[#5B46F6]' : 'text-[#0A0A0A]'}`}>
                {formatNGN(servicePrices.cargo_custom_build)}
              </span>
              <span className="block text-[11px] mt-1 text-[#6B7280]">
                Dedicated agency build
              </span>
            </button>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cargo-company" className="block text-xs font-medium text-[#0A0A0A]">
              Carrier / Company Name
            </label>
            <input
              id="cargo-company"
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Apex Global Freight Ltd"
              className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="cargo-sender" className="block text-xs font-medium text-[#0A0A0A]">
                Sender Name
              </label>
              <input
                id="cargo-sender"
                type="text"
                required
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="Lagos Warehouse A"
                className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="cargo-receiver" className="block text-xs font-medium text-[#0A0A0A]">
                Receiver Name
              </label>
              <input
                id="cargo-receiver"
                type="text"
                required
                value={receiverName}
                onChange={(e) => setReceiverName(e.target.value)}
                placeholder="London Distribution Hub"
                className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
              />
            </div>
          </div>

          {/* Global Origin Country + State/Province */}
          <div className="p-4 border border-[#E5E5E5] bg-[#FAFAFB] rounded-xl space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5">
                <Globe2 className="w-3.5 h-3.5 text-[#059669]" />
                Origin Location (Worldwide)
              </span>
              <span className="font-mono text-[11px] text-[#737373]">
                {resolvedOrigin.lat.toFixed(2)}, {resolvedOrigin.lng.toFixed(2)}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="cargo-origin-country" className="block text-[11px] font-medium text-[#525252]">
                  Origin Country
                </label>
                <select
                  id="cargo-origin-country"
                  value={originCountry}
                  onChange={(e) => handleOriginCountryChange(e.target.value)}
                  className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm bg-white focus:outline-none focus:border-[#5B46F6]"
                >
                  {allCountries.map((c) => (
                    <option key={c.isoCode} value={c.isoCode}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="cargo-origin-state" className="block text-[11px] font-medium text-[#525252]">
                  Origin State / Province
                </label>
                <select
                  id="cargo-origin-state"
                  value={originState}
                  onChange={(e) => setOriginState(e.target.value)}
                  disabled={originStates.length === 0}
                  className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm bg-white focus:outline-none focus:border-[#5B46F6] disabled:bg-[#F3F4F6]"
                >
                  {originStates.length === 0 ? (
                    <option value="">All Regions / Country Capital</option>
                  ) : (
                    originStates.map((s) => (
                      <option key={`${s.countryCode}-${s.isoCode}`} value={s.isoCode}>
                        {s.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>
          </div>

          {/* Global Destination Country + State/Province */}
          <div className="p-4 border border-[#E5E5E5] bg-[#FAFAFB] rounded-xl space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#5B46F6]" />
                Destination Location (Worldwide)
              </span>
              <span className="font-mono text-[11px] text-[#737373]">
                {resolvedDest.lat.toFixed(2)}, {resolvedDest.lng.toFixed(2)}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="cargo-dest-country" className="block text-[11px] font-medium text-[#525252]">
                  Destination Country
                </label>
                <select
                  id="cargo-dest-country"
                  value={destCountry}
                  onChange={(e) => handleDestCountryChange(e.target.value)}
                  className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm bg-white focus:outline-none focus:border-[#5B46F6]"
                >
                  {allCountries.map((c) => (
                    <option key={c.isoCode} value={c.isoCode}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="cargo-dest-state" className="block text-[11px] font-medium text-[#525252]">
                  Destination State / Province
                </label>
                <select
                  id="cargo-dest-state"
                  value={destState}
                  onChange={(e) => setDestState(e.target.value)}
                  disabled={destStates.length === 0}
                  className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm bg-white focus:outline-none focus:border-[#5B46F6] disabled:bg-[#F3F4F6]"
                >
                  {destStates.length === 0 ? (
                    <option value="">All Regions / Country Capital</option>
                  ) : (
                    destStates.map((s) => (
                      <option key={`${s.countryCode}-${s.isoCode}`} value={s.isoCode}>
                        {s.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cargo-desc" className="block text-xs font-medium text-[#0A0A0A]">
              Cargo Manifest / Website Requirements
            </label>
            <input
              id="cargo-desc"
              type="text"
              value={cargoDescription}
              onChange={(e) => setCargoDescription(e.target.value)}
              placeholder="Electronics Consignment (24kg) or Custom Portal Domain"
              className="w-full h-10 px-3 border border-[#E5E5E5] rounded-lg text-sm focus:outline-none focus:border-[#5B46F6]"
            />
          </div>

          <div className="p-4 border border-[#E5E5E5] bg-[#FAFAFB] rounded-xl space-y-3">
            <p className="text-xs font-semibold text-[#0A0A0A]">
              Cargo Specifications &amp; Recipient Verification Details
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="cargo-freight-mode" className="block text-[11px] font-medium text-[#525252]">
                  Freight Service Mode
                </label>
                <select
                  id="cargo-freight-mode"
                  value={freightMode}
                  onChange={(e) => setFreightMode(e.target.value as CargoFreightMode)}
                  className="w-full h-9 px-2.5 border border-[#E5E5E5] rounded-lg text-xs bg-white focus:outline-none focus:border-[#5B46F6]"
                >
                  {(Object.keys(FREIGHT_MODE_META) as CargoFreightMode[]).map((modeKey) => (
                    <option key={modeKey} value={modeKey}>
                      {FREIGHT_MODE_META[modeKey].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="cargo-receiver-contact" className="block text-[11px] font-medium text-[#525252]">
                  Receiver Phone / Contact
                </label>
                <input
                  id="cargo-receiver-contact"
                  type="text"
                  value={receiverContact}
                  onChange={(e) => setReceiverContact(e.target.value)}
                  placeholder="+44 20 7946 0821"
                  className="w-full h-9 px-2.5 border border-[#E5E5E5] rounded-lg text-xs bg-white focus:outline-none focus:border-[#5B46F6]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="cargo-weight" className="block text-[11px] font-medium text-[#525252]">
                  Gross Weight (kg)
                </label>
                <input
                  id="cargo-weight"
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="w-full h-9 px-2.5 border border-[#E5E5E5] rounded-lg text-xs font-mono bg-white focus:outline-none focus:border-[#5B46F6]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="cargo-pieces" className="block text-[11px] font-medium text-[#525252]">
                  Pieces / Parcels
                </label>
                <input
                  id="cargo-pieces"
                  type="number"
                  min="1"
                  step="1"
                  value={piecesCount}
                  onChange={(e) => setPiecesCount(e.target.value)}
                  className="w-full h-9 px-2.5 border border-[#E5E5E5] rounded-lg text-xs font-mono bg-white focus:outline-none focus:border-[#5B46F6]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="cargo-dimensions" className="block text-[11px] font-medium text-[#525252]">
                  Dimensions
                </label>
                <input
                  id="cargo-dimensions"
                  type="text"
                  value={dimensions}
                  onChange={(e) => setDimensions(e.target.value)}
                  placeholder="60 × 45 × 38 cm"
                  className="w-full h-9 px-2.5 border border-[#E5E5E5] rounded-lg text-xs font-mono bg-white focus:outline-none focus:border-[#5B46F6]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="cargo-declared-val" className="block text-[11px] font-medium text-[#525252]">
                  Declared / Insured Value
                </label>
                <input
                  id="cargo-declared-val"
                  type="text"
                  value={declaredValue}
                  onChange={(e) => setDeclaredValue(e.target.value)}
                  placeholder="$2,400 USD (Insured)"
                  className="w-full h-9 px-2.5 border border-[#E5E5E5] rounded-lg text-xs bg-white focus:outline-none focus:border-[#5B46F6]"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 bg-[#5B46F6] text-white text-sm font-semibold rounded-xl hover:bg-[#4A35E2] shadow-[0_8px_20px_rgba(91,70,246,0.22)] transition-colors disabled:opacity-50 cursor-pointer"
          >
            {submitting
              ? 'Generating Waybill...'
              : `Pay ${formatNGN(currentCost)} & Generate Tracking`}
          </button>
        </form>

        {/* Active Waybills List */}
        <div className="lg:col-span-6 border border-[#EBEBEB] bg-white rounded-2xl shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
          <div className="px-5 py-3.5 bg-[#FAFAFB] border-b border-[#E5E5E5] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0A0A0A]">Your Active Waybills</h2>
            <span className="font-mono text-xs text-[#5B46F6] tabular-nums">{shipments.length}</span>
          </div>
          {shipments.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <PackageCheck className="w-6 h-6 text-[#5B46F6] mx-auto" />
              <p className="text-xs text-[#525252]">No cargo waybills created yet.</p>
            </div>
          ) : (
            <>
              {showPrivatePreviewNotice && (
                <div className="px-5 py-3 bg-[#FFFBEB] border-b border-[#FDE68A] text-[11px] text-[#92400E]">
                  Private preview URLs only open for signed-in workspace editors. Publish/Share your app (or set a custom domain in Admin CMS) before sending web links externally, or download <strong>Offline HTML</strong>.
                </div>
              )}
              <div className="divide-y divide-[#E5E5E5]">
              {shipments.map((s) => {
                const expired = isWaybillExpired(s);
                const tokenOrCode = s.shareToken || s.trackingCode;
                const shareUrl = buildTrackingShareUrl(tokenOrCode, trackingBaseUrl);
                return (
                  <div key={s.id} className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-sm font-bold text-[#0A0A0A]">{s.trackingCode}</p>
                        <p className="text-xs text-[#525252] mt-0.5">
                          {s.originLabel} → {s.destinationLabel}
                        </p>
                        <p className="text-[11px] text-[#737373] mt-0.5">
                          {s.companyName} · {s.waypoints.length} checkpoint{s.waypoints.length === 1 ? '' : 's'}
                        </p>
                      </div>
                      <span
                        className={`font-mono text-[11px] uppercase px-2 py-0.5 rounded border shrink-0 ${
                          expired
                            ? 'border-[#E5E5E5] bg-[#F4F4F5] text-[#737373]'
                            : 'border-[#DDD6FE] bg-[#F5F3FF] text-[#5B46F6]'
                        }`}
                      >
                        {expired ? 'EXPIRED' : s.status.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="px-3 py-2 bg-[#FAFAFB] border border-[#E5E7EB] rounded-lg flex items-center justify-between gap-2">
                      <input
                        type="text"
                        readOnly
                        aria-label={`Shareable tracking URL for ${s.trackingCode}`}
                        value={shareUrl}
                        onClick={(e) => e.currentTarget.select()}
                        className="flex-1 min-w-0 bg-transparent font-mono text-[11px] text-[#525252] focus:outline-none select-all"
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleRegenerateLink(s.id)}
                          disabled={regeneratingId === s.id}
                          title="Generate a brand-new random tracking link"
                          className="inline-flex items-center gap-1 px-2 py-1 bg-white border border-[#E5E7EB] hover:border-[#5B46F6] rounded text-[11px] font-medium text-[#525252] hover:text-[#5B46F6] cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3 h-3 ${regeneratingId === s.id ? 'animate-spin' : ''}`} />
                          <span>New Link</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => copyShareUrl(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#E5E7EB] hover:border-[#5B46F6] rounded text-[11px] font-medium text-[#0A0A0A] cursor-pointer"
                        >
                          {copiedCode === s.trackingCode ? (
                            <>
                              <Check className="w-3 h-3 text-[#059669]" />
                              <span className="text-[#059669]">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3 text-[#5B46F6]" />
                              <span>Copy Link</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                      <div className="flex items-center gap-3">
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(
                            `Track shipment ${s.trackingCode} live: ${shareUrl}`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-[#525252] hover:text-[#0A0A0A]"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleDownloadOfflineTracker(s)}
                          className="inline-flex items-center gap-1 text-[#525252] hover:text-[#5B46F6] cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Offline HTML</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenTrackingCode(tokenOrCode)}
                        className="inline-flex items-center gap-1.5 font-semibold text-[#5B46F6] hover:underline cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>View Live Tracker</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            </>
          )}
        </div>
      </div>
        </>
      )}
    </div>
  );
};
