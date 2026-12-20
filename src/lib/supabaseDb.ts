import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  BoostServiceItem,
  CargoShipment,
  EmailNotificationLog,
  FlutterwavePaymentIntent,
  PlatformPricingConfig,
  ReceiptTemplate,
  ServiceOrder,
  UserProfile,
  WalletFundingRequest,
  WalletTransaction,
} from '../types/wealthtools';

export interface StoredUserRecord extends UserProfile {
  passwordHash: string;
}

export interface ServerIntegrationsRecord {
  acctwaveApiKey?: string;
  acctwaveLastSyncedAt?: string;
  acctwaveCachedServices?: BoostServiceItem[];
}

export interface PersistedDatabaseState {
  users: StoredUserRecord[];
  sessions: Record<string, string>;
  pendingSignupNames?: Record<string, string>;
  walletZeroNormalizedV1?: boolean;
  fundingRequests: WalletFundingRequest[];
  flutterwavePayments?: FlutterwavePaymentIntent[];
  transactions: WalletTransaction[];
  orders: ServiceOrder[];
  receiptTemplates: ReceiptTemplate[];
  cargoShipments: CargoShipment[];
  emailLogs: EmailNotificationLog[];
  pricingConfig: PlatformPricingConfig;
  integrations?: ServerIntegrationsRecord;
}

export interface SplitSupabasePayloads {
  primaryState: Omit<PersistedDatabaseState, 'integrations'> & {
    integrations?: Omit<ServerIntegrationsRecord, 'acctwaveCachedServices'>;
  };
  acctwaveCatalog: {
    services: BoostServiceItem[];
    lastSyncedAt?: string;
    hash: string;
  } | null;
}

/**
 * Deterministically maps any string identifier (e.g. "ord-1234", "crg-seed-001")
 * into a valid UUID v4-shaped string so relational PostgreSQL uuid columns
 * remain idempotent across upserts without requiring random regeneration.
 * Genuine UUID inputs are returned unchanged in lowercase.
 */
export function appIdToUuid(rawId: string): string {
  const clean = (rawId || '').trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean)) {
    return clean.toLowerCase();
  }
  const digest = crypto.createHash('sha256').update(`wt:${clean}`).digest();
  digest[6] = (digest[6] & 0x0f) | 0x40;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function splitStateForSupabase(state: PersistedDatabaseState): SplitSupabasePayloads {
  const { acctwaveCachedServices, ...restIntegrations } = state.integrations || {};
  const primaryState: SplitSupabasePayloads['primaryState'] = {
    ...state,
    integrations: Object.keys(restIntegrations).length > 0 ? restIntegrations : undefined,
  };

  let acctwaveCatalog: SplitSupabasePayloads['acctwaveCatalog'] = null;
  if (Array.isArray(acctwaveCachedServices) && acctwaveCachedServices.length > 0) {
    const serialized = JSON.stringify(acctwaveCachedServices);
    const hash = crypto.createHash('sha256').update(serialized).digest('hex').slice(0, 16);
    acctwaveCatalog = {
      services: acctwaveCachedServices,
      lastSyncedAt: state.integrations?.acctwaveLastSyncedAt,
      hash,
    };
  }

  return { primaryState, acctwaveCatalog };
}

export function mergeSupabasePayloads(
  primary: Partial<PersistedDatabaseState> | null | undefined,
  catalogRow: { services?: BoostServiceItem[]; lastSyncedAt?: string } | null | undefined
): Partial<PersistedDatabaseState> | null {
  if (!primary || typeof primary !== 'object') return null;
  const merged: Partial<PersistedDatabaseState> = { ...primary };
  if (catalogRow && Array.isArray(catalogRow.services) && catalogRow.services.length > 0) {
    merged.integrations = {
      ...(merged.integrations || {}),
      acctwaveCachedServices: catalogRow.services,
      acctwaveLastSyncedAt:
        catalogRow.lastSyncedAt || merged.integrations?.acctwaveLastSyncedAt,
    };
  }
  return merged;
}

