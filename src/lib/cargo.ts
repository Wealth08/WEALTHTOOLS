import type {
  CargoCheckpointType,
  CargoCustomsStatus,
  CargoFreightMode,
  CargoShipment,
  GeoCoords,
} from '../types/wealthtools';

export const FREIGHT_MODE_META: Record<
  CargoFreightMode,
  {
    label: string;
    serviceStandard: string;
    transitHoursPer1000Km: number;
    baseHours: number;
    handlingTier: string;
  }
> = {
  air_express: {
    label: 'Air Express Freight',
    serviceStandard: 'Priority International Air Cargo',
    transitHoursPer1000Km: 5,
    baseHours: 36,
    handlingTier: 'Bonded Air Container · Priority',
  },
  ocean_freight: {
    label: 'Ocean Container Freight',
    serviceStandard: 'FCL / LCL Maritime Line',
    transitHoursPer1000Km: 28,
    baseHours: 96,
    handlingTier: 'ISO Sealed Container · Port-to-Door',
  },
  road_courier: {
    label: 'Overland Express Courier',
    serviceStandard: 'Dedicated Linehaul & Last-Mile Fleet',
    transitHoursPer1000Km: 14,
    baseHours: 24,
    handlingTier: 'GPS-Monitored Van · Direct',
  },
  priority_diplomatic: {
    label: 'Diplomatic / Armored Vault',
    serviceStandard: 'Chain-of-Custody Escorted Transit',
    transitHoursPer1000Km: 4,
    baseHours: 24,
    handlingTier: 'Tamper-Evident Dual Seal · Escorted',
  },
};

export const CHECKPOINT_TYPE_LABELS: Record<CargoCheckpointType, string> = {
  origin_pickup: 'Origin Intake',
  export_customs: 'Export Customs',
  transit_hub: 'Transit Hub Scan',
  import_customs: 'Import Clearance',
  local_dispatch: 'Out for Delivery',
  delivered: 'Proof of Delivery',
  exception_hold: 'Inspection / Hold',
};

export const CUSTOMS_STATUS_META: Record<
  CargoCustomsStatus,
  { label: string; description: string }
> = {
  pre_cleared: {
    label: 'Electronic Pre-Clearance Verified',
    description: 'Commercial manifest and HS tariff codes pre-validated prior to departure.',
  },
  cleared_export: {
    label: 'Export Customs Cleared',
    description: 'Cleared export border control and sealed for international dispatch.',
  },
  in_customs_review: {
    label: 'Destination Customs Review',
    description: 'Electronic import entry lodged; awaiting final customs release stamp.',
  },
  cleared_import: {
    label: 'Import Duties & Customs Released',
    description: 'All import declarations cleared for final courier handover.',
  },
  inspection_required: {
    label: 'Physical Inspection Scheduled',
    description: 'Shipment held at bonded inspection bay for routine compliance verification.',
  },
};

