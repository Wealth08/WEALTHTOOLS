import crypto from 'node:crypto';

export interface FlutterwaveEnvConfig {
  secretKey: string;
  secretHash: string;
  configured: boolean;
  webhookHashConfigured: boolean;
}

export interface FlutterwaveInitPaymentParams {
  secretKey: string;
  txRef: string;
  amount: number;
  currency?: string;
  redirectUrl: string;
  customerEmail: string;
  customerName: string;
  siteName?: string;
}

export interface FlutterwaveTransactionData {
  id?: number | string;
  tx_ref?: string;
  flw_ref?: string;
  amount?: number | string;
  charged_amount?: number | string;
  currency?: string;
  status?: string;
  payment_type?: string;
  created_at?: string;
  customer?: {
    email?: string;
    name?: string;
  };
}

export class FlutterwaveApiError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

export function getFlutterwaveEnvConfig(
  env: Record<string, string | undefined> = process.env
): FlutterwaveEnvConfig {
  const secretKey = (env.FLW_SECRET_KEY || '').trim();
  const secretHash = (env.FLW_SECRET_HASH || '').trim();
  return {
    secretKey,
    secretHash,
    configured: Boolean(secretKey && !secretKey.includes('MY_FLW_SECRET_KEY')),
    webhookHashConfigured: Boolean(secretHash && !secretHash.includes('MY_FLW_SECRET_HASH')),
  };
}

export function buildFlutterwaveTxRef(userId: string): string {
  const safeUid = (userId || 'usr').replace(/[^a-zA-Z0-9]/g, '').slice(-8) || 'usr';
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `WT-FLW-${safeUid}-${Date.now()}-${rand}`;
}

export function verifyFlutterwaveWebhookHash(
  headerValue: string | undefined,
  expectedHash: string
): boolean {
  const provided = (headerValue || '').trim();
  const expected = (expectedHash || '').trim();
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isSafeFlutterwaveCheckoutUrl(rawUrl: string | undefined | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'flutterwave.com' || host.endsWith('.flutterwave.com');
  } catch {
    return false;
  }
}

export function validateFlutterwaveVerificationResult(
  flwData: FlutterwaveTransactionData | null | undefined,
  expectedTxRef: string,
  expectedMinAmount: number,
  expectedCurrency = 'NGN'
): { ok: true; amountPaid: number; transactionId: string } | { ok: false; error: string } {
  if (!flwData || typeof flwData !== 'object') {
    return { ok: false, error: 'Empty verification response from Flutterwave.' };
  }
  const status = String(flwData.status || '').toLowerCase();
  if (status !== 'successful') {
    return {
      ok: false,
      error: `Payment status is "${flwData.status || 'pending'}", not successful yet.`,
    };
  }
  const txRef = String(flwData.tx_ref || '').trim();
  if (!txRef || txRef !== expectedTxRef) {
    return { ok: false, error: 'Transaction reference mismatch.' };
  }
  const currency = String(flwData.currency || '').toUpperCase();
  if (currency !== expectedCurrency.toUpperCase()) {
    return {
      ok: false,
      error: `Unexpected currency "${currency || 'unknown'}". Expected ${expectedCurrency}.`,
    };
  }
  const amountPaid = Number(flwData.amount);
  if (!Number.isFinite(amountPaid) || amountPaid <= 0 || amountPaid < expectedMinAmount) {
    return {
      ok: false,
      error: `Paid amount (${amountPaid}) is below the requested deposit amount (${expectedMinAmount}).`,
    };
  }
  const transactionId = flwData.id !== undefined ? String(flwData.id) : '';
  return { ok: true, amountPaid, transactionId };
}

export async function createFlutterwaveStandardPayment(
  params: FlutterwaveInitPaymentParams
): Promise<{ paymentLink: string }> {
  const resp = await fetch('https://api.flutterwave.com/v3/payments', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      tx_ref: params.txRef,
      amount: params.amount,
      currency: params.currency || 'NGN',
      redirect_url: params.redirectUrl,
      customer: {
        email: params.customerEmail,
        name: params.customerName || 'Wealthtools Customer',
      },
      customizations: {
        title: `${params.siteName || 'Wealthtools'} Wallet Funding`,
        description: `Instant NGN wallet deposit (${params.txRef})`,
      },
    }),
  });

  const payload = (await resp.json().catch(() => ({}))) as {
    status?: string;
    message?: string;
    data?: { link?: string };
  };

  if (!resp.ok || payload.status !== 'success' || !payload.data?.link) {
    throw new FlutterwaveApiError(
      payload.message || `Flutterwave checkout initialization failed (${resp.status}).`,
      resp.status >= 400 && resp.status < 500 ? 400 : 502
    );
  }

  const link = String(payload.data.link).trim();
  if (!isSafeFlutterwaveCheckoutUrl(link)) {
    throw new FlutterwaveApiError('Flutterwave returned an untrusted checkout URL.', 502);
  }

  return { paymentLink: link };
}

export async function verifyFlutterwaveTransaction(
  secretKey: string,
  lookup: { transactionId?: string; txRef?: string }
): Promise<FlutterwaveTransactionData> {
  const cleanId = (lookup.transactionId || '').trim();
  const cleanRef = (lookup.txRef || '').trim();
  if (!cleanId && !cleanRef) {
    throw new FlutterwaveApiError('Transaction ID or reference is required to verify payment.', 400);
  }

  const url = cleanId
    ? `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(cleanId)}/verify`
    : `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(cleanRef)}`;

  const resp = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
  });

  const payload = (await resp.json().catch(() => ({}))) as {
    status?: string;
    message?: string;
    data?: FlutterwaveTransactionData;
  };

  if (!resp.ok || payload.status !== 'success' || !payload.data) {
    throw new FlutterwaveApiError(
      payload.message || `Flutterwave verification failed (${resp.status}).`,
      resp.status === 404 ? 404 : resp.status >= 400 && resp.status < 500 ? 400 : 502
    );
  }

  return payload.data;
}
