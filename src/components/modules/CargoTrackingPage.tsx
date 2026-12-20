import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  Download,
  FileCheck2,
  Link2,
  MapPin,
  Navigation,
  Package,
  Printer,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import {
  buildTrackingShareUrl,
  CHECKPOINT_TYPE_LABELS,
  computeShipmentTelemetry,
  copyTextToClipboard,
  extractTrackingCode,
  generateStandaloneTrackerHtml,
  isPrivateAiStudioDevOrigin,
} from '../../lib/cargo';
import type { CargoShipment } from '../../types/wealthtools';
import { BrandLogo } from '../BrandLogo';

interface CargoTrackingPageProps {
  trackingCode: string;
  standalone?: boolean;
  trackingBaseUrl?: string;
  onBack?: () => void;
  onSelectTrackingCode?: (code: string) => void;
}

type InspectionTab = 'timeline' | 'manifest' | 'customs' | 'share';

export const CargoTrackingPage: React.FC<CargoTrackingPageProps> = ({
  trackingCode,
  standalone = false,
  trackingBaseUrl,
  onBack,
  onSelectTrackingCode,
}) => {
  const [shipment, setShipment] = useState<CargoShipment | null>(null);
  const [expired, setExpired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<InspectionTab>('timeline');
  const [checkpointQuery, setCheckpointQuery] = useState('');
  const [lookupInput, setLookupInput] = useState(trackingCode);
  const [copiedLink, setCopiedLink] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const routePointsRef = useRef<[number, number][]>([]);

  const fetchTracking = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await api.cargo.track(trackingCode);
        setShipment(res.shipment);
        setExpired(res.expired);
        setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Unable to locate waybill.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [trackingCode]
  );

  useEffect(() => {
    setLookupInput(trackingCode);
    setCheckpointQuery('');
    fetchTracking(false);
  }, [trackingCode, fetchTracking]);

  const telemetry = useMemo(
    () => (shipment ? computeShipmentTelemetry(shipment) : null),
    [shipment]
  );

  useEffect(() => {
    if (!standalone) return;
    const prevTitle = document.title;
    document.title = shipment
      ? `${shipment.companyName} — Waybill ${shipment.trackingCode}`
      : 'Shipment Telemetry';
    return () => {
      document.title = prevTitle;
    };
  }, [standalone, shipment]);

  const shareUrl = useMemo(
    () =>
      buildTrackingShareUrl(
        shipment?.shareToken || shipment?.trackingCode || trackingCode,
        trackingBaseUrl
      ),
    [shipment?.shareToken, shipment?.trackingCode, trackingCode, trackingBaseUrl]
  );

  const handleDownloadStandaloneHtml = () => {
    if (!shipment || !telemetry) return;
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

  const filteredWaypoints = useMemo(() => {
    if (!shipment) return [];
    const reversed = [...shipment.waypoints].reverse();
    const q = checkpointQuery.trim().toLowerCase();
    if (!q) return reversed;
    return reversed.filter((wp) => {
      const typeLabel = wp.checkpointType ? CHECKPOINT_TYPE_LABELS[wp.checkpointType] : '';
      return (
        wp.locationName.toLowerCase().includes(q) ||
        wp.statusText.toLowerCase().includes(q) ||
        (wp.facilityCode || '').toLowerCase().includes(q) ||
        (wp.custodyHandler || '').toLowerCase().includes(q) ||
        typeLabel.toLowerCase().includes(q)
      );
    });
  }, [shipment, checkpointQuery]);

  useEffect(() => {
    if (!shipment || expired || !mapContainerRef.current) return;

    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
      scrollWheelZoom: false,
    });
    mapInstanceRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    const makePin = (label: string, variant: 'origin' | 'current' | 'destination') => {
      const bg = variant === 'current' ? '#5B46F6' : '#FFFFFF';
      const fg = variant === 'current' ? '#FFFFFF' : '#0A0A0A';
      const border = variant === 'current' ? '#FFFFFF' : '#5B46F6';
      return L.divIcon({
        className: 'wt-custom-pin',
        html: `<div style="display:inline-flex;width:max-content;align-items:center;gap:6px;background:${bg};color:${fg};border:2px solid ${border};padding:4px 10px;border-radius:8px;font-family:JetBrains Mono,monospace;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 4px 14px rgba(91,70,246,0.22);transform:translate(-50%,-50%);">${label}</div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
    };

    const traveledPoints: [number, number][] = [
      [shipment.originCoords.lat, shipment.originCoords.lng],
      ...shipment.waypoints.map((w): [number, number] => [w.lat, w.lng]),
      [shipment.currentCoords.lat, shipment.currentCoords.lng],
    ];
    const remainingPoints: [number, number][] = [
      [shipment.currentCoords.lat, shipment.currentCoords.lng],
      [shipment.destinationCoords.lat, shipment.destinationCoords.lng],
    ];
    const allPoints: [number, number][] = [...traveledPoints, [shipment.destinationCoords.lat, shipment.destinationCoords.lng]];
    routePointsRef.current = allPoints;

    L.polyline(traveledPoints, {
      color: '#5B46F6',
      weight: 3.5,
      opacity: 0.92,
    }).addTo(map);

    if (shipment.status !== 'delivered') {
      L.polyline(remainingPoints, {
        color: '#94A3B8',
        weight: 2.5,
        dashArray: '6 6',
        opacity: 0.9,
      }).addTo(map);
    }

    shipment.waypoints.forEach((wp, index) => {
      L.circleMarker([wp.lat, wp.lng], {
        radius: 5,
        color: '#5B46F6',
        weight: 2,
        fillColor: '#FFFFFF',
        fillOpacity: 1,
      })
        .addTo(map)
        .bindPopup(
          `<strong>Stop #${index + 1}: ${wp.locationName}</strong>${
            wp.facilityCode ? ` <span style="font-family:monospace;">(${wp.facilityCode})</span>` : ''
          }<br/>${wp.statusText}`
        );
    });

    L.marker([shipment.originCoords.lat, shipment.originCoords.lng], {
      icon: makePin(`ORIGIN · ${shipment.originLabel.split(',')[0]}`, 'origin'),
    })
      .addTo(map)
      .bindPopup(`<strong>Origin:</strong> ${shipment.originLabel}`);

    L.marker([shipment.destinationCoords.lat, shipment.destinationCoords.lng], {
      icon: makePin(`DEST · ${shipment.destinationLabel.split(',')[0]}`, 'destination'),
    })
      .addTo(map)
      .bindPopup(`<strong>Destination:</strong> ${shipment.destinationLabel}`);

    L.marker([shipment.currentCoords.lat, shipment.currentCoords.lng], {
      icon: makePin('LIVE PIN', 'current'),
    })
      .addTo(map)
      .bindPopup(
        `<strong>Current Position</strong><br/>${shipment.waypoints[shipment.waypoints.length - 1]?.locationName || shipment.originLabel}`
      );

    const bounds = L.latLngBounds(allPoints);
    map.fitBounds(bounds, { padding: [56, 56], maxZoom: 6 });

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [shipment, expired]);

  const focusMapTarget = (target: 'fit' | 'live' | 'origin' | 'dest') => {
    const map = mapInstanceRef.current;
    if (!map || !shipment) return;
    if (target === 'fit') {
      const pts = routePointsRef.current;
      if (pts.length > 0) {
        map.fitBounds(L.latLngBounds(pts), { padding: [56, 56], maxZoom: 6 });
      }
    } else if (target === 'live') {
      map.setView([shipment.currentCoords.lat, shipment.currentCoords.lng], 7, { animate: true });
    } else if (target === 'origin') {
      map.setView([shipment.originCoords.lat, shipment.originCoords.lng], 7, { animate: true });
    } else if (target === 'dest') {
      map.setView([shipment.destinationCoords.lat, shipment.destinationCoords.lng], 7, { animate: true });
    }
  };

  const handleCopyShareLink = async () => {
    const ok = await copyTextToClipboard(shareUrl);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } else {
      setActiveTab('share');
    }
  };

  const handleQuickLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const nextCode = extractTrackingCode(lookupInput);
    if (!nextCode) return;
    if (onSelectTrackingCode) {
      onSelectTrackingCode(nextCode);
    } else {
      window.location.assign(buildTrackingShareUrl(nextCode));
    }
  };

  return (
    <div className="min-h-screen bg-white text-[#0A0A0A]">
      <header className="border-b border-[#E5E5E5] bg-white sticky top-0 z-30 print:hidden">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 min-h-16 py-2.5 flex flex-wrap items-center justify-between gap-3">
          {standalone ? (
            <div className="flex items-center gap-2.5 shrink-0 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#5B46F6] text-white flex items-center justify-center shrink-0">
                <Truck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="block text-sm font-bold text-[#0A0A0A] truncate">
                  {shipment?.companyName || 'Global Freight Telemetry'}
                </span>
                <span className="block text-[11px] font-mono text-[#737373]">
                  Live Waybill Portal
                </span>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3 shrink-0">
              <BrandLogo size={28} withWordmark />
              <span className="text-xs font-mono text-[#737373] hidden md:inline">
                / Shipment Telemetry
              </span>
            </div>
          )}

          {!standalone && onSelectTrackingCode && (
            <form
              onSubmit={handleQuickLookup}
              className="order-last sm:order-none w-full sm:w-auto sm:flex-1 sm:max-w-xs min-w-0 flex items-center gap-1.5"
            >
              <input
                type="text"
                aria-label="Track another waybill code or link"
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                placeholder="Enter waybill code..."
                className="flex-1 min-w-0 h-9 px-3 border border-[#E5E7EB] rounded-lg text-xs font-mono bg-[#FAFAFC] focus:bg-white focus:outline-none focus:border-[#5B46F6]"
              />
              <button
                type="submit"
                className="h-9 px-3 bg-[#0A0A0A] text-white text-xs font-medium rounded-lg hover:bg-[#5B46F6] transition-colors shrink-0 cursor-pointer"
              >
                Track
              </button>
            </form>
          )}

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {shipment && !expired && (
              <>
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#F5F3FF] border border-[#DDD6FE] hover:border-[#5B46F6] rounded-lg text-xs font-semibold text-[#5B46F6] transition-colors cursor-pointer"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#059669]" />
                      <span className="text-[#059669]">Link Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Share Link</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => fetchTracking(true)}
                  disabled={refreshing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E5E7EB] hover:border-[#0A0A0A] rounded-lg text-xs font-medium text-[#0A0A0A] transition-colors cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E5E7EB] hover:border-[#0A0A0A] rounded-lg text-xs font-medium text-[#0A0A0A] transition-colors cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
              </>
            )}
            {!standalone && onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E5E7EB] hover:border-[#0A0A0A] rounded-lg text-xs font-medium text-[#0A0A0A] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Return</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {loading ? (
          <div className="border border-[#E5E7EB] rounded-2xl p-12 text-center text-sm text-[#525252]">
            Retrieving live telemetry for <span className="font-mono font-semibold">{trackingCode}</span>...
          </div>
        ) : error || !shipment || !telemetry ? (
          <div className="border border-[#FCA5A5] bg-[#FEF2F2] rounded-2xl p-10 text-center space-y-3 max-w-xl mx-auto">
            <Clock className="w-8 h-8 text-[#DC2626] mx-auto" />
            <h1 className="font-display text-xl font-bold text-[#991B1B]">Waybill Not Found</h1>
            <p className="text-xs text-[#991B1B]">
              {error || 'Invalid tracking code. Verify the code or paste a valid tracking link above.'}
            </p>
          </div>
        ) : expired ? (
          <div className="border border-[#A7F3D0] bg-[#ECFDF5] rounded-2xl p-12 text-center space-y-4 max-w-xl mx-auto">
            <CheckCircle2 className="w-10 h-10 text-[#059669] mx-auto" />
            <h1 className="font-display text-2xl font-bold text-[#065F46]">
              Single-Use Waybill Expired
            </h1>
            <p className="text-sm text-[#047857] leading-relaxed">
              Shipment <span className="font-mono font-semibold text-[#064E3B]">{shipment.trackingCode}</span> has been marked <strong>Delivered</strong>. Per single-use waybill rules, this public tracking link is now archived and expired.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Hero Waybill Overview + 5-Stage Milestone Stepper */}
            <section className="border border-[#E5E7EB] bg-white rounded-2xl overflow-hidden">
              <div className="p-6 bg-[#FAFAFC] border-b border-[#E5E7EB] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono text-2xl font-bold text-[#0A0A0A] tracking-tight">
                      {shipment.trackingCode}
                    </span>
                    <span className="font-mono text-xs font-semibold uppercase text-[#5B46F6]">
                      {shipment.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-[#525252]">
                    {shipment.companyName} · {telemetry.freightModeLabel} ·{' '}
                    {shipment.planType === 'single_use' ? 'Single-Use Link' : 'Persistent Build'}
                    {lastSyncedAt ? ` · Synced ${lastSyncedAt}` : ''}
                  </p>
                </div>

                {/* Direct Copyable Link Pill-free Bar */}
                <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full print:hidden">
                  <div className="px-3 py-1.5 bg-white border border-[#E5E7EB] rounded-lg flex items-center gap-2 min-w-0 flex-1 sm:flex-initial sm:w-[320px]">
                    <Link2 className="w-3.5 h-3.5 text-[#5B46F6] shrink-0" />
                    <input
                      type="text"
                      readOnly
                      aria-label="Shareable tracking URL"
                      value={shareUrl}
                      onClick={(e) => e.currentTarget.select()}
                      className="w-full bg-transparent font-mono text-[11px] text-[#525252] focus:outline-none select-all"
                    />
                  </div>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      `Track shipment ${shipment.trackingCode} live (${shipment.originLabel} → ${shipment.destinationLabel}): ${shareUrl}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#E5E7EB] hover:border-[#0A0A0A] rounded-lg text-xs font-medium text-[#0A0A0A]"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[#059669]" />
                    <span>WhatsApp</span>
                  </a>
                </div>
              </div>

              {/* 5-Stage Milestone Stepper */}
              <div className="p-6 border-b border-[#E5E7EB] space-y-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#0A0A0A]">Transit Progression</span>
                  <span className="font-mono font-semibold text-[#5B46F6] tabular-nums">
                    {telemetry.progressPercent}% Complete
                  </span>
                </div>
                <div className="w-full h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#5B46F6] rounded-full transition-all duration-300"
                    style={{ width: `${telemetry.progressPercent}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
                  {telemetry.milestones.map((m, idx) => (
                    <div
                      key={m.id}
                      className={`p-3 rounded-xl border text-left ${
                        m.current
                          ? 'border-[#5B46F6] bg-[#F5F3FF]'
                          : m.completed
                          ? 'border-[#E5E7EB] bg-[#FAFAFC]'
                          : 'border-[#F0F0F2] bg-white opacity-70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-mono text-[10px] text-[#737373] tabular-nums">
                          0{idx + 1}
                        </span>
                        {m.completed ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#059669]" />
                        ) : m.current ? (
                          <Truck className="w-3.5 h-3.5 text-[#5B46F6]" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-[#94A3B8]" />
                        )}
                      </div>
                      <p className="text-xs font-semibold text-[#0A0A0A] leading-snug">{m.label}</p>
                      <p className="text-[11px] text-[#525252] mt-0.5 truncate">{m.sublabel}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* 4-Column Tabular Telemetry Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E5E7EB]">
                <div className="p-5 space-y-1">
                  <span className="block text-[11px] uppercase tracking-wider text-[#737373]">
                    Estimated Delivery
                  </span>
                  <span className="block text-sm font-semibold text-[#0A0A0A] tabular-nums">
                    {telemetry.estimatedDeliveryLabel}
                  </span>
                  <span className="block text-xs text-[#525252]">
                    Updated {new Date(shipment.updatedAt).toLocaleDateString()}
                  </span>
                </div>

                <div className="p-5 space-y-1">
                  <span className="block text-[11px] uppercase tracking-wider text-[#737373]">
                    Distance Telemetry
                  </span>
                  <span className="block font-mono text-sm font-semibold text-[#0A0A0A] tabular-nums">
                    {telemetry.coveredDistanceKm.toLocaleString()} /{' '}
                    {telemetry.totalDistanceKm.toLocaleString()} km
                  </span>
                  <span className="block text-xs text-[#525252] tabular-nums">
                    {telemetry.remainingDistanceKm.toLocaleString()} km remaining ·{' '}
                    {telemetry.bearing.label}
                  </span>
                </div>

                <div className="p-5 space-y-1">
                  <span className="block text-[11px] uppercase tracking-wider text-[#737373]">
                    Current Facility / Hub
                  </span>
                  <span className="block text-sm font-semibold text-[#0A0A0A] truncate">
                    {shipment.waypoints[shipment.waypoints.length - 1]?.locationName ||
                      shipment.originLabel}
                  </span>
                  <span className="block font-mono text-xs text-[#525252] tabular-nums">
                    {shipment.currentCoords.lat.toFixed(4)}, {shipment.currentCoords.lng.toFixed(4)}
                  </span>
                </div>

                <div className="p-5 space-y-1">
                  <span className="block text-[11px] uppercase tracking-wider text-[#737373]">
                    Customs &amp; Seal
                  </span>
                  <span className="block text-sm font-semibold text-[#0A0A0A] truncate">
                    {telemetry.customsMeta.label}
                  </span>
                  <span className="block font-mono text-xs text-[#525252]">
                    {telemetry.securitySealCode}
                  </span>
                </div>
              </div>
            </section>

            {/* Interactive Split Workspace: Live Route Map + Multi-Tab Inspection Drawer */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Live Map with Focus Controls */}
              <div className="lg:col-span-7 border border-[#E5E7EB] rounded-2xl overflow-hidden bg-white">
                <div className="px-5 py-3 border-b border-[#E5E7EB] bg-[#FAFAFC] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0A0A0A] flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 text-[#5B46F6]" />
                    Live Route &amp; Checkpoint Map
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                    <button
                      type="button"
                      onClick={() => focusMapTarget('fit')}
                      className="px-2.5 py-1 bg-white border border-[#E5E7EB] hover:border-[#5B46F6] rounded text-[11px] font-medium text-[#0A0A0A] cursor-pointer"
                    >
                      Fit Route
                    </button>
                    <button
                      type="button"
                      onClick={() => focusMapTarget('live')}
                      className="px-2.5 py-1 bg-[#F5F3FF] border border-[#DDD6FE] hover:border-[#5B46F6] rounded text-[11px] font-semibold text-[#5B46F6] cursor-pointer"
                    >
                      Live Pin
                    </button>
                    <button
                      type="button"
                      onClick={() => focusMapTarget('origin')}
                      className="px-2.5 py-1 bg-white border border-[#E5E7EB] hover:border-[#5B46F6] rounded text-[11px] font-medium text-[#525252] cursor-pointer"
                    >
                      Origin
                    </button>
                    <button
                      type="button"
                      onClick={() => focusMapTarget('dest')}
                      className="px-2.5 py-1 bg-white border border-[#E5E7EB] hover:border-[#5B46F6] rounded text-[11px] font-medium text-[#525252] cursor-pointer"
                    >
                      Destination
                    </button>
                  </div>
                </div>

                <div
                  ref={mapContainerRef}
                  data-testid="cargo-leaflet-map"
                  className="wt-leaflet-container w-full h-[430px] bg-[#F5F5F5]"
                />

                {/* Route Endpoints Bar */}
                <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#E5E7EB] border-t border-[#E5E7EB] bg-[#FAFAFC] text-xs">
                  <div className="p-4">
                    <span className="block text-[11px] text-[#737373]">Origin Dispatch</span>
                    <span className="block font-semibold text-[#0A0A0A] mt-0.5">
                      {shipment.originLabel}
                    </span>
                    <span className="block font-mono text-[11px] text-[#525252] mt-0.5 tabular-nums">
                      Sender: {shipment.senderName}
                    </span>
                  </div>
                  <div className="p-4">
                    <span className="block text-[11px] text-[#737373]">Last Scan Telemetry</span>
                    <span className="block font-semibold text-[#5B46F6] mt-0.5 truncate">
                      {shipment.waypoints[shipment.waypoints.length - 1]?.locationName ||
                        shipment.originLabel}
                    </span>
                    <span className="block font-mono text-[11px] text-[#525252] mt-0.5 tabular-nums">
                      Heading {telemetry.bearing.label}
                    </span>
                  </div>
                  <div className="p-4">
                    <span className="block text-[11px] text-[#737373]">Final Destination</span>
                    <span className="block font-semibold text-[#0A0A0A] mt-0.5">
                      {shipment.destinationLabel}
                    </span>
                    <span className="block font-mono text-[11px] text-[#525252] mt-0.5 tabular-nums">
                      Receiver: {shipment.receiverName}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right: Interactive Check Tabs */}
              <div className="lg:col-span-5 border border-[#E5E7EB] rounded-2xl bg-white overflow-hidden">
                <div
                  role="tablist"
                  aria-label="Shipment verification tabs"
                  className="grid grid-cols-4 border-b border-[#E5E7EB] bg-[#FAFAFC] print:hidden"
                >
                  {(
                    [
                      { id: 'timeline', label: 'Timeline', icon: Clock },
                      { id: 'manifest', label: 'Package', icon: Package },
                      { id: 'customs', label: 'Customs', icon: ShieldCheck },
                      { id: 'share', label: 'Share', icon: Link2 },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        role="tab"
                        aria-selected={active}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        className={`py-3 px-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                          active
                            ? 'border-[#5B46F6] text-[#5B46F6] bg-white'
                            : 'border-transparent text-[#525252] hover:text-[#0A0A0A]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* TAB 1: TIMELINE */}
                {activeTab === 'timeline' && (
                  <div className="p-6 space-y-5">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="font-display text-base font-bold text-[#0A0A0A]">
                        Custody &amp; Checkpoint Timeline
                      </h2>
                      <span className="font-mono text-xs text-[#5B46F6] font-semibold tabular-nums">
                        {shipment.waypoints.length} event{shipment.waypoints.length === 1 ? '' : 's'}
                      </span>
                    </div>

                    <div className="relative print:hidden">
                      <Search className="w-3.5 h-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        aria-label="Filter checkpoints by city, facility code, or message"
                        value={checkpointQuery}
                        onChange={(e) => setCheckpointQuery(e.target.value)}
                        placeholder="Filter checkpoints by hub, code, or status..."
                        className="w-full h-9 pl-8 pr-3 border border-[#E5E7EB] rounded-lg text-xs bg-[#FAFAFC] focus:bg-white focus:outline-none focus:border-[#5B46F6]"
                      />
                    </div>

                    {filteredWaypoints.length === 0 ? (
                      <p className="text-xs text-[#525252] py-6 text-center">
                        No checkpoints match &ldquo;{checkpointQuery}&rdquo;.
                      </p>
                    ) : (
                      <ol className="relative border-l border-[#DDD6FE] ml-2.5 space-y-6">
                        {filteredWaypoints.map((wp, idx) => (
                          <li key={wp.id} className="pl-6 relative">
                            <span
                              className={`w-3 h-3 rounded-full absolute -left-[6.5px] top-1 border-2 ${
                                idx === 0 && !checkpointQuery
                                  ? 'bg-[#5B46F6] border-[#5B46F6]'
                                  : 'bg-white border-[#5B46F6]'
                              }`}
                            />
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h3 className="text-sm font-semibold text-[#0A0A0A]">
                                  {wp.locationName}
                                </h3>
                                {wp.facilityCode && (
                                  <span className="font-mono text-[11px] text-[#5B46F6] font-semibold">
                                    {wp.facilityCode}
                                  </span>
                                )}
                              </div>
                              {wp.checkpointType && (
                                <p className="font-mono text-[11px] uppercase text-[#737373]">
                                  {CHECKPOINT_TYPE_LABELS[wp.checkpointType]}
                                </p>
                              )}
                              <p className="text-xs text-[#525252] leading-relaxed">
                                {wp.statusText}
                              </p>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-[#737373] pt-0.5">
                                <Clock className="w-3 h-3" />
                                <span>{new Date(wp.recordedAt).toLocaleString()}</span>
                                <span>·</span>
                                <span>
                                  {wp.lat.toFixed(2)}, {wp.lng.toFixed(2)}
                                </span>
                                {(wp.custodyHandler || wp.recordedBy) && (
                                  <>
                                    <span>·</span>
                                    <span>{wp.custodyHandler || wp.recordedBy}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}

                {/* TAB 2: PACKAGE & MANIFEST */}
                {activeTab === 'manifest' && (
                  <div className="p-6 space-y-4">
                    <div>
                      <h2 className="font-display text-base font-bold text-[#0A0A0A]">
                        Package &amp; Freight Manifest
                      </h2>
                      <p className="text-xs text-[#525252] mt-0.5">
                        Verified cargo specifications registered on waybill{' '}
                        <span className="font-mono font-semibold text-[#0A0A0A]">
                          {shipment.trackingCode}
                        </span>
                        .
                      </p>
                    </div>

                    <dl className="divide-y divide-[#E5E7EB] border border-[#E5E7EB] rounded-xl overflow-hidden text-xs">
                      <div className="px-4 py-3 flex items-start justify-between gap-4 bg-[#FAFAFC]">
                        <dt className="text-[#737373]">Contents / Manifest</dt>
                        <dd className="font-medium text-[#0A0A0A] text-right">
                          {shipment.cargoDescription}
                        </dd>
                      </div>
                      <div className="px-4 py-3 flex items-start justify-between gap-4">
                        <dt className="text-[#737373]">Service Mode</dt>
                        <dd className="font-medium text-[#0A0A0A] text-right">
                          {telemetry.freightModeLabel}
                        </dd>
                      </div>
                      <div className="px-4 py-3 flex items-start justify-between gap-4">
                        <dt className="text-[#737373]">Handling Standard</dt>
                        <dd className="text-[#525252] text-right">{telemetry.handlingTier}</dd>
                      </div>
                      <div className="px-4 py-3 flex items-start justify-between gap-4">
                        <dt className="text-[#737373]">Gross Weight</dt>
                        <dd className="font-mono font-semibold text-[#0A0A0A] tabular-nums">
                          {telemetry.weightKg} kg
                        </dd>
                      </div>
                      <div className="px-4 py-3 flex items-start justify-between gap-4">
                        <dt className="text-[#737373]">Pieces / Parcels</dt>
                        <dd className="font-mono font-semibold text-[#0A0A0A] tabular-nums">
                          {telemetry.piecesCount} parcel{telemetry.piecesCount === 1 ? '' : 's'}
                        </dd>
                      </div>
                      <div className="px-4 py-3 flex items-start justify-between gap-4">
                        <dt className="text-[#737373]">Dimensions</dt>
                        <dd className="font-mono text-[#0A0A0A] tabular-nums">
                          {telemetry.dimensions}
                        </dd>
                      </div>
                      <div className="px-4 py-3 flex items-start justify-between gap-4">
                        <dt className="text-[#737373]">Declared / Insured Value</dt>
                        <dd className="font-semibold text-[#059669]">{telemetry.declaredValue}</dd>
                      </div>
                      <div className="px-4 py-3 flex items-start justify-between gap-4">
                        <dt className="text-[#737373]">Security Seal ID</dt>
                        <dd className="font-mono font-semibold text-[#5B46F6]">
                          {telemetry.securitySealCode}
                        </dd>
                      </div>
                      <div className="px-4 py-3 flex items-start justify-between gap-4">
                        <dt className="text-[#737373]">Tracking Link Policy</dt>
                        <dd className="text-[#0A0A0A] text-right">
                          {shipment.planType === 'single_use'
                            ? 'Single-Use (Auto-expires upon delivery)'
                            : 'Persistent Dedicated Portal'}
                        </dd>
                      </div>
                    </dl>
                  </div>
                )}

                {/* TAB 3: CUSTOMS & ROUTE VERIFICATION */}
                {activeTab === 'customs' && (
                  <div className="p-6 space-y-5">
                    <div>
                      <h2 className="font-display text-base font-bold text-[#0A0A0A]">
                        Customs &amp; Compliance Checks
                      </h2>
                      <p className="text-xs text-[#525252] mt-0.5">
                        {telemetry.customsMeta.description}
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      {telemetry.customsChecks.map((chk) => (
                        <div
                          key={chk.id}
                          className="p-3.5 border border-[#E5E7EB] rounded-xl flex items-start justify-between gap-3"
                        >
                          <div className="flex items-start gap-2.5">
                            {chk.status === 'passed' ? (
                              <FileCheck2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
                            ) : chk.status === 'in_review' ? (
                              <Compass className="w-4 h-4 text-[#5B46F6] shrink-0 mt-0.5" />
                            ) : (
                              <Clock className="w-4 h-4 text-[#94A3B8] shrink-0 mt-0.5" />
                            )}
                            <div>
                              <p className="text-xs font-semibold text-[#0A0A0A]">{chk.title}</p>
                              <p className="text-[11px] text-[#525252] mt-0.5">{chk.detail}</p>
                            </div>
                          </div>
                          <span
                            className={`font-mono text-[10px] uppercase font-semibold shrink-0 ${
                              chk.status === 'passed'
                                ? 'text-[#059669]'
                                : chk.status === 'in_review'
                                ? 'text-[#5B46F6]'
                                : 'text-[#737373]'
                            }`}
                          >
                            {chk.status === 'passed'
                              ? 'Verified'
                              : chk.status === 'in_review'
                              ? 'In Review'
                              : 'Queued'}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="border border-[#E5E7EB] rounded-xl p-4 bg-[#FAFAFC] space-y-2.5 text-xs">
                      <p className="font-semibold text-[#0A0A0A] flex items-center gap-1.5">
                        <Navigation className="w-3.5 h-3.5 text-[#5B46F6]" />
                        Verified Parties &amp; Coordinates
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div>
                          <span className="block text-[11px] text-[#737373]">Shipper / Origin</span>
                          <span className="block font-semibold text-[#0A0A0A]">
                            {shipment.senderName}
                          </span>
                          <span className="block text-[#525252]">{shipment.originLabel}</span>
                          <span className="block font-mono text-[11px] text-[#737373] tabular-nums">
                            {shipment.originCoords.lat.toFixed(4)}, {shipment.originCoords.lng.toFixed(4)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[11px] text-[#737373]">Consignee / Destination</span>
                          <span className="block font-semibold text-[#0A0A0A]">
                            {shipment.receiverName}
                          </span>
                          <span className="block text-[#525252]">{shipment.destinationLabel}</span>
                          {shipment.receiverContact && (
                            <span className="block font-mono text-[11px] text-[#525252]">
                              {shipment.receiverContact}
                            </span>
                          )}
                          <span className="block font-mono text-[11px] text-[#737373] tabular-nums">
                            {shipment.destinationCoords.lat.toFixed(4)},{' '}
                            {shipment.destinationCoords.lng.toFixed(4)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 4: SHARE & PROOF OF DISPATCH */}
                {activeTab === 'share' && (
                  <div className="p-6 space-y-5">
                    <div>
                      <h2 className="font-display text-base font-bold text-[#0A0A0A]">
                        Share Tracking Link &amp; Waybill Proof
                      </h2>
                      <p className="text-xs text-[#525252] mt-0.5">
                        Send this direct public tracking link to your recipient or courier partner. No account sign-in is required to view live progress.
                      </p>
                    </div>

                    <div className="p-4 border border-[#E5E7EB] bg-[#FAFAFC] rounded-xl space-y-3">
                      <label
                        htmlFor="cargo-public-share-url"
                        className="block text-[11px] font-medium text-[#737373]"
                      >
                        Public Shareable URL
                      </label>
                      <input
                        id="cargo-public-share-url"
                        type="text"
                        readOnly
                        value={shareUrl}
                        onClick={(e) => e.currentTarget.select()}
                        className="w-full px-3 py-2.5 bg-white border border-[#E5E7EB] rounded-lg font-mono text-xs text-[#0A0A0A] focus:outline-none focus:border-[#5B46F6] select-all"
                      />
                      {!standalone &&
                        isPrivateAiStudioDevOrigin() &&
                        !(trackingBaseUrl || '').trim() && (
                          <p className="text-[11px] text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-2">
                            Private dev preview URLs require workspace sign-in. Publish/Share the app (or set a custom tracking domain in Admin CMS) for external recipients, or send the <strong>Download Standalone HTML</strong> file below.
                          </p>
                        )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={handleCopyShareLink}
                          className="h-10 px-4 bg-[#5B46F6] text-white text-xs font-semibold rounded-lg hover:bg-[#4A35E2] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {copiedLink ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Link Copied!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy Tracking Link</span>
                            </>
                          )}
                        </button>
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(
                            `Track shipment ${shipment.trackingCode} live (${shipment.originLabel} → ${shipment.destinationLabel}): ${shareUrl}`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-10 px-4 bg-white border border-[#E5E7EB] hover:border-[#0A0A0A] text-[#0A0A0A] text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5"
                        >
                          <Share2 className="w-3.5 h-3.5 text-[#059669]" />
                          <span>Send via WhatsApp</span>
                        </a>
                      </div>
                    </div>

                    <div className="border border-[#E5E7EB] rounded-xl p-4 space-y-2.5 text-xs">
                      <p className="font-semibold text-[#0A0A0A]">
                        Delivery &amp; Custody Verification Protocol
                      </p>
                      <ul className="space-y-1.5 text-[#525252]">
                        <li>
                          • Verify tamper-evident seal{' '}
                          <span className="font-mono font-semibold text-[#0A0A0A]">
                            {telemetry.securitySealCode}
                          </span>{' '}
                          at handover.
                        </li>
                        <li>
                          • Waybill issued{' '}
                          <span className="font-mono text-[#0A0A0A]">
                            {new Date(shipment.createdAt).toLocaleString()}
                          </span>
                          .
                        </li>
                        <li>
                          •{' '}
                          {shipment.planType === 'single_use'
                            ? 'Single-Use Policy: This public link automatically archives once marked Delivered.'
                            : 'Persistent Portal: Tracking history stays accessible after delivery.'}
                        </li>
                      </ul>
                      <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={handleDownloadStandaloneHtml}
                          className="h-9 px-3 border border-[#DDD6FE] bg-[#F5F3FF] hover:bg-[#5B46F6] hover:text-white rounded-lg text-xs font-semibold text-[#5B46F6] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download Standalone HTML</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="h-9 px-3 border border-[#E5E7EB] hover:border-[#0A0A0A] rounded-lg text-xs font-semibold text-[#0A0A0A] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Print Waybill Summary</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
