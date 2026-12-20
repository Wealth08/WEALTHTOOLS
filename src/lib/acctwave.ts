import type { BoostServiceItem, ServiceOrder } from '../types/wealthtools';
import { applyTieredPriceMarkup } from './domain';
import { isFixedPackageBoostService } from './boost';

export const ACCTWAVE_BASE_URL = 'https://www.acctwave.com/api/v2';

export interface AcctwaveRawService {
  service: string | number;
  name: string;
  type?: string;
  rate: string | number;
  min?: string | number;
  max?: string | number;
  category?: string;
  dripfeed?: boolean;
  refill?: boolean;
  cancel?: boolean;
  currency?: string;
}

export interface AcctwaveBalanceResponse {
  balance: number;
  currency: string;
}

export interface AcctwaveOrderResponse {
  status: string;
  order: string | number;
  charge: number;
  balance: number;
}

export interface AcctwaveStatusResponse {
  order: string | number;
  status: string;
  charge?: number;
  start_count?: string | number;
  remains?: string | number;
  currency?: string;
}

export interface AcctwaveCancelResponse {
  status: string;
  order: string | number;
  cancellation?: string;
}

export class AcctwaveApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'AcctwaveApiError';
    this.status = status;
    this.code = code;
  }
}

export function maskApiKey(rawKey?: string | null): string {
  const clean = (rawKey || '').trim();
  if (!clean) return '';
  if (clean.length <= 10) {
    return `${'*'.repeat(Math.max(4, clean.length - 2))}${clean.slice(-2)}`;
  }
  const livePrefix = ['sk', 'live', ''].join('_');
  const prefixLen = clean.startsWith(livePrefix) ? 8 : Math.min(4, clean.length - 4);
  return `${clean.slice(0, prefixLen)}••••••${clean.slice(-4)}`;
}

export function decodeHtmlEntities(text: string): string {
  return String(text || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

export function normalizeAcctwaveServices(raw: unknown): BoostServiceItem[] {
  if (!Array.isArray(raw)) return [];
  const items: BoostServiceItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as AcctwaveRawService;
    const serviceId = item.service !== undefined && item.service !== null ? String(item.service).trim() : '';
    const rawName = decodeHtmlEntities(item.name || '');
    const rawCategory = decodeHtmlEntities(item.category || 'General');
    const supplierRate = Number(item.rate);
    if (!serviceId || !rawName || !Number.isFinite(supplierRate) || supplierRate < 0) {
      continue;
    }
    const sellingRate = Math.max(1, applyTieredPriceMarkup(supplierRate));
    const min = Math.max(1, Math.round(Number(item.min) || 1));
    const max = Math.max(1, Math.round(Number(item.max) || min));
    items.push({
      service: serviceId,
      name: rawName,
      type: decodeHtmlEntities(item.type || 'Default'),
      rate: sellingRate,
      supplierRate: Math.round(supplierRate * 100) / 100,
      min,
      max,
      dripfeed: Boolean(item.dripfeed),
      refill: Boolean(item.refill),
      cancel: Boolean(item.cancel),
      category: rawCategory || 'General',
    });
  }
  return items;
}

export function mapAcctwaveStatusToOrderStatus(
  upstreamStatus: string
): ServiceOrder['status'] {
  const s = (upstreamStatus || '').trim().toLowerCase();
  if (s === 'completed' || s === 'complete' || s === 'success') {
    return 'completed';
  }
  if (
    s === 'canceled' ||
    s === 'cancelled' ||
    s === 'refunded' ||
    s === 'failed' ||
    s === 'error'
  ) {
    return 'cancelled';
  }
  if (
    s === 'in progress' ||
    s === 'in_progress' ||
    s === 'processing' ||
    s === 'partial'
  ) {
    return 'in_progress';
  }
  return 'pending';
}

export function buildAcctwaveOrderPayload(
  service: Pick<BoostServiceItem, 'service' | 'min' | 'max' | 'type'>,
  link: string,
  quantity: number
): { service: string; link: string; quantity: number } {
  const cleanLink = (link || '').trim();
  const isPackage = isFixedPackageBoostService(service);
  const safeQuantity = isPackage
    ? Math.max(1, Math.round(Number(service.min) || 1))
    : Math.max(1, Math.floor(Number(quantity) || 1));
  return {
    service: String(service.service).trim(),
    link: cleanLink,
    quantity: safeQuantity,
  };
}

export type FetchLike = typeof fetch;

export function createAcctwaveClient(
  apiKey: string,
  fetchImpl: FetchLike = fetch,
  baseUrl: string = ACCTWAVE_BASE_URL
) {
  const cleanKey = (apiKey || '').trim();
  const cleanBase = baseUrl.replace(/\/+$/, '');

  async function callApi<T>(
    endpoint: string,
    init: { method?: 'GET' | 'POST'; body?: Record<string, unknown>; idempotencyKey?: string } = {}
  ): Promise<T> {
    if (!cleanKey) {
      throw new AcctwaveApiError('Acctwave API key is not configured.', 401, 'MISSING_API_KEY');
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${cleanKey}`,
    };
    if (init.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (init.idempotencyKey) {
      headers['Idempotency-Key'] = init.idempotencyKey;
    }

    let response: Response;
    try {
      response = await fetchImpl(`${cleanBase}${endpoint}`, {
        method: init.method || 'GET',
        headers,
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      });
    } catch (err) {
      throw new AcctwaveApiError(
        err instanceof Error ? `Acctwave network error: ${err.message}` : 'Unable to reach Acctwave API.',
        503,
        'UPSTREAM_NETWORK_ERROR'
      );
    }

    const parsed = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!response.ok) {
      const msg =
        (parsed && typeof parsed.error === 'string' && parsed.error) ||
        (parsed && typeof parsed.message === 'string' && parsed.message) ||
        `Acctwave API error (${response.status})`;
      const code = parsed && typeof parsed.code === 'string' ? parsed.code : undefined;
      throw new AcctwaveApiError(msg, response.status, code);
    }
    return parsed as T;
  }

  return {
    getBalance: () => callApi<AcctwaveBalanceResponse>('/balance'),
    getServices: () => callApi<AcctwaveRawService[]>('/services'),
    placeOrder: (params: {
      service: string;
      link: string;
      quantity: number;
      idempotencyKey: string;
    }) =>
      callApi<AcctwaveOrderResponse>('/order', {
        method: 'POST',
        idempotencyKey: params.idempotencyKey,
        body: {
          service: params.service,
          link: params.link,
          quantity: params.quantity,
        },
      }),
    getOrderStatus: (orderId: string) =>
      callApi<AcctwaveStatusResponse>(`/status/${encodeURIComponent(orderId)}`),
    cancelOrder: (orderId: string) =>
      callApi<AcctwaveCancelResponse>(`/cancel/${encodeURIComponent(orderId)}`, {
        method: 'POST',
      }),
  };
}