export function generateRandomShareToken(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 14; i += 1) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export function buildTrackingShareUrl(
  tokenOrCode: string,
  customBaseOrOrigin?: string
): string {
  const cleanId = encodeURIComponent(tokenOrCode.trim());
  const trimmedCustom = (customBaseOrOrigin || '').trim();
  let rawBase =
    trimmedCustom ||
    (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  if (rawBase && !/^https?:\/\//i.test(rawBase) && !rawBase.startsWith('/')) {
    rawBase = `https://${rawBase}`;
  }
  const base = rawBase.replace(/\/+$/, '');
  return base ? `${base}/s/${cleanId}` : `/s/${cleanId}`;
}

export function isPrivateAiStudioDevOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  return /^ais-dev-/i.test(window.location.hostname || '');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to execCommand fallback (required inside many iframes)
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

export function extractTrackingCode(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const opaqueMatch = trimmed.match(/\/s\/([^/?#]+)/i);
  if (opaqueMatch?.[1]) {
    try {
      return decodeURIComponent(opaqueMatch[1]).trim();
    } catch {
      return opaqueMatch[1].trim();
    }
  }
  const trackPathMatch = trimmed.match(/\/track\/([^/?#]+)/i);
  if (trackPathMatch?.[1]) {
    try {
      return decodeURIComponent(trackPathMatch[1]).trim().toUpperCase();
    } catch {
      return trackPathMatch[1].trim().toUpperCase();
    }
  }
  const queryMatch = trimmed.match(/[?&]track=([^&#]+)/i);
  if (queryMatch?.[1]) {
    try {
      return decodeURIComponent(queryMatch[1]).trim().toUpperCase();
    } catch {
      return queryMatch[1].trim().toUpperCase();
    }
  }
  return trimmed;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function calculateDistanceKm(a: GeoCoords, b: GeoCoords): number {
  const earthRadiusKm = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(earthRadiusKm * c);
}

export function calculateBearingDegrees(
  a: GeoCoords,
  b: GeoCoords
): { degrees: number; compass: string; label: string } {
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLng = toRad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const rawDeg = (Math.atan2(y, x) * 180) / Math.PI;
  const degrees = Math.round((rawDeg + 360) % 360);
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const compass = dirs[Math.round(degrees / 22.5) % 16];
  return {
    degrees,
    compass,
    label: `${compass} · ${degrees}°`,
  };
}

export interface ShipmentMilestone {
  id: string;
  label: string;
  sublabel: string;
  completed: boolean;
  current: boolean;
}

export interface CustomsCheckItem {
  id: string;
  title: string;
  detail: string;
  status: 'passed' | 'in_review' | 'pending';
}

export interface ShipmentTelemetry {
  totalDistanceKm: number;
  coveredDistanceKm: number;
  remainingDistanceKm: number;
  progressPercent: number;
  bearing: { degrees: number; compass: string; label: string };
  milestoneIndex: number;
  milestones: ShipmentMilestone[];
  freightMode: CargoFreightMode;
  freightModeLabel: string;
  serviceStandard: string;
  handlingTier: string;
  weightKg: number;
  piecesCount: number;
  dimensions: string;
  declaredValue: string;
  securitySealCode: string;
  estimatedDeliveryLabel: string;
  customsStatus: CargoCustomsStatus;
  customsMeta: { label: string; description: string };
  customsChecks: CustomsCheckItem[];
}

export function computeShipmentTelemetry(shipment: CargoShipment): ShipmentTelemetry {
  const freightMode: CargoFreightMode = shipment.freightMode || 'air_express';
  const modeMeta = FREIGHT_MODE_META[freightMode];

  const totalDistanceKm = Math.max(
    1,
    calculateDistanceKm(shipment.originCoords, shipment.destinationCoords)
  );
  const rawRemainingKm = calculateDistanceKm(shipment.currentCoords, shipment.destinationCoords);
  const remainingDistanceKm = shipment.status === 'delivered' ? 0 : rawRemainingKm;
  const coveredDistanceKm =
    shipment.status === 'delivered'
      ? totalDistanceKm
      : Math.max(0, totalDistanceKm - remainingDistanceKm);

  let milestoneIndex = 0;
  if (shipment.status === 'created') milestoneIndex = 0;
  else if (shipment.status === 'in_transit') milestoneIndex = 1;
  else if (shipment.status === 'at_checkpoint') milestoneIndex = 2;
  else if (shipment.status === 'out_for_delivery') milestoneIndex = 3;
  else if (shipment.status === 'delivered') milestoneIndex = 4;

  let progressPercent = Math.round((coveredDistanceKm / totalDistanceKm) * 100);
  if (shipment.status === 'delivered') {
    progressPercent = 100;
  } else {
    const floorByStatus = [12, 34, 58, 86, 100][milestoneIndex] ?? 12;
    progressPercent = Math.min(96, Math.max(floorByStatus, progressPercent));
  }

  const bearingFrom =
    shipment.status === 'delivered' ? shipment.originCoords : shipment.currentCoords;
  const bearing = calculateBearingDegrees(bearingFrom, shipment.destinationCoords);

  const milestones: ShipmentMilestone[] = [
    {
      id: 'created',
      label: 'Waybill Issued',
      sublabel: shipment.originLabel.split(',')[0] || 'Origin',
      completed: milestoneIndex > 0,
      current: milestoneIndex === 0,
    },
    {
      id: 'export',
      label: 'Export Customs',
      sublabel: 'Manifest Verified',
      completed: milestoneIndex > 1,
      current: milestoneIndex === 1,
    },
    {
      id: 'transit',
      label: 'In Transit / Hub',
      sublabel: `${shipment.waypoints.length} scan${shipment.waypoints.length === 1 ? '' : 's'}`,
      completed: milestoneIndex > 2,
      current: milestoneIndex === 2,
    },
    {
      id: 'delivery',
      label: 'Out for Delivery',
      sublabel: shipment.destinationLabel.split(',')[0] || 'Last Mile',
      completed: milestoneIndex > 3,
      current: milestoneIndex === 3,
    },
    {
      id: 'delivered',
      label: 'Delivered',
      sublabel: 'Signed POD',
      completed: milestoneIndex >= 4,
      current: milestoneIndex === 4,
    },
  ];

  const defaultCustoms: CargoCustomsStatus =
    shipment.status === 'delivered' || shipment.status === 'out_for_delivery'
      ? 'cleared_import'
      : shipment.status === 'at_checkpoint'
      ? 'in_customs_review'
      : shipment.status === 'in_transit'
      ? 'cleared_export'
      : 'pre_cleared';

  const customsStatus: CargoCustomsStatus = shipment.customsStatus || defaultCustoms;
  const customsMeta = CUSTOMS_STATUS_META[customsStatus];

  const sealSuffix = shipment.trackingCode.replace(/^WT-/i, '').replace(/[^A-Z0-9]/gi, '');

  const customsChecks: CustomsCheckItem[] = [
    {
      id: 'export_decl',
      title: 'Export Waybill & Commercial Declaration',
      detail: `Registered by ${shipment.companyName} (${shipment.originLabel})`,
      status: 'passed',
    },
    {
      id: 'security_xray',
      title: 'Security X-Ray & Aviation Screening',
      detail: `Seal ${shipment.securitySealCode || `WT-SEAL-${sealSuffix}`} intact`,
      status: milestoneIndex >= 1 || customsStatus !== 'pre_cleared' ? 'passed' : 'in_review',
    },
    {
      id: 'transit_manifest',
      title: 'International Carrier Manifest Match',
      detail: `${shipment.waypoints.length} authenticated custody checkpoint${shipment.waypoints.length === 1 ? '' : 's'}`,
      status: milestoneIndex >= 2 ? 'passed' : milestoneIndex === 1 ? 'in_review' : 'pending',
    },
    {
      id: 'import_release',
      title: 'Destination Customs & Tariff Release',
      detail:
        customsStatus === 'cleared_import'
          ? `Cleared for handover in ${shipment.destinationLabel}`
          : customsStatus === 'inspection_required'
          ? 'Held for physical bonded bay inspection'
          : `Pre-filed for ${shipment.destinationLabel}`,
      status:
        customsStatus === 'cleared_import'
          ? 'passed'
          : customsStatus === 'inspection_required' || customsStatus === 'in_customs_review'
          ? 'in_review'
          : 'pending',
    },
  ];

  let estimatedDeliveryLabel = (shipment.estimatedDelivery || '').trim();
  if (!estimatedDeliveryLabel) {
    const createdMs = Date.parse(shipment.createdAt) || Date.now();
    const updatedMs = Date.parse(shipment.updatedAt) || createdMs;
    const transitHours =
      modeMeta.baseHours + Math.round((totalDistanceKm / 1000) * modeMeta.transitHoursPer1000Km);
    const etaMs = Math.max(createdMs + transitHours * 3600000, updatedMs + 24 * 3600000);
    const etaDate = new Date(etaMs);
    estimatedDeliveryLabel =
      shipment.status === 'delivered'
        ? `Delivered · ${new Date(updatedMs).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })}`
        : etaDate.toLocaleDateString('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          });
  }

  return {
    totalDistanceKm,
    coveredDistanceKm,
    remainingDistanceKm,
    progressPercent,
    bearing,
    milestoneIndex,
    milestones,
    freightMode,
    freightModeLabel: modeMeta.label,
    serviceStandard: modeMeta.serviceStandard,
    handlingTier: modeMeta.handlingTier,
    weightKg: Number(shipment.weightKg) > 0 ? Number(shipment.weightKg) : 24.5,
    piecesCount: Number(shipment.piecesCount) > 0 ? Number(shipment.piecesCount) : 2,
    dimensions: (shipment.dimensions || '').trim() || '60 × 45 × 38 cm',
    declaredValue: (shipment.declaredValue || '').trim() || '$2,400 USD (Insured)',
    securitySealCode:
      (shipment.securitySealCode || '').trim() || `WT-SEAL-${sealSuffix}`,
    estimatedDeliveryLabel,
    customsStatus,
    customsMeta,
    customsChecks,
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateStandaloneTrackerHtml(
  shipment: CargoShipment,
  telemetry: ShipmentTelemetry
): string {
  const checkpointsHtml = [...shipment.waypoints]
    .reverse()
    .map(
      (wp) => `
      <li class="cp">
        <div class="cp-head">
          <strong>${escapeHtml(wp.locationName)}</strong>
          ${wp.facilityCode ? `<span class="mono">${escapeHtml(wp.facilityCode)}</span>` : ''}
        </div>
        <p>${escapeHtml(wp.statusText)}</p>
        <div class="cp-meta mono">${escapeHtml(new Date(wp.recordedAt).toLocaleString())} · ${wp.lat.toFixed(2)}, ${wp.lng.toFixed(2)}</div>
      </li>`
    )
    .join('');

  const mapState = JSON.stringify({
    origin: shipment.originCoords,
    current: shipment.currentCoords,
    dest: shipment.destinationCoords,
    originLabel: shipment.originLabel,
    destLabel: shipment.destinationLabel,
    delivered: shipment.status === 'delivered',
    waypoints: shipment.waypoints.map((w) => ({
      lat: w.lat,
      lng: w.lng,
      name: w.locationName,
      status: w.statusText,
    })),
  });

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(shipment.companyName)} — Waybill ${escapeHtml(shipment.trackingCode)}</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background:#F8FAFC; color:#0F172A; margin:0; padding:24px; }
  .wrap { max-width:920px; margin:0 auto; background:#fff; border:1px solid #E2E8F0; border-radius:16px; overflow:hidden; }
  .top { padding:24px; background:#FAFAFC; border-bottom:1px solid #E2E8F0; display:flex; justify-content:space-between; flex-wrap:wrap; gap:12px; }
  .mono { font-family: ui-monospace, SFMono-Regular, monospace; }
  .code { font-size:22px; font-weight:700; }
  .status { font-size:12px; font-weight:700; color:#5B46F6; text-transform:uppercase; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); border-bottom:1px solid #E2E8F0; }
  .cell { padding:16px 20px; border-right:1px solid #E2E8F0; }
  .lbl { font-size:11px; text-transform:uppercase; color:#64748B; display:block; margin-bottom:4px; }
  .bar-wrap { padding:20px 24px; border-bottom:1px solid #E2E8F0; }
  .bar { height:8px; background:#E2E8F0; border-radius:999px; overflow:hidden; margin-top:8px; }
  .bar > div { height:100%; background:#5B46F6; width:${telemetry.progressPercent}%; }
  #map { width:100%; height:340px; background:#F1F5F9; border-bottom:1px solid #E2E8F0; }
  .sec { padding:24px; border-bottom:1px solid #E2E8F0; }
  ul.list { list-style:none; padding:0; margin:12px 0 0; }
  li.cp { padding:12px 0; border-bottom:1px solid #F1F5F9; }
  .cp-head { display:flex; justify-content:space-between; gap:8px; }
  .cp p { margin:4px 0; font-size:13px; color:#334155; }
  .cp-meta { font-size:11px; color:#64748B; }
</style>
</head>
<body>
  <div class="wrap">
    <div class="top">
      <div>
        <div class="code mono">${escapeHtml(shipment.trackingCode)}</div>
        <div style="font-size:13px;color:#475569;margin-top:4px;">${escapeHtml(shipment.companyName)} · ${escapeHtml(telemetry.freightModeLabel)}</div>
      </div>
      <div class="status mono">${escapeHtml(shipment.status.replace(/_/g, ' '))}</div>
    </div>
    <div class="bar-wrap">
      <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:600;">
        <span>${escapeHtml(shipment.originLabel)} → ${escapeHtml(shipment.destinationLabel)}</span>
        <span class="mono" style="color:#5B46F6;">${telemetry.progressPercent}% Complete</span>
      </div>
      <div class="bar"><div></div></div>
    </div>
    <div class="grid">
      <div class="cell"><span class="lbl">Estimated Delivery</span><strong>${escapeHtml(telemetry.estimatedDeliveryLabel)}</strong></div>
      <div class="cell"><span class="lbl">Distance</span><strong class="mono">${telemetry.coveredDistanceKm.toLocaleString()} / ${telemetry.totalDistanceKm.toLocaleString()} km</strong></div>
      <div class="cell"><span class="lbl">Weight &amp; Pieces</span><strong class="mono">${telemetry.weightKg} kg · ${telemetry.piecesCount} pc(s)</strong></div>
      <div class="cell"><span class="lbl">Customs &amp; Seal</span><strong>${escapeHtml(telemetry.customsMeta.label)}</strong><div class="mono" style="font-size:11px;color:#64748B;">${escapeHtml(telemetry.securitySealCode)}</div></div>
    </div>
    <div id="map"></div>
    <div class="sec">
      <strong style="font-size:14px;">Manifest &amp; Consignment Parties</strong>
      <p style="font-size:13px;color:#334155;margin:8px 0 4px;"><strong>Cargo:</strong> ${escapeHtml(shipment.cargoDescription)}</p>
      <p style="font-size:13px;color:#334155;margin:4px 0;"><strong>Sender:</strong> ${escapeHtml(shipment.senderName)} (${escapeHtml(shipment.originLabel)})</p>
      <p style="font-size:13px;color:#334155;margin:4px 0;"><strong>Receiver:</strong> ${escapeHtml(shipment.receiverName)} (${escapeHtml(shipment.destinationLabel)})</p>
    </div>
    <div class="sec" style="border-bottom:none;">
      <strong style="font-size:14px;">Checkpoint History (${shipment.waypoints.length})</strong>
      <ul class="list">${checkpointsHtml}</ul>
    </div>
  </div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    (function(){
      if (typeof L === 'undefined') return;
      var data = ${mapState};
      var map = L.map('map', { scrollWheelZoom: false });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap' }).addTo(map);
      var traveled = [[data.origin.lat, data.origin.lng]].concat(data.waypoints.map(function(w){ return [w.lat, w.lng]; })).concat([[data.current.lat, data.current.lng]]);
      var all = traveled.concat([[data.dest.lat, data.dest.lng]]);
      L.polyline(traveled, { color: '#5B46F6', weight: 3.5 }).addTo(map);
      if (!data.delivered) {
        L.polyline([[data.current.lat, data.current.lng], [data.dest.lat, data.dest.lng]], { color: '#94A3B8', weight: 2.5, dashArray: '6 6' }).addTo(map);
      }
      L.marker([data.origin.lat, data.origin.lng]).addTo(map).bindPopup('Origin: ' + data.originLabel);
      L.marker([data.current.lat, data.current.lng]).addTo(map).bindPopup('Current Live Position');
      L.marker([data.dest.lat, data.dest.lng]).addTo(map).bindPopup('Destination: ' + data.destLabel);
      map.fitBounds(L.latLngBounds(all), { padding: [48, 48], maxZoom: 6 });
    })();
  </script>
</body>
</html>`;
}