export async function hydrateDatabaseFromSupabase(
  sbAdmin: SupabaseClient
): Promise<{
  found: boolean;
  rawState?: Partial<PersistedDatabaseState>;
  updatedAt?: string;
  error?: string;
}> {
  const { data, error } = await sbAdmin
    .from('wealthtools_state')
    .select('id, state, updated_at')
    .in('id', ['primary', 'acctwave_catalog']);

  if (error) {
    return { found: false, error: error.message };
  }
  if (!Array.isArray(data) || data.length === 0) {
    return { found: false };
  }

  const primaryRow = data.find((r) => r.id === 'primary');
  if (!primaryRow || !primaryRow.state || typeof primaryRow.state !== 'object') {
    return { found: false };
  }

  const catalogRow = data.find((r) => r.id === 'acctwave_catalog');
  const merged = mergeSupabasePayloads(
    primaryRow.state as Partial<PersistedDatabaseState>,
    (catalogRow?.state as { services?: BoostServiceItem[]; lastSyncedAt?: string } | undefined) || null
  );
  if (!merged) {
    return { found: false };
  }
  return {
    found: true,
    rawState: merged,
    updatedAt: typeof primaryRow.updated_at === 'string' ? primaryRow.updated_at : undefined,
  };
}

export async function syncDatabaseToSupabase(
  sbAdmin: SupabaseClient,
  state: PersistedDatabaseState,
  lastCatalogHash?: string
): Promise<{ ok: boolean; catalogHash?: string; error?: string }> {
  const now = new Date().toISOString();
  const { primaryState, acctwaveCatalog } = splitStateForSupabase(state);

  const stateRows: Array<{ id: string; state: unknown; updated_at: string }> = [
    { id: 'primary', state: primaryState, updated_at: now },
  ];

  let nextCatalogHash = lastCatalogHash;
  if (acctwaveCatalog && acctwaveCatalog.hash !== lastCatalogHash) {
    stateRows.push({
      id: 'acctwave_catalog',
      state: {
        services: acctwaveCatalog.services,
        lastSyncedAt: acctwaveCatalog.lastSyncedAt || now,
      },
      updated_at: now,
    });
    nextCatalogHash = acctwaveCatalog.hash;
  }

  const { error: stateErr } = await sbAdmin
    .from('wealthtools_state')
    .upsert(stateRows, { onConflict: 'id' });

  if (stateErr) {
    return { ok: false, error: stateErr.message };
  }

  // Best-effort relational table mirrors so records appear cleanly in Supabase Table Editor
  await mirrorRelationalTablesToSupabase(sbAdmin, state).catch(() => {
    // Primary authoritative state in wealthtools_state already succeeded
  });

  return { ok: true, catalogHash: nextCatalogHash };
}

async function mirrorRelationalTablesToSupabase(
  sbAdmin: SupabaseClient,
  state: PersistedDatabaseState
): Promise<void> {
  const userById = new Map<string, StoredUserRecord>();
  for (const u of state.users || []) {
    userById.set(u.id, u);
  }

  // 1. Users linked to Supabase Auth
  const userRows = (state.users || [])
    .filter((u) => Boolean(u.supabaseUserId))
    .map((u) => ({
      id: u.supabaseUserId!,
      email: u.email,
      full_name: u.fullName,
      role: u.role,
      permissions: u.permissions || [],
      wallet_balance: u.walletBalance,
      email_verified: u.emailVerified,
      updated_at: new Date().toISOString(),
    }));
  if (userRows.length > 0) {
    await sbAdmin.from('users').upsert(userRows, { onConflict: 'id' });
  }

  // 2. Flutterwave Payments (text PK, works for all users)
  const flwRows = (state.flutterwavePayments || []).slice(0, 200).map((p) => ({
    id: p.id,
    tx_ref: p.txRef,
    user_id: p.userId,
    supabase_user_id: userById.get(p.userId)?.supabaseUserId || null,
    user_email: p.userEmail,
    user_name: p.userName,
    amount: p.amount,
    currency: p.currency || 'NGN',
    status: p.status,
    flw_transaction_id: p.flwTransactionId || null,
    payment_link: p.paymentLink || null,
    credited_at: p.creditedAt || null,
    created_at: p.createdAt,
  }));
  if (flwRows.length > 0) {
    await sbAdmin.from('flutterwave_payments').upsert(flwRows, { onConflict: 'id' });
  }

  // 3. Manual Wallet Funding Requests (for Supabase Auth users)
  const fundingRows = (state.fundingRequests || [])
    .filter((r) => Boolean(userById.get(r.userId)?.supabaseUserId))
    .slice(0, 200)
    .map((r) => ({
      id: appIdToUuid(r.id),
      user_id: userById.get(r.userId)!.supabaseUserId!,
      amount: r.amount,
      bank_name: r.bankName,
      account_number: r.accountNumber,
      sender_reference: r.senderReference || null,
      status: r.status,
      admin_note: r.adminNote || null,
      reviewed_at: r.reviewedAt || null,
      created_at: r.createdAt,
    }));
  if (fundingRows.length > 0) {
    await sbAdmin.from('wallet_funding_requests').upsert(fundingRows, { onConflict: 'id' });
  }

  // 4. Transactions Ledger (for Supabase Auth users)
  const txRows = (state.transactions || [])
    .filter((t) => Boolean(userById.get(t.userId)?.supabaseUserId))
    .slice(0, 300)
    .map((t) => ({
      id: appIdToUuid(t.id),
      user_id: userById.get(t.userId)!.supabaseUserId!,
      type: t.type,
      amount: t.amount > 0 ? t.amount : 0.01,
      balance_before: t.balanceBefore,
      balance_after: t.balanceAfter,
      module: t.module,
      reference_id: t.referenceId ? appIdToUuid(t.referenceId) : null,
      description: t.description,
      created_at: t.createdAt,
    }));
  if (txRows.length > 0) {
    await sbAdmin.from('transactions').upsert(txRows, { onConflict: 'id' });
  }

  // 5. Service Orders (for Supabase Auth users)
  const orderRows = (state.orders || [])
    .filter((o) => Boolean(userById.get(o.userId)?.supabaseUserId))
    .slice(0, 300)
    .map((o) => ({
      id: appIdToUuid(o.id),
      user_id: userById.get(o.userId)!.supabaseUserId!,
      module: o.module,
      service_name: o.serviceName,
      amount_paid: o.amountPaid,
      status: o.status,
      input_payload: o.inputPayload || {},
      user_upload_path: o.userUploadName || null,
      admin_deliverable_path: o.adminDeliverableName || null,
      admin_notes: o.adminNotes || null,
      created_at: o.createdAt,
      updated_at: o.updatedAt || o.createdAt,
    }));
  if (orderRows.length > 0) {
    await sbAdmin.from('orders').upsert(orderRows, { onConflict: 'id' });
  }

  // 6. Cargo Shipments & Waypoints (for Supabase Auth users)
  const cargoRows = (state.cargoShipments || [])
    .filter((c) => Boolean(userById.get(c.userId)?.supabaseUserId))
    .slice(0, 200)
    .map((c) => ({
      id: appIdToUuid(c.id),
      user_id: userById.get(c.userId)!.supabaseUserId!,
      tracking_code: c.trackingCode,
      share_token: c.shareToken || null,
      plan_type: c.planType,
      company_name: c.companyName,
      sender_name: c.senderName,
      receiver_name: c.receiverName,
      cargo_description: c.cargoDescription || null,
      origin_label: c.originLabel,
      origin_coords: c.originCoords,
      destination_label: c.destinationLabel,
      destination_coords: c.destinationCoords,
      current_coords: c.currentCoords,
      status: c.status,
      waypoints: c.waypoints || [],
      link_expired: c.linkExpired,
      freight_mode: c.freightMode || null,
      customs_status: c.customsStatus || null,
      security_seal_code: c.securitySealCode || null,
      estimated_delivery: c.estimatedDelivery || null,
      receiver_contact: c.receiverContact || null,
      weight_kg: c.weightKg ?? null,
      pieces_count: c.piecesCount ?? null,
      dimensions: c.dimensions || null,
      declared_value: c.declaredValue || null,
      created_at: c.createdAt,
      updated_at: c.updatedAt || c.createdAt,
    }));
  if (cargoRows.length > 0) {
    await sbAdmin.from('cargo_tracking').upsert(cargoRows, { onConflict: 'id' });
  }

  // 7. Receipt Templates
  const templateRows = (state.receiptTemplates || []).slice(0, 100).map((tpl) => ({
    id: appIdToUuid(tpl.id),
    name: tpl.name,
    template_type: tpl.templateType,
    storage_path: tpl.id,
    canvas_width: tpl.canvasWidth,
    canvas_height: tpl.canvasHeight,
    coordinate_map: tpl.coordinateMap || [],
    is_active: tpl.isActive,
    created_at: tpl.createdAt,
  }));
  if (templateRows.length > 0) {
    await sbAdmin.from('receipt_templates').upsert(templateRows, { onConflict: 'id' });
  }
}
